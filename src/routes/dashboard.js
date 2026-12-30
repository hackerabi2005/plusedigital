const store = require('../../lib/store');
const { buildDayScrollHtml } = require('../../lib/views');
const sec = require('../security');
const db = require('../db');
const waitlistDb = require('../data/waitlist');
const {
  TOKENS_CSS,
  COUNTRY_CITY_STATE_JSON,
  STATES_JSON,
  CITIES_JSON,
  INSTAFEES_JSON,
  ENABLE_PAYMENT_JSON,
  PROFILE_SUB_ROUTES,
  PARTIAL_ROUTES,
  esc,
  createViews,
  readPage,
  readPartial,
  sendStaticPage,
  sendStaticPartial,
  sendHtml,
  sendPartialHtml,
  sendRawJson,
  sendJson,
  sendPlain,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  getRawPatientId,
  attachKpiHeader,
  formatDateAndTime,
  buildDashboardKpiStripHtml
} = require('./shared');
const {
  getBlockedSlotsForDate,
  loadTenantTimings,
  hydrateClinicTimingsScript,
  getBookedTimesForDate,
  findNextAvailableDateAndSlot,
  loadDayStripStats
} = require('./schedule');
const { isLabOrderOverdue } = require('./lab');

function computeTenantInventoryCounts(rows, todayDt) {
  let lowStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  const baseMs = todayDt && !Number.isNaN(todayDt.getTime())
    ? new Date(todayDt.getFullYear(), todayDt.getMonth(), todayDt.getDate()).getTime()
    : Date.now();
  for (const r of rows || []) {
    const qty = Math.max(0, Number(r.stock || 0));
    const reorder = Number(r.reorder_level ?? 5);
    if (qty <= reorder) lowStockCount += 1;
    const rawExp = String(r.expiry_date || '').trim();
    if (rawExp) {
      const isoM = rawExp.match(/^(\d{4})-(\d{2})-(\d{2})$/);
      const expDt = isoM
        ? new Date(Number(isoM[1]), Number(isoM[2]) - 1, Number(isoM[3]))
        : store.parseDDMMYYYY(rawExp);
      if (expDt && !Number.isNaN(expDt.getTime())) {
        const diffDays = Math.floor((new Date(expDt.getFullYear(), expDt.getMonth(), expDt.getDate()).getTime() - baseMs) / 86400000);
        if (diffDays < 0) expiredCount += 1;
        else if (diffDays <= 60) expiringSoonCount += 1;
      }
    }
  }
  return { expiredCount, expiringSoonCount, lowStockCount };
}

function replaceSkeletonInside(html, containerId, replacement) {
  const re = new RegExp(
    `(<div\\b[^>]*\\bid="${containerId}"[^>]*>)\\s*<div class="p-3">(?:\\s*<div class="ui-loading-skeleton[^"]*"[^>]*><\\/div>)+\\s*<\\/div>`,
    'i'
  );
  return html.replace(re, (_, openTag) => `${openTag}${replacement}`);
}

