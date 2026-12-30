const store = require('../../lib/store');
const sec = require('../security');
const db = require('../db');
const { listAuditLogs } = require('../data/audit');
const { getBillingSettings } = require('../data/billing');
const {
  TOKENS_CSS,
  REPORT_MODULE_ROUTES,
  createViews,
  readPage,
  readPartial,
  sendHtml,
  sendPartialHtml,
  sendJson,
  sendPlain,
  parseBody,
  parseReportDateFilter,
  inDateRange,
  formatGenderLabel,
  getActorMeta,
  canAccessFinanceReports,
  canBulkExport,
  getOwnerAlertCount
} = require('./shared');
const { hydrateLabDueDates } = require('./lab');

function hydrateRawBill(r) {
  const b = db.rowToBill(r);
  const hasSub = r.subtotal !== undefined && r.subtotal !== null && r.subtotal !== '';
  let taxComponents = null;
  if (r.tax_components_json) {
    const parsed = db.safeJsonParse(r.tax_components_json, null);
    if (parsed && typeof parsed === 'object' && Object.keys(parsed).length) taxComponents = parsed;
  }
  return {
    ...b,
    subtotal: hasSub ? store.roundCurrency(r.subtotal) : null,
    discountAmount: store.roundCurrency(r.discount_amount || 0),
    taxRate: Number(r.tax_rate || 0) || 0,
    taxComponents,
    dueDate: String(r.due_date || ''),
    terms: String(r.terms || '')
  };
}

function hydrateRawBillPayment(r) {
  const py = db.rowToBillPayment(r);
  return {
    ...py,
    refundAmount: store.roundCurrency(Math.max(0, Number(r.refund_amount || 0))),
    refundReason: String(r.refund_reason || ''),
    refundedAt: String(r.refunded_at || '')
  };
}

function parseProcedureNoteDate(rawNotes) {
  const s = String(rawNotes || '').trim();
  if (!s) return '';
  const monMatch = s.match(/\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i);
  if (monMatch) return monMatch[1];
  const numMatch = s.match(/\b(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}-\d{2}-\d{2})\b/);
  if (numMatch) return numMatch[1];
  return '';
}

async function loadBillingReportState(d1, tenantId, doctorMeta, locFilter, range) {
  const [billsRes, pRes, payRes, procRes, expRes, labRes, billingSettings] = await Promise.all([
    d1.batch([
      locFilter
        ? d1.prepare(`SELECT b.* FROM patient_bills b JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? ORDER BY b.rowid DESC`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT b.* FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id WHERE b.tenant_id = ? AND (p.id IS NULL OR p.active = 1) ORDER BY b.rowid DESC`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT id, full_name, mobile, file_number, location_name, active FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT id, full_name, mobile, file_number, location_name, active FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT bp.* FROM bill_payments bp JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided' JOIN patients p ON p.tenant_id = bp.tenant_id AND p.id = bp.patient_id WHERE bp.tenant_id = ? AND p.active = 1 AND p.location_id = ? ORDER BY bp.rowid DESC`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT bp.* FROM bill_payments bp JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided' LEFT JOIN patients p ON p.tenant_id = bp.tenant_id AND p.id = bp.patient_id WHERE bp.tenant_id = ? AND (p.id IS NULL OR p.active = 1) ORDER BY bp.rowid DESC`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT dp.* FROM dental_procedures dp JOIN patients p ON p.tenant_id = dp.tenant_id AND p.id = dp.patient_id WHERE dp.tenant_id = ? AND p.active = 1 AND p.location_id = ? ORDER BY dp.rowid DESC`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT dp.* FROM dental_procedures dp LEFT JOIN patients p ON p.tenant_id = dp.tenant_id AND p.id = dp.patient_id WHERE dp.tenant_id = ? AND (p.id IS NULL OR p.active = 1) ORDER BY dp.rowid DESC`).bind(tenantId),
      d1.prepare(`SELECT date, amount FROM expenses WHERE tenant_id = ?`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT lo.cost, lo.status, lo.date FROM lab_orders lo JOIN patients p ON p.tenant_id = lo.tenant_id AND p.id = lo.patient_id WHERE lo.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(COALESCE(lo.status, '')) NOT IN ('cancelled', 'canceled', 'fitted', 'delivered', 'completed')`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT lo.cost, lo.status, lo.date FROM lab_orders lo LEFT JOIN patients p ON p.tenant_id = lo.tenant_id AND p.id = lo.patient_id WHERE lo.tenant_id = ? AND (p.id IS NULL OR p.active = 1) AND lower(COALESCE(lo.status, '')) NOT IN ('cancelled', 'canceled', 'fitted', 'delivered', 'completed')`).bind(tenantId)
    ]),
    getBillingSettings(d1, tenantId)
  ]).then(([batchRes, bs]) => [...batchRes, bs]);
  const state = db.createBlankStateSkeleton(doctorMeta);
  state.billingSettings = billingSettings;
  state.patients = (pRes.results || []).map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name || ''),
    mobile: String(r.mobile || ''),
    fileNumber: String(r.file_number || ''),
    locationName: String(r.location_name || ''),
    active: r.active !== 0
  }));
  const allPayments = (payRes.results || []).map(hydrateRawBillPayment);
  const agingBills = [];
  const procIdsInRange = new Set();
  const hasRange = Boolean(range && (range.fromDt || range.toDt));
  for (const r of billsRes.results || []) {
    const bill = hydrateRawBill(r);
    const pid = String(r.patient_id || '');
    if (!pid) continue;
    const isVoided = String(bill.status || '').toLowerCase() === 'voided';
    if (!isVoided && Number(bill.balance || 0) > 0) {
      agingBills.push({ ...bill, patientId: pid });
    }
    if (!inDateRange(bill.date, range)) continue;
    if (!isVoided) {
      const m = String(bill.notes || '').match(/\[procs:([^\]]+)\]/);
      if (m && m[1]) {
        for (const id of m[1].split(',')) {
          const clean = id.trim();
          if (clean) procIdsInRange.add(clean);
        }
      }
    }
    (state.patientBills[pid] = state.patientBills[pid] || []).push(bill);
  }
  for (const pid of Object.keys(state.patientBills)) {
    state.patientBills[pid] = db.attachPaymentsToBills(state.patientBills[pid], allPayments);
  }
  const allProcs = (procRes.results || []).map(db.rowToDentalProcedure);
  state.dentalProcedures = allProcs;
  state.reportDentalProcedures = hasRange
    ? allProcs.filter((pr) => {
        if (procIdsInRange.has(String(pr.id))) return true;
        const noteDate = parseProcedureNoteDate(pr.notes);
        return Boolean(noteDate && inDateRange(noteDate, range));
      })
    : allProcs;
  state.agingBills = agingBills;
  state.billPayments = allPayments.filter((py) => inDateRange(py.date, range));
  const rangeExpenses = (expRes.results || []).filter((e) => inDateRange(e.date, range));
  state.reportExpensesTotal = store.roundCurrency(rangeExpenses.reduce((s, e) => s + Math.max(0, Number(e.amount || 0)), 0));
  state.reportExpensesCount = rangeExpenses.length;
  const activeLabOrders = labRes.results || [];
  state.reportLabOwedTotal = store.roundCurrency(activeLabOrders.reduce((s, o) => s + Math.max(0, Number(o.cost || 0)), 0));
  state.reportLabOwedCount = activeLabOrders.filter((o) => Number(o.cost || 0) > 0).length;
  return state;
}

