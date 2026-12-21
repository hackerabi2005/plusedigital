const store = require('../../lib/store');
const {
  ALL_CATALOGS,
  requireTenantId,
  safeJsonParse,
  groupByPatient,
  applyMetaAndSettings,
  createBlankStateSkeleton,
  buildSettingsCatalogStmt,
  normalizeBranchFilter
} = require('./core');
const {
  rowToPatient,
  rowToAppointment,
  rowToCheckin,
  rowToWalletTx
} = require('./mappers');

async function getLastSavedAt(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const row = await db.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'savedAt'`).bind(tid).first();
  return row ? safeJsonParse(row.value_json, null) : null;
}

async function getDoctorMeta(db, tenantId, fallbackDoctor = null) {
  const tid = requireTenantId(tenantId);
  const row = await db.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'doctor'`).bind(tid).first();
  const fallback = fallbackDoctor || store.createMinimalState().doctor;
  return row ? safeJsonParse(row.value_json, fallback) : fallback;
}

async function getMetaAndCatalogs(db, tenantId, catalogs = ALL_CATALOGS, doctorMeta = null) {
  const tid = requireTenantId(tenantId);
  const stmts = [db.prepare(`SELECT key, value_json FROM clinic_meta WHERE tenant_id = ?`).bind(tid)];
  const hasCats = Array.isArray(catalogs) && catalogs.length > 0;
  if (hasCats) stmts.push(buildSettingsCatalogStmt(db, tid, catalogs));
  const res = await db.batch(stmts);
  const metaRows = res[0].results || [];
  const settingsRows = hasCats ? (res[1].results || []) : null;
  const base = createBlankStateSkeleton(doctorMeta);
  applyMetaAndSettings(base, metaRows, settingsRows, hasCats ? catalogs : []);
  const savedAtRow = metaRows.find((r) => r.key === 'savedAt');
  const lastSavedAt = savedAtRow ? safeJsonParse(savedAtRow.value_json, null) : null;
  return { state: base, lastSavedAt };
}