async function loadTenantRecalls(d1, tenantId, env, { days = 30, limit = 50, locFilter = '' } = {}) {
  const todayStr = store.getClinicTodayDDMMYYYY(env);
  const todayDt = store.parseDDMMYYYY(todayStr);
  const [res, procRes] = await Promise.all([
    locFilter
      ? d1.prepare(
          `SELECT c.id AS consultation_id, c.patient_id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS patient_name,
                  p.mobile, p.file_number, p.location_id, p.location_name, c.followup_date
           FROM consultations c
           JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
           WHERE c.tenant_id = ? AND c.followup_date != '' AND p.active = 1 AND p.location_id = ?
           ORDER BY c.rowid DESC`
        ).bind(tenantId, locFilter).all()
      : d1.prepare(
          `SELECT c.id AS consultation_id, c.patient_id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS patient_name,
                  p.mobile, p.file_number, p.location_id, p.location_name, c.followup_date
           FROM consultations c
           JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
           WHERE c.tenant_id = ? AND c.followup_date != '' AND p.active = 1
           ORDER BY c.rowid DESC`
        ).bind(tenantId).all(),
    d1.prepare(
      `SELECT dp.id, dp.patient_id, dp.name, dp.notes, p.full_name, p.mobile, p.file_number, p.location_id, p.location_name, p.last_visit_date
       FROM dental_procedures dp
       JOIN patients p ON p.tenant_id = dp.tenant_id AND p.id = dp.patient_id
       WHERE dp.tenant_id = ? AND p.active = 1${locFilter ? ' AND p.location_id = ?' : ''}
       ORDER BY dp.rowid DESC LIMIT 500`
    ).bind(...(locFilter ? [tenantId, locFilter] : [tenantId])).all()
  ]);
  const seen = new Set();
  const seenKey = new Set();
  const list = [];
  for (const r of (res.results || [])) {
    const pid = String(r.patient_id || '');
    if (!pid || seen.has(pid)) continue;
    const fuStr = store.normalizeDateDDMMYYYY(r.followup_date, env);
    const fuDt = store.parseDDMMYYYY(fuStr);
    if (!fuDt || Number.isNaN(fuDt.getTime()) || !todayDt) continue;
    const daysDelta = Math.round((fuDt.getTime() - todayDt.getTime()) / 86400000);
    if (daysDelta > days) continue;
    seen.add(pid);
    seenKey.add(`${pid}:followup`);
    list.push({
      patientId: pid,
      patientName: String(r.patient_name || 'Patient'),
      mobile: String(r.mobile || ''),
      fileNumber: String(r.file_number || ''),
      followupDate: fuStr,
      followupDisplay: store.formatDisplayDate(fuStr),
      daysDelta,
      status: daysDelta < 0 ? 'overdue' : (daysDelta === 0 ? 'today' : 'upcoming'),
      source: 'consultation',
      recallType: 'Follow-Up',
      consultationId: String(r.consultation_id || ''),
      locationId: String(r.location_id || 'loc-1'),
      locationName: String(r.location_name || '')
    });
  }
  const AUTO_RULES = [
    { re: /extract/i, type: 'Post-Extraction Review', key: 'extraction', offsetDays: 7 },
    { re: /scaling|prophylax|cleaning/i, type: '6-Mo Scaling Recall', key: 'scaling', offsetDays: 180 },
    { re: /ortho|braces|aligner/i, type: 'Ortho Adjustment', key: 'ortho', offsetDays: 28 },
    { re: /implant/i, type: 'Implant Check', key: 'implant', offsetDays: 90 }
  ];
  for (const pr of (procRes.results || [])) {
    const pid = String(pr.patient_id || '');
    const pName = String(pr.name || '');
    const rule = AUTO_RULES.find((ru) => ru.re.test(pName));
    if (!pid || !rule || seenKey.has(`${pid}:${rule.key}`)) continue;
    const noteDateMatch = String(pr.notes || '').match(/\b(\d{1,2}\/\d{1,2}\/\d{4}|\d{4}-\d{2}-\d{2})\b/);
    const baseStr = noteDateMatch ? store.normalizeDateDDMMYYYY(noteDateMatch[1], env) : store.normalizeDateDDMMYYYY(pr.last_visit_date || '', env);
    const baseDt = baseStr ? store.parseDDMMYYYY(baseStr) : null;
    if (!baseDt || Number.isNaN(baseDt.getTime()) || !todayDt) continue;
    const dueDt = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + rule.offsetDays);
    const daysDelta = Math.round((dueDt.getTime() - todayDt.getTime()) / 86400000);
    if (daysDelta > days) continue;
    const fuStr = `${String(dueDt.getDate()).padStart(2, '0')}/${String(dueDt.getMonth() + 1).padStart(2, '0')}/${dueDt.getFullYear()}`;
    seenKey.add(`${pid}:${rule.key}`);
    list.push({
      patientId: pid,
      patientName: String(pr.full_name || 'Patient'),
      mobile: String(pr.mobile || ''),
      fileNumber: String(pr.file_number || ''),
      followupDate: fuStr,
      followupDisplay: store.formatDisplayDate(fuStr),
      daysDelta,
      status: daysDelta < 0 ? 'overdue' : (daysDelta === 0 ? 'today' : 'upcoming'),
      source: 'auto',
      recallType: rule.type,
      consultationId: '',
      locationId: String(pr.location_id || 'loc-1'),
      locationName: String(pr.location_name || '')
    });
  }
  list.sort((a, b) => a.daysDelta - b.daysDelta);
  return { today: todayStr, total: list.length, recalls: list.slice(0, limit) };
}

async function enrichQueueWithLabAndNoShow(d1, tenantId, state) {
  if (!state) return state;
  const [labRes, nsRes] = await d1.batch([
    d1.prepare(`SELECT patient_id, title, status FROM lab_orders WHERE tenant_id = ?`).bind(tenantId),
    d1.prepare(`SELECT patient_id, COUNT(*) AS cnt FROM appointments WHERE tenant_id = ? AND lower(status) IN ('no-show', 'no show') GROUP BY patient_id`).bind(tenantId)
  ]);
  const unreadyByPid = new Map();
  for (const r of labRes.results || []) {
    const pid = String(r.patient_id || '');
    const st = String(r.status || '').toLowerCase();
    if (!pid || st === 'ready' || st === 'fitted' || st === 'delivered' || st === 'received' || st === 'completed' || st === 'cancelled') continue;
    unreadyByPid.set(pid, String(r.title || 'Lab work'));
  }
  const nsByPid = new Map((nsRes.results || []).map((r) => [String(r.patient_id), Number(r.cnt || 0)]));
  const crownRe = /crown|bridge|fit|cement|denture|prosthe|try-?in/i;
  const apply = (row) => {
    if (!row) return;
    const pid = String(row.patientId || '');
    const ns = nsByPid.get(pid) || 0;
    row.noShowCount = ns;
    const treat = String(row.treatment || '');
    if (crownRe.test(treat) && unreadyByPid.has(pid)) {
      row.labWarning = `Lab not ready: ${unreadyByPid.get(pid)}`;
    }
  };
  (state.appointments || []).forEach(apply);
  (state.checkins || []).forEach(apply);
  return state;
}

