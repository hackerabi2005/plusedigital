const store = require('../../lib/store');
const { formatTime12h, buildClinicSlotsForDate } = require('../../lib/views');
const sec = require('../security');
const db = require('../db');
const waitlistDb = require('../data/waitlist');
const {
  TOKENS_CSS,
  esc,
  createViews,
  readPage,
  sendHtml,
  sendPartialHtml,
  sendJson,
  methodNotAllowed,
  parseBody,
  attachKpiHeader,
  normalizeTime12h,
  getClinicNowMinutesIST,
  dateDDMMYYYYToUtcMs,
  normalizeGenderCode,
  defaultTitleForGender
} = require('./shared');

const CANDIDATE_TIME_SLOTS = (() => {
  const out = [];
  for (let h = 9; h <= 20; h++) {
    for (let m = 0; m < 60; m += 15) {
      if (h === 20 && m > 30) continue;
      out.push(normalizeTime12h(`${h}:${String(m).padStart(2, '0')}`));
    }
  }
  return out;
})();

function getBlockedSlotsForDate(allBlockedSlots, dateStr, locFilter = '') {
  const targetUtc = dateDDMMYYYYToUtcMs(dateStr);
  if (!Number.isFinite(targetUtc)) return [];
  const normLoc = db.normalizeBranchFilter(locFilter || '');
  const out = [];
  for (const blk of allBlockedSlots || []) {
    if (!blk) continue;
    const blkLoc = db.normalizeBranchFilter(blk.locationId || '');
    if (normLoc && blkLoc && blkLoc !== normLoc) continue;
    const sdUtc = dateDDMMYYYYToUtcMs(blk.startDate);
    const edUtc = dateDDMMYYYYToUtcMs(blk.endDate || blk.startDate);
    if (!Number.isFinite(sdUtc) || !Number.isFinite(edUtc)) continue;
    if (targetUtc < sdUtc || targetUtc > edUtc) continue;
    let startMins = store.parseTimeMinutes(blk.startTime || '09:00 AM');
    let endMins = store.parseTimeMinutes(blk.endTime || '10:00 AM');
    if (sdUtc !== edUtc) {
      if (targetUtc === sdUtc) endMins = 24 * 60;
      else if (targetUtc === edUtc) startMins = 0;
      else { startMins = 0; endMins = 24 * 60; }
    }
    if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) continue;
    const reason = String(blk.title || 'Blocked Time').trim() || 'Blocked Time';
    out.push({
      id: String(blk.id || ''),
      startTime: normalizeTime12h(blk.startTime || '09:00 AM'),
      endTime: normalizeTime12h(blk.endTime || '10:00 AM'),
      startMins,
      endMins,
      reason,
      title: reason,
      locationId: blkLoc || ''
    });
  }
  return out;
}

function findBlockedSlotConflict(allBlockedSlots, dateStr, locId, startMins, endMins) {
  const dayBlocked = getBlockedSlotsForDate(allBlockedSlots, dateStr, locId);
  return dayBlocked.find((b) => b.startMins < endMins && startMins < b.endMins) || null;
}

async function loadTenantTimings(d1, tenantId) {
  try {
    const res = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'appointmentTimingsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    return (res.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
  } catch {
    return [];
  }
}

async function loadTenantDoctors(d1, tenantId, doctorMeta) {
  const defaultId = String((doctorMeta && doctorMeta.userId) || tenantId);
  const defaultName = String((doctorMeta && doctorMeta.name) || 'Doctor').trim() || 'Doctor';
  const res = await d1.prepare(
    `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'users' ORDER BY sort_order ASC, rowid ASC`
  ).bind(tenantId).all();
  const list = [];
  const seen = new Set();
  for (const r of (res.results || [])) {
    const u = db.safeJsonParse(r.data_json, { id: r.id });
    const id = String((u && u.id) || r.id || '').trim();
    const name = String((u && u.name) || '').trim();
    const status = String((u && u.status) || 'Active').trim().toLowerCase();
    if (!id || !name || seen.has(id)) continue;
    if (status && status !== 'active') continue;
    seen.add(id);
    list.push({ id, name, role: String((u && u.role) || '').trim() });
  }
  if (!seen.has(defaultId)) {
    list.unshift({ id: defaultId, name: defaultName, role: 'Doctor / Clinic Admin' });
  }
  return list;
}

function hydrateClinicTimingsScript(timingsList) {
  const safeJson = JSON.stringify(Array.isArray(timingsList) ? timingsList : []).replace(/</g, '\\u003c');
  return `<script id="dentagram-clinic-timings" type="application/json">${safeJson}</script>`;
}

function getBookedTimesForDate(appointments, dateStr, env, dayBlockedSlots = [], timingsList = null) {
  const norm = store.normalizeDateDDMMYYYY(dateStr || store.getClinicAnchorDateDDMMYYYY(env), env);
  const slotPlan = Array.isArray(timingsList) && timingsList.length
    ? buildClinicSlotsForDate(timingsList, norm)
    : buildClinicSlotsForDate(null, norm);
  const candidateSlots = slotPlan.closed ? [] : (slotPlan.slots.length ? slotPlan.slots : CANDIDATE_TIME_SLOTS);
  const appts = (appointments || []).filter(
    (a) => a.date === norm && String(a.status || '').toLowerCase() !== 'cancelled'
  );
  const bookedSet = new Set(appts.map((a) => normalizeTime12h(a.time)));
  const blockedList = Array.isArray(dayBlockedSlots) ? dayBlockedSlots : [];
  const blockedTimes = candidateSlots.filter((t) => {
    const mins = store.parseTimeMinutes(t);
    return blockedList.some((b) => mins >= b.startMins && mins < b.endMins);
  });
  const blockedSet = new Set(blockedTimes);
  const isToday = norm === store.getClinicTodayDDMMYYYY(env) && !(env && env.CLINIC_DEMO_DATE);
  const nowMins = isToday ? getClinicNowMinutesIST(env) : -1;
  const pastTimes = isToday
    ? candidateSlots.filter((t) => store.parseTimeMinutes(t) < nowMins)
    : [];
  const nextOpenSlot = candidateSlots.find((t) => {
    if (bookedSet.has(t) || blockedSet.has(t)) return false;
    if (isToday && store.parseTimeMinutes(t) < nowMins) return false;
    return true;
  }) || '';
  return {
    date: norm,
    isToday,
    nowMinutesIST: nowMins,
    nextOpenSlot,
    closed: slotPlan.closed,
    slotDuration: slotPlan.slotDuration,
    slots: candidateSlots,
    ranges: slotPlan.ranges,
    pastTimes,
    bookedTimes: Array.from(bookedSet),
    blockedTimes,
    blockedSlots: blockedList,
    appointments: appts.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      title: a.title,
      time: normalizeTime12h(a.time),
      duration: a.duration || slotPlan.slotDuration || 15,
      treatment: a.treatment || 'Consultation',
      status: a.status || 'Confirmed'
    }))
  };
}