async function getDbCountsAndSavedAt(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const res = await db.batch([
    db.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'savedAt'`).bind(tid),
    db.prepare(
      `SELECT 'patients' AS k, COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1
       UNION ALL SELECT 'totalPatients', COUNT(*) FROM patients WHERE tenant_id = ?
       UNION ALL SELECT 'appointments', COUNT(*) FROM appointments WHERE tenant_id = ?
       UNION ALL SELECT 'checkins', COUNT(*) FROM checkins WHERE tenant_id = ?
       UNION ALL SELECT 'dentalConditions', COUNT(*) FROM dental_conditions WHERE tenant_id = ?
       UNION ALL SELECT 'dentalProcedures', COUNT(*) FROM dental_procedures WHERE tenant_id = ?
       UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions WHERE tenant_id = ?
       UNION ALL SELECT 'notes', COUNT(*) FROM notes WHERE tenant_id = ?
       UNION ALL SELECT 'clinicalExams', COUNT(*) FROM clinical_exams WHERE tenant_id = ?
       UNION ALL SELECT 'consultations', COUNT(*) FROM consultations WHERE tenant_id = ?
       UNION ALL SELECT 'labOrders', COUNT(*) FROM lab_orders WHERE tenant_id = ?
       UNION ALL SELECT 'communications', COUNT(*) FROM communications WHERE tenant_id = ?
       UNION ALL SELECT 'paymentRequests', COUNT(*) FROM payment_requests WHERE tenant_id = ?
       UNION ALL SELECT 'videos', COUNT(*) FROM videos WHERE tenant_id = ?
       UNION ALL SELECT 'blockedSlots', COUNT(*) FROM blocked_slots WHERE tenant_id = ?
       UNION ALL SELECT 'patientBillsCount', COUNT(*) FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided'
       UNION ALL SELECT 'patientVitalsCount', COUNT(*) FROM patient_vitals WHERE tenant_id = ?
       UNION ALL SELECT 'patientFilesCount', COUNT(*) FROM patient_files WHERE tenant_id = ?
       UNION ALL SELECT 'patientEstimatesCount', COUNT(*) FROM patient_estimates WHERE tenant_id = ?`
    ).bind(
      tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid
    )
  ]);
  const savedRow = res[0].results && res[0].results[0];
  const c = {};
  for (const row of (res[1].results || [])) {
    c[row.k] = Number(row.cnt || 0);
  }
  return {
    lastSavedAt: savedRow ? safeJsonParse(savedRow.value_json, null) : null,
    counts: {
      patients: c.patients || 0,
      totalPatients: c.totalPatients || 0,
      appointments: c.appointments || 0,
      checkins: c.checkins || 0,
      dentalConditions: c.dentalConditions || 0,
      dentalProcedures: c.dentalProcedures || 0,
      prescriptions: c.prescriptions || 0,
      notes: c.notes || 0,
      clinicalExams: c.clinicalExams || 0,
      consultations: c.consultations || 0,
      labOrders: c.labOrders || 0,
      communications: c.communications || 0,
      paymentRequests: c.paymentRequests || 0,
      videos: c.videos || 0,
      blockedSlots: c.blockedSlots || 0,
      patientBillsCount: c.patientBillsCount || 0,
      patientVitalsCount: c.patientVitalsCount || 0,
      patientFilesCount: c.patientFilesCount || 0,
      patientEstimatesCount: c.patientEstimatesCount || 0
    }
  };
}

async function getUsageState(db, tenantId, doctorMeta = null) {
  const tid = requireTenantId(tenantId);
  const res = await db.batch([
    db.prepare(`SELECT key, value_json FROM clinic_meta WHERE tenant_id = ?`).bind(tid),
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM patients WHERE tenant_id = ? AND active = 1) AS activePatients,
      (SELECT COUNT(*) FROM patients WHERE tenant_id = ?) AS totalPatients,
      (SELECT COUNT(*) FROM appointments WHERE tenant_id = ? AND lower(status) != 'cancelled') AS appointments,
      (SELECT COUNT(*) FROM lab_orders WHERE tenant_id = ?) AS labOrders,
      COALESCE((SELECT SUM(b.paid) FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND (p.id IS NULL OR p.active = 1)), 0) AS totalCollected,
      COALESCE((SELECT SUM(MAX(0, b.balance)) FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND (p.id IS NULL OR p.active = 1)), 0) AS totalPending`).bind(tid, tid, tid, tid, tid, tid),
    db.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid)
  ]);
  const base = createBlankStateSkeleton(doctorMeta);
  applyMetaAndSettings(base, res[0].results, null, []);
  const c = (res[1].results && res[1].results[0]) || {};
  const activeCount = Number(c.activePatients || 0);
  const totalCount = Number(c.totalPatients || 0);
  base.patients = Array.from({ length: activeCount }, () => ({ active: true }));
  base.totalPatientsCount = totalCount;
  base.appointments = new Array(Number(c.appointments || 0));
  base.labOrders = new Array(Number(c.labOrders || 0));
  base.totalCollected = store.roundCurrency(c.totalCollected || 0);
  base.totalPending = store.roundCurrency(c.totalPending || 0);
  base.walletTransactions = (res[2].results || []).map(rowToWalletTx);
  return base;
}