function toIsoFilterDate(dt) {
  if (!dt || Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function summarizeAuditDiffPlain(diff) {
  if (!diff || typeof diff !== 'object') return '';
  const parts = [];
  for (const [k, v] of Object.entries(diff)) {
    const label = String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
    if (v && typeof v === 'object' && ('from' in v || 'to' in v)) {
      parts.push(`${label}: ${v.from ?? '—'} → ${v.to ?? '—'}`);
    } else if (v && typeof v === 'object') {
      parts.push(`${label}: ${Object.entries(v).map(([sk, sv]) => `${sk}=${sv}`).join(', ')}`);
    } else {
      parts.push(`${label}: ${v ?? '—'}`);
    }
  }
  return parts.join('; ');
}

async function handleReportRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, pathname, query, method, activeKey, finish }) {
  const actor = getActorMeta(doctorAccount);
  // Owner Insights API (ui_events + 6-mo revenue + dues >30d + no-show + top 5 procs + conversion + alerts)
  if (pathname === '/api/owner-insights' && method === 'GET') {
    if (!canAccessFinanceReports(actor)) {
      return finish(sendJson({ ok: false, error: 'Owner, doctor, or admin access required for clinic insights.' }, 403));
    }
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const todayDt = store.parseDDMMYYYY(todayStr) || new Date();
    const todayUtc = Date.UTC(todayDt.getFullYear(), todayDt.getMonth(), todayDt.getDate());
    const [evRes, payRes, billRes, apptRes, procRes, estRes, consRes, alertCount] = await Promise.all([
      d1.prepare(`SELECT event_name, SUM(count) AS total FROM ui_events WHERE tenant_id = ? GROUP BY event_name ORDER BY total DESC LIMIT 20`).bind(tenantId).all(),
      d1.prepare(`SELECT bp.date, bp.amount, COALESCE(bp.refund_amount, 0) AS refund_amount FROM bill_payments bp JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided' WHERE bp.tenant_id = ?`).bind(tenantId).all(),
      d1.prepare(`SELECT id, date, due_date, balance, status FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided' AND balance > 0`).bind(tenantId).all(),
      d1.prepare(`SELECT status, date FROM appointments WHERE tenant_id = ?`).bind(tenantId).all(),
      d1.prepare(`SELECT name, total FROM dental_procedures WHERE tenant_id = ?`).bind(tenantId).all(),
      d1.prepare(`SELECT status FROM patient_estimates WHERE tenant_id = ?`).bind(tenantId).all(),
      d1.prepare(`SELECT c.patient_id, c.followup_date FROM consultations c WHERE c.tenant_id = ? AND trim(COALESCE(c.followup_date, '')) != ''`).bind(tenantId).all(),
      getOwnerAlertCount(d1, tenantId, 7)
    ]);
    const monthBuckets = [];
    const monthMap = new Map();
    for (let m = 5; m >= 0; m--) {
      const dt = new Date(todayDt.getFullYear(), todayDt.getMonth() - m, 1);
      const key = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`;
      const label = dt.toLocaleString('en-US', { month: 'short', year: '2-digit' });
      const entry = { month: key, label, collected: 0 };
      monthBuckets.push(entry);
      monthMap.set(key, entry);
    }
    for (const r of payRes.results || []) {
      const dStr = store.normalizeDateDDMMYYYY(r.date || '', env);
      const parts = dStr.split('/');
      if (parts.length !== 3) continue;
      const key = `${parts[2]}-${parts[1]}`;
      if (monthMap.has(key)) {
        const net = Math.max(0, Number(r.amount || 0) - Number(r.refund_amount || 0));
        monthMap.get(key).collected = store.roundCurrency(monthMap.get(key).collected + net);
      }
    }
    let pendingOver30 = 0;
    let pendingOver30Count = 0;
    for (const b of billRes.results || []) {
      const dRef = store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(b.due_date || b.date || '', env));
      if (!dRef || Number.isNaN(dRef.getTime())) continue;
      const ageDays = Math.floor((todayUtc - Date.UTC(dRef.getFullYear(), dRef.getMonth(), dRef.getDate())) / 86400000);
      if (ageDays > 30) {
        pendingOver30 = store.roundCurrency(pendingOver30 + Math.max(0, Number(b.balance || 0)));
        pendingOver30Count += 1;
      }
    }
    const appts = apptRes.results || [];
    const totalAppts = appts.length;
    const noShowCount = appts.filter((a) => String(a.status || '').toLowerCase().includes('no-show') || String(a.status || '').toLowerCase().includes('no show')).length;
    const noShowRate = totalAppts > 0 ? Math.round((noShowCount / totalAppts) * 1000) / 10 : 0;
    const procTotals = new Map();
    for (const p of procRes.results || []) {
      const n = String(p.name || 'Procedure').trim();
      const k = n.toLowerCase();
      if (!procTotals.has(k)) procTotals.set(k, { name: n, count: 0, revenue: 0 });
      const cur = procTotals.get(k);
      cur.count += 1;
      cur.revenue = store.roundCurrency(cur.revenue + Math.max(0, Number(p.total || 0)));
    }
    const topProcedures = Array.from(procTotals.values()).sort((a, b) => b.revenue - a.revenue || b.count - a.count).slice(0, 5);
    const ests = estRes.results || [];
    const acceptedEsts = ests.filter((e) => /^(accepted|in progress|completed)$/i.test(String(e.status || '').trim())).length;
    const caseAcceptanceRate = ests.length > 0 ? Math.round((acceptedEsts / ests.length) * 1000) / 10 : 0;
    const recallPids = new Set((consRes.results || []).map((c) => String(c.patient_id || '')).filter(Boolean));
    let returnedRecallPids = 0;
    if (recallPids.size > 0) {
      const seenReturned = new Set();
      const apptByPid = new Map();
      const ar = await d1.prepare(`SELECT patient_id, date FROM appointments WHERE tenant_id = ? AND lower(status) IN ('completed', 'checked in', 'in chair', 'confirmed')`).bind(tenantId).all();
      for (const a of ar.results || []) {
        const pid = String(a.patient_id || '');
        if (!recallPids.has(pid)) continue;
        const dt = store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(a.date || '', env));
        if (!dt || Number.isNaN(dt.getTime())) continue;
        if (!apptByPid.has(pid)) apptByPid.set(pid, []);
        apptByPid.get(pid).push(dt.getTime());
      }
      for (const c of consRes.results || []) {
        const pid = String(c.patient_id || '');
        if (seenReturned.has(pid)) continue;
        const fuDt = store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(c.followup_date || '', env));
        if (!fuDt || Number.isNaN(fuDt.getTime())) continue;
        const times = apptByPid.get(pid) || [];
        if (times.some((t) => t >= fuDt.getTime() - 7 * 86400000)) {
          seenReturned.add(pid);
          returnedRecallPids += 1;
        }
      }
    }
    const recallConversionRate = recallPids.size > 0 ? Math.round((returnedRecallPids / recallPids.size) * 1000) / 10 : 0;
    const uiEvents = (evRes.results || []).map((r) => ({ eventName: String(r.event_name || ''), count: Number(r.total || 0) }));
    const afterHoursOverrides = (uiEvents.find((e) => e.eventName === 'after_hours_booking_override') || { count: 0 }).count;
    return finish(sendJson({
      ok: true,
      monthlyRevenue: monthBuckets,
      pendingOver30,
      pendingOver30Count,
      totalAppointments: totalAppts,
      noShowCount,
      noShowRate,
      topProcedures,
      totalEstimates: ests.length,
      acceptedEstimates: acceptedEsts,
      caseAcceptanceRate,
      recallTotal: recallPids.size,
      recallConverted: returnedRecallPids,
      recallConversionRate,
      afterHoursOverrides,
      ownerAlertCount: alertCount,
      uiEvents
    }));
  }

  // Append-only masked clinic audit log API & CSV export (tenant-scoped)
  if (pathname === '/api/audit-logs' && method === 'GET') {
    if (!canAccessFinanceReports(actor)) {
      return finish(sendJson({ ok: false, error: 'Owner, doctor, or admin access required for audit logs.' }, 403));
    }
    const range = parseReportDateFilter(query);
    if (range.invalid) {
      return finish(sendJson({ ok: false, error: 'Start date cannot be after end date.' }, 400));
    }
    const result = await listAuditLogs(d1, tenantId, {
      action: query.action || '',
      entityType: query.entityType || query.entity || '',
      q: query.q || query.search || '',
      fromIso: toIsoFilterDate(range.fromDt),
      toIso: toIsoFilterDate(range.toDt),
      limit: Math.min(200, Math.max(1, parseInt(query.limit || '50', 10) || 50)),
      offset: Math.max(0, parseInt(query.offset || '0', 10) || 0)
    });
    return finish(sendJson({ ok: true, ...result }));
  }

  if (pathname === '/api/audit-logs/export.csv' && method === 'GET') {
    if (!canBulkExport(actor)) {
      return finish(sendPlain('Owner or admin access required to export audit logs.', 403));
    }
    const range = parseReportDateFilter(query);
    if (range.invalid) {
      return finish(sendPlain('Start date cannot be after end date.', 400));
    }
    const result = await listAuditLogs(d1, tenantId, {
      action: query.action || '',
      entityType: query.entityType || query.entity || '',
      q: query.q || query.search || '',
      fromIso: toIsoFilterDate(range.fromDt),
      toIso: toIsoFilterDate(range.toDt),
      limit: 2000,
      offset: 0
    });
    const lines = [
      ['Timestamp', 'Actor', 'Action', 'Entity', 'Record', 'Record ID', 'Changes'].join(','),
      ...result.items.map((it) => [
        it.createdAt,
        it.actorName,
        it.action,
        it.entityType,
        it.entityLabel,
        it.entityId,
        summarizeAuditDiffPlain(it.diff)
      ].map(sec.safeCsvCell).join(','))
    ];
    return finish(new Response('\uFEFF' + lines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': 'attachment; filename="clinic-audit-log.csv"',
        'Cache-Control': 'no-store'
      }
    }), { isHtml: false });
  }

  // SSR initial Billing & Ledger or Audit Log state on /report/reports?module=...
  if ((pathname === '/report/reports' || pathname === '/reports') && method === 'GET') {
    const rawMod = String(query.module || '').trim().toLowerCase();
    if (rawMod === 'audit' || rawMod === 'auditlog' || rawMod === 'audit-log') {
      if (!canAccessFinanceReports(actor)) {
        return finish(sendPlain('Owner, doctor, or admin access required for audit logs.', 403));
      }
      const auditData = await listAuditLogs(d1, tenantId, { limit: 50, offset: 0 });
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.auditLogsData = auditData;
      const auditHtml = createViews(state, TOKENS_CSS, env).buildReportModuleHtml('audit', readPartial, {});
      let pageHtml = readPage('reports.html')
        .replace('<title>Reports — Dentagram</title>', '<title>Clinic Audit Log — Dentagram</title>')
        .replace('<h1 id="reportsPageHeading" class="h4 m-0 ui-fw-700 ui-text-ink">Clinic Reports</h1>', '<h1 id="reportsPageHeading" class="h4 m-0 ui-fw-700 ui-text-ink">Clinic Audit Log</h1>')
        .replace('id="reportTab_patient" class="btn btn-sm btn-primary active" data-report-module="patient" aria-selected="true" aria-controls="patientReportSection" tabindex="0"', 'id="reportTab_patient" class="btn btn-sm btn-outline-secondary" data-report-module="patient" aria-selected="false" aria-controls="patientReportSection" tabindex="-1"')
        .replace('id="reportTab_audit" class="btn btn-sm btn-outline-secondary" data-report-module="audit" aria-selected="false" aria-controls="otherModuleReportSection" tabindex="-1"', 'id="reportTab_audit" class="btn btn-sm btn-primary active" data-report-module="audit" aria-selected="true" aria-controls="otherModuleReportSection" tabindex="0"')
        .replace('<div id="patientReportSection">', '<div id="patientReportSection" class="ui-d-none">')
        .replace('<div id="otherModuleDateBar" class="card p-3 mb-3 ui-print-hide ui-d-none">', '<div id="otherModuleDateBar" class="card p-3 mb-3 ui-print-hide">')
        .replace('<div class="ui-d-none" id="otherModuleReportSection" aria-live="polite"></div>', `<div id="otherModuleReportSection" aria-live="polite">${auditHtml}</div>`);
      return finish(sendHtml(pageHtml, 200, activeKey || 'reports', doctorMeta));
    }
    if (rawMod === 'billing' || rawMod === 'financial' || rawMod === 'payment') {
      if (!canAccessFinanceReports(actor)) {
        return finish(sendPlain('Owner, doctor, or admin access required for billing reports.', 403));
      }
      const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
      const range = parseReportDateFilter(query);
      const pendingOnly = query.pendingOnly === '1' || String(query.pendingOnly || '').toLowerCase() === 'true';
      let billingHtml = '';
      if (range.invalid) {
        billingHtml = `<div class="ui-alert ui-alert-error m-3" role="alert">Start date cannot be after end date. Please choose a valid date range.</div>`;
      } else {
        const state = await loadBillingReportState(d1, tenantId, doctorMeta, locFilter, range);
        state.reportBillingMeta = {
          ssrBilling: true,
          locationId: locFilter || '',
          fromDate: range.fromStr || '',
          toDate: range.toStr || '',
          pendingOnly
        };
        billingHtml = createViews(state, TOKENS_CSS, env).buildReportModuleHtml('billing', readPartial, range);
      }
      let pageHtml = readPage('reports.html')
        .replace('<title>Reports — Dentagram</title>', '<title>Billing &amp; Ledger — Dentagram</title>')
        .replace('<h1 id="reportsPageHeading" class="h4 m-0 ui-fw-700 ui-text-ink">Clinic Reports</h1>', '<h1 id="reportsPageHeading" class="h4 m-0 ui-fw-700 ui-text-ink">Billing &amp; Ledger</h1>')
        .replace(/(<p[^>]*id="reportPageSubtitle"[^>]*>)[^<]*(<\/p>)/, '$1Invoices, collections, and pending dues.$2')
        .replace('id="reportTab_patient" class="btn btn-sm btn-primary active" data-report-module="patient" aria-selected="true" aria-controls="patientReportSection" tabindex="0"', 'id="reportTab_patient" class="btn btn-sm btn-outline-secondary" data-report-module="patient" aria-selected="false" aria-controls="patientReportSection" tabindex="-1"')
        .replace('id="reportTab_billing" class="btn btn-sm btn-outline-secondary" data-report-module="billing" aria-selected="false" aria-controls="otherModuleReportSection" tabindex="-1"', 'id="reportTab_billing" class="btn btn-sm btn-primary active" data-report-module="billing" aria-selected="true" aria-controls="otherModuleReportSection" tabindex="0"')
        .replace('<div id="patientReportSection">', '<div id="patientReportSection" class="ui-d-none">')
        .replace(/(<div\s+id="otherModuleDateBar"\s+class="[^"]*?)\s+ui-d-none(")/, '$1$2')
        .replace('<div class="ui-d-none" id="otherModuleReportSection" aria-live="polite"></div>', `<div id="otherModuleReportSection" aria-live="polite">${billingHtml}</div>`);
      return finish(sendHtml(pageHtml, 200, activeKey || 'billing', doctorMeta));
    }
  }
  if (pathname === '/report/patientreportresult' || pathname === '/report/patientreportresult1') {
    if (!canAccessFinanceReports(actor)) {
      return finish(sendJson({ ok: false, error: 'Unauthorized to access bulk patient reports.' }, 403));
    }
    const params = method === 'POST' ? await parseBody(request) : query;
    const draw = parseInt(params.draw || '1', 10) || 1;
    const start = Math.max(0, parseInt(params.start || '0', 10) || 0);
    const length = parseInt(params.length || '50', 10);
    const gender = String(params.Gender || '0').trim();
    const fileLoc = String(params.fileLocation || params.FileLocation || 'N/A').trim().toLowerCase();
    const statusFilter = String(params.patient ?? '1').trim();
    const searchVal = String(params['search[value]'] || params.search || '').trim().toLowerCase();
    const range = parseReportDateFilter(params);
    if (range.invalid) {
      return finish(sendJson({ ok: false, error: 'Start date cannot be after end date.' }, 400));
    }
    const fromDt = range.fromDt;
    const toDt = range.toDt;

    const where = ['tenant_id = ?'];
    const binds = [tenantId];
    if (statusFilter === '1') where.push('active = 1');
    else if (statusFilter === '0') where.push('active = 0');
    if (gender === '1' || gender === '2' || gender === '3') { where.push('gender = ?'); binds.push(gender); }
    if (fileLoc && fileLoc !== 'n/a' && fileLoc !== 'all') {
      where.push('(lower(location_name) LIKE ? OR location_id = ?)');
      binds.push(`%${fileLoc}%`, fileLoc);
    }
    if (searchVal) {
      const like = `%${searchVal}%`;
      where.push('(lower(file_number) LIKE ? OR lower(full_name) LIKE ? OR mobile LIKE ? OR lower(email) LIKE ? OR lower(location_name) LIKE ?)');
      binds.push(like, like, like, like, like);
    }

    const selectSql = `SELECT * FROM patients WHERE ${where.join(' AND ')} ORDER BY rowid DESC`;
    const [totalRes, rowsRes] = await d1.batch([
      d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ?`).bind(tenantId),
      d1.prepare(selectSql).bind(...binds)
    ]);
    const recordsTotal = Number((totalRes.results && totalRes.results[0] && totalRes.results[0].cnt) || 0);
    let filtered = (rowsRes.results || []).map(db.rowToPatient);
    if (fromDt || toDt) {
      filtered = filtered.filter((p) => {
        const added = store.parseDDMMYYYY(p.addedDate);
        if (fromDt && added < fromDt) return false;
        if (toDt && added > toDt) return false;
        return true;
      });
    }

    const sliced = length > 0 ? filtered.slice(start, start + length) : filtered;
    const data = sliced.map((p) => ({
      PatientID: p.id,
      FileNumber: p.fileNumber,
      FirstName: `${p.title ? p.title + ' ' : ''}${p.firstName}`.trim(),
      LastName: p.lastName || '',
      Gender: formatGenderLabel(p.gender),
      DOB: p.dob || '',
      FileLocation: p.locationName,
      Mobile: p.mobile,
      Email: p.email || '',
      CreatedDate: store.formatDisplayDate(p.addedDate),
      Active: p.active !== false
    }));

    return finish(sendJson({
      draw,
      recordsTotal,
      recordsFiltered: filtered.length,
      data
    }));
  }

  if (pathname === '/report/export.csv') {
    if (String(query.type || '').toLowerCase() === 'ca') {
      if (!canBulkExport(actor)) {
        return finish(sendPlain('Owner or admin access required to export CA GST summary.', 403));
      }
      const rangeCa = parseReportDateFilter(query);
      if (rangeCa.invalid) return finish(sendPlain('Start date cannot be after end date.', 400));
      const [billsCaRes, bsCa] = await Promise.all([
        d1.prepare(
          `SELECT b.*, COALESCE(p.full_name, b.patient_id) AS patient_name
           FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
           WHERE b.tenant_id = ? ORDER BY b.rowid ASC`
        ).bind(tenantId).all(),
        getBillingSettings(d1, tenantId)
      ]);
      const gstin = String((bsCa && bsCa.gstin) || '');
      const caRows = (billsCaRes.results || []).filter((b) => inDateRange(b.date, rangeCa));
      const caLines = [
        ['FY', 'BillNo', 'Date', 'Patient', 'ClinicGSTIN', 'HSN/SAC', 'Subtotal', 'Discount', 'TaxableValue', 'TaxRate%', 'CGST', 'SGST', 'IGST', 'Total', 'Paid', 'Balance', 'Mode', 'Status', 'CreditNoteNo', 'CreditNoteAmt'].join(','),
        ...caRows.map((b) => {
          const isVoid = String(b.status || '').toLowerCase() === 'voided';
          const tc = db.safeJsonParse(b.tax_components_json, {}) || {};
          const items = db.safeJsonParse(b.line_items_json, []);
          const hsn = Array.isArray(items) && items.length ? items.map((x) => x.hsnSac || '999312').filter(Boolean).join('|') : '999312';
          const sub = b.subtotal !== null && b.subtotal !== undefined ? Number(b.subtotal) : Number(b.amount || 0);
          const disc = Number(b.discount_amount || 0);
          const taxable = isVoid ? 0 : Math.max(0, store.roundCurrency(sub - disc));
          return [
            b.fy_label || '', b.bill_no || '', store.formatDisplayDate(b.date), b.patient_name || '',
            gstin, hsn, isVoid ? 0 : sub, isVoid ? 0 : disc, taxable, Number(b.tax_rate || 0),
            isVoid ? 0 : Number(tc.cgst || 0), isVoid ? 0 : Number(tc.sgst || 0), isVoid ? 0 : Number(tc.igst || 0),
            isVoid ? 0 : Number(b.amount || 0), isVoid ? 0 : Number(b.paid || 0), isVoid ? 0 : Number(b.balance || 0),
            isVoid ? 'Voided' : (b.mode || ''), b.status || '', b.credit_note_no || '', Number(b.credit_note_amount || 0)
          ].map(sec.safeCsvCell).join(',');
        })
      ];
      return finish(new Response('\uFEFF' + caLines.join('\r\n'), {
        status: 200,
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': 'attachment; filename="ca-gst-summary.csv"',
          'Cache-Control': 'no-store'
        }
      }), { isHtml: false });
    }
    const rawMod = String(query.module || 'patients').toLowerCase().replace(/[^a-z]/g, '') || 'patients';
    const modAlias = {
      patient: 'patients',
      patients: 'patients',
      appointment: 'appointments',
      appointments: 'appointments',
      billing: 'billing',
      financial: 'billing',
      payment: 'billing',
      lab: 'lab',
      followup: 'followups',
      followups: 'followups',
      expense: 'expense',
      expenses: 'expense',
      inventory: 'inventory',
      consultation: 'consultation',
      consultations: 'consultation'
    };
    const mod = modAlias[rawMod];
    if (!mod) return finish(sendPlain(`Unsupported report module: ${rawMod}.`, 400));
    if ((mod === 'patients' || mod === 'billing' || mod === 'expense') && !canBulkExport(actor)) {
      return finish(sendPlain('Owner or admin access required to export this report.', 403));
    }
    const range = parseReportDateFilter(query);
    if (range.invalid) return finish(sendPlain('Start date cannot be after end date.', 400));
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const pendingOnly = query.pendingOnly === '1' || String(query.pendingOnly || '').toLowerCase() === 'true';
    let lines = [];
    if (mod === 'appointments') {
      const rows = locFilter
        ? await d1.prepare(`SELECT id, date, time, title, mobile, location_name, treatment, status FROM appointments WHERE tenant_id = ? AND location_id = ? ORDER BY rowid ASC`).bind(tenantId, locFilter).all()
        : await d1.prepare(`SELECT id, date, time, title, mobile, location_name, treatment, status FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      const list = (rows.results || []).filter((a) => inDateRange(a.date, range)).sort(store.compareAppointmentsChronological);
      lines = [
        ['ID', 'Date', 'Time', 'Patient', 'Mobile', 'Branch', 'Treatment', 'Status'].join(','),
        ...list.map((a) => [a.id, store.formatDisplayDate(a.date), a.time, a.title, a.mobile, a.location_name, a.treatment, a.status].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'billing') {
      const rows = locFilter
        ? await d1.prepare(
          `SELECT b.date, COALESCE(p.full_name, b.patient_id) AS patient_name, b.title, b.amount, b.paid, b.balance, b.mode, b.status
           FROM patient_bills b JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
           WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ?
           ORDER BY b.rowid DESC`
        ).bind(tenantId, locFilter).all()
        : await d1.prepare(
          `SELECT b.date, COALESCE(p.full_name, b.patient_id) AS patient_name, b.title, b.amount, b.paid, b.balance, b.mode, b.status
           FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
           WHERE b.tenant_id = ? AND (p.id IS NULL OR p.active = 1)
           ORDER BY b.rowid DESC`
        ).bind(tenantId).all();
      const list = (rows.results || []).filter((b) => {
        if (!inDateRange(b.date, range)) return false;
        if (pendingOnly) {
          return Number(b.balance || 0) > 0 && String(b.status || '').toLowerCase() !== 'voided';
        }
        return true;
      });
      lines = [
        ['Date', 'Patient', 'Title', 'Amount', 'Paid', 'Balance', 'Mode', 'Status'].join(','),
        ...list.map((b) => {
          const isVoided = String(b.status || '').toLowerCase() === 'voided';
          const amt = isVoided ? 0 : b.amount;
          const paid = isVoided ? 0 : b.paid;
          const bal = isVoided ? 0 : b.balance;
          const mode = isVoided ? 'Voided' : (b.mode || 'Pending');
          return [store.formatDisplayDate(b.date), b.patient_name, b.title, amt, paid, bal, mode, b.status || ''].map(sec.safeCsvCell).join(',');
        })
      ];
    } else if (mod === 'lab') {
      const orders = await db.listLabOrdersWithFiles(d1, tenantId);
      const list = orders.filter((o) => inDateRange(o.date, range));
      lines = [
        ['ID', 'Date', 'Patient', 'Lab', 'Title', 'Tooth', 'Allotted X-Rays', 'Cost', 'Status', 'Notes'].join(','),
        ...list.map((o) => [o.id, store.formatDisplayDate(o.date), o.patientName, o.labName, o.title, o.tooth || '', (o.allottedFiles || []).length, o.cost || 0, o.status, o.message].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'followups') {
      const rows = locFilter
        ? await d1.prepare(
          `SELECT c.*, COALESCE(p.mobile, '') AS patient_mobile, COALESCE(p.location_name, '') AS location_name
           FROM consultations c
           JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
           WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND p.active = 1 AND p.location_id = ?
           ORDER BY c.rowid DESC`
        ).bind(tenantId, locFilter).all()
        : await d1.prepare(
          `SELECT c.*, COALESCE(p.mobile, '') AS patient_mobile, COALESCE(p.location_name, '') AS location_name
           FROM consultations c
           LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
           WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND (p.id IS NULL OR p.active != 0)
           ORDER BY c.rowid DESC`
        ).bind(tenantId).all();
      const list = (rows.results || [])
        .map((c) => ({ ...db.rowToConsultation(c), followupDate: store.normalizeDateDDMMYYYY(c.followup_date, env), mobile: c.patient_mobile || '', locationName: c.location_name || '' }))
        .filter((c) => inDateRange(c.followupDate, range))
        .sort((a, b) => store.compareAppointmentsChronological({ date: a.followupDate, time: '' }, { date: b.followupDate, time: '' }));
      lines = [
        ['ID', 'FollowUpDate', 'ConsultationDate', 'Patient', 'Mobile', 'Branch', 'Chart', 'Status'].join(','),
        ...list.map((c) => [c.id, store.formatDisplayDate(c.followupDate), store.formatDisplayDate(c.date), c.patientName, c.mobile, c.locationName, c.selectChart, c.status].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'expense') {
      const rows = await d1.prepare(`SELECT date, category, vendor, amount, mode, notes FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const list = (rows.results || []).filter((e) => inDateRange(e.date, range));
      lines = [
        ['Date', 'Category', 'Vendor', 'Amount', 'Mode', 'Notes'].join(','),
        ...list.map((e) => [store.formatDisplayDate(e.date), e.category, e.vendor, e.amount, e.mode, e.notes].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'inventory') {
      const rows = await d1.prepare(`SELECT sku, name, category, batch_no, expiry_date, unit_cost, supplier_name, stock, unit, reorder_level, status FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      lines = [
        ['SKU', 'Item', 'Category', 'Batch', 'Expiry', 'UnitCost', 'Supplier', 'Stock', 'Unit', 'ReorderLevel', 'Status'].join(','),
        ...(rows.results || []).map((it) => [it.sku || '', it.name || '', it.category || '', it.batch_no || '', it.expiry_date ? store.formatDisplayDate(it.expiry_date) : '', Number(it.unit_cost || 0), it.supplier_name || '', Number(it.stock || 0), it.unit || '', Number(it.reorder_level || 5), it.status || ''].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'consultation') {
      const rows = await d1.prepare(
        `SELECT COALESCE(p.full_name, dp.patient_id) AS patient_name, dp.teeth, dp.name, dp.cost, dp.discount, dp.total, dp.notes
         FROM dental_procedures dp LEFT JOIN patients p ON p.tenant_id = dp.tenant_id AND p.id = dp.patient_id
         WHERE dp.tenant_id = ?
         ORDER BY dp.rowid DESC`
      ).bind(tenantId).all();
      lines = [
        ['Patient', 'Tooth', 'Procedure', 'Cost', 'Discount', 'Net', 'Notes'].join(','),
        ...(rows.results || []).map((r) => [r.patient_name, r.teeth || '', r.name || '', Number(r.cost || 0), Number(r.discount || 0), Number(r.total || 0), r.notes || ''].map(sec.safeCsvCell).join(','))
      ];
    } else {
      const rows = await d1.prepare(`SELECT file_number, full_name, gender, mobile, email, location_name, added_date, active FROM patients WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const list = (rows.results || []).filter((p) => inDateRange(p.added_date, range));
      lines = [
        ['FileNumber', 'FullName', 'Gender', 'Mobile', 'Email', 'Location', 'AddedDate', 'Active'].join(','),
        ...list.map((p) => [p.file_number, p.full_name, formatGenderLabel(p.gender), p.mobile, p.email, p.location_name, store.formatDisplayDate(p.added_date), p.active !== 0 ? 'Active' : 'Deactive'].map(sec.safeCsvCell).join(','))
      ];
    }
    return finish(new Response('\uFEFF' + lines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${mod}-report.csv"`,
        'Cache-Control': 'no-store'
      }
    }), { isHtml: false });
  }

  if (REPORT_MODULE_ROUTES[pathname]) {
    const mod = REPORT_MODULE_ROUTES[pathname];
    if ((mod === 'billing' || mod === 'financial' || mod === 'payment' || mod === 'expense' || mod === 'patient') && !canAccessFinanceReports(actor)) {
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error m-3" role="alert">Owner, doctor, or admin access required for this report.</div>`, 403));
    }
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const range = parseReportDateFilter(query);
    if (range.invalid) {
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error m-3" role="alert">Start date cannot be after end date. Please choose a valid date range.</div>`, 400));
    }
    const state = db.createBlankStateSkeleton(doctorMeta);
    if (mod === 'patient') {
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildReportModuleHtml(mod, readPartial, range)));
    }
    if (mod === 'appointment') {
      const [apptRes, checkinRes] = await d1.batch([
        locFilter
          ? d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND location_id = ? ORDER BY rowid ASC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
        d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId)
      ]);
      state.appointments = (apptRes.results || []).map(db.rowToAppointment)
        .filter((a) => inDateRange(a.date, range))
        .sort(store.compareAppointmentsChronological);
      state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    } else if (mod === 'followups') {
      const [consRes, pRes, apptRes, checkinRes] = await d1.batch([
        locFilter
          ? d1.prepare(`SELECT c.* FROM consultations c JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND p.active = 1 AND p.location_id = ? ORDER BY c.rowid DESC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT c.* FROM consultations c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid DESC`).bind(tenantId),
        locFilter
          ? d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ? ORDER BY rowid DESC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tenantId),
        locFilter
          ? d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND location_id = ? ORDER BY rowid ASC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
        d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId)
      ]);
      state.patients = (pRes.results || []).map(db.rowToPatient);
      const pMap = new Map(state.patients.map((p) => [String(p.id), p]));
      state.consultations = (consRes.results || [])
        .map(db.rowToConsultation)
        .map((co) => {
          const pat = pMap.get(String(co.patientId));
          const normFollow = store.normalizeDateDDMMYYYY(co.followupDate, env);
          return {
            ...co,
            followupDate: normFollow,
            mobile: pat ? pat.mobile : '',
            locationName: pat ? pat.locationName : ''
          };
        })
        .filter((co) => Boolean(co.followupDate) && inDateRange(co.followupDate, range))
        .sort((a, b) => store.compareAppointmentsChronological({ date: a.followupDate, time: '' }, { date: b.followupDate, time: '' }));
      state.appointments = (apptRes.results || []).map(db.rowToAppointment)
        .filter((a) => inDateRange(a.date, range))
        .sort(store.compareAppointmentsChronological);
      state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    } else if (mod === 'billing' || mod === 'financial' || mod === 'payment') {
      const pendingOnly = query.pendingOnly === '1' || String(query.pendingOnly || '').toLowerCase() === 'true';
      const billingState = await loadBillingReportState(d1, tenantId, doctorMeta, locFilter, range);
      billingState.reportBillingMeta = {
        ssrBilling: false,
        locationId: locFilter || '',
        fromDate: range.fromStr || '',
        toDate: range.toStr || '',
        pendingOnly
      };
      return finish(sendPartialHtml(createViews(billingState, TOKENS_CSS, env).buildReportModuleHtml(mod, readPartial, range)));
    } else if (mod === 'lab') {
      const orders = await db.listLabOrdersWithFiles(d1, tenantId);
      await hydrateLabDueDates(d1, tenantId, orders);
      state.labOrders = orders.filter((o) => inDateRange(o.date, range));
    } else if (mod === 'expense') {
      const r = await d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.expensesList = (r.results || []).map(db.rowToExpense).filter((e) => inDateRange(e.date, range));
    } else if (mod === 'inventory') {
      const r = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.inventoryList = (r.results || []).map((row) => ({
        ...db.rowToInventory(row),
        unitCost: store.roundCurrency(Math.max(0, Number(row.unit_cost || 0))),
        batchNo: String(row.batch_no || ''),
        expiryDate: String(row.expiry_date || ''),
        supplierName: String(row.supplier_name || '')
      }));
    } else if (mod === 'checkin') {
      const r = await d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      state.checkins = (r.results || []).map(db.rowToCheckin);
    } else {
      const [procRes, pRes] = await d1.batch([
        d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId),
        d1.prepare(`SELECT id, full_name FROM patients WHERE tenant_id = ?`).bind(tenantId)
      ]);
      state.dentalProcedures = (procRes.results || []).map(db.rowToDentalProcedure);
      state.patients = (pRes.results || []).map((r) => ({ id: String(r.id), fullName: String(r.full_name || '') }));
    }
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildReportModuleHtml(mod, readPartial, range)));
  }

  return null;
}

module.exports = { handleReportRoutes };