async function findNextAvailableDateAndSlot(d1, tenantId, startDateStr, locationId, env, preloadedBlockedSlots = null, preloadedTimingsList = null) {
  const baseDateStr = store.normalizeDateDDMMYYYY(startDateStr || store.getClinicAnchorDateDDMMYYYY(env), env);
  const baseDt = store.parseDDMMYYYY(baseDateStr);
  if (!baseDt || Number.isNaN(baseDt.getTime())) {
    return { date: baseDateStr, nextOpenSlot: '09:00 AM', info: getBookedTimesForDate([], baseDateStr, env, [], preloadedTimingsList), appts: [] };
  }
  const dateCandidates = [];
  for (let i = 0; i < 14; i++) {
    const dt = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + i);
    dateCandidates.push(store.formatDDMMYYYY(dt));
  }
  const locFilter = db.normalizeBranchFilter(locationId || '');
  const ph = dateCandidates.map(() => '?').join(',');
  const stmt = locFilter
    ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, ...dateCandidates, locFilter)
    : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, ...dateCandidates);
  const [rows, allBlocked, timingsList] = await Promise.all([
    stmt.all(),
    preloadedBlockedSlots ? Promise.resolve(preloadedBlockedSlots) : db.loadBlockedSlotsWithMeta(d1, tenantId),
    Array.isArray(preloadedTimingsList) ? Promise.resolve(preloadedTimingsList) : loadTenantTimings(d1, tenantId)
  ]);
  const allAppts = (rows.results || []).map(db.rowToAppointment);
  for (const d of dateCandidates) {
    const dayAppts = allAppts.filter((a) => a.date === d);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, d, locFilter);
    const info = getBookedTimesForDate(dayAppts, d, env, dayBlocked, timingsList);
    if (info.nextOpenSlot) {
      return { date: d, nextOpenSlot: info.nextOpenSlot, info, appts: dayAppts };
    }
  }
  const fallbackDate = dateCandidates[1] || baseDateStr;
  const fallbackAppts = allAppts.filter((a) => a.date === fallbackDate);
  const fallbackBlocked = getBlockedSlotsForDate(allBlocked, fallbackDate, locFilter);
  const fallbackInfo = getBookedTimesForDate(fallbackAppts, fallbackDate, env, fallbackBlocked, timingsList);
  return { date: fallbackDate, nextOpenSlot: fallbackInfo.nextOpenSlot || '09:00 AM', info: fallbackInfo, appts: fallbackAppts };
}

async function loadDayStripStats(d1, tenantId, startOffset, locFilter, env, preloadedTimings = null, preloadedBlocked = null) {
  const base = store.parseDDMMYYYY(store.getClinicAnchorDateDDMMYYYY(env));
  if (!base || Number.isNaN(base.getTime())) return {};
  base.setDate(base.getDate() + (parseInt(startOffset, 10) || 0));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    dates.push(store.formatDDMMYYYY(d));
  }
  const normLoc = db.normalizeBranchFilter(locFilter || '');
  const ph = dates.map(() => '?').join(',');
  const apptStmt = normLoc
    ? d1.prepare(`SELECT a.date, a.time, a.status FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, ...dates, normLoc)
    : d1.prepare(`SELECT a.date, a.time, a.status FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, ...dates);
  const [apptRes, allBlocked, timingsList] = await Promise.all([
    apptStmt.all(),
    preloadedBlocked ? Promise.resolve(preloadedBlocked) : db.loadBlockedSlotsWithMeta(d1, tenantId),
    Array.isArray(preloadedTimings) ? Promise.resolve(preloadedTimings) : loadTenantTimings(d1, tenantId)
  ]);
  const apptsByDate = new Map();
  for (const r of apptRes.results || []) {
    const key = String(r.date || '');
    if (!apptsByDate.has(key)) apptsByDate.set(key, []);
    apptsByDate.get(key).push({ date: key, time: r.time, status: r.status || 'Confirmed' });
  }
  const stats = {};
  for (const ds of dates) {
    const dayAppts = apptsByDate.get(ds) || [];
    const dayBlocked = getBlockedSlotsForDate(allBlocked, ds, normLoc);
    const info = getBookedTimesForDate(dayAppts, ds, env, dayBlocked, timingsList);
    if (info.closed) {
      stats[ds] = { closed: true, open: 0, booked: dayAppts.length, total: 0 };
    } else {
      const blockedSet = new Set(info.blockedTimes || []);
      const bookedSet = new Set(info.bookedTimes || []);
      const pastSet = new Set(info.pastTimes || []);
      const open = (info.slots || []).filter((t) => !bookedSet.has(t) && !blockedSet.has(t) && !pastSet.has(t)).length;
      const booked = dayAppts.length;
      stats[ds] = { closed: false, open, booked, total: open + booked };
    }
  }
  return stats;
}