function buildFinancialSummaryStmt(db, tid, todayStr, todayDisplay, locFilter) {
  const tStr = String(todayStr || '');
  const tDisp = String(todayDisplay || '');
  if (locFilter) {
    return db.prepare(
      `WITH bill_totals AS (
         SELECT
           COALESCE(SUM(b.paid), 0) AS total_collected,
           COALESCE(SUM(MAX(0, b.balance)), 0) AS total_pending,
           COUNT(*) AS bill_count
         FROM patient_bills b
         JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
         WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(b.status) != 'voided'
       ),
       pay_today AS (
         SELECT COALESCE(SUM(bill_today), 0) AS val FROM (
           SELECT MIN(MAX(0, b.paid), COALESCE(SUM(bp.amount), 0)) AS bill_today
           FROM bill_payments bp
           JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided'
           JOIN patients p ON p.tenant_id = bp.tenant_id AND p.id = bp.patient_id
           WHERE bp.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND (bp.date = ? OR bp.date = ?)
           GROUP BY bp.bill_id, b.paid
         )
       )
       SELECT bt.total_collected, bt.total_pending, pt.val AS today_collected, bt.bill_count
       FROM bill_totals bt, pay_today pt`
    ).bind(tid, locFilter, tid, locFilter, tStr, tDisp);
  }
  return db.prepare(
    `WITH bill_totals AS (
       SELECT
         COALESCE(SUM(b.paid), 0) AS total_collected,
         COALESCE(SUM(MAX(0, b.balance)), 0) AS total_pending,
         COUNT(*) AS bill_count
       FROM patient_bills b
       LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
       WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND (p.id IS NULL OR p.active = 1)
     ),
     pay_today AS (
       SELECT COALESCE(SUM(bill_today), 0) AS val FROM (
         SELECT MIN(MAX(0, b.paid), COALESCE(SUM(bp.amount), 0)) AS bill_today
         FROM bill_payments bp
         JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided'
         LEFT JOIN patients p ON p.tenant_id = bp.tenant_id AND p.id = bp.patient_id
         WHERE bp.tenant_id = ? AND (bp.date = ? OR bp.date = ?) AND (p.id IS NULL OR p.active = 1)
         GROUP BY bp.bill_id, b.paid
       )
     )
     SELECT bt.total_collected, bt.total_pending, pt.val AS today_collected, bt.bill_count
     FROM bill_totals bt, pay_today pt`
  ).bind(tid, tid, tStr, tDisp);
}

async function loadDashboardActivityOnly(db, tenantId, locationId = '', env = null) {
  const tid = requireTenantId(tenantId);
  const locFilter = normalizeBranchFilter(locationId);
  const res = await db.batch([
    locFilter
      ? db.prepare(`SELECT c.date, c.patient_id FROM consultations c JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND p.location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT c.date, c.patient_id FROM consultations c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (p.id IS NULL OR p.active != 0)`).bind(tid),
    locFilter
      ? db.prepare(`SELECT a.date, a.status, a.location_id FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tid, locFilter)
      : db.prepare(`SELECT a.date, a.status, a.location_id FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tid),
    locFilter
      ? db.prepare(`SELECT added_date, active, location_id FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT added_date, active, location_id FROM patients WHERE tenant_id = ? AND active = 1`).bind(tid),
    locFilter
      ? db.prepare(`SELECT e.date, e.patient_id FROM clinical_exams e JOIN patients p ON p.tenant_id = e.tenant_id AND p.id = e.patient_id WHERE e.tenant_id = ? AND p.active = 1 AND p.location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT e.date, e.patient_id FROM clinical_exams e LEFT JOIN patients p ON p.tenant_id = e.tenant_id AND p.id = e.patient_id WHERE e.tenant_id = ? AND (p.id IS NULL OR p.active != 0)`).bind(tid),
    locFilter
      ? db.prepare(`SELECT rx.date, rx.patient_id FROM prescriptions rx JOIN patients p ON p.tenant_id = rx.tenant_id AND p.id = rx.patient_id WHERE rx.tenant_id = ? AND p.active = 1 AND p.location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT rx.date, rx.patient_id FROM prescriptions rx LEFT JOIN patients p ON p.tenant_id = rx.tenant_id AND p.id = rx.patient_id WHERE rx.tenant_id = ? AND (p.id IS NULL OR p.active != 0)`).bind(tid),
    locFilter
      ? db.prepare(`SELECT dc.date, dc.patient_id FROM dental_conditions dc JOIN patients p ON p.tenant_id = dc.tenant_id AND p.id = dc.patient_id WHERE dc.tenant_id = ? AND p.active = 1 AND p.location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT dc.date, dc.patient_id FROM dental_conditions dc LEFT JOIN patients p ON p.tenant_id = dc.tenant_id AND p.id = dc.patient_id WHERE dc.tenant_id = ? AND (p.id IS NULL OR p.active != 0)`).bind(tid)
  ]);
  const consultations = (res[0].results || []).map((r) => ({
    date: store.normalizeDateDDMMYYYY(r.date || '', env),
    patientId: String(r.patient_id || '')
  }));
  const seenClinicalVisits = new Set(
    consultations.filter((c) => c.patientId).map((c) => `${c.date}|${c.patientId}`)
  );
  for (const idx of [3, 4, 5]) {
    for (const r of res[idx].results || []) {
      const date = store.normalizeDateDDMMYYYY(r.date || '', env);
      const patientId = String(r.patient_id || '');
      const visitKey = patientId ? `${date}|${patientId}` : '';
      if (visitKey && seenClinicalVisits.has(visitKey)) continue;
      if (visitKey) seenClinicalVisits.add(visitKey);
      consultations.push({ date, patientId });
    }
  }
  return {
    consultations,
    appointments: (res[1].results || []).map((r) => ({ date: store.normalizeDateDDMMYYYY(r.date || '', env), status: String(r.status || ''), locationId: String(r.location_id || '') })),
    patients: (res[2].results || []).map((r) => ({ addedDate: store.normalizeDateDDMMYYYY(r.added_date || '', env), active: r.active !== 0, locationId: String(r.location_id || '') }))
  };
}