async function handleDashboardRoutes({ request, env, d1, tenantId, doctorMeta, hasFileStorage, pathname, query, method, activeKey, finish }) {
  async function buildDashboardCheckinOobHtml(locFilter, scopeAll) {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const homeData = await db.loadDashboardHomeState(d1, tenantId, doctorMeta, anchorDate, locFilter);
    const views = createViews(homeData.state, TOKENS_CSS, env);
    let scheduleHtml;
    if (scopeAll) {
      const allApptsRes = locFilter
        ? await d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter).all()
        : await d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId).all();
      const allState = { ...homeData.state, appointments: (allApptsRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological) };
      await db.loadSchedulePatientsAndConditions(d1, tenantId, allState);
      scheduleHtml = createViews(allState, TOKENS_CSS, env).buildTodayAppointmentsHtml(readPartial, undefined);
    } else {
      scheduleHtml = views.buildTodayAppointmentsHtml(readPartial, anchorDate);
    }
    const checkinsHtml = views.buildTodayCheckinsHtml();
    const kpiHtml = buildDashboardKpiStripHtml(homeData.kpis, doctorMeta).replace(
      'id="dentagramDashboardKpis"',
      'id="dentagramDashboardKpis" hx-swap-oob="outerHTML"'
    );
    const oob = [
      `<div id="todayAppointment" hx-swap-oob="innerHTML">${scheduleHtml}</div>`,
      `<div id="todayCheckin" hx-swap-oob="innerHTML">${checkinsHtml}</div>`,
      kpiHtml
    ].join('\n');
    return { oob, kpis: homeData.kpis, count: homeData.state.checkins.length };
  }

  if (pathname === '/api/offline-schedule' && method === 'GET') {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const res = await d1.prepare(
      `SELECT id, time, title, mobile, status, doctor_name, chair_label, treatment, date
       FROM appointments WHERE tenant_id = ? AND date = ? AND lower(status) != 'cancelled'
       ORDER BY rowid ASC`
    ).bind(tenantId, todayStr).all();
    const appointments = (res.results || []).map((r) => ({
      id: String(r.id || ''),
      time: String(r.time || ''),
      patientName: String(r.title || ''),
      mobile: String(r.mobile || ''),
      status: String(r.status || 'Confirmed'),
      doctorName: String(r.doctor_name || ''),
      chairLabel: String(r.chair_label || ''),
      title: String(r.treatment || 'Consultation')
    }));
    return finish(sendJson({ ok: true, tenantId, date: todayStr, appointments }));
  }

  if (pathname === '/api/dashboard/activity') {
    const locId = query.locationId || query.location || 'all';
    const activity = await db.loadDashboardActivityOnly(d1, tenantId, locId, env);
    return finish(sendJson({ ok: true, locationId: locId, ...activity }));
  }

  if (pathname === '/api/dashboard/kpis' || pathname === '/home/kpis') {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const locId = query.locationId || query.location || 'all';
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, anchorDate, locId);
    const kpiHtml = buildDashboardKpiStripHtml(kpis, doctorMeta);
    if (pathname === '/home/kpis' && !isJsonRequest(request, query)) {
      return finish(sendPartialHtml(kpiHtml));
    }
    return finish(sendJson({
      ok: true,
      today: anchorDate,
      todayDisplay: store.formatDisplayDate(anchorDate),
      locationId: kpis.locationId,
      currencyCode: doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE,
      currencySymbol: doctorMeta.currencySymbol || '₹',
      kpis,
      html: kpiHtml
    }));
  }

  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const todayDt = store.parseDDMMYYYY(anchorDate);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const apptStmt = locFilter
      ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, anchorDate, locFilter)
      : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, anchorDate);
    const [kpis, timingsList, allBlocked, todayApptRes, labRes, invRes, recallData, onboardRes, dueCntRes] = await Promise.all([
      db.loadDashboardKpisOnly(d1, tenantId, anchorDate, locFilter),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      apptStmt.all(),
      d1.prepare(`SELECT id, status, due_date FROM lab_orders WHERE tenant_id = ?`).bind(tenantId).all(),
      d1.prepare(`SELECT stock, reorder_level, expiry_date FROM inventory WHERE tenant_id = ?`).bind(tenantId).all(),
      loadTenantRecalls(d1, tenantId, env, { days: 30, limit: 5, locFilter }),
      d1.batch([
        d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = 'appointmentTimingsList'`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments WHERE tenant_id = ? AND lower(status) != 'cancelled'`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM consultations WHERE tenant_id = ?`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided'`).bind(tenantId)
      ]),
      d1.prepare(`SELECT COUNT(DISTINCT patient_id) AS cnt FROM patient_bills WHERE tenant_id = ? AND balance > 0 AND lower(status) != 'voided'`).bind(tenantId).first()
    ]);
    const todayAppts = (todayApptRes.results || []).map(db.rowToAppointment);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, anchorDate, locFilter);
    const slotInfo = getBookedTimesForDate(todayAppts, anchorDate, env, dayBlocked, timingsList);
    let nextAvailableDate = anchorDate;
    let nextAvailableSlot = slotInfo.nextOpenSlot;
    if (!nextAvailableSlot) {
      const rollover = await findNextAvailableDateAndSlot(d1, tenantId, anchorDate, locFilter, env, allBlocked, timingsList);
      nextAvailableDate = rollover.date;
      nextAvailableSlot = rollover.nextOpenSlot;
    }
    const overdueLabCount = (labRes.results || []).filter((r) => isLabOrderOverdue({ status: r.status, dueDate: r.due_date }, todayDt)).length;
    const invSummary = computeTenantInventoryCounts(invRes.results || [], todayDt);
    const cntAt = (idx) => Number((onboardRes[idx] && onboardRes[idx].results && onboardRes[idx].results[0] && onboardRes[idx].results[0].cnt) || 0);
    const onboarding = {
      timingsConfigured: cntAt(0) > 0,
      hasPatients: cntAt(1) > 0,
      hasAppointments: cntAt(2) > 0,
      hasConsultations: cntAt(3) > 0,
      hasInvoices: cntAt(4) > 0
    };
    const completedCount = Object.values(onboarding).filter(Boolean).length;
    onboarding.completedCount = completedCount;
    onboarding.totalSteps = 5;
    onboarding.allDone = completedCount === 5;
    const totalSlots = slotInfo.slots.length;
    const bookedSlots = slotInfo.bookedTimes.length;
    const openSlots = Math.max(0, totalSlots - bookedSlots - slotInfo.blockedTimes.length);
    return finish(sendJson({
      ok: true,
      today: anchorDate,
      todayDisplay: store.formatDisplayDate(anchorDate),
      locationId: kpis.locationId,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      currencyCode: doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE,
      currencySymbol: doctorMeta.currencySymbol || '₹',
      kpis,
      slots: {
        total: totalSlots,
        booked: bookedSlots,
        open: openSlots,
        nextOpenSlot: slotInfo.nextOpenSlot,
        nextAvailableDate,
        nextAvailableSlot
      },
      dueCount: Number((dueCntRes && dueCntRes.cnt) || 0),
      overdueLabCount,
      expiredCount: invSummary.expiredCount,
      expiringSoonCount: invSummary.expiringSoonCount,
      lowStockCount: invSummary.lowStockCount,
      recallCount: recallData.total,
      recalls: recallData.recalls,
      onboarding,
      doctor: {
        id: doctorMeta.userId,
        name: doctorMeta.name,
        clinicName: doctorMeta.clinicName,
        dialCode: doctorMeta.dialCode,
        branchCount: (doctorMeta.locations || []).length,
        locations: doctorMeta.locations || []
      }
    }));
  }

  if (pathname === '/api/recalls' && method === 'GET') {
    const days = Math.min(365, Math.max(1, parseInt(query.days || '30', 10) || 30));
    const limit = Math.min(200, Math.max(1, parseInt(query.limit || '50', 10) || 50));
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const data = await loadTenantRecalls(d1, tenantId, env, { days, limit, locFilter });
    return finish(sendJson({
      ok: true,
      today: data.today,
      dialCode: doctorMeta.dialCode,
      count: data.total,
      recalls: data.recalls
    }));
  }

  if (pathname === '/home/search' || pathname === '/search') {
    return finish(sendStaticPage('search.html', activeKey, doctorMeta));
  }

  if (pathname === '/' || pathname === '/home' || pathname === '/home/index') {
    const anchorDate = store.getClinicAnchorDateDDMMYYYY(env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [{ state, activeCount, kpis }, timingsList, allBlocked] = await Promise.all([
      db.loadDashboardHomeState(d1, tenantId, doctorMeta, anchorDate, locFilter),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const dayStats = await loadDayStripStats(d1, tenantId, 0, locFilter, env, timingsList, allBlocked);
    state.appointmentTimingsList = timingsList;
    state.blockedSlots = getBlockedSlotsForDate(allBlocked, anchorDate, locFilter);
    await enrichQueueWithLabAndNoShow(d1, tenantId, state);
    const views = createViews(state, TOKENS_CSS, env);
    const rawLocs = Array.isArray(doctorMeta.locations) && doctorMeta.locations.length
      ? doctorMeta.locations
      : [{ id: 'loc-1', name: 'Main Clinic' }];
    const seenLocNames = new Set();
    const uniqueLocs = rawLocs.filter((l) => {
      const k = String((l && l.name) || 'Main Clinic').trim().toLowerCase();
      if (!k || seenLocNames.has(k)) return false;
      seenLocNames.add(k);
      return true;
    });
    const locOptions = uniqueLocs
      .map((l, idx) => `<option value="${esc(l.id)}"${(locFilter ? String(l.id) === locFilter : idx === 0) ? ' selected' : ''}>${esc(l.name)}</option>`)
      .join('');
    const branchFilterOptions = `<option value="all"${!locFilter ? ' selected' : ''}>All Clinic Branches</option>` +
      uniqueLocs
        .map((l) => `<option value="${esc(l.id)}"${locFilter && String(l.id) === locFilter ? ' selected' : ''}>${esc(l.name)}</option>`)
        .join('');
    const hideBranchFilter = uniqueLocs.length <= 1;
    let html = readPage('home_index.html');
    if (hideBranchFilter) {
      html = html.replace('<div class="ui-branch-group">', '<div class="ui-branch-group d-none" hidden>');
    }
    const todayBreakdown = views.buildTodayBreakdown(anchorDate);
    const avgWaitBadgeCls = todayBreakdown.avgWaitMins >= 30
      ? 'ui-badge-error'
      : (todayBreakdown.avgWaitMins >= 15 ? 'ui-badge-warning' : 'ui-badge-neutral');
    const avgWaitHtml = todayBreakdown.avgWaitMins !== null
      ? `<span id="todayQueueAvgWait" class="ui-badge ${avgWaitBadgeCls} ui-text-xs tabular-nums"><i class="${todayBreakdown.avgWaitMins >= 30 ? 'fas fa-exclamation-triangle' : 'far fa-clock'}" aria-hidden="true"></i> Avg wait ${todayBreakdown.avgWaitMins}m</span>`
      : `<span id="todayQueueAvgWait" class="ui-badge ui-badge-neutral ui-text-xs tabular-nums d-none">Avg wait 0m</span>`;
    html = html
      .replace(/<select id="dashboardBranchFilter"[^>]*>[\s\S]*?<\/select>/i, `<select id="dashboardBranchFilter" class="form-control form-control-sm ui-branch-select" data-clinic-locations="all" data-loc-hydrated="1" aria-label="Filter dashboard by clinic branch">${branchFilterOptions}</select>`)
      .replace('<div id="divalertApptNotification"></div>', `<div id="divalertApptNotification"></div>\n      ${buildDashboardKpiStripHtml(kpis, doctorMeta)}`)
      .replace(/<span id="todayQueueSummary"[^>]*>[\s\S]*?<\/span>/i, `<span id="todayQueueSummary" class="ui-badge ui-badge-neutral ui-text-xs tabular-nums">${todayBreakdown.done} done &middot; ${todayBreakdown.waiting} waiting &middot; ${todayBreakdown.upcoming} upcoming</span>`)
      .replace(/<span id="todayQueueAvgWait"[^>]*>[\s\S]*?<\/span>/i, avgWaitHtml)
      .replace(/<span class="badge badge-pill todaysSchedule tabular-nums">[^<]*<\/span>/i, `<span class="badge badge-pill todaysSchedule tabular-nums">${kpis.todayAppointments}</span>`)
      .replace(/<span class="badge badge-pill todayCheckInCount tabular-nums">[^<]*<\/span>/i, `<span class="badge badge-pill todayCheckInCount tabular-nums">${kpis.checkinsCount}</span>`)
      .replace(/<select class="form-control" id="Lname2" name="Location">[\s\S]*?<\/select>/i, `<select class="form-control" id="Lname2" name="Location">${locOptions}</select>`)
      .replace(/<span class="TsDoctorName small">[^<]*<\/span>/i, `<span class="TsDoctorName small">${esc(doctorMeta.name)}</span>`)
      .replace(/<div class="d-flex flex-nowrap text-center DayScrollContainer"[^>]*>[\s\S]*?<\/div>/i, `<div class="d-flex flex-nowrap text-center DayScrollContainer ui-flex-auto ui-min-w-0 ui-overflow-auto-x">${buildDayScrollHtml(0, env, dayStats)}</div>`)
      .replace('<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv"></div>', `<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv">${views.buildAppointmentTimingsHtml(anchorDate)}</div>`);
    html = replaceSkeletonInside(html, 'todayAppointment', views.buildTodayAppointmentsHtml(readPartial, anchorDate));
    html = replaceSkeletonInside(html, 'todayCheckin', views.buildTodayCheckinsHtml());
    html = html.replace(/<span id="recentActivityCount"[^>]*>[^<]*<\/span>/i, `<span id="recentActivityCount" class="badge badge-pill badge-secondary no-dot tabular-nums">${activeCount}</span>`);
    html = replaceSkeletonInside(html, 'recentActivity', views.buildRecentActivityHtml(activeCount));
    html = html.replace('</body>', `${hydrateClinicTimingsScript(timingsList)}\n</body>`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/profileview' || pathname === '/home/profileview') {
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    const savedDisplay = lastSavedAt ? (() => {
      try {
        return new Intl.DateTimeFormat('en-GB', {
          timeZone: (env && env.CLINIC_TIMEZONE) || 'Asia/Kolkata',
          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
        }).format(new Date(lastSavedAt)).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase()) + ' IST';
      } catch { return String(lastSavedAt); }
    })() : '—';
    const html = readPage('profileview.html')
      .replace(/(<div id="metricPatients"[^>]*>)&mdash;(<\/div>)/, `$1${counts.patients}$2`)
      .replace(/(<div id="metricAppointments"[^>]*>)&mdash;(<\/div>)/, `$1${counts.appointments}$2`)
      .replace(/(<div id="metricLabOrders"[^>]*>)&mdash;(<\/div>)/, `$1${counts.labOrders}$2`)
      .replace(/(<div id="metricSavedAt"[^>]*>)&mdash;(<\/div>)/, `$1${esc(savedDisplay)}$2`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (PROFILE_SUB_ROUTES[pathname]) {
    const section = PROFILE_SUB_ROUTES[pathname];
    let state;
    if (section === 'usage') {
      state = await db.getUsageState(d1, tenantId, doctorMeta);
    } else if (section === 'expenses') {
      state = db.createBlankStateSkeleton(doctorMeta);
      const r = await d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.expensesList = (r.results || []).map(db.rowToExpense);
    } else if (section === 'inventory') {
      state = db.createBlankStateSkeleton(doctorMeta);
      const r = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.inventoryList = (r.results || []).map(db.rowToInventory);
    } else {
      state = db.createBlankStateSkeleton(doctorMeta);
      state.doctor = doctorMeta;
    }
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendHtml(views.renderProfileSubPage(section, readPage), 200, activeKey, doctorMeta));
  }

  if (pathname === '/home/getdoctor') {
    return finish(sendPartialHtml(`<select id="DoctorID" name="DoctorID" class="form-control form-control-sm"><option value="${esc(doctorMeta.userId)}" selected>${esc(doctorMeta.name)}</option></select>`));
  }
  if (PARTIAL_ROUTES[pathname]) return finish(sendStaticPartial(PARTIAL_ROUTES[pathname], activeKey, doctorMeta));

  if (pathname === '/patient/locationget') {
    return finish(sendJson((doctorMeta.locations || []).map((l) => ({ value: l.id, text: l.name }))));
  }
  if (pathname === '/patient/groupget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'groupsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((g) => ({ value: String(g.id), text: g.name }))));
  }
  if (pathname === '/patient/referredbyget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'referralsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((r) => ({ value: String(r.id), text: r.name }))));
  }
  if (pathname === '/patient/conditionsget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'medicalConditionsMaster' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((m) => ({ value: String(m.id), text: m.name }))));
  }
  if (pathname === '/patient/getconsentlist') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'consentsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list));
  }
  if (pathname === '/home/countrycitystate') return finish(sendRawJson(COUNTRY_CITY_STATE_JSON));
  if (pathname === '/home/getstates') return finish(sendRawJson(STATES_JSON));
  if (pathname === '/home/getcities') return finish(sendRawJson(CITIES_JSON));
  if (pathname === '/patient/getcountryid') return finish(sendRawJson('1'));

  if (pathname === '/report/homeweekly2') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const activity = await db.loadDashboardActivityOnly(d1, tenantId, locFilter, env);
    return finish(sendJson(activity));
  }
  if (pathname === '/home/getappointmentdays') {
    const startOff = parseInt(query.start || '0', 10) || 0;
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const dayStats = await loadDayStripStats(d1, tenantId, startOff, locFilter, env);
    return finish(sendPartialHtml(buildDayScrollHtml(startOff, env, dayStats)));
  }
  if (pathname === '/home/getappointmenttimings' || pathname === '/calendar/getappointmenttimingscalendar') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [rows, timingsList, allBlocked] = await Promise.all([
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normDate).all()
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate).all(),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (rows.results || []).map(db.rowToAppointment);
    state.appointmentTimingsList = timingsList;
    state.blockedSlots = getBlockedSlotsForDate(allBlocked, normDate, locFilter);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildAppointmentTimingsHtml(normDate, readPartial)));
  }
  if (pathname === '/home/getappointmentdetailspopover') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [apptRes, checkinRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normDate)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate),
      d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, normDate)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPopoverHtml(normDate, query.time)));
  }
  if (pathname === '/home/todayappointments') {
    const scopeAll = String(query.scope || '').toLowerCase() === 'all';
    const normFilter = scopeAll ? '' : store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    let apptStmt;
    if (normFilter && locFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normFilter);
    } else if (normFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normFilter);
    } else if (locFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter);
    } else {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId);
    }
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [apptRes, checkinRes, checkedInApptRes] = await d1.batch([
      apptStmt,
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    state.checkins = db.mergeCheckedInAppointmentsIntoCheckins(
      (checkinRes.results || []).map(db.rowToCheckin),
      (checkedInApptRes.results || []).map(db.rowToAppointment)
    );
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    await enrichQueueWithLabAndNoShow(d1, tenantId, state);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildTodayAppointmentsHtml(readPartial, normFilter || undefined)));
  }
  if (pathname === '/home/todaycheckins') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [chkRes, apptRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.checkins = db.mergeCheckedInAppointmentsIntoCheckins(
      (chkRes.results || []).map(db.rowToCheckin),
      (apptRes.results || []).map(db.rowToAppointment)
    );
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildTodayCheckinsHtml()));
  }
  if (pathname === '/home/getrecentactivity') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [cntRes, rowsRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ? ORDER BY rowid DESC LIMIT 12`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC LIMIT 12`).bind(tenantId)
    ]);
    const totalActive = Number((cntRes.results && cntRes.results[0] && cntRes.results[0].cnt) || 0);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.patients = (rowsRes.results || []).map(db.rowToPatient);
    const resp = sendPartialHtml(createViews(state, TOKENS_CSS, env).buildRecentActivityHtml(totalActive));
    resp.headers.set('X-Active-Patients-Count', String(totalActive));
    return finish(resp);
  }
  if (pathname === '/home/getdeativatepatients') {
    const rows = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 0 ORDER BY rowid DESC`).bind(tenantId).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.patients = (rows.results || []).map(db.rowToPatient);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDeactivatedPatientsHtml()));
  }
  if (pathname === '/home/getnotificationcount') {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const row = locFilter
      ? await d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) NOT LIKE '%cancel%' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, locFilter, todayStr).first()
      : await d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) NOT LIKE '%cancel%' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, todayStr).first();
    return finish(sendJson(Number(row ? row.cnt : 0)));
  }
  if (pathname === '/home/getpatientcheckincount') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [chkRes, apptRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const unified = db.mergeCheckedInAppointmentsIntoCheckins(
      (chkRes.results || []).map(db.rowToCheckin),
      (apptRes.results || []).map(db.rowToAppointment)
    );
    return finish(sendJson(unified.length));
  }
  if (pathname === '/home/getappointmentnotification') {
    const rows = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND lower(status) NOT LIKE '%cancel%' ORDER BY rowid ASC LIMIT 6`).bind(tenantId).all();
    const appts = (rows.results || []).map(db.rowToAppointment);
    const items = appts.map((a) => `<div class="p-2 border-bottom ui-fs-13"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" class="ui-fw-600">${esc(a.title)}</a> — <span class="tabular-nums">${esc(formatDateAndTime(a))}</span> (${esc(a.status)})</div>`).join('')
      || '<div class="p-2 text-muted small">No upcoming appointment alerts.</div>';
    return finish(sendPartialHtml(items));
  }
  if (pathname === '/home/getnextfilenumber') {
    const seq = await d1.prepare(`SELECT next_val FROM id_sequences WHERE tenant_id = ? AND name = 'file_number'`).bind(tenantId).first();
    return finish(sendJson(String((seq ? Number(seq.next_val) : 1000) + 1)));
  }
  if (pathname === '/home/checkduplicatefilenumber') {
    const fn = sec.clampString(query.FileNumber || query.fileNumber || query.filenumber || '', 60);
    if (!fn) return finish(sendJson(''));
    const cleanedPid = db.cleanRawPid(query.patientid || query.patientID);
    const dup = cleanedPid
      ? await d1.prepare(`SELECT file_number FROM patients WHERE tenant_id = ? AND file_number = ? COLLATE NOCASE AND id != ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, fn, tenantId, cleanedPid, cleanedPid).first()
      : await d1.prepare(`SELECT file_number FROM patients WHERE tenant_id = ? AND file_number = ? COLLATE NOCASE LIMIT 1`).bind(tenantId, fn).first();
    return finish(sendJson(dup ? String(dup.file_number) : ''));
  }
  if (pathname === '/home/getinstafees') return finish(sendRawJson(INSTAFEES_JSON));
  if (pathname === '/home/enablepayment') return finish(sendRawJson(ENABLE_PAYMENT_JSON));
  if (pathname === '/home/getpatientpendingbill') {
    const body = method === 'POST' ? await parseBody(request) : {};
    const term = String(query.name || (typeof body === 'string' ? body : body.name) || '').trim().toLowerCase();
    if (!term) return finish(sendJson('0--patient@clinic.local-0.00'));
    const row = await d1.prepare(
      `SELECT p.id, p.mobile, p.email,
              COALESCE((SELECT SUM(MAX(0, b.balance)) FROM patient_bills b WHERE b.tenant_id = p.tenant_id AND b.patient_id = p.id AND lower(b.status) != 'voided'), 0) AS pending
       FROM patients p
       WHERE p.tenant_id = ? AND (p.id = ? OR lower(p.full_name) LIKE ? OR p.mobile = ?)
       LIMIT 1`
    ).bind(tenantId, term, `%${term}%`, term).first();
    if (!row) return finish(sendJson('0--patient@clinic.local-0.00'));
    const pending = Number(row.pending || 0);
    return finish(sendJson(`${row.id}-${row.mobile}-${row.email || 'patient@clinic.local'}-${pending.toFixed(2)}`));
  }

  // Check-in / Check-out (keep query.* fallbacks intact for lib/views.js)
  if (pathname === '/home/patientcheckin') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const cleanedPid = db.cleanRawPid(getRawPatientId(query, body));
    const apptId = sec.clampString(body.appointmentID || body.appointmentId || body.appointmentid || query.appointmentID || query.appointmentId || query.appointmentid || '', 80);
    const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
    const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    if (!cleanedPid) {
      const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND checkin_date = ?`).bind(tenantId, todayStr).first();
      const count = Number(cntRow ? cntRow.cnt : 0);
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, patientId: '', alreadyCheckedIn: false, count }) : sendPlain('False'));
    }
    const pRow = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleanedPid, cleanedPid).first();
    const p = pRow ? db.rowToPatient(pRow) : null;
    if (!p) {
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, patientId: '', alreadyCheckedIn: false, count: 0 }) : sendPlain('False'));
    }
    if (p.active === false) {
      const errMsg = 'Cannot check in a deactivated patient.';
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, error: errMsg }, 400) : sendPlain(errMsg, 400));
    }
    if (apptId) {
      const targetAppt = await d1.prepare(`SELECT id, status FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, apptId).first();
      if (targetAppt) {
        const stLower = String(targetAppt.status || '').trim().toLowerCase();
        if (stLower === 'completed' || stLower === 'cancelled' || stLower === 'no-show' || stLower === 'no show') {
          const errMsg = `Cannot check in an appointment with status "${targetAppt.status}".`;
          return finish(isJsonRequest(request, query) ? sendJson({ ok: false, error: errMsg }, 400) : sendPlain(errMsg, 400));
        }
      }
    }
    const existing = apptId
      ? await d1.prepare(`SELECT check_in_id FROM checkins WHERE tenant_id = ? AND appointment_id = ? AND checkin_date = ? LIMIT 1`).bind(tenantId, apptId, todayStr).first()
      : await d1.prepare(`SELECT check_in_id FROM checkins WHERE tenant_id = ? AND patient_id = ? AND checkin_date = ? LIMIT 1`).bind(tenantId, p.id, todayStr).first();
    let count;
    if (!existing) {
      count = await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(),
        appointmentId: apptId,
        patientId: p.id,
        patientName: p.fullName,
        mobile: p.mobile,
        doctorId: doctorMeta.userId,
        doctorName: doctorMeta.name,
        time: store.getClinicTime12h(),
        checkinDate: todayStr,
        consultationCode: 'dental'
      }, 'count', todayStr);
    } else {
      const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND checkin_date = ?`).bind(tenantId, todayStr).first();
      count = Number(cntRow ? cntRow.cnt : 0);
    }
    if (isHtmx) {
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), locFilter || 'all');
    const resp = isJsonRequest(request, query)
      ? sendJson({ ok: true, patientId: p.id, appointmentId: apptId, alreadyCheckedIn: Boolean(existing), count, kpis })
      : sendPlain('True');
    return finish(attachKpiHeader(resp, kpis));
  }
  if (pathname === '/home/patientcheckout' || pathname === '/home/patientremovecheckin' || pathname === '/home/deletepatientqueue') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const cid = sec.clampString(body.patientCheckInID || body.patientCheckinID || query.patientCheckInID || query.patientCheckinID || '', 80);
    const rawPid = body.patientID || body.patientId || query.patientID || query.patientid || '';
    const apptId = sec.clampString(body.appointmentID || body.appointmentId || query.appointmentID || query.appointmentId || '', 80);
    const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
    const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const count = await db.deleteCheckin(d1, tenantId, { cid, rawPid, appointmentId: apptId, todayIST: todayStr }, true);
    if (isHtmx) {
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), locFilter || 'all');
    const resp = isJsonRequest(request, query) ? sendJson({ ok: true, count, kpis }) : sendPlain('True');
    return finish(attachKpiHeader(resp, kpis));
  }
  if (pathname === '/home/appointmentstatus' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.EventID || body.appointmentId || body.appointmentID || '', 80);
    const rawStatus = sec.clampString(body.status || '', 40);
    const allowed = ['Confirmed', 'Scheduled', 'Checked In', 'In Chair', 'Completed', 'No-Show', 'Cancelled'];
    const status = allowed.find((s) => s.toLowerCase() === rawStatus.toLowerCase());
    if (!id || !status) return finish(sendJson({ ok: false, error: 'Valid appointment ID and status required.' }, 400));
    let appt = null;
    let waitlistMatches = [];
    let cancelledSlot = null;
    if (status === 'Checked In') {
      const apptRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
      if (!apptRow) return finish(sendJson({ ok: false, error: 'Appointment not found.' }, 404));
      const curSt = String(apptRow.status || '').trim().toLowerCase();
      if (curSt === 'completed' || curSt === 'cancelled' || curSt === 'no-show' || curSt === 'no show') {
        return finish(sendJson({ ok: false, error: `Cannot check in an appointment with status "${apptRow.status}".` }, 400));
      }
      await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(),
        appointmentId: String(apptRow.id),
        patientId: String(apptRow.patient_id),
        patientName: String(apptRow.title),
        mobile: String(apptRow.mobile || ''),
        doctorId: doctorMeta.userId,
        doctorName: doctorMeta.name,
        time: store.getClinicTime12h(),
        consultationCode: 'dental'
      }, null, store.getClinicTodayDDMMYYYY(env));
      appt = db.rowToAppointment({ ...apptRow, status: 'Checked In' });
    } else {
      const cancelReason = status === 'Cancelled'
        ? sec.clampString(body.cancelReason || body.cancel_reason || body.reason || '', 240)
        : '';
      appt = await db.updateAppointmentStatus(d1, tenantId, id, status);
      if (appt && status === 'Cancelled') {
        if (cancelReason) {
          await d1.prepare(`UPDATE appointments SET cancel_reason = ? WHERE tenant_id = ? AND id = ?`).bind(cancelReason, tenantId, id).run();
          appt.cancelReason = cancelReason;
        }
        cancelledSlot = {
          date: String(appt.date || ''),
          time: String(appt.time || ''),
          doctorId: String(appt.doctorId || ''),
          doctorName: String(appt.doctorName || ''),
          locationId: String(appt.locationId || ''),
          treatment: String(appt.treatment || 'Consultation')
        };
        if (cancelledSlot.date) {
          waitlistMatches = await waitlistDb.findMatchingWaitlistForSlot(d1, tenantId, cancelledSlot, 3);
        }
      }
      if (appt && (status === 'Completed' || status === 'Cancelled' || status === 'No-Show')) {
        await db.deleteCheckin(d1, tenantId, { appointmentId: id, todayIST: store.getClinicTodayDDMMYYYY(env) }, false);
      }
    }
    if (!appt) return finish(sendJson({ ok: false, error: 'Appointment not found.' }, 404));
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    if (isHtmx) {
      const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
      const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({
      ok: true,
      appointment: appt,
      dialCode: doctorMeta.dialCode,
      ...(cancelledSlot ? { slot: cancelledSlot, waitlistMatches } : {}),
      kpis
    }), kpis));
  }

  return null;
}

module.exports = {
  loadTenantRecalls,
  handleDashboardRoutes
};
