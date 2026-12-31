const store = require('../../lib/store');
const { apptStatusChip, renderClinicalTableHtml } = require('../../lib/views');
const sec = require('../security');
const db = require('../db');
const mut = require('../mutations');
const { logAuditEvent } = require('../data/audit');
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
  attachKpiHeader,
  getActorMeta,
  hasPermission,
  canVoidOrDeleteBill,
  canAccessFinanceReports
} = require('./shared');

function addDaysToDDMMYYYY(ddmmyyyy, days) {
  const d = store.parseDDMMYYYY(ddmmyyyy);
  if (!d || Number.isNaN(d.getTime())) return '';
  const dt = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate() + Math.max(0, Number(days || 0))));
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
}

function parseBillingSettingsBody(body = {}) {
  const taxEnabledRaw = body.taxEnabled;
  const taxEnabled = taxEnabledRaw === true || taxEnabledRaw === 1 || String(taxEnabledRaw || '').toLowerCase() === 'true' || String(taxEnabledRaw || '') === '1' || String(taxEnabledRaw || '').toLowerCase() === 'on';
  const taxType = String(body.taxType || 'cgst_sgst').toLowerCase() === 'igst' ? 'igst' : 'cgst_sgst';
  const rawRate = Number(body.taxRate);
  if (body.taxRate !== undefined && String(body.taxRate).trim() !== '' && (!Number.isFinite(rawRate) || rawRate < 0 || rawRate > 28)) {
    return { error: 'GST rate must be between 0% and 28%.' };
  }
  const rawDue = Number(body.defaultDueDays);
  if (body.defaultDueDays !== undefined && String(body.defaultDueDays).trim() !== '' && (!Number.isFinite(rawDue) || rawDue < 0 || rawDue > 365)) {
    return { error: 'Default due days must be between 0 and 365.' };
  }
  return {
    settings: {
      taxEnabled,
      taxType,
      taxRate: body.taxRate !== undefined && String(body.taxRate).trim() !== '' ? store.roundCurrency(rawRate) : 0,
      gstin: sec.clampString(body.gstin || '', 30).toUpperCase(),
      upiId: sec.clampString(body.upiId || '', 100),
      bankDetails: sec.clampString(body.bankDetails || '', 300),
      invoiceTerms: sec.clampString(body.invoiceTerms || '', 400),
      defaultDueDays: body.defaultDueDays !== undefined && String(body.defaultDueDays).trim() !== '' ? Math.floor(rawDue) : 0,
      invoicePrefix: sec.clampString(body.invoicePrefix || 'INV', 12).replace(/[^A-Za-z0-9-]/g, '').toUpperCase() || 'INV',
      useFyNumbering: body.useFyNumbering === undefined ? true : (body.useFyNumbering === true || body.useFyNumbering === 1 || String(body.useFyNumbering || '').toLowerCase() === 'true' || String(body.useFyNumbering || '') === '1' || String(body.useFyNumbering || '').toLowerCase() === 'on'),
      defaultHsnSac: sec.clampString(body.defaultHsnSac || '999312', 12).replace(/[^0-9A-Za-z]/g, '') || '999312'
    }
  };
}

function resolveBillPricingFromBody(body, baseSubtotal, billingSettings, clinicState = '') {
  const discCheck = parseStrictMoney(body.discount ?? body.discountAmount, 'Discount', { allowZero: true, allowEmptyZero: true });
  if (!discCheck.ok) return { error: discCheck.error };
  const discountAmount = Math.min(baseSubtotal, discCheck.value);
  const rawApply = body.applyTax;
  const explicitlyOff = rawApply === false || rawApply === 0 || String(rawApply || '').toLowerCase() === 'false' || String(rawApply || '') === '0';
  const explicitlyOn = rawApply === true || rawApply === 1 || String(rawApply || '').toLowerCase() === 'true' || String(rawApply || '') === '1' || String(rawApply || '').toLowerCase() === 'on';
  const reqRateRaw = body.taxRate;
  const hasReqRate = reqRateRaw !== undefined && reqRateRaw !== null && String(reqRateRaw).trim() !== '';
  let taxRate = 0;
  if (!explicitlyOff) {
    if (hasReqRate) {
      const parsed = Number(reqRateRaw);
      if (!Number.isFinite(parsed) || parsed < 0 || parsed > 28) return { error: 'GST rate must be between 0% and 28%.' };
      taxRate = store.roundCurrency(parsed);
    } else if (explicitlyOn || (billingSettings && billingSettings.taxEnabled)) {
      taxRate = store.roundCurrency(Number((billingSettings && billingSettings.taxRate) || 0));
    }
  }
  const useTax = !explicitlyOff && (explicitlyOn || hasReqRate || Boolean(billingSettings && billingSettings.taxEnabled)) && taxRate > 0;
  const taxType = String(body.taxType || (billingSettings && billingSettings.taxType) || 'cgst_sgst').toLowerCase() === 'igst' ? 'igst' : 'cgst_sgst';
  const taxRes = mut.computeInvoiceTax({
    subtotal: baseSubtotal,
    discountAmount,
    taxEnabled: useTax,
    taxType,
    taxRate,
    placeOfSupply: sec.clampString(body.placeOfSupply || '', 80),
    clinicState: String(clinicState || '')
  });
  return {
    subtotal: taxRes.subtotal,
    discountAmount: taxRes.discountAmount,
    taxRate: taxRes.taxRate,
    taxComponents: {
      type: taxRes.taxType,
      taxableAmount: taxRes.taxableAmount,
      totalTax: taxRes.totalTax,
      components: taxRes.components
    },
    total: taxRes.total
  };
}