function mergeCheckedInAppointmentsIntoCheckins(checkins, appointments) {
  const list = Array.isArray(checkins) ? checkins.slice() : [];
  const seenApptIds = new Set(list.map((c) => String(c.appointmentId || '')).filter(Boolean));
  const seenPatientIds = new Set(list.filter((c) => !c.appointmentId).map((c) => String(c.patientId || '')));
  for (const a of (appointments || [])) {
    if (!a || String(a.status || '').toLowerCase() !== 'checked in') continue;
    const aid = String(a.id || '');
    const pid = String(a.patientId || '');
    if (aid && seenApptIds.has(aid)) continue;
    if (!aid && seenPatientIds.has(pid)) continue;
    if (aid) seenApptIds.add(aid);
    list.push({
      checkInId: aid ? `appt-${aid}` : `pat-${pid}`,
      appointmentId: aid,
      patientId: pid,
      patientName: String(a.title || ''),
      mobile: String(a.mobile || ''),
      doctorId: String(a.doctorId || ''),
      doctorName: String(a.doctorName || ''),
      time: String(a.time || ''),
      consultationCode: String(a.consultationCode || 'dental')
    });
  }
  return list;
}

async function loadDashboardKpisOnly(db, tenantId, todayStr = '', locationId = '') {
  const tid = requireTenantId(tenantId);
  const todayDisplay = todayStr ? store.formatDisplayDate(todayStr) : '';
  const locFilter = normalizeBranchFilter(locationId);
  const stmts = [
    locFilter
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tid),
    locFilter
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tid, locFilter, String(todayStr || ''))
      : db.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0)`).bind(tid, String(todayStr || '')),
    locFilter
      ? db.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? AND (? = '' OR c.checkin_date = ?) ORDER BY c.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (? = '' OR c.checkin_date = ?) AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
    locFilter
      ? db.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND (? = '' OR a.date = ?) AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND (? = '' OR a.date = ?) AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
    buildFinancialSummaryStmt(db, tid, todayStr, todayDisplay, locFilter)
  ];
  const res = await db.batch(stmts);
  const activePatients = Number((res[0].results && res[0].results[0] && res[0].results[0].cnt) || 0);
  const todayAppointments = Number((res[1].results && res[1].results[0] && res[1].results[0].cnt) || 0);
  const rawCheckins = (res[2].results || []).map(rowToCheckin);
  const checkedInAppts = (res[3].results || []).map(rowToAppointment);
  const checkinsCount = mergeCheckedInAppointmentsIntoCheckins(rawCheckins, checkedInAppts).length;
  const fin = (res[4].results && res[4].results[0]) || {};
  return {
    activePatients,
    todayAppointments,
    checkinsCount,
    totalCollected: store.roundCurrency(fin.total_collected || 0),
    todayCollected: store.roundCurrency(fin.today_collected || 0),
    totalPending: store.roundCurrency(fin.total_pending || 0),
    billCount: Number(fin.bill_count || 0),
    locationId: locFilter || 'all'
  };
}

const SCHEDULE_CLINICAL_ALERT_RE = /(allerg|penicillin|amoxicill|amoxycill|ampicill|augmentin|amoxyclav|beta[- ]?lactam|sulfa|nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic|lidocaine|lignocaine|warfarin|anticoagulant|antiplatelet|blood[- ]?thinner|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|bleeding|hemophilia|haemophilia|pregnan|lactat|breastfeed|diabet|hypertens|hbv|hcv|hiv|hepatitis|tb|tuberculosis)/i;

function buildPatientMedicalAlerts(p, condList) {
  const seen = new Set();
  const out = [];
  const pushAlert = (raw) => {
    const clean = String(raw || '').trim();
    if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
    const key = clean.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(clean);
  };
  for (const c of condList || []) {
    if (c && c.name) pushAlert(c.name);
    if (c && c.flag && SCHEDULE_CLINICAL_ALERT_RE.test(String(c.flag))) pushAlert(c.flag);
  }
  if (p) {
    for (const field of [p.allergies, p.medicalAlerts, p.medicalHistory, p.medicalConditions]) {
      if (Array.isArray(field)) {
        for (const item of field) {
          if (item && typeof item === 'object') pushAlert(item.name || item.label || item.title || '');
          else for (const part of String(item || '').split(/[,;\n]+/)) pushAlert(part);
        }
      } else if (field) {
        for (const part of String(field).split(/[,;\n]+/)) pushAlert(part);
      }
    }
  }
  return out;
}

function attachMedicalAlertsToSchedule(state) {
  if (!state) return state;
  const pMap = new Map((state.patients || []).map((p) => [String(p.id), p]));
  const condsMap = state.patientConditions || {};
  const alertsFor = (pid) => {
    const idStr = String(pid || '');
    return buildPatientMedicalAlerts(pMap.get(idStr) || null, condsMap[idStr] || []);
  };
  for (const a of state.appointments || []) {
    if (a) a.medicalAlerts = alertsFor(a.patientId);
  }
  for (const c of state.checkins || []) {
    if (c) c.medicalAlerts = alertsFor(c.patientId);
  }
  return state;
}

async function ensureSchedulePatientsLoaded(db, tenantId, state) {
  const tid = requireTenantId(tenantId);
  const haveIds = new Set((state.patients || []).map((p) => String(p.id)));
  const needed = [];
  const seenNeed = new Set();
  for (const a of state.appointments || []) {
    const pid = String((a && a.patientId) || '').trim();
    if (pid && !haveIds.has(pid) && !seenNeed.has(pid)) { seenNeed.add(pid); needed.push(pid); }
  }
  for (const c of state.checkins || []) {
    const pid = String((c && c.patientId) || '').trim();
    if (pid && !haveIds.has(pid) && !seenNeed.has(pid)) { seenNeed.add(pid); needed.push(pid); }
  }
  if (!needed.length) return state;
  const stmts = [];
  for (let i = 0; i < needed.length; i += 80) {
    const chunk = needed.slice(i, i + 80);
    const ph = chunk.map(() => '?').join(', ');
    stmts.push(db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id IN (${ph})`).bind(tid, ...chunk));
  }
  const res = await db.batch(stmts);
  const extra = [];
  for (const r of res) {
    for (const row of r.results || []) extra.push(rowToPatient(row));
  }
  state.patients = [...(state.patients || []), ...extra];
  return state;
}

