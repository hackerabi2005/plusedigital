const store = require('../../lib/store');
const { apptStatusChip, renderClinicalTableHtml } = require('../../lib/views');
const sec = require('../security');
const db = require('../db');
const mut = require('../mutations');
const {
  TOKENS_CSS,
  esc,
  createViews,
  sendPartialHtml,
  sendJson,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  getRawPatientId,
  parseStrictMoney,
  attachKpiHeader
} = require('./shared');

async function handleBillingRoutes({ request, env, d1, tenantId, doctorMeta, pathname, query, method, finish }) {
  if (pathname === '/patient/savebill') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const rawProcIds = body.sourceProcIds ?? body.procIds ?? [];
    const reqProcIds = (Array.isArray(rawProcIds) ? rawProcIds : String(rawProcIds || '').split(','))
      .map((s) => sec.clampString(String(s || '').trim(), 80))
      .filter(Boolean)
      .slice(0, 50);
    let amt;
    if (reqProcIds.length) {
      const ph = reqProcIds.map(() => '?').join(', ');
      const procRows = (await d1.prepare(
        `SELECT id, total FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
      ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
      if (procRows.length !== new Set(reqProcIds).size) {
        const errMsg = 'One or more selected procedures could not be found for this patient.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(errMsg)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: errMsg }, 400));
      }
      const serverSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true, allowEmptyZero: true });
      if (!discCheck.ok) {
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(discCheck.error)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      }
      const disc = Math.min(serverSubtotal, discCheck.value);
      amt = store.roundCurrency(Math.max(0, serverSubtotal - disc));
      if (amt <= 0) {
        const zeroErr = 'Invoice total must be greater than zero.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(zeroErr)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: zeroErr }, 400));
      }
    } else {
      const amtCheck = parseStrictMoney(body.amount ?? body.total, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) {
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(amtCheck.error)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      }
      amt = amtCheck.value;
    }
    const paidCheck = parseStrictMoney(body.paid, 'Paid amount', { allowZero: true, allowEmptyZero: true });
    if (!paidCheck.ok) {
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(paidCheck.error)}</div>`, 400));
      }
      return finish(sendJson({ ok: false, error: paidCheck.error }, 400));
    }
    const paid = paidCheck.value;
    if (paid > amt) {
      const overErr = 'Paid amount cannot exceed invoice total.';
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(overErr)}</div>`, 400));
      }
      return finish(sendJson({ ok: false, error: overErr }, 400));
    }
    const bal = store.roundCurrency(Math.max(0, amt - paid));
    const status = bal <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
    const rawMode = sec.clampString(body.mode || '', 60);
    const mode = paid > 0 ? (rawMode && !/pending|unpaid/i.test(rawMode) ? rawMode : 'UPI / GPay') : 'Pending';
    if (reqProcIds.length) {
      const alreadyBilled = await mut.getBilledProcIdsForPatient(d1, tenantId, patient.id);
      const dupes = reqProcIds.filter((id) => alreadyBilled.has(id));
      if (dupes.length) {
        const dupErr = 'Selected procedure(s) have already been invoiced.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(dupErr)}</div>`, 409));
        }
        return finish(sendJson({ ok: false, error: dupErr, duplicateProcIds: dupes }, 409));
      }
    }
    const baseNotes = sec.clampString(body.notes || '', 300);
    const taggedNotes = reqProcIds.length
      ? `${baseNotes}${baseNotes ? ' ' : ''}[procs:${reqProcIds.join(',')}]`
      : baseNotes;
    const title = sec.clampString(body.title || 'Dental Procedure', 200);
    const invSeq = await db.nextSeq(d1, tenantId, 'invoice_no', 1000);
    const billNo = `INV-${invSeq}`;
    const bill = {
      id: db.newId(),
      billNo,
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
      title,
      description: title,
      amount: amt,
      paid,
      balance: bal,
      mode,
      notes: taggedNotes,
      invoiceType: 'op',
      status
    };
    await mut.saveBill(d1, tenantId, patient.id, bill, false, env);
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const hxTarget = String(request.headers.get('hx-target') || '').replace(/^#/, '');
      if (hxTarget === 'section4' || String(body.returnLedger || '') === '1') {
        const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
        });
        return finish(attachKpiHeader(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillingHtml(pid, { createdBillId: bill.id })), kpis));
      }
      const curCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;
      const msgHtml = `<div class="ui-alert ui-alert-success mt-2" role="status">Invoice <strong>${esc(billNo)}</strong> created — Total: <strong>${esc(store.formatMoney(amt, curCode))}</strong> · Paid: <strong>${esc(store.formatMoney(paid, curCode))}</strong> · Due: <strong>${esc(store.formatMoney(bal, curCode))}</strong> (${esc(status)}). <a href="/patient/detail?patientid=${encodeURIComponent(patient.id)}" class="ml-2">Open Patient Billing &rarr;</a></div>`;
      return finish(attachKpiHeader(sendPartialHtml(msgHtml), kpis));
    }
    return finish(attachKpiHeader(sendJson({ ok: true, bill, billingSource: reqProcIds.length ? 'procedures' : 'manual', kpis }), kpis));
  }

  if (pathname === '/patient/getpendingamount') {
    const cleaned = db.cleanRawPid(query.patientID || query.patientid);
    if (!cleaned) return finish(sendJson(0));
    const row = await d1.prepare(
      `SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} AND lower(status) != 'voided'`
    ).bind(tenantId, tenantId, cleaned, cleaned).first();
    return finish(sendJson(store.roundCurrency(row ? row.pending : 0)));
  }
  if (pathname === '/patient/payment') {
    const body = await parseBody(request);
    const amt = store.roundCurrency(sec.safeNumber(body.amount, { min: 0, max: 100000000, fallback: 0 }));
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    if (amt > 0) await mut.payPatientBills(d1, tenantId, getRawPatientId({}, body), amt, mode, env);
    return finish(sendJson(true));
  }
  if (pathname === '/patient/addpayment' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const payCheck = parseStrictMoney(body.amount, 'Payment amount', { allowZero: false });
    if (!payCheck.ok) return finish(sendJson({ ok: false, error: payCheck.error }, 400));
    const amount = payCheck.value;
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    const notes = sec.clampString(body.notes || '', 300);
    const res = await mut.addBillPayment(d1, tenantId, billId, { amount, mode, notes, date: body.date || '' }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment recorded.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editpayment' && method === 'POST') {
    const body = await parseBody(request);
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    let amount = undefined;
    if (body.amount !== undefined) {
      const payCheck = parseStrictMoney(body.amount, 'Payment amount', { allowZero: false });
      if (!payCheck.ok) return finish(sendJson({ ok: false, error: payCheck.error }, 400));
      amount = payCheck.value;
    }
    const mode = body.mode !== undefined ? sec.clampString(body.mode, 60) : undefined;
    const notes = body.notes !== undefined ? sec.clampString(body.notes, 300) : undefined;
    const date = body.date !== undefined ? sec.clampString(body.date, 30) : undefined;
    const res = await mut.editBillPayment(d1, tenantId, paymentId, { amount, mode, notes, date }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editbill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const title = body.title !== undefined ? sec.clampString(body.title, 200) : undefined;
    let amount = undefined;
    if (body.amount !== undefined) {
      const amtCheck = parseStrictMoney(body.amount, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      amount = amtCheck.value;
    }
    const notes = body.notes !== undefined ? sec.clampString(body.notes, 300) : undefined;
    const res = await mut.editBill(d1, tenantId, billId, { title, amount, notes });
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/voidbill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const reason = sec.clampString(body.reason || body.voidReason || 'Voided by clinic', 240);
    const res = await mut.voidBill(d1, tenantId, billId, reason);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice voided.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletepayment' && (method === 'POST' || method === 'DELETE')) {
    const body = await parseBody(request).catch(() => ({}));
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    const res = await mut.deleteBillPayment(d1, tenantId, paymentId);
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment deleted.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletebill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const res = await mut.deleteBill(d1, tenantId, billId);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice deleted.', ...res, kpis }), kpis));
  }

  if (pathname === '/patient/getestimate') {
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_estimates'] });
    const items = patient ? (state.patientEstimates[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Estimate', 'Total', 'Status'],
      items.map((e) => [esc(e.createdAt || '—'), `<strong>${esc(e.name)}</strong>`, esc(store.formatMoney(e.total, doctorMeta.currencyCode)), apptStatusChip(e.active === false ? 'Cancelled' : 'Confirmed')]),
      'No estimates recorded',
      'Create a treatment cost estimate from Dental Consultation or Patient Chart.'
    )));
  }
  if (pathname === '/patient/saveestimate') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const est = {
      id: db.newId(),
      patientId: patient.id,
      name: sec.clampString(body.name || body.Name || 'Treatment Estimate', 160),
      total: store.roundCurrency(sec.safeNumber(body.total || body.amount, { min: 0, max: 100000000, fallback: 0 })),
      active: true,
      items: Array.isArray(body.items) ? body.items.slice(0, 50) : [],
      createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))
    };
    const items = await mut.saveEstimate(d1, tenantId, est, true);
    return finish(sendJson({ ok: true, message: 'Estimate saved.', estimate: est, items }));
  }
  if (pathname === '/patient/activateestimate') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    const active = store.parseBool(body.active, true);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    const found = await mut.activateEstimate(d1, tenantId, eid, active, patient, env);
    return finish(sendJson({ ok: true, estimateId: eid, active, estimate: found }));
  }
  if (pathname === '/patient/estimate/convert' && method === 'POST') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateId || body.estimateID || body.id || '', 80);
    if (!eid) return finish(sendJson({ ok: false, error: 'Estimate ID is required.' }, 400));
    const res = await mut.convertEstimateToBill(d1, tenantId, eid, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Estimate not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Estimate converted to invoice.', ...res, kpis }), kpis));
  }
  if (pathname === '/dental/deleteestimate') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    await mut.deleteEstimate(d1, tenantId, eid);
    return finish(sendJson({ ok: true, deletedId: eid }));
  }

  if (pathname === '/patient/getaddbill' || pathname === '/patient/getaddindoorbill' || pathname === '/dermatology/getaddbill') {
    const invType = pathname.includes('indoor') ? 'indoor' : 'op';
    if (method === 'POST') {
      const body = await parseBody(request);
      const params = body;
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const amtCheck = parseStrictMoney(params.total ?? params.amount, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      const paidCheck = parseStrictMoney(params.paid, 'Initial paid amount', { allowZero: true, allowEmptyZero: true });
      if (!paidCheck.ok) return finish(sendJson({ ok: false, error: paidCheck.error }, 400));
      const amount = amtCheck.value;
      const paid = paidCheck.value;
      if (paid > amount) return finish(sendJson({ ok: false, error: 'Paid amount cannot exceed invoice total.' }, 400));
      const rawDesc = params.description !== undefined ? params.description : params.title;
      if (rawDesc !== undefined && !String(rawDesc).trim()) {
        return finish(sendJson({ ok: false, error: 'Invoice description is required.' }, 400));
      }
      const title = sec.clampString(String(rawDesc || '').trim() || (invType === 'indoor' ? 'Indoor Care' : 'Dental Procedure'), 200);
      const rawMode = sec.clampString(params.mode || '', 60);
      const mode = paid > 0 ? (rawMode && !/pending|unpaid/i.test(rawMode) ? rawMode : 'UPI / GPay') : 'Pending';
      const rawProcIds = params.sourceProcIds ?? params.procIds ?? [];
      const reqProcIds = (Array.isArray(rawProcIds) ? rawProcIds : String(rawProcIds || '').split(','))
        .map((s) => sec.clampString(String(s || '').trim(), 80))
        .filter(Boolean)
        .slice(0, 50);
      let serverAmount = amount;
      if (reqProcIds.length) {
        const ph = reqProcIds.map(() => '?').join(', ');
        const procRows = (await d1.prepare(
          `SELECT id, total FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
        ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
        if (procRows.length !== new Set(reqProcIds).size) {
          return finish(sendJson({ ok: false, error: 'One or more selected procedures could not be found for this patient.' }, 400));
        }
        const serverSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
        const discCheck = parseStrictMoney(params.discount, 'Discount', { allowZero: true, allowEmptyZero: true });
        if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
        serverAmount = store.roundCurrency(Math.max(0, serverSubtotal - Math.min(serverSubtotal, discCheck.value)));
        if (serverAmount <= 0) return finish(sendJson({ ok: false, error: 'Invoice total must be greater than zero.' }, 400));
        if (paid > serverAmount) return finish(sendJson({ ok: false, error: 'Paid amount cannot exceed invoice total.' }, 400));
      }
      const serverBalance = store.roundCurrency(Math.max(0, serverAmount - paid));
      if (reqProcIds.length) {
        const alreadyBilled = await mut.getBilledProcIdsForPatient(d1, tenantId, patient.id);
        const dupes = reqProcIds.filter((id) => alreadyBilled.has(id));
        if (dupes.length) {
          return finish(sendJson({ ok: false, error: 'Selected procedure(s) have already been invoiced.', duplicateProcIds: dupes }, 409));
        }
      }
      const baseNotes = sec.clampString(params.notes || '', 300);
      const taggedNotes = reqProcIds.length
        ? `${baseNotes}${baseNotes ? ' ' : ''}[procs:${reqProcIds.join(',')}]`
        : baseNotes;
      const invSeq = await db.nextSeq(d1, tenantId, 'invoice_no', 1000);
      const bill = {
        id: db.newId(),
        billNo: `INV-${invSeq}`,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        title,
        description: title,
        amount: serverAmount,
        paid,
        balance: serverBalance,
        mode,
        notes: taggedNotes,
        invoiceType: invType,
        status: serverBalance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending')
      };
      const bills = await mut.saveBill(d1, tenantId, patient.id, bill, true, env);
      const pending = store.roundCurrency(bills.reduce((sum, b) => sum + (String(b.status || '').toLowerCase() === 'voided' ? 0 : Math.max(0, Number(b.balance || 0))), 0));
      const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
      return finish(attachKpiHeader(sendJson({ ok: true, message: 'Bill saved.', bill, billingSource: reqProcIds.length ? 'procedures' : 'manual', pending, bills, kpis }), kpis));
    }
    const rawBillPid = getRawPatientId(query, {});
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, rawBillPid, {
      doctorMeta,
      tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
    });
    if (rawBillPid && !patient) {
      return finish(isJsonRequest(request, query)
        ? sendJson({ ok: false, error: 'Patient not found' }, 404)
        : sendPartialHtml('<div class="alert alert-warning mb-0">Patient not found.</div>', 404));
    }
    const bills = patient ? (state.patientBills[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', pending: patient ? store.getPatientPendingAmount(state, patient.id) : 0, bills }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillPanelHtml(patient ? patient.id : '', invType)));
  }

  if (pathname === '/home/updatebill') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billID || body.billId || body.id || '', 80);
    const res = await mut.updateBillRecord(d1, tenantId, billId, getRawPatientId({}, body), body, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Bill not found' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(sendJson({ ok: true, message: 'Bill updated.', patientId: res.patientId, bill: res.bill, pending: res.pending, kpis }));
  }

  if (pathname === '/patient/getpaymentrequests') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const reqRec = {
        id: db.newId(),
        patientId: patient.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        amount: sec.safeNumber(body.amount, { min: 0, max: 100000000, fallback: 0 }),
        status: sec.clampString(body.status || 'Requested', 40),
        notes: sec.clampString(body.notes || '', 300)
      };
      const items = await mut.savePaymentRequest(d1, tenantId, reqRec, true);
      return finish(sendJson({ ok: true, request: reqRec, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['payment_requests'] });
    const items = patient ? (state.paymentRequests || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Amount', 'Status', 'Notes'],
      items.map((r) => [esc(r.date), esc(store.formatMoney(r.amount, doctorMeta.currencyCode)), apptStatusChip(r.status), esc(r.notes || '—')]),
      'No payment requests',
      'Payment links or reminders will appear here when created.'
    )));
  }

  return null;
}

module.exports = { handleBillingRoutes };