async function handleScheduleRoutes({ request, env, d1, tenantId, doctorMeta, hasFileStorage, pathname, query, method, activeKey, finish }) {
  if (pathname === '/api/booked-times') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || '');
    const apptStmt = locFilter
      ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate, locFilter)
      : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate);
    const [rows, allBlocked, timingsList] = await Promise.all([
      apptStmt.all(),
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId)
    ]);
    const appts = (rows.results || []).map(db.rowToAppointment);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, normDate, locFilter);
    const info = getBookedTimesForDate(appts, normDate, env, dayBlocked, timingsList);
    const bookedDetails = appts
      .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
      .map((a) => ({ id: String(a.id), time: normalizeTime12h(a.time), locationId: String(a.locationId || 'loc-1'), title: String(a.title || 'Patient') }));
    let rollover = null;
    if (String(query.findNext || '') === '1' && !info.nextOpenSlot) {
      rollover = await findNextAvailableDateAndSlot(d1, tenantId, normDate, locFilter, env, allBlocked, timingsList);
    }
    return finish(sendJson({
      ok: true,
      ...info,
      bookedDetails,
      ...(rollover ? { nextAvailableDate: rollover.date, nextAvailableSlot: rollover.nextOpenSlot } : {})
    }));
  }

  if (pathname === '/api/appointments') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const rawDate = String(query.date || '').trim();
    const normDate = rawDate && rawDate.toLowerCase() !== 'all' ? store.normalizeDateDDMMYYYY(rawDate, env) : '';
    const cleanedPid = db.cleanRawPid(query.patientId || query.patientID || query.patientid || '');
    const includeCancelled = String(query.includeCancelled || '') === '1';
    const where = ['a.tenant_id = ?', '(p.id IS NULL OR p.active = 1)'];
    const binds = [tenantId];
    if (!includeCancelled) where.push("lower(a.status) != 'cancelled'");
    if (locFilter) { where.push('a.location_id = ?'); binds.push(locFilter); }
    if (normDate) { where.push('a.date = ?'); binds.push(normDate); }
    if (cleanedPid) {
      where.push(`a.patient_id = ${db.RESOLVED_PID_SQL}`);
      binds.push(tenantId, cleanedPid, cleanedPid);
    }
    const [apptRows, chkRows, timingsList, blockedSlots] = await Promise.all([
      d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE ${where.join(' AND ')} ORDER BY a.rowid ASC`).bind(...binds).all(),
      d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (p.id IS NULL OR p.active = 1) ORDER BY c.rowid ASC`).bind(tenantId).all(),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRows.results || []).map((r) => {
      const a = db.rowToAppointment(r);
      a.cancelReason = String(r.cancel_reason || '');
      return a;
    }).sort(store.compareAppointmentsChronological);
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    return finish(sendJson({
      ok: true,
      count: state.appointments.length,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      appointments: state.appointments,
      patientConditions: state.patientConditions,
      patients: state.patients,
      checkins: (chkRows.results || []).map(db.rowToCheckin),
      appointmentTimingsList: timingsList,
      blockedSlots
    }));
  }

  if (pathname === '/calendar' || pathname === '/calendar/index') {
    const timingsList = await loadTenantTimings(d1, tenantId);
    const html = readPage('calendar.html').replace('</body>', `${hydrateClinicTimingsScript(timingsList)}\n</body>`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/home/appointmentlist' || pathname === '/appointmentlist') {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [apptRes, checkinRes] = await d1.batch([
      d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map((r) => {
      const a = db.rowToAppointment(r);
      a.cancelReason = String(r.cancel_reason || '');
      return a;
    }).sort(store.compareAppointmentsChronological);
    state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    const views = createViews(state, TOKENS_CSS, env);
    const isAjax = request.headers.get('x-requested-with') === 'XMLHttpRequest' || request.headers.get('hx-request') === 'true' || query.partial === 'true';
    const html = views.buildAppointmentListPage(isAjax, readPage);
    return finish(isAjax ? sendPartialHtml(html) : sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (pathname === '/calendar/procedureautocomplete') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }).name).filter(Boolean);
    return finish(sendJson({ data: list }));
  }
  if (pathname === '/calendar/getmobilenumber') {
    const cleaned = db.cleanRawPid(query.name || query.patientId);
    const row = cleaned ? await d1.prepare(`SELECT mobile FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleaned, cleaned).first() : null;
    return finish(sendJson(row ? String(row.mobile || '') : ''));
  }
  if (pathname === '/calendar/getlocation') {
    const cleaned = db.cleanRawPid(query.name || query.patientId);
    const defaultLoc = (doctorMeta.locations && doctorMeta.locations[0] && doctorMeta.locations[0].id) || 'loc-1';
    const row = cleaned ? await d1.prepare(`SELECT location_id FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleaned, cleaned).first() : null;
    return finish(sendJson(row ? String(row.location_id || defaultLoc) : defaultLoc));
  }
  if (pathname === '/calendar/blockevent' && method === 'POST') {
    const body = await parseBody(request);
    const startDate = store.normalizeDateDDMMYYYY(body.startDate || body.StartDate || store.getClinicAnchorDateDDMMYYYY(env), env);
    const endDate = store.normalizeDateDDMMYYYY(body.endDate || body.EndDate || startDate, env);
    if (!store.isValidCalendarDateDDMMYYYY(startDate, { minYear: 2020, maxYear: 2035 }) || !store.isValidCalendarDateDDMMYYYY(endDate, { minYear: 2020, maxYear: 2035 })) {
      return finish(sendJson({ ok: false, error: 'Please enter valid start and end dates.' }, 400));
    }
    const sd = store.parseDDMMYYYY(startDate);
    const ed = store.parseDDMMYYYY(endDate);
    if (ed < sd) {
      return finish(sendJson({ ok: false, error: 'End date cannot be earlier than start date.' }, 400));
    }
    const startTime = normalizeTime12h(body.startTime || body.StartTime || '09:00 AM');
    const endTime = normalizeTime12h(body.endTime || body.EndTime || '10:00 AM');
    if (startDate === endDate && store.parseTimeMinutes(endTime) <= store.parseTimeMinutes(startTime)) {
      return finish(sendJson({ ok: false, error: 'End time must be after start time.' }, 400));
    }
    const rawLoc = sec.clampString(body.locationId || body.Location || body.location || '', 120);
    const locationId = (rawLoc && rawLoc.toLowerCase() !== 'all' && rawLoc !== '0')
      ? store.resolveLocationId(rawLoc, doctorMeta.locations)
      : '';
    const slot = {
      id: `blk-${db.newId()}`,
      startDate,
      endDate,
      startTime,
      endTime,
      userId: sec.clampString(body.userID || body.userId || doctorMeta.userId, 64) || doctorMeta.userId,
      locationId,
      title: sec.clampString(body.title || body.reason || 'Blocked Time', 120) || 'Blocked Time'
    };
    await db.insertBlockedSlot(d1, tenantId, slot);
    return finish(sendJson({ ok: true, blockedSlot: slot }));
  }
  if (
    pathname === '/calendar/deleteblockevent' ||
    pathname === '/calendar/unblockevent' ||
    (pathname === '/calendar/blockevent' && method === 'DELETE')
  ) {
    const body = (method === 'POST' || method === 'DELETE') ? await parseBody(request).catch(() => ({})) : {};
    const id = method === 'POST'
      ? sec.clampString(body.id || body.blockId || body.EventID || '', 80)
      : sec.clampString(body.id || body.blockId || body.EventID || query.id || query.blockId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Blocked slot ID is required.' }, 400));
    const deleted = await db.deleteBlockedSlot(d1, tenantId, id);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Blocked slot not found.' }, 404));
    return finish(sendJson({ ok: true, deletedId: id }));
  }

  if (pathname === '/calendar/saveevent') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const eventId = sec.clampString(body.EventID || '', 64);
    const normDate = store.normalizeDateDDMMYYYY(body.NewEventDate || body.NewAppointmentDate || store.getClinicAnchorDateDDMMYYYY(env), env);
    if (!store.isValidCalendarDateDDMMYYYY(normDate, { minYear: 2020, maxYear: 2035 })) {
      return finish(sendPartialHtml('Please enter a valid appointment date.', 400));
    }
    const todayIst = store.getClinicTodayDDMMYYYY(env);
    const [ad, am, ay] = normDate.split('/').map((n) => parseInt(n, 10));
    const [td, tm, ty] = todayIst.split('/').map((n) => parseInt(n, 10));
    const apptDateUtc = Date.UTC(ay, am - 1, ad);
    const todayDateUtc = Date.UTC(ty, tm - 1, td);
    const maxFutureUtc = Date.UTC(ty + 2, tm - 1, td);
    if (apptDateUtc < todayDateUtc) {
      return finish(sendPartialHtml('Cannot schedule an appointment in the past. Please choose today or a future date.', 400));
    }
    if (apptDateUtc > maxFutureUtc) {
      return finish(sendPartialHtml('Appointment date cannot be more than 2 years in the future.', 400));
    }
    const eventTime = normalizeTime12h(body.NewEventTime || body.NewAppointmentTime || '09:00 AM');
    const startMins = store.parseTimeMinutes(eventTime);
    if (!Number.isFinite(startMins) || startMins < 0 || startMins >= 1440) {
      return finish(sendPartialHtml('Please enter a valid appointment time.', 400));
    }
    if (apptDateUtc === todayDateUtc && !(env && env.CLINIC_DEMO_DATE) && startMins < getClinicNowMinutesIST(env)) {
      return finish(sendPartialHtml('Cannot schedule an appointment for a past time today. Please choose an upcoming time slot.', 400));
    }
    const duration = Math.floor(sec.safeNumber(body.NewEventDuration || body.AppointmentDuration, { min: 5, max: 240, fallback: 15 }));
    const newEndMins = startMins + duration;
    const locRaw = sec.clampString(body.Location || body.LocationID || '', 120);
    const locId = store.resolveLocationId(locRaw, doctorMeta.locations);
    const locName = store.resolveLocationName(locId, doctorMeta.locations);
    const normMobile = store.normalizePhone(body.Mobile || body.MobileNumber || '', doctorMeta.dialCode);
    const requestedDoctorId = sec.clampString(body.DoctorID || body.doctorId || '', 80);
    let doctorId = doctorMeta.userId;
    let doctorName = doctorMeta.name;
    let doctorExplicitlyMatched = requestedDoctorId === String(doctorMeta.userId);
    if (requestedDoctorId && !doctorExplicitlyMatched) {
      const doctorsList = await loadTenantDoctors(d1, tenantId, doctorMeta);
      const matchedDoc = doctorsList.find((d) => String(d.id) === requestedDoctorId);
      if (matchedDoc) {
        doctorId = matchedDoc.id;
        doctorName = matchedDoc.name;
        doctorExplicitlyMatched = true;
      }
    }

    const forceDoubleBook = body.ForceDoubleBook === true || String(body.ForceDoubleBook || '') === '1' || String(body.ForceDoubleBook || '').toLowerCase() === 'true';
    const allowAfterHours = body.AllowAfterHours === true || String(body.AllowAfterHours || '') === '1' || String(body.AllowAfterHours || '').toLowerCase() === 'true';
    const [allBlocked, timingsList] = await Promise.all([
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId)
    ]);
    const dayPlan = buildClinicSlotsForDate(Array.isArray(timingsList) && timingsList.length ? timingsList : null, normDate);
    if (!allowAfterHours && dayPlan && dayPlan.closed) {
      return finish(sendJson({
        ok: false,
        closed: true,
        error: `Clinic is closed on ${store.formatDisplayDate(normDate)}. Choose an open day or update Appointment Timings in Settings.`
      }, 409));
    }
    const inConfiguredWindow = !dayPlan.closed && Array.isArray(dayPlan.windows) && dayPlan.windows.length
      ? dayPlan.windows.some((w) => startMins >= w.startMins && startMins <= w.endMins)
      : (!dayPlan.closed && startMins >= (dayPlan.minMins ?? 540) && startMins <= (dayPlan.maxMins ?? 1230));
    const isAfterHoursOverride = Boolean(dayPlan.closed || !inConfiguredWindow);
    const logAfterHoursOverride = async () => {
      if (!isAfterHoursOverride) return;
      try {
        const parts = store.getClinicTodayDDMMYYYY(env).split('/');
        const evDate = parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : store.getClinicTodayDDMMYYYY(env);
        await d1.prepare(
          `INSERT INTO ui_events (tenant_id, event_name, event_date, device_type, screen_bucket, count)
           VALUES (?, ?, ?, 'server', 'booking', 1)
           ON CONFLICT(tenant_id, event_date, event_name, device_type, screen_bucket)
           DO UPDATE SET count = ui_events.count + 1`
        ).bind(tenantId, 'after_hours_booking_override', evDate).run();
      } catch {}
    };
    const blockedConflict = findBlockedSlotConflict(allBlocked, normDate, locId, startMins, newEndMins);
    if (blockedConflict) {
      return finish(sendJson({
        ok: false,
        conflict: true,
        blocked: true,
        error: `Cannot book ${eventTime} on ${store.formatDisplayDate(normDate)}: time slot is blocked (${blockedConflict.startTime} – ${blockedConflict.endTime}, ${blockedConflict.reason}).`,
        blockedSlot: {
          id: blockedConflict.id,
          startTime: blockedConflict.startTime,
          endTime: blockedConflict.endTime,
          reason: blockedConflict.reason,
          locationId: blockedConflict.locationId
        }
      }, 409));
    }

    if (!forceDoubleBook) {
      const sameDayRes = await d1.prepare(
        `SELECT id, title, time, duration, treatment FROM appointments WHERE tenant_id = ? AND date = ? AND location_id = ? AND lower(status) NOT IN ('cancelled', 'no-show', 'no show') AND id != ?`
      ).bind(tenantId, normDate, locId, (eventId && eventId !== '0') ? eventId : '').all();
      const conflictRow = (sameDayRes.results || []).find((r) => {
        if (String(r.time || '') === eventTime) return true;
        const exStart = store.parseTimeMinutes(r.time);
        const exDur = Number(r.duration || 15) || 15;
        const exEnd = exStart + exDur;
        return exStart < newEndMins && startMins < exEnd;
      });
      if (conflictRow) {
        const exDur = Number(conflictRow.duration || 15) || 15;
        return finish(sendJson({
          ok: false,
          conflict: true,
          error: `${eventTime} (${duration}m) overlaps with ${conflictRow.time} (${exDur}m) on ${store.formatDisplayDate(normDate)}, already booked for ${conflictRow.title}.`,
          existing: { id: String(conflictRow.id), title: String(conflictRow.title), time: String(conflictRow.time), duration: exDur, treatment: String(conflictRow.treatment || 'Consultation') }
        }, 409));
      }
    }

    const chairLabel = sec.clampString(body.ChairLabel || body.chairLabel || body.chair_label || '', 60);
    const appointmentType = sec.clampString(body.AppointmentType || body.appointmentType || body.appointment_type || '', 60);
    const autoCheckIn = body.autoCheckIn === true || String(body.autoCheckIn || '') === '1' || String(body.autoCheckIn || '').toLowerCase() === 'true';
    const hasChairField = body.ChairLabel !== undefined || body.chairLabel !== undefined || body.chair_label !== undefined;
    const hasTypeField = body.AppointmentType !== undefined || body.appointmentType !== undefined || body.appointment_type !== undefined;

    const headerLoc = db.normalizeBranchFilter(body.DashboardLocationId || query.locationId || '');
    if (eventId && eventId !== '0') {
      const exRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ?`).bind(tenantId, eventId).first();
      if (exRow) {
        const ex = db.rowToAppointment(exRow);
        const editDocId = doctorExplicitlyMatched ? doctorId : (ex.doctorId || doctorId);
        const editDocName = doctorExplicitlyMatched ? doctorName : (ex.doctorName || doctorName);
        const editChair = hasChairField ? chairLabel : String(exRow.chair_label || '');
        const editType = hasTypeField ? appointmentType : String(exRow.appointment_type || '');
        Object.assign(ex, {
          date: normDate, time: eventTime, duration, doctorId: editDocId, doctorName: editDocName, locationId: locId, locationName: locName,
          treatment: sec.clampString(body.Treatment || ex.treatment, 120)
        });
        if (normMobile.length === 10) ex.mobile = normMobile;
        await db.updateAppointment(d1, tenantId, ex);
        await d1.prepare(`UPDATE appointments SET doctor_name = ?, chair_label = ?, appointment_type = ? WHERE tenant_id = ? AND id = ?`).bind(editDocName, editChair, editType, tenantId, ex.id).run();
        await logAfterHoursOverride();
        const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
        const updResp = attachKpiHeader(sendPartialHtml('True'), kpis);
        if (isAfterHoursOverride) updResp.headers.set('X-Dentagram-After-Hours', '1');
        return finish(updResp);
      }
    }

    const isNewPatient = body.IsNewPatient === true || String(body.IsNewPatient || '').toLowerCase() === 'true' || String(body.IsNewPatient || '') === '1';
    const rawTitle = sec.clampString(body.Title || body.NewEventTitle || '', 120);
    let p = null;

    if (!isNewPatient && body.PatientID) {
      p = await db.getPatientRowByRawId(d1, tenantId, body.PatientID);
    }
    let fn = sec.clampString(body.FirstName || '', 80) || (isNewPatient ? rawTitle : '');
    let ln = sec.clampString(body.LastName || '', 80);
    if (fn && !ln && /\s+/.test(fn)) {
      const parts = fn.split(/\s+/);
      fn = parts[0] || fn;
      ln = parts.slice(1).join(' ');
    }

    if (!p && (isNewPatient || fn)) {
      const firstName = fn || rawTitle;
      if (!firstName) return finish(sendPartialHtml('Please enter the patient name.', 400));
      if (normMobile.length !== 10) return finish(sendPartialHtml('Please enter a valid 10-digit mobile number for a new patient.', 400));
      const dupRow = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND mobile = ? AND lower(first_name) = ? LIMIT 1`).bind(tenantId, normMobile, firstName.toLowerCase()).first();
      if (dupRow) {
        p = db.rowToPatient(dupRow);
      } else {
        const gender = normalizeGenderCode(body.Gender, '1');
        const title = defaultTitleForGender(gender);
        p = await db.insertPatient(d1, tenantId, {
          title, firstName, lastName: ln,
          fullName: `${title} ${firstName} ${ln}`.replace(/\s+/g, ' ').trim(), gender,
          mobile: normMobile, email: '', fileNumber: sec.clampString(body.FileNumber || '', 40) || undefined,
          locationId: locId, locationName: locName, addedDate: store.getClinicTodayDDMMYYYY(env),
          avatar: firstName[0].toUpperCase(), color: 'var(--ui-teal)', active: true,
          dob: '', maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
          country: 'India', state: doctorMeta.state || '', city: doctorMeta.city || '', region: '', zip: '',
          group: 'Regular Patients', patientGroup: 'Regular Patients',
          allergies: sec.clampString(body.Allergies || body.allergies || '', 500),
          note: '', referredBy: ''
        });
      }
    }

    if (!p && rawTitle) {
      const tok = db.cleanRawPid(rawTitle.split(' - ')[0]);
      const lowerTitle = rawTitle.toLowerCase();
      const cleanNameLower = lowerTitle.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').trim();
      const candRows = await d1.prepare(
        `SELECT * FROM patients
         WHERE tenant_id = ? AND active = 1 AND (
           id = ${db.RESOLVED_PID_SQL}
            OR lower(full_name) = ?
            OR lower(first_name) = ?
            OR lower(full_name) LIKE ?
            OR (? != '' AND mobile = ?)
         )
         ORDER BY rowid DESC
         LIMIT 10`
      ).bind(tenantId, tenantId, tok, tok, lowerTitle, cleanNameLower || lowerTitle, `%${cleanNameLower || lowerTitle}%`, normMobile.length === 10 ? normMobile : '', normMobile).all();
      const cands = (candRows.results || []).map(db.rowToPatient);
      if (cands.length === 1) {
        p = cands[0];
      } else if (cands.length > 1) {
        const mobileExact = normMobile.length === 10
          ? cands.filter((c) => c.mobile === normMobile && (c.fullName.toLowerCase() === lowerTitle || c.fullName.toLowerCase().includes(cleanNameLower)))
          : [];
        if (mobileExact.length === 1) {
          p = mobileExact[0];
        } else {
          const names = cands.slice(0, 5).map((c) => `${c.fullName}${c.mobile ? ` (${c.mobile})` : ''}`).join(', ');
          const extra = cands.length > 5 ? ` and ${cands.length - 5} more` : '';
          return finish(sendPartialHtml(`Multiple patients match: ${names}${extra}. Please select the exact patient from the suggestions list.`, 400));
        }
      }
    }

    if (!p) {
      return finish(sendPartialHtml('Select an existing patient from the list, or switch to the New Patient tab.', 400));
    }
    if (p.active === false) {
      return finish(sendPartialHtml('Cannot book an appointment for a deactivated patient. Reactivate the patient first.', 400));
    }

    const inserted = await db.insertAppointment(d1, tenantId, {
      patientId: p.id, title: p.fullName, mobile: normMobile.length === 10 ? normMobile : p.mobile,
      doctorId, doctorName,
      locationId: locId, locationName: locName, date: normDate, time: eventTime, duration,
      status: autoCheckIn ? 'Checked In' : 'Confirmed', treatment: sec.clampString(body.Treatment || 'Consultation', 120), consultationCode: 'dental'
    }, { checkConflict: !forceDoubleBook });
    if (inserted && inserted.conflict) {
      return finish(sendJson({
        ok: false,
        conflict: true,
        error: `${eventTime} on ${store.formatDisplayDate(normDate)} is already booked at ${locName}.`
      }, 409));
    }
    if (inserted && inserted.id && (chairLabel || appointmentType)) {
      await d1.prepare(
        `UPDATE appointments SET chair_label = ?, appointment_type = ? WHERE tenant_id = ? AND id = ?`
      ).bind(chairLabel, appointmentType, tenantId, String(inserted.id)).run();
    }
    if (autoCheckIn && inserted && inserted.id) {
      await db.insertCheckin(d1, tenantId, {
        checkInId: `chk-${inserted.id}`,
        appointmentId: String(inserted.id),
        patientId: p.id,
        patientName: p.fullName,
        mobile: normMobile.length === 10 ? normMobile : p.mobile,
        doctorId,
        doctorName,
        time: eventTime,
        checkinDate: normDate,
        consultationCode: 'dental'
      }, null, todayIst);
    }
    await logAfterHoursOverride();
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
    const insResp = attachKpiHeader(sendPartialHtml('True'), kpis);
    if (isAfterHoursOverride) insResp.headers.set('X-Dentagram-After-Hours', '1');
    return finish(insResp);
  }

  if (pathname === '/api/waitlist' && method === 'GET') {
    const data = await waitlistDb.listWaitlist(d1, tenantId, {
      status: query.status || '',
      limit: query.limit || 200
    });
    return finish(sendJson({
      ok: true,
      dialCode: doctorMeta.dialCode,
      count: data.entries.length,
      summary: data.summary,
      entries: data.entries
    }));
  }

  if (pathname === '/waitlist/add' && method === 'POST') {
    const body = await parseBody(request);
    let patientId = db.cleanRawPid(body.patientId || body.patientID || '');
    let patientName = sec.clampString(body.patientName || body.name || '', 120);
    let mobile = store.normalizePhone(body.mobile || '', doctorMeta.dialCode);
    if (patientId) {
      const pRow = await db.getPatientRowByRawId(d1, tenantId, patientId);
      if (pRow) {
        patientId = String(pRow.id);
        if (!patientName) patientName = String(pRow.fullName || '').trim();
        if (!mobile) mobile = String(pRow.mobile || '').trim();
      } else {
        patientId = '';
      }
    }
    if (!patientName) {
      return finish(sendJson({ ok: false, error: 'Patient name is required.' }, 400));
    }
    const rawDocId = body.doctorId || body.doctorID || '';
    const rawDocName = body.doctorName || '';
    const doctorId = waitlistDb.normalizeDoctorId(rawDocId);
    let doctorName = waitlistDb.normalizeDoctorName(rawDocName);
    if (doctorId && !doctorName && String(doctorId) === String(doctorMeta.userId)) {
      doctorName = doctorMeta.name || '';
    }
    const entry = await waitlistDb.addWaitlistEntry(d1, tenantId, {
      patientId,
      patientName,
      mobile,
      doctorId,
      doctorName,
      preferredDays: body.preferredDays || body.preferred_days || '',
      preferredWindow: body.preferredWindow || body.preferred_window || '',
      reason: sec.clampString(body.reason || body.treatment || '', 160),
      notes: sec.clampString(body.notes || '', 400),
      status: 'Waiting'
    });
    return finish(sendJson({ ok: true, entry }, 201));
  }

  if (pathname === '/waitlist/update' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.waitlistId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Waitlist ID is required.' }, 400));
    const patch = {};
    if (body.status !== undefined) patch.status = body.status;
    if (body.doctorId !== undefined || body.doctorID !== undefined) patch.doctorId = body.doctorId ?? body.doctorID;
    if (body.doctorName !== undefined) patch.doctorName = body.doctorName;
    if (body.preferredDays !== undefined || body.preferred_days !== undefined) patch.preferredDays = body.preferredDays ?? body.preferred_days;
    if (body.preferredWindow !== undefined || body.preferred_window !== undefined) patch.preferredWindow = body.preferredWindow ?? body.preferred_window;
    if (body.reason !== undefined) patch.reason = sec.clampString(body.reason, 160);
    if (body.notes !== undefined) patch.notes = sec.clampString(body.notes, 400);
    if (body.mobile !== undefined) patch.mobile = store.normalizePhone(body.mobile, doctorMeta.dialCode);
    const entry = await waitlistDb.updateWaitlistEntry(d1, tenantId, id, patch);
    if (!entry) return finish(sendJson({ ok: false, error: 'Waitlist entry not found.' }, 404));
    return finish(sendJson({ ok: true, entry }));
  }

  if (pathname === '/waitlist/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.waitlistId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Waitlist ID is required.' }, 400));
    const deleted = await waitlistDb.deleteWaitlistEntry(d1, tenantId, id);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Waitlist entry not found.' }, 404));
    return finish(sendJson({ ok: true, deletedId: id }));
  }

  if (pathname === '/calendar/deleteevent') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const id = sec.clampString(body.EventID || body.eventID || body.id || '', 80);
    const cancelReason = sec.clampString(body.cancelReason || body.cancel_reason || body.reason || '', 240);
    const headerLoc = db.normalizeBranchFilter(body.DashboardLocationId || query.locationId || '');
    let cancelledSlot = null;
    let waitlistMatches = [];
    if (id) {
      const existingRow = await d1.prepare(
        `SELECT id, date, time, doctor_id, doctor_name, location_id, treatment FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`
      ).bind(tenantId, id).first();
      if (existingRow) {
        cancelledSlot = {
          date: String(existingRow.date || ''),
          time: String(existingRow.time || ''),
          doctorId: String(existingRow.doctor_id || ''),
          doctorName: String(existingRow.doctor_name || ''),
          locationId: String(existingRow.location_id || ''),
          treatment: String(existingRow.treatment || 'Consultation')
        };
      }
      await db.deleteAppointment(d1, tenantId, id);
      if (cancelReason) {
        await d1.prepare(`UPDATE appointments SET cancel_reason = ? WHERE tenant_id = ? AND id = ?`).bind(cancelReason, tenantId, id).run();
      }
      if (cancelledSlot && cancelledSlot.date) {
        waitlistMatches = await waitlistDb.findMatchingWaitlistForSlot(d1, tenantId, cancelledSlot, 3);
      }
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
    const wantsJson = /application\/json/i.test(String(request.headers.get('Accept') || '')) || String(query.format || '') === 'json';
    const resp = wantsJson
      ? sendJson({ ok: true, deletedId: id, cancelReason, dialCode: doctorMeta.dialCode, slot: cancelledSlot, waitlistMatches, kpis })
      : sendPartialHtml('True');
    if (waitlistMatches.length) {
      try { resp.headers.set('X-Waitlist-Match-Count', String(waitlistMatches.length)); } catch { /* immutable */ }
    }
    return finish(attachKpiHeader(resp, kpis));
  }

  if (pathname === '/calendar/getdiaryevents' || pathname === '/calendar/getdiarysummary') {
    const locFilter = String(query.locationId || query.LocationID || '').trim();
    const filterByLoc = Boolean(locFilter && locFilter !== '0' && locFilter.toLowerCase() !== 'all');
    const includeCancelled = String(query.includeCancelled || '') === '1';
    const cancelClause = includeCancelled ? '' : " AND lower(a.status) != 'cancelled'";
    const [apptRes, blkRes, blkMetaRes] = await d1.batch([
      filterByLoc
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ?${cancelClause} AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ?${cancelClause} AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT * FROM blocked_slots WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'blockedSlotMeta'`).bind(tenantId)
    ]);
    const rawApptRows = apptRes.results || [];
    const appointments = rawApptRows.map((r) => {
      const a = db.rowToAppointment(r);
      a.cancelReason = String(r.cancel_reason || '');
      a.chairLabel = String(r.chair_label || a.chairLabel || '');
      a.appointmentType = String(r.appointment_type || a.appointmentType || '');
      return a;
    });
    const blkLocMap = new Map();
    for (const mRow of blkMetaRes.results || []) {
      const meta = db.safeJsonParse(mRow.data_json, {});
      if (meta && meta.locationId) blkLocMap.set(String(mRow.id), String(meta.locationId));
    }
    const blockedSlots = (blkRes.results || []).map((r) => {
      const s = db.rowToBlockedSlot(r);
      s.locationId = blkLocMap.get(s.id) || '';
      return s;
    });
    const events = appointments.map((a) => {
      const d = store.parseDDMMYYYY(a.date);
      const m = String(a.time || '10:30 AM').match(/(\d+):(\d+)\s*(AM|PM)/i);
      let h = m ? parseInt(m[1], 10) : 10;
      const min = m ? parseInt(m[2], 10) : 30;
      if (m && m[3].toUpperCase() === 'PM' && h < 12) h += 12;
      if (m && m[3].toUpperCase() === 'AM' && h === 12) h = 0;
      const duration = Math.max(5, Number(a.duration) || 15);
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min, 0);
      const end = new Date(start.getTime() + duration * 60000);
      return {
        id: a.id,
        title: `${a.title} (${a.treatment || 'Consultation'})`,
        patientName: a.title,
        treatment: a.treatment || 'Consultation',
        doctorId: a.doctorId || '',
        doctorName: a.doctorName || '',
        duration,
        start: store.formatLocalISO(start),
        end: store.formatLocalISO(end),
        allDay: false,
        color: '#0B6466',
        patientId: a.patientId,
        mobile: a.mobile,
        locationId: a.locationId,
        chairLabel: a.chairLabel || '',
        appointmentType: a.appointmentType || '',
        status: a.status || 'Confirmed',
        cancelReason: a.cancelReason || ''
      };
    });

    for (const blk of blockedSlots) {
      if (filterByLoc && blk.locationId && blk.locationId !== 'all' && blk.locationId !== locFilter) continue;
      const sd = store.parseDDMMYYYY(blk.startDate);
      const ed = store.parseDDMMYYYY(blk.endDate || blk.startDate);
      const sMin = store.parseTimeMinutes(blk.startTime || '09:00 AM');
      const eMin = store.parseTimeMinutes(blk.endTime || '10:00 AM');
      const start = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate(), Math.floor(sMin / 60), sMin % 60, 0);
      const end = new Date(ed.getFullYear(), ed.getMonth(), ed.getDate(), Math.floor(eMin / 60), eMin % 60, 0);
      const blkDuration = Math.max(15, Math.round((end.getTime() - start.getTime()) / 60000) || 60);
      events.push({
        id: blk.id,
        title: `Blocked: ${blk.title}`,
        duration: blkDuration,
        start: store.formatLocalISO(start),
        end: store.formatLocalISO(end),
        allDay: false,
        color: '#B42318',
        blocked: true,
        status: 'Blocked',
        locationId: blk.locationId || '',
        userId: blk.userId || '',
        startTime: blk.startTime || '09:00 AM',
        endTime: blk.endTime || '10:00 AM'
      });
    }
    return finish(sendJson(events));
  }

  if (pathname === '/calendar/bookpatientappointment' || pathname === '/calendar/bookappointment') {
    const cleanedPid = db.cleanRawPid(query.patientid || query.patientID);
    const eid = String(query.eventID || query.eventId || '0').trim();
    const initialDate = query.date ? store.normalizeDateDDMMYYYY(query.date, env) : store.getClinicAnchorDateDDMMYYYY(env);

    const stmts = [
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId)
    ];
    let exIdx = -1;
    let pIdx = -1;
    let apptIdx = -1;
    if (eid !== '0') { exIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, eid)); }
    if (cleanedPid) { pIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleanedPid, cleanedPid)); }
    if (eid === '0') { apptIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND date = ? AND lower(status) != 'cancelled' ORDER BY rowid ASC`).bind(tenantId, initialDate)); }

    const res = await d1.batch(stmts);
    const proceduresMasterList = (res[0].results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const exRow = exIdx >= 0 && res[exIdx].results ? res[exIdx].results[0] : null;
    const ex = exRow ? db.rowToAppointment(exRow) : null;
    const pRow = pIdx >= 0 && res[pIdx].results ? res[pIdx].results[0] : null;
    let p = pRow ? db.rowToPatient(pRow) : null;

    let preDate = ex ? ex.date : initialDate;
    let dayAppts;
    if (ex) {
      const followStmts = [d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND date = ? AND lower(status) != 'cancelled' ORDER BY rowid ASC`).bind(tenantId, preDate)];
      if (!p) followStmts.push(d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, ex.patientId));
      const fRes = await d1.batch(followStmts);
      dayAppts = (fRes[0].results || []).map(db.rowToAppointment);
      if (!p && fRes[1] && fRes[1].results && fRes[1].results[0]) p = db.rowToPatient(fRes[1].results[0]);
    } else {
      dayAppts = (res[apptIdx].results || []).map(db.rowToAppointment);
    }

    const defaultLoc = (doctorMeta.locations && doctorMeta.locations[0] && doctorMeta.locations[0].id) || 'loc-1';
    const loc = (ex && ex.locationId) || (p && p.locationId) || defaultLoc;
    const locOpts = (doctorMeta.locations || [{ id: 'loc-1', name: 'Main Clinic' }])
      .map((l) => `<option value="${esc(l.id)}" ${String(loc) === String(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`)
      .join('');
    const [allBlocked, timingsList, doctorsList] = await Promise.all([
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId),
      loadTenantDoctors(d1, tenantId, doctorMeta)
    ]);
    const selectedDocId = (ex && ex.doctorId && doctorsList.some((d) => String(d.id) === String(ex.doctorId)))
      ? String(ex.doctorId)
      : String((doctorsList.find((d) => String(d.id) === String(doctorMeta.userId)) || doctorsList[0]).id);
    const doctorOpts = doctorsList
      .map((d) => `<option value="${esc(d.id)}"${String(d.id) === selectedDocId ? ' selected' : ''}>${esc(d.name)}</option>`)
      .join('');
    let dateInfo = getBookedTimesForDate(dayAppts, preDate, env, getBlockedSlotsForDate(allBlocked, preDate, loc), timingsList);
    const shouldRolloverNext = !ex && !query.time && !dateInfo.nextOpenSlot &&
      (String(query.autoNext || '') === '1' || !query.date || preDate === store.getClinicTodayDDMMYYYY(env));
    if (shouldRolloverNext) {
      const nextAvail = await findNextAvailableDateAndSlot(d1, tenantId, preDate, loc, env, allBlocked, timingsList);
      preDate = nextAvail.date;
      dayAppts = nextAvail.appts;
      dateInfo = getBookedTimesForDate(dayAppts, preDate, env, getBlockedSlotsForDate(allBlocked, preDate, loc), timingsList);
    }
    const slotPlan = buildClinicSlotsForDate(timingsList, preDate);
    const preTime = ex ? formatTime12h(ex.time) : (query.time ? formatTime12h(query.time) : (dateInfo.nextOpenSlot || slotPlan.slots[0] || '09:00 AM'));
    const preDur = String(ex ? (ex.duration || slotPlan.slotDuration || 15) : (slotPlan.slotDuration || 15));
    const treatmentOpts = ['Consultation', ...proceduresMasterList.map((pr) => pr.name)]
      .filter((v, i, arr) => v && arr.indexOf(v) === i)
      .map((name) => `<option value="${esc(name)}"></option>`).join('');
    const durOptions = [15, 30, 45, 60].map((m) => `<option value="${m}" ${String(m) === preDur ? 'selected' : ''}>${m} mins</option>`).join('');
    const bookedSet = new Set(dateInfo.bookedTimes || []);
    const blockedSet = new Set(dateInfo.blockedTimes || []);
    const buildOptGroup = (label, arr) => {
      if (!arr || !arr.length) return '';
      const opts = arr.map((t) => {
        const tag = bookedSet.has(t) ? ' (Booked)' : (blockedSet.has(t) ? ' (Blocked)' : '');
        return `<option value="${esc(t)}"${t === preTime ? ' selected' : ''}>${esc(t)}${tag}</option>`;
      }).join('');
      return `<optgroup label="${esc(label)}">${opts}</optgroup>`;
    };
    const hasPreTimeInPlan = slotPlan.slots.includes(preTime);
    const timeSlotOptionsHtml = (hasPreTimeInPlan ? '' : `<option value="${esc(preTime)}" selected>${esc(preTime)} (Custom)</option>`) +
      buildOptGroup('Morning', slotPlan.morning) +
      buildOptGroup('Afternoon', slotPlan.afternoon) +
      buildOptGroup('Evening', slotPlan.evening);

    const bookedDetails = dayAppts
      .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled' && String(a.status || '').toLowerCase() !== 'no-show')
      .map((a) => ({ id: String(a.id), time: normalizeTime12h(a.time), locationId: String(a.locationId || 'loc-1'), title: String(a.title || 'Patient') }));

    const dialCode = String((doctorMeta && doctorMeta.dialCode) || '91').replace(/\D/g, '') || '91';
    const modeToggleHtml = !p ? `<div class="ui-qb-mode-toggle btn-group btn-group-sm w-100 mb-2" role="tablist" aria-label="Patient type">
        <button type="button" role="tab" aria-selected="true" class="btn btn-outline-primary active flex-fill" id="uiQbModeExisting" data-qb-inline-mode="existing" data-ui-action="qb-mode-existing">Existing Patient</button>
        <button type="button" role="tab" aria-selected="false" class="btn btn-outline-primary flex-fill" id="uiQbModeNew" data-qb-inline-mode="new" data-ui-action="qb-mode-new">New Patient / Walk-in</button>
      </div>` : '';
    const newPatientFieldsHtml = !p ? `<div id="uiQbNewFields" class="ui-d-none">
        <div class="ui-qb-grid-2">
          <div class="ui-qb-field">
            <label class="ui-qb-label" for="qbFirstName">First Name *</label>
            <input class="form-control" id="qbFirstName" type="text" placeholder="e.g. Aarav" maxlength="50" autocomplete="off">
          </div>
          <div class="ui-qb-field">
            <label class="ui-qb-label" for="qbLastName">Last Name</label>
            <input class="form-control" id="qbLastName" type="text" placeholder="Optional" maxlength="50" autocomplete="off">
          </div>
        </div>
        <div class="ui-qb-grid-2 mt-2">
          <div class="ui-qb-field">
            <label class="ui-qb-label" for="qbNewMobile">Mobile *</label>
            <input class="form-control tabular-nums" id="qbNewMobile" type="tel" placeholder="10-digit mobile (+${esc(dialCode)} ok)" maxlength="20" autocomplete="off">
          </div>
          <div class="ui-qb-field">
            <span class="ui-qb-label">Gender</span>
            <div class="ui-gender-pills" role="radiogroup" aria-label="Patient gender">
              <label class="ui-gender-pill" for="qbGenderMale"><input type="radio" name="qbGender" id="qbGenderMale" value="1"><span>Male</span></label>
              <label class="ui-gender-pill" for="qbGenderFemale"><input type="radio" name="qbGender" id="qbGenderFemale" value="2"><span>Female</span></label>
              <label class="ui-gender-pill" for="qbGenderOther"><input type="radio" name="qbGender" id="qbGenderOther" value="3"><span>Other</span></label>
            </div>
          </div>
        </div>
        <div class="ui-qb-field mt-2">
          <label class="ui-qb-label" for="qbAllergies">Allergies / Medical Alerts</label>
          <input class="form-control" id="qbAllergies" type="text" placeholder="e.g. Penicillin, Diabetes (optional)" maxlength="200" autocomplete="off">
        </div>
      </div>` : '';

    const demoNowMins = (env && env.CLINIC_DEMO_DATE) ? -1 : getClinicNowMinutesIST(env);
    return finish(sendPartialHtml(`<form id="uiQuickBookForm" class="ui-quick-book-body" novalidate data-booked-times="${esc(JSON.stringify(dateInfo.bookedTimes))}" data-booked-details="${esc(JSON.stringify(bookedDetails))}" data-blocked-times="${esc(JSON.stringify(dateInfo.blockedTimes || []))}" data-blocked-slots="${esc(JSON.stringify(dateInfo.blockedSlots || []))}" data-clinic-timings="${esc(JSON.stringify(Array.isArray(timingsList) ? timingsList : []))}" data-locked-patient="${p ? '1' : '0'}" data-is-today="${dateInfo.isToday ? '1' : '0'}" data-now-mins="${dateInfo.nowMinutesIST}" data-today-now-mins="${demoNowMins}" data-past-times="${esc(JSON.stringify(dateInfo.pastTimes || []))}" data-today-ist="${esc(store.getClinicTodayDDMMYYYY(env))}">
      <input type="hidden" id="bookEventId" value="${esc(ex ? ex.id : eid)}">
      <input type="hidden" id="bookPatientId" value="${esc(p ? p.id : '')}">
      <input type="hidden" id="bookIsNewPatient" value="0">
      <div id="uiQuickBookError" class="ui-alert ui-alert-error ui-d-none" role="alert"></div>
      <div id="uiQuickBookConflict" class="ui-alert ui-alert-warning ui-d-none" role="status"></div>
      <div id="uiQuickBookSafety" class="ui-alert ui-alert-info${p ? '' : ' ui-d-none'}">Loading patient safety summary...</div>
      ${modeToggleHtml}
      <div id="uiQbExistingFields" class="ui-qb-grid-2">
        <div class="ui-qb-field ui-relative">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label class="ui-qb-label mb-0" for="eventTitle">Patient *</label>
          </div>
          <input class="form-control" id="eventTitle" autocomplete="off" placeholder="Search existing patient by name or mobile" value="${esc(p ? p.fullName : '')}" ${p ? 'readonly' : ''}>
          <div id="uiQbPatientSuggestions" class="ui-qb-suggestions ui-d-none" role="listbox" aria-label="Matching patients"></div>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="mobile">Mobile *</label>
          <input class="form-control tabular-nums" id="mobile" type="tel" placeholder="10-digit mobile (+${esc(dialCode)} ok)" value="${esc(p ? p.mobile : '')}" ${p ? 'readonly' : ''}>
        </div>
      </div>
      ${newPatientFieldsHtml}
      <div class="ui-qb-grid-3">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDate">Date *</label>
          <div class="input-group">
            <input class="form-control tabular-nums" id="eventDate" placeholder="10 Dec 2026" data-ui-date-format="display" value="${esc(store.formatDisplayDate(preDate))}">
            <div class="input-group-append"><button type="button" class="btn btn-outline-secondary" data-ui-date-for="eventDate" aria-label="Pick appointment date"><i class="far fa-calendar-alt" aria-hidden="true"></i></button></div>
          </div>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventTime">Time Slot *</label>
          <select class="form-control tabular-nums" id="eventTime">${timeSlotOptionsHtml}</select>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDuration">Duration</label>
          <select class="form-control" id="eventDuration">${durOptions}</select>
        </div>
      </div>
      <div class="ui-qb-grid-2">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Dname">Doctor</label>
          <select class="form-control" id="Dname">${doctorOpts}</select>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Lname">Location</label>
          <select class="form-control" id="Lname">${locOpts}</select>
        </div>
      </div>
      <div class="ui-qb-field">
        <label class="ui-qb-label" for="treatment">Treatment</label>
        <input class="form-control" id="treatment" list="uiQbTreatmentList" placeholder="Consultation, RCT, Scaling..." value="${esc(ex ? (ex.treatment || 'Consultation') : 'Consultation')}">
        <datalist id="uiQbTreatmentList">${treatmentOpts}</datalist>
      </div>
    </form>`));
  }

  return null;
}

module.exports = {
  getBlockedSlotsForDate,
  findBlockedSlotConflict,
  loadTenantTimings,
  hydrateClinicTimingsScript,
  getBookedTimesForDate,
  findNextAvailableDateAndSlot,
  loadDayStripStats,
  handleScheduleRoutes
};