async function loadSchedulePatientsAndConditions(db, tenantId, state) {
  const tid = requireTenantId(tenantId);
  const condRows = await db.prepare(
    `SELECT patient_id, condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? ORDER BY rowid ASC`
  ).bind(tid).all();
  state.patientConditions = groupByPatient(condRows.results, (r) => ({
    id: r.condition_id || String(r.id),
    name: String(r.name),
    alertLevel: String(r.alert_level || 'Medium'),
    flag: String(r.flag || '')
  }));
  await ensureSchedulePatientsLoaded(db, tid, state);
  attachMedicalAlertsToSchedule(state);
  return state;
}

async function loadDashboardHomeState(db, tenantId, doctorMeta = null, todayStr = '', locationId = '') {
  const tid = requireTenantId(tenantId);
  const todayDisplay = todayStr ? store.formatDisplayDate(todayStr) : '';
  const locFilter = normalizeBranchFilter(locationId);
  const res = await db.batch([
    locFilter
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tid),
    locFilter
      ? db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ? ORDER BY rowid DESC LIMIT 12`).bind(tid, locFilter)
      : db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC LIMIT 12`).bind(tid),
    locFilter
      ? db.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tid, locFilter)
      : db.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tid),
    locFilter
      ? db.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? AND (? = '' OR c.checkin_date = ?) ORDER BY c.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (? = '' OR c.checkin_date = ?) AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
    buildFinancialSummaryStmt(db, tid, todayStr, todayDisplay, locFilter),
    db.prepare(`SELECT patient_id, condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid)
  ]);
  const base = createBlankStateSkeleton(doctorMeta);
  const activeCount = Number((res[0].results && res[0].results[0] && res[0].results[0].cnt) || 0);
  base.patients = (res[1].results || []).map(rowToPatient);
  base.appointments = (res[2].results || []).map(rowToAppointment);
  const todayCheckedInAppts = base.appointments.filter((a) => (!todayStr || a.date === todayStr) && String(a.status || '').toLowerCase() === 'checked in');
  base.checkins = mergeCheckedInAppointmentsIntoCheckins((res[3].results || []).map(rowToCheckin), todayCheckedInAppts);
  base.patientConditions = groupByPatient(res[5].results, (r) => ({
    id: r.condition_id || String(r.id),
    name: String(r.name),
    alertLevel: String(r.alert_level || 'Medium'),
    flag: String(r.flag || '')
  }));
  await ensureSchedulePatientsLoaded(db, tid, base);
  attachMedicalAlertsToSchedule(base);
  const fin = (res[4].results && res[4].results[0]) || {};
  const todayAppts = base.appointments.filter((a) => !todayStr || a.date === todayStr).length;
  return {
    state: base,
    activeCount,
    locationId: locFilter || 'all',
    kpis: {
      activePatients: activeCount,
      todayAppointments: todayAppts,
      checkinsCount: base.checkins.length,
      totalCollected: store.roundCurrency(fin.total_collected || 0),
      todayCollected: store.roundCurrency(fin.today_collected || 0),
      totalPending: store.roundCurrency(fin.total_pending || 0),
      billCount: Number(fin.bill_count || 0),
      locationId: locFilter || 'all'
    }
  };
}

async function loadAudienceState(db, tenantId, { needAppointments = false, needConditions = true, doctorMeta = null } = {}) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    db.prepare(`SELECT catalog, id, data_json FROM settings_items WHERE tenant_id = ? AND catalog IN ('groupsList', 'medicalConditionsMaster') ORDER BY sort_order ASC, rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tid)
  ];
  let condIdx = -1;
  let apptIdx = -1;
  if (needConditions) {
    condIdx = stmts.length;
    stmts.push(db.prepare(`SELECT patient_id, condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid));
  }
  if (needAppointments) {
    apptIdx = stmts.length;
    stmts.push(db.prepare(`SELECT patient_id, date, status FROM appointments WHERE tenant_id = ? AND lower(status) != 'cancelled'`).bind(tid));
  }
  const res = await db.batch(stmts);
  const base = createBlankStateSkeleton(doctorMeta);
  applyMetaAndSettings(base, null, res[0].results, ['groupsList', 'medicalConditionsMaster']);
  base.patients = (res[1].results || []).map(rowToPatient);
  if (condIdx >= 0) {
    base.patientConditions = groupByPatient(res[condIdx].results, (r) => ({
      id: r.condition_id || String(r.id),
      name: String(r.name),
      alertLevel: String(r.alert_level || 'Medium'),
      flag: String(r.flag || '')
    }));
  }
  if (apptIdx >= 0) {
    base.appointments = (res[apptIdx].results || []).map((r) => ({
      patientId: String(r.patient_id),
      date: String(r.date || ''),
      status: String(r.status || 'Confirmed')
    }));
  }
  return base;
}

module.exports = {
  getLastSavedAt,
  getDoctorMeta,
  getMetaAndCatalogs,
  getDbCountsAndSavedAt,
  getUsageState,
  buildFinancialSummaryStmt,
  loadDashboardActivityOnly,
  mergeCheckedInAppointmentsIntoCheckins,
  normalizeBranchFilter,
  loadDashboardKpisOnly,
  buildPatientMedicalAlerts,
  attachMedicalAlertsToSchedule,
  loadSchedulePatientsAndConditions,
  loadDashboardHomeState,
  loadAudienceState
};