function resolveBillDueDate(body, billingSettings, env) {
  const rawDue = sec.clampString(body.dueDate || body.due_date || '', 30);
  if (rawDue) return store.normalizeDateDDMMYYYY(rawDue, env);
  const defaultDays = Number((billingSettings && billingSettings.defaultDueDays) || 0);
  if (defaultDays > 0) return addDaysToDDMMYYYY(store.getClinicTodayDDMMYYYY(env), defaultDays);
  return '';
}

async function handleBillingRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, pathname, query, method, finish }) {
  const actor = getActorMeta(doctorAccount, doctorMeta);
  if (pathname === '/api/billing/settings' || pathname === '/settings/billing/save') {
    if (pathname === '/api/billing/settings' && method === 'GET') {
      const settings = await mut.getBillingSettings(d1, tenantId);
      return finish(sendJson({ ok: true, settings }));
    }
    if (method !== 'POST') return finish(methodNotAllowed(pathname === '/api/billing/settings' ? 'GET, POST' : 'POST'));
    if (!hasPermission(actor, 'billing_settings')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to change billing settings.' }, 403));
    }
    const body = await parseBody(request);
    const parsed = parseBillingSettingsBody(body);
    if (parsed.error) {
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(parsed.error)}</div>`, 400));
      }
      return finish(sendJson({ ok: false, error: parsed.error }, 400));
    }
    const settings = await mut.saveBillingSettings(d1, tenantId, parsed.settings);
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BILLING_SETTINGS_UPDATE',
      entityType: 'billing_settings',
      entityId: tenantId,
      entityLabel: doctorMeta.clinicName || 'Billing Settings',
      diff: {
        taxEnabled: settings.taxEnabled,
        taxType: settings.taxType,
        taxRate: settings.taxRate,
        defaultDueDays: settings.defaultDueDays,
        invoicePrefix: settings.invoicePrefix,
        useFyNumbering: settings.useFyNumbering,
        defaultHsnSac: settings.defaultHsnSac,
        hasGstin: Boolean(settings.gstin),
        hasUpiId: Boolean(settings.upiId),
        hasBankDetails: Boolean(settings.bankDetails)
      }
    });
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      return finish(sendPartialHtml('<div class="ui-alert ui-alert-success mt-2" role="status">Invoice &amp; tax settings saved.</div>'));
    }
    return finish(sendJson({ ok: true, message: 'Billing settings saved.', settings }));
  }

  if (pathname === '/patient/savebill') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to create invoices or collect payments.' }, 403));
    }
    const body = await parseBody(request);
    const sendSaveBillErr = (errMsg, status = 400, extra = null) => {
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        const resp = sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(errMsg)}</div>`, status);
        resp.headers.set('HX-Retarget', '#consultBillResult');
        resp.headers.set('HX-Reswap', 'innerHTML');
        return finish(resp);
      }
      return finish(sendJson({ ok: false, error: errMsg, ...(extra || {}) }, status));
    };
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return sendSaveBillErr('Patient not found', 400);
    const rawProcIds = body.sourceProcIds ?? body.procIds ?? [];
    const reqProcIds = (Array.isArray(rawProcIds) ? rawProcIds : String(rawProcIds || '').split(','))
      .map((s) => sec.clampString(String(s || '').trim(), 80))
      .filter(Boolean)
      .slice(0, 50);
    const billingSettings = await mut.getBillingSettings(d1, tenantId);
    let baseSubtotal;
    let lineItems = [];
    if (reqProcIds.length) {
      const ph = reqProcIds.map(() => '?').join(', ');
      const procRows = (await d1.prepare(
        `SELECT id, name, teeth, cost, discount, total, billing_unit, hsn_sac, gst_rate FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
      ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
      if (procRows.length !== new Set(reqProcIds).size) {
        return sendSaveBillErr('One or more selected procedures could not be found for this patient.', 400);
      }
      lineItems = procRows;
      baseSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
    } else {
      const amtCheck = parseStrictMoney(body.subtotal ?? body.amount ?? body.total, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) {
        return sendSaveBillErr(amtCheck.error, 400);
      }
      baseSubtotal = amtCheck.value;
    }
    const pricing = resolveBillPricingFromBody(body, baseSubtotal, billingSettings, doctorMeta.state || '');
    if (pricing.error) return sendSaveBillErr(pricing.error, 400);
    const normLineItems = mut.normalizeBillLineItems(
      Array.isArray(body.lineItems) && body.lineItems.length ? body.lineItems : lineItems,
      {
        taxType: pricing.taxComponents.type === 'igst' ? 'igst' : 'cgst_sgst',
        defaultHsnSac: billingSettings.defaultHsnSac || '999312',
        defaultGstRate: pricing.taxRate,
        taxEnabled: pricing.taxRate > 0,
        placeOfSupply: sec.clampString(body.placeOfSupply || '', 80),
        clinicState: doctorMeta.state || ''
      }
    );
    const amt = pricing.total;
    if (amt <= 0) {
      return sendSaveBillErr('Invoice total must be greater than zero.', 400);
    }
    const paidCheck = parseStrictMoney(body.paid, 'Paid amount', { allowZero: true, allowEmptyZero: true });
    if (!paidCheck.ok) {
      return sendSaveBillErr(paidCheck.error, 400);
    }
    const paid = paidCheck.value;
    if (paid > amt) {
      return sendSaveBillErr('Paid amount cannot exceed invoice total.', 400);
    }
    const bal = store.roundCurrency(Math.max(0, amt - paid));
    const status = bal <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
    const rawMode = sec.clampString(body.mode || '', 60);
    const mode = paid > 0 ? (rawMode && !/pending|unpaid/i.test(rawMode) ? rawMode : 'UPI / GPay') : 'Pending';
    if (reqProcIds.length) {
      const alreadyBilled = await mut.getBilledProcIdsForPatient(d1, tenantId, patient.id);
      const dupes = reqProcIds.filter((id) => alreadyBilled.has(id));
      if (dupes.length) {
        return sendSaveBillErr('Selected procedure(s) have already been invoiced.', 409, { duplicateProcIds: dupes });
      }
    }
    const baseNotes = sec.clampString(body.notes || '', 300);
    const taggedNotes = reqProcIds.length
      ? `${baseNotes}${baseNotes ? ' ' : ''}[procs:${reqProcIds.join(',')}]`
      : baseNotes;
    const title = sec.clampString(body.title || 'Dental Procedure', 200);
    const todayDDMMYYYY = store.getClinicTodayDDMMYYYY(env);
    const { billNo, fyLabel } = await mut.allocateNextBillNo(d1, tenantId, billingSettings, todayDDMMYYYY);
    const dueDate = resolveBillDueDate(body, billingSettings, env);
    const terms = sec.clampString(body.terms !== undefined ? body.terms : (billingSettings.invoiceTerms || ''), 400);
    const bill = {
      id: db.newId(),
      billNo,
      fyLabel,
      date: store.formatDisplayDate(todayDDMMYYYY),
      title,
      description: title,
      amount: amt,
      paid,
      balance: bal,
      mode,
      notes: taggedNotes,
      invoiceType: 'op',
      status,
      subtotal: pricing.subtotal,
      discountAmount: pricing.discountAmount,
      taxRate: pricing.taxRate,
      taxComponents: pricing.taxComponents,
      lineItems: normLineItems,
      dueDate,
      terms
    };
    await mut.saveBill(d1, tenantId, patient.id, bill, false, env);
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BILL_CREATE',
      entityType: 'patient_bill',
      entityId: bill.id,
      entityLabel: `Invoice ${bill.billNo}`,
      diff: { patientId: patient.id, amount: amt, paid, balance: bal, mode, fyLabel, procCount: reqProcIds.length }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const hxTarget = String(request.headers.get('hx-target') || '').replace(/^#/, '');
      if (hxTarget === 'section4' || String(body.returnLedger || '') === '1') {
        const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
        });
        state.patientBills = { [pid]: await mut.getBillsWithPaymentsForPatient(d1, tenantId, pid) };
        state.patientEstimates = { [pid]: await mut.getEstimatesForPatient(d1, tenantId, pid) };
        state.billingSettings = billingSettings;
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
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to collect payments.' }, 403));
    }
    const body = await parseBody(request);
    const amt = store.roundCurrency(sec.safeNumber(body.amount, { min: 0, max: 100000000, fallback: 0 }));
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    if (amt > 0) await mut.payPatientBills(d1, tenantId, getRawPatientId({}, body), amt, mode, env);
    return finish(sendJson(true));
  }
  if (pathname === '/patient/addpayment' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to record payments.' }, 403));
    }
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    if (Array.isArray(body.legs) && body.legs.length >= 2) {
      const legs = [];
      for (const l of body.legs.slice(0, 6)) {
        const pc = parseStrictMoney(l && l.amount, 'Split payment amount', { allowZero: false });
        if (!pc.ok) return finish(sendJson({ ok: false, error: pc.error }, 400));
        legs.push({ amount: pc.value, mode: sec.clampString((l && l.mode) || 'UPI / GPay', 60) });
      }
      const notes = sec.clampString(body.notes || '', 300);
      const res = await mut.addSplitBillPayments(d1, tenantId, billId, legs, { date: body.date || '', notes }, env);
      if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
      if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'PAYMENT_CREATE',
        entityType: 'bill_payment',
        entityId: res.paymentId || '',
        entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : `Patient #${res.patientId || ''}`,
        diff: {
          patientId: res.patientId || '',
          billId: (res.bill && res.bill.id) || billId,
          split: legs.map((l) => `${l.mode}:${l.amount}`).join('+'),
          totalAmount: res.totalPaidNow,
          billStatus: (res.bill && res.bill.status) || '',
          billBalance: res.bill ? res.bill.balance : undefined
        }
      });
      const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
      return finish(attachKpiHeader(sendJson({ ok: true, message: 'Split payment recorded.', ...res, kpis }), kpis));
    }
    const payCheck = parseStrictMoney(body.amount, 'Payment amount', { allowZero: false });
    if (!payCheck.ok) return finish(sendJson({ ok: false, error: payCheck.error }, 400));
    const amount = payCheck.value;
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    const notes = sec.clampString(body.notes || '', 300);
    const res = await mut.addBillPayment(d1, tenantId, billId, { amount, mode, notes, date: body.date || '' }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'PAYMENT_CREATE',
      entityType: 'bill_payment',
      entityId: res.paymentId || '',
      entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : `Patient #${res.patientId || ''}`,
      diff: {
        patientId: res.patientId || '',
        billId: (res.bill && res.bill.id) || billId,
        amount,
        mode,
        ...(notes ? { notes } : {}),
        billStatus: (res.bill && res.bill.status) || '',
        billBalance: res.bill ? res.bill.balance : undefined
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment recorded.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editpayment' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may edit payments.' }, 403));
    }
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
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'PAYMENT_EDIT',
      entityType: 'bill_payment',
      entityId: paymentId,
      entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : `Patient #${res.patientId || ''}`,
      diff: {
        patientId: res.patientId || '',
        billId: (res.bill && res.bill.id) || '',
        ...(amount !== undefined ? { amount } : {}),
        ...(mode !== undefined ? { mode } : {}),
        ...(notes !== undefined ? { notes } : {})
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/refundpayment' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may issue refunds.' }, 403));
    }
    const body = await parseBody(request);
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    if (!paymentId) return finish(sendJson({ ok: false, error: 'Payment ID is required.' }, 400));
    const refCheck = parseStrictMoney(body.amount ?? body.refundAmount, 'Refund amount', { allowZero: false });
    if (!refCheck.ok) return finish(sendJson({ ok: false, error: refCheck.error }, 400));
    const reason = sec.clampString(body.reason ?? body.refundReason ?? '', 240);
    const res = await mut.refundBillPayment(d1, tenantId, paymentId, { amount: refCheck.value, reason });
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'PAYMENT_REFUND',
      entityType: 'bill_payment',
      entityId: res.paymentId || paymentId,
      entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : `Patient #${res.patientId || ''}`,
      diff: {
        patientId: res.patientId || '',
        billId: (res.bill && res.bill.id) || '',
        refundAmount: res.refundAmount,
        totalRefunded: res.totalRefunded,
        reason
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Refund recorded.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/creditnote' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may issue credit notes.' }, 403));
    }
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    if (!billId) return finish(sendJson({ ok: false, error: 'Invoice ID is required.' }, 400));
    const cnCheck = parseStrictMoney(body.amount ?? body.creditNoteAmount, 'Credit note amount', { allowZero: false });
    if (!cnCheck.ok) return finish(sendJson({ ok: false, error: cnCheck.error }, 400));
    const reason = sec.clampString(body.reason || body.creditNoteReason || '', 240);
    const res = await mut.issueCreditNote(d1, tenantId, billId, { amount: cnCheck.value, reason }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'CREDIT_NOTE_CREATE',
      entityType: 'patient_bill',
      entityId: (res.bill && res.bill.id) || billId,
      entityLabel: `${res.creditNoteNo} (${(res.bill && res.bill.billNo) || billId})`,
      diff: { patientId: res.patientId || '', creditNoteNo: res.creditNoteNo, amount: res.creditNoteAmount, reason }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: `Credit note ${res.creditNoteNo} issued.`, ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editbill' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may edit invoices.' }, 403));
    }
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
    const dueDate = (body.dueDate !== undefined || body.due_date !== undefined)
      ? (sec.clampString(body.dueDate ?? body.due_date ?? '', 30) ? store.normalizeDateDDMMYYYY(body.dueDate ?? body.due_date, env) : '')
      : undefined;
    const terms = body.terms !== undefined ? sec.clampString(body.terms, 400) : undefined;
    const res = await mut.editBill(d1, tenantId, billId, { title, amount, notes, dueDate, terms });
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BILL_EDIT',
      entityType: 'patient_bill',
      entityId: (res.bill && res.bill.id) || billId,
      entityLabel: (res.bill && (res.bill.billNo || res.bill.title)) || billId,
      diff: {
        patientId: res.patientId || '',
        ...(title !== undefined ? { title } : {}),
        ...(amount !== undefined ? { amount } : {}),
        ...(dueDate !== undefined ? { dueDate } : {}),
        status: (res.bill && res.bill.status) || '',
        balance: res.bill ? res.bill.balance : undefined
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/voidbill' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may void invoices.' }, 403));
    }
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const reason = sec.clampString(body.reason || body.voidReason || 'Voided by clinic', 240);
    const res = await mut.voidBill(d1, tenantId, billId, reason);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BILL_VOID',
      entityType: 'patient_bill',
      entityId: (res.bill && res.bill.id) || billId,
      entityLabel: (res.bill && (res.bill.billNo || res.bill.title)) || billId,
      diff: {
        patientId: res.patientId || '',
        amount: res.bill ? res.bill.amount : undefined,
        paid: res.bill ? res.bill.paid : undefined,
        reason
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice voided.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletepayment' && (method === 'POST' || method === 'DELETE')) {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may delete payments.' }, 403));
    }
    const body = await parseBody(request).catch(() => ({}));
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    const res = await mut.deleteBillPayment(d1, tenantId, paymentId);
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'PAYMENT_DELETE',
      entityType: 'bill_payment',
      entityId: res.deletedPaymentId || paymentId,
      entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : `Patient #${res.patientId || ''}`,
      diff: {
        patientId: res.patientId || '',
        billId: (res.bill && res.bill.id) || '',
        billStatus: (res.bill && res.bill.status) || '',
        billBalance: res.bill ? res.bill.balance : undefined
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment deleted.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletebill' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may delete invoices.' }, 403));
    }
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const res = await mut.deleteBill(d1, tenantId, billId);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BILL_DELETE',
      entityType: 'patient_bill',
      entityId: res.deletedBillId || billId,
      entityLabel: `Patient #${res.patientId || ''}`,
      diff: {
        patientId: res.patientId || '',
        pendingAfter: res.pending
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice deleted.', ...res, kpis }), kpis));
  }

  if (pathname === '/patient/getestimate') {
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_estimates'] });
    const items = patient ? await mut.getEstimatesForPatient(d1, tenantId, patient.id) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Estimate', 'Total', 'Status'],
      items.map((e) => [esc(e.createdAt || '—'), `<strong>${esc(e.name)}</strong>`, esc(store.formatMoney(e.total, doctorMeta.currencyCode)), apptStatusChip(e.active === false ? 'Converted' : (e.status || 'Proposed'))]),
      'No estimates recorded',
      'Create a treatment plan or estimate from Dental Consultation or Patient Chart.'
    )));
  }
  if (pathname === '/patient/saveestimate') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to save treatment plans or estimates.' }, 403));
    }
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const normItems = mut.normalizeEstimateItems(body.items);
    const itemsSum = store.roundCurrency(normItems.reduce((s, it) => s + Math.max(0, Number(it.cost || 0)), 0));
    const rawTotal = sec.safeNumber(body.total || body.amount, { min: 0, max: 100000000, fallback: 0 });
    const total = store.roundCurrency(rawTotal > 0 ? rawTotal : itemsSum);
    const est = {
      id: db.newId(),
      patientId: patient.id,
      name: sec.clampString(body.name || body.Name || 'Treatment Plan', 160),
      total,
      active: true,
      items: normItems,
      status: 'Proposed',
      acceptedAt: '',
      optionGroup: sec.clampString(body.optionGroup || body.option_group || '', 80),
      optionLabel: sec.clampString(body.optionLabel || body.option_label || '', 60),
      isRecommended: body.isRecommended === true || String(body.isRecommended || '') === '1' || String(body.isRecommended || '').toLowerCase() === 'true',
      warrantyText: sec.clampString(body.warrantyText || body.warranty_text || '', 120),
      timelineText: sec.clampString(body.timelineText || body.timeline_text || '', 120),
      createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))
    };
    const items = await mut.saveEstimate(d1, tenantId, est, true);
    return finish(sendJson({ ok: true, message: 'Treatment plan saved.', estimate: est, items }));
  }
  if (pathname === '/patient/updateestimate' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to update treatment plans or estimates.' }, 403));
    }
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateId || body.estimateID || body.id || '', 80);
    if (!eid) return finish(sendJson({ ok: false, error: 'Estimate ID is required.' }, 400));
    const patch = {};
    if (body.name !== undefined) patch.name = sec.clampString(body.name, 160);
    if (body.total !== undefined && String(body.total).trim() !== '') patch.total = body.total;
    if (body.status !== undefined) patch.status = sec.clampString(body.status, 30);
    if (body.items !== undefined) patch.items = Array.isArray(body.items) ? body.items : [];
    if (body.active !== undefined) patch.active = store.parseBool(body.active, true);
    if (body.optionGroup !== undefined || body.option_group !== undefined) patch.optionGroup = sec.clampString(body.optionGroup ?? body.option_group ?? '', 80);
    if (body.optionLabel !== undefined || body.option_label !== undefined) patch.optionLabel = sec.clampString(body.optionLabel ?? body.option_label ?? '', 60);
    if (body.isRecommended !== undefined) patch.isRecommended = store.parseBool(body.isRecommended, false);
    if (body.warrantyText !== undefined || body.warranty_text !== undefined) patch.warrantyText = sec.clampString(body.warrantyText ?? body.warranty_text ?? '', 120);
    if (body.timelineText !== undefined || body.timeline_text !== undefined) patch.timelineText = sec.clampString(body.timelineText ?? body.timeline_text ?? '', 120);
    const res = await mut.updateEstimate(d1, tenantId, eid, patch);
    if (!res) return finish(sendJson({ ok: false, error: 'Treatment plan not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    return finish(sendJson({ ok: true, message: 'Treatment plan updated.', ...res }));
  }
  if (pathname === '/patient/estimate/approve-to-procedures' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect') || !hasPermission(actor, 'clinical_edit')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to approve treatment plans into active procedures.' }, 403));
    }
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateId || body.estimateID || body.id || '', 80);
    if (!eid) return finish(sendJson({ ok: false, error: 'Estimate ID is required.' }, 400));
    const res = await mut.approveEstimateToProcedures(d1, tenantId, eid, {
      doctorId: sec.clampString(body.doctorId || doctorMeta.userId || actor.id || '', 80)
    });
    if (!res) return finish(sendJson({ ok: false, error: 'Treatment plan not found.' }, 404));
    return finish(sendJson({ ok: true, message: 'Plan approved and added to active procedures.', ...res }));
  }
  if (pathname === '/patient/activateestimate') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to update treatment plans or estimates.' }, 403));
    }
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    const active = store.parseBool(body.active, true);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    const found = await mut.activateEstimate(d1, tenantId, eid, active, patient, env);
    return finish(sendJson({ ok: true, estimateId: eid, active, estimate: found }));
  }
  if (pathname === '/patient/estimate/convert' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to convert estimates to invoices.' }, 403));
    }
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateId || body.estimateID || body.id || '', 80);
    if (!eid) return finish(sendJson({ ok: false, error: 'Estimate ID is required.' }, 400));
    const res = await mut.convertEstimateToBill(d1, tenantId, eid, env, { clinicState: doctorMeta.state || '' });
    if (!res) return finish(sendJson({ ok: false, error: 'Estimate not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Estimate converted to invoice.', ...res, kpis }), kpis));
  }
  if (pathname === '/dental/deleteestimate') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    if (!hasPermission(actor, 'clinical_delete')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete treatment plans or estimates.' }, 403));
    }
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    await mut.deleteEstimate(d1, tenantId, eid);
    return finish(sendJson({ ok: true, deletedId: eid }));
  }

  if (pathname === '/patient/getaddbill' || pathname === '/patient/getaddindoorbill' || pathname === '/dermatology/getaddbill') {
    const invType = pathname.includes('indoor') ? 'indoor' : 'op';
    if (method === 'POST') {
      if (!hasPermission(actor, 'billing_collect')) {
        return finish(sendJson({ ok: false, error: 'You do not have permission to create invoices or collect payments.' }, 403));
      }
      const body = await parseBody(request);
      const params = body;
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const billingSettings = await mut.getBillingSettings(d1, tenantId);
      const amtCheck = parseStrictMoney(params.subtotal ?? params.total ?? params.amount, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      const paidCheck = parseStrictMoney(params.paid, 'Initial paid amount', { allowZero: true, allowEmptyZero: true });
      if (!paidCheck.ok) return finish(sendJson({ ok: false, error: paidCheck.error }, 400));
      const paid = paidCheck.value;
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
      let baseSubtotal = amtCheck.value;
      let procLineRows = [];
      if (reqProcIds.length) {
        const ph = reqProcIds.map(() => '?').join(', ');
        const procRows = (await d1.prepare(
          `SELECT id, name, teeth, cost, discount, total, billing_unit, hsn_sac, gst_rate FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
        ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
        if (procRows.length !== new Set(reqProcIds).size) {
          return finish(sendJson({ ok: false, error: 'One or more selected procedures could not be found for this patient.' }, 400));
        }
        procLineRows = procRows;
        baseSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
      }
      const pricing = resolveBillPricingFromBody(params, baseSubtotal, billingSettings, doctorMeta.state || '');
      if (pricing.error) return finish(sendJson({ ok: false, error: pricing.error }, 400));
      const normLineItems = mut.normalizeBillLineItems(
        Array.isArray(params.lineItems) && params.lineItems.length ? params.lineItems : procLineRows,
        {
          taxType: pricing.taxComponents.type === 'igst' ? 'igst' : 'cgst_sgst',
          defaultHsnSac: billingSettings.defaultHsnSac || '999312',
          defaultGstRate: pricing.taxRate,
          taxEnabled: pricing.taxRate > 0,
          placeOfSupply: sec.clampString(params.placeOfSupply || '', 80),
          clinicState: doctorMeta.state || ''
        }
      );
      const serverAmount = pricing.total;
      if (serverAmount <= 0) return finish(sendJson({ ok: false, error: 'Invoice total must be greater than zero.' }, 400));
      if (paid > serverAmount) return finish(sendJson({ ok: false, error: 'Paid amount cannot exceed invoice total.' }, 400));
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
      const todayDDMMYYYY = store.getClinicTodayDDMMYYYY(env);
      const { billNo, fyLabel } = await mut.allocateNextBillNo(d1, tenantId, billingSettings, todayDDMMYYYY);
      const dueDate = resolveBillDueDate(params, billingSettings, env);
      const terms = sec.clampString(params.terms !== undefined ? params.terms : (billingSettings.invoiceTerms || ''), 400);
      const bill = {
        id: db.newId(),
        billNo,
        fyLabel,
        date: store.formatDisplayDate(todayDDMMYYYY),
        title,
        description: title,
        amount: serverAmount,
        paid,
        balance: serverBalance,
        mode,
        notes: taggedNotes,
        invoiceType: invType,
        status: serverBalance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'),
        subtotal: pricing.subtotal,
        discountAmount: pricing.discountAmount,
        taxRate: pricing.taxRate,
        taxComponents: pricing.taxComponents,
        lineItems: normLineItems,
        dueDate,
        terms
      };
      const bills = await mut.saveBill(d1, tenantId, patient.id, bill, true, env);
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'BILL_CREATE',
        entityType: 'patient_bill',
        entityId: bill.id,
        entityLabel: `Invoice ${bill.billNo}`,
        diff: { patientId: patient.id, amount: serverAmount, paid, balance: serverBalance, mode, fyLabel, procCount: reqProcIds.length }
      });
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
    const billingSettings = await mut.getBillingSettings(d1, tenantId);
    state.billingSettings = billingSettings;
    if (patient) {
      state.patientBills = { [patient.id]: await mut.getBillsWithPaymentsForPatient(d1, tenantId, patient.id) };
      state.patientEstimates = { [patient.id]: await mut.getEstimatesForPatient(d1, tenantId, patient.id) };
    }
    const bills = patient ? (state.patientBills[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', pending: patient ? store.getPatientPendingAmount(state, patient.id) : 0, bills, billingSettings }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillPanelHtml(patient ? patient.id : '', invType)));
  }

  if (pathname === '/home/updatebill') {
    if (!hasPermission(actor, 'billing_void_delete')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to modify existing invoices.' }, 403));
    }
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

  if (pathname === '/patient/wallet' && method === 'GET') {
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, {}));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const wallet = await mut.getPatientWallet(d1, tenantId, patient.id);
    return finish(sendJson({ ok: true, ...wallet }));
  }
  if (pathname === '/patient/wallet/add' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to collect advance wallet deposits.' }, 403));
    }
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const amtCheck = parseStrictMoney(body.amount, 'Advance deposit amount', { allowZero: false });
    if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
    const res = await mut.addPatientWalletTx(d1, tenantId, patient.id, {
      txType: 'deposit',
      amount: amtCheck.value,
      mode: sec.clampString(body.mode || 'UPI / GPay', 60),
      reference: sec.clampString(body.reference || '', 80),
      notes: sec.clampString(body.notes || 'Advance deposit', 300),
      actorName: actor.name || 'Doctor'
    });
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    return finish(sendJson({ ok: true, message: 'Advance added to patient wallet.', ...res }));
  }
  if (pathname === '/patient/wallet/apply' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to apply advance wallet credit.' }, 403));
    }
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || '', 80);
    if (!billId) return finish(sendJson({ ok: false, error: 'Invoice ID is required.' }, 400));
    let amt;
    if (body.amount !== undefined && String(body.amount).trim() !== '') {
      const amtCheck = parseStrictMoney(body.amount, 'Wallet amount', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      amt = amtCheck.value;
    }
    const rawPid = getRawPatientId(query, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const res = await mut.applyWalletToBill(d1, tenantId, patient ? patient.id : '', billId, {
      amount: amt,
      actorName: actor.name || 'Doctor',
      notes: sec.clampString(body.notes || '', 300)
    }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'PAYMENT_CREATE',
      entityType: 'bill_payment',
      entityId: res.paymentId || '',
      entityLabel: (res.bill && res.bill.billNo) ? `Invoice ${res.bill.billNo}` : billId,
      diff: { patientId: res.patientId || '', amount: res.appliedAmount, mode: 'Advance Wallet' }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Advance wallet credit applied.', ...res, kpis }), kpis));
  }

  if (pathname === '/patient/schedules' && method === 'GET') {
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, {}));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const schedules = await mut.getPaymentSchedulesForPatient(d1, tenantId, patient.id);
    return finish(sendJson({ ok: true, patientId: patient.id, schedules }));
  }
  if (pathname === '/patient/schedule/save' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to create installment schedules.' }, 403));
    }
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const amtCheck = parseStrictMoney(body.totalAmount ?? body.total ?? body.amount, 'Schedule total', { allowZero: false });
    if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
    const res = await mut.savePaymentSchedule(d1, tenantId, {
      patientId: patient.id,
      estimateId: sec.clampString(body.estimateId || '', 80),
      billId: sec.clampString(body.billId || '', 80),
      title: sec.clampString(body.title || 'Installment Plan', 160),
      totalAmount: amtCheck.value,
      count: Number(body.count || 3),
      startDate: sec.clampString(body.startDate || '', 30),
      installments: Array.isArray(body.installments) ? body.installments : null
    }, env);
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    return finish(sendJson({ ok: true, message: 'Installment schedule saved.', ...res }));
  }
  if (pathname === '/patient/schedule/pay' && method === 'POST') {
    if (!hasPermission(actor, 'billing_collect')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to collect installment payments.' }, 403));
    }
    const body = await parseBody(request);
    const scheduleId = sec.clampString(body.scheduleId || body.id || '', 80);
    if (!scheduleId) return finish(sendJson({ ok: false, error: 'Schedule ID is required.' }, 400));
    const res = await mut.payScheduleInstallment(d1, tenantId, scheduleId, Number(body.installmentIndex ?? body.index ?? -1), {
      mode: sec.clampString(body.mode || 'UPI / GPay', 60),
      date: sec.clampString(body.date || '', 30),
      notes: sec.clampString(body.notes || '', 300)
    }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Installment schedule not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Installment marked paid.', ...res, kpis }), kpis));
  }

  if (pathname === '/billing/eod' && method === 'GET') {
    if (!canAccessFinanceReports(actor)) {
      return finish(sendJson({ ok: false, error: 'Finance reports require doctor or clinic admin access.' }, 403));
    }
    const rawDate = sec.clampString(query.date || store.getClinicTodayDDMMYYYY(env), 30);
    const normDate = store.normalizeDateDDMMYYYY(rawDate, env);
    const summary = await mut.getEodCashDrawerSummary(d1, tenantId, normDate);
    return finish(sendJson({ ok: true, ...summary }));
  }
  if (pathname === '/billing/eod/close' && method === 'POST') {
    if (!canVoidOrDeleteBill(actor)) {
      return finish(sendJson({ ok: false, error: 'Only an owner, doctor, or clinic admin may close the cash drawer.' }, 403));
    }
    const body = await parseBody(request);
    const rawDate = sec.clampString(body.closingDate || body.date || store.getClinicTodayDDMMYYYY(env), 30);
    const normDate = store.normalizeDateDDMMYYYY(rawDate, env);
    const countedCheck = parseStrictMoney(body.countedCash, 'Counted cash', { allowZero: true, allowEmptyZero: true });
    if (!countedCheck.ok) return finish(sendJson({ ok: false, error: countedCheck.error }, 400));
    let openCash;
    if (body.openingCash !== undefined && String(body.openingCash).trim() !== '') {
      const oc = parseStrictMoney(body.openingCash, 'Opening cash', { allowZero: true });
      if (!oc.ok) return finish(sendJson({ ok: false, error: oc.error }, 400));
      openCash = oc.value;
    }
    const res = await mut.saveEodCashDrawerClosing(d1, tenantId, {
      closingDate: normDate,
      openingCash: openCash,
      countedCash: countedCheck.value,
      denominations: (body.denominations && typeof body.denominations === 'object') ? body.denominations : {},
      notes: sec.clampString(body.notes || '', 400),
      closedBy: actor.name || 'Doctor'
    });
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'EOD_CLOSE',
      entityType: 'cash_drawer_closing',
      entityId: res.closing ? res.closing.id : normDate,
      entityLabel: `EOD ${normDate}`,
      diff: {
        expectedCash: res.closing ? res.closing.expectedCash : 0,
        countedCash: res.closing ? res.closing.countedCash : 0,
        variance: res.closing ? res.closing.variance : 0
      }
    });
    return finish(sendJson({ ok: true, message: 'Cash drawer closing saved.', ...res }));
  }

  if (pathname === '/billing/payouts' && method === 'GET') {
    if (!canAccessFinanceReports(actor)) {
      return finish(sendJson({ ok: false, error: 'Commission payout reports require doctor or clinic admin access.' }, 403));
    }
    const fromDt = query.from ? store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(query.from, env)) : null;
    const toDt = query.to ? store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(query.to, env)) : null;
    const fromMs = fromDt && !Number.isNaN(fromDt.getTime()) ? fromDt.getTime() : null;
    const toMs = toDt && !Number.isNaN(toDt.getTime()) ? (toDt.getTime() + 86399999) : null;
    const data = await mut.getDoctorCommissionPayouts(d1, tenantId, { fromMs, toMs });
    return finish(sendJson({ ok: true, ...data }));
  }

  return null;
}

module.exports = { handleBillingRoutes };
