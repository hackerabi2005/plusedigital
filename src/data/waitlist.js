const store = require('../../lib/store');
const { requireTenantId, newId, touchSavedAtStmt } = require('./core');

const DAY_KEYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const DAY_LABELS = {
  sun: 'Sun',
  mon: 'Mon',
  tue: 'Tue',
  wed: 'Wed',
  thu: 'Thu',
  fri: 'Fri',
  sat: 'Sat'
};

const VALID_WINDOWS = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening'
};

const VALID_STATUSES = {
  waiting: 'Waiting',
  active: 'Waiting',
  notified: 'Notified',
  booked: 'Booked',
  cancelled: 'Cancelled',
  canceled: 'Cancelled'
};

function isWildcardValue(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  return !s || s === 'any' || s === 'all' || s === 'anytime' || s === 'any day' || s === 'any doctor' || s === 'none' || s === '0';
}

function normalizeDoctorId(raw) {
  return isWildcardValue(raw) ? '' : String(raw).trim().slice(0, 80);
}

function normalizeDoctorName(raw) {
  return isWildcardValue(raw) ? '' : String(raw).trim().slice(0, 120);
}

function normalizePreferredWindow(raw) {
  if (isWildcardValue(raw)) return '';
  const k = String(raw).trim().toLowerCase();
  return VALID_WINDOWS[k] || '';
}

function normalizePreferredDays(raw) {
  const arr = Array.isArray(raw)
    ? raw
    : String(raw ?? '').split(/[,\s;]+/);
  const seen = new Set();
  const out = [];
  for (const item of arr) {
    if (isWildcardValue(item)) continue;
    const key = String(item).trim().toLowerCase().slice(0, 3);
    if (!DAY_KEYS.includes(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

function normalizeWaitlistStatus(raw, fallback = 'Waiting') {
  const k = String(raw ?? '').trim().toLowerCase();
  return VALID_STATUSES[k] || fallback;
}

function getWindowForTime(timeStr) {
  const raw = String(timeStr || '').trim();
  if (!raw || !/^\d{1,2}:\d{1,2}/.test(raw)) return '';
  const mins = store.parseTimeMinutes(raw);
  if (mins < 12 * 60) return 'morning';
  if (mins < 17 * 60) return 'afternoon';
  return 'evening';
}

function getDayKeyForDate(dateStr) {
  const dt = store.parseDDMMYYYY(store.normalizeDateDDMMYYYY(dateStr));
  if (!dt || Number.isNaN(dt.getTime())) return '';
  return DAY_KEYS[dt.getDay()] || '';
}

function rowToWaitlist(r) {
  const days = normalizePreferredDays(r.preferred_days || '');
  const prefWin = normalizePreferredWindow(r.preferred_window || '');
  const docId = normalizeDoctorId(r.doctor_id || '');
  const docName = normalizeDoctorName(r.doctor_name || '');
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    patientName: String(r.patient_name || ''),
    mobile: String(r.mobile || ''),
    doctorId: docId,
    doctorName: docName,
    preferredDays: days,
    preferredDaysLabel: days.length ? days.map((d) => DAY_LABELS[d] || d).join(', ') : 'Any day',
    preferredWindow: prefWin,
    preferredWindowLabel: prefWin || 'Any time',
    reason: String(r.reason || ''),
    notes: String(r.notes || ''),
    status: normalizeWaitlistStatus(r.status || 'Waiting'),
    createdAt: String(r.created_at || '')
  };
}

async function listWaitlist(db, tenantId, { status = '', limit = 200 } = {}) {
  const tid = requireTenantId(tenantId);
  const safeLimit = Math.min(500, Math.max(1, parseInt(limit, 10) || 200));
  const cleanStatus = isWildcardValue(status) ? '' : normalizeWaitlistStatus(status, '');
  const listStmt = cleanStatus
    ? db.prepare(
        `SELECT * FROM waitlist
         WHERE tenant_id = ? AND status = ?
         ORDER BY created_at ASC, rowid ASC
         LIMIT ?`
      ).bind(tid, cleanStatus, safeLimit)
    : db.prepare(
        `SELECT * FROM waitlist
         WHERE tenant_id = ?
         ORDER BY
           CASE status
             WHEN 'Waiting' THEN 0
             WHEN 'Notified' THEN 1
             WHEN 'Booked' THEN 2
             ELSE 3
           END ASC,
           created_at ASC,
           rowid ASC
         LIMIT ?`
      ).bind(tid, safeLimit);
  const summaryStmt = db.prepare(
    `SELECT status, COUNT(*) AS cnt FROM waitlist WHERE tenant_id = ? GROUP BY status`
  ).bind(tid);
  const [res, summaryRes] = await db.batch([listStmt, summaryStmt]);
  const entries = (res.results || []).map(rowToWaitlist);
  const summary = { waiting: 0, notified: 0, booked: 0, cancelled: 0, total: 0 };
  for (const r of (summaryRes.results || [])) {
    const cnt = Number(r.cnt || 0);
    const k = normalizeWaitlistStatus(r.status || 'Waiting').toLowerCase();
    if (k === 'waiting') summary.waiting += cnt;
    else if (k === 'notified') summary.notified += cnt;
    else if (k === 'booked') summary.booked += cnt;
    else if (k === 'cancelled') summary.cancelled += cnt;
    summary.total += cnt;
  }
  return { entries, summary };
}

async function addWaitlistEntry(db, tenantId, data) {
  const tid = requireTenantId(tenantId);
  const id = `wl-${newId()}`;
  const days = normalizePreferredDays(data.preferredDays || data.preferred_days || '');
  const prefWin = normalizePreferredWindow(data.preferredWindow || data.preferred_window || '');
  const docId = normalizeDoctorId(data.doctorId || data.doctor_id || '');
  const docName = normalizeDoctorName(data.doctorName || data.doctor_name || '');
  const status = normalizeWaitlistStatus(data.status || 'Waiting');
  const createdAt = new Date().toISOString();
  const row = {
    tenant_id: tid,
    id,
    patient_id: String(data.patientId || data.patient_id || '').trim().slice(0, 80),
    patient_name: String(data.patientName || data.patient_name || '').trim().slice(0, 120),
    mobile: String(data.mobile || '').trim().slice(0, 20),
    doctor_id: docId,
    doctor_name: docName,
    preferred_days: days.join(','),
    preferred_window: prefWin,
    reason: String(data.reason || '').trim().slice(0, 160),
    notes: String(data.notes || '').trim().slice(0, 400),
    status,
    created_at: createdAt
  };
  await db.batch([
    db.prepare(
      `INSERT INTO waitlist (tenant_id, id, patient_id, patient_name, mobile, doctor_id, doctor_name, preferred_days, preferred_window, reason, notes, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      row.tenant_id, row.id, row.patient_id, row.patient_name, row.mobile,
      row.doctor_id, row.doctor_name, row.preferred_days, row.preferred_window,
      row.reason, row.notes, row.status, row.created_at
    ),
    touchSavedAtStmt(db, tid)
  ]);
  return rowToWaitlist(row);
}

async function updateWaitlistEntry(db, tenantId, id, patch) {
  const tid = requireTenantId(tenantId);
  const idStr = String(id || '').trim();
  if (!idStr) return null;
  const existing = await db.prepare(`SELECT * FROM waitlist WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!existing) return null;
  const existingStatus = normalizeWaitlistStatus(existing.status || 'Waiting');
  const next = {
    patient_name: patch.patientName !== undefined ? String(patch.patientName || '').trim().slice(0, 120) : existing.patient_name,
    mobile: patch.mobile !== undefined ? String(patch.mobile || '').trim().slice(0, 20) : existing.mobile,
    doctor_id: patch.doctorId !== undefined ? normalizeDoctorId(patch.doctorId) : normalizeDoctorId(existing.doctor_id),
    doctor_name: patch.doctorName !== undefined ? normalizeDoctorName(patch.doctorName) : normalizeDoctorName(existing.doctor_name),
    preferred_days: patch.preferredDays !== undefined ? normalizePreferredDays(patch.preferredDays).join(',') : normalizePreferredDays(existing.preferred_days).join(','),
    preferred_window: patch.preferredWindow !== undefined ? normalizePreferredWindow(patch.preferredWindow) : normalizePreferredWindow(existing.preferred_window),
    reason: patch.reason !== undefined ? String(patch.reason || '').trim().slice(0, 160) : existing.reason,
    notes: patch.notes !== undefined ? String(patch.notes || '').trim().slice(0, 400) : existing.notes,
    status: patch.status !== undefined ? normalizeWaitlistStatus(patch.status, existingStatus) : existingStatus
  };
  if (!next.patient_name) next.patient_name = existing.patient_name;
  await db.batch([
    db.prepare(
      `UPDATE waitlist
       SET patient_name = ?, mobile = ?, doctor_id = ?, doctor_name = ?, preferred_days = ?, preferred_window = ?, reason = ?, notes = ?, status = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(
      next.patient_name, next.mobile, next.doctor_id, next.doctor_name,
      next.preferred_days, next.preferred_window, next.reason, next.notes, next.status,
      tid, idStr
    ),
    touchSavedAtStmt(db, tid)
  ]);
  return rowToWaitlist({ ...existing, ...next });
}

async function deleteWaitlistEntry(db, tenantId, id) {
  const tid = requireTenantId(tenantId);
  const idStr = String(id || '').trim();
  if (!idStr) return false;
  const res = await db.batch([
    db.prepare(`DELETE FROM waitlist WHERE tenant_id = ? AND id = ?`).bind(tid, idStr),
    touchSavedAtStmt(db, tid)
  ]);
  return Boolean(res && res[0] && res[0].meta && res[0].meta.changes > 0);
}

async function findMatchingWaitlistForSlot(db, tenantId, slot, limit = 3) {
  const tid = requireTenantId(tenantId);
  if (!slot || !slot.date) return [];
  const dayKey = getDayKeyForDate(slot.date);
  const windowKey = getWindowForTime(slot.time || '');
  const slotDocId = normalizeDoctorId(slot.doctorId || '');
  const slotDocName = normalizeDoctorName(slot.doctorName || '').toLowerCase();

  const res = await db.prepare(
    `SELECT * FROM waitlist
     WHERE tenant_id = ? AND status = 'Waiting'
     ORDER BY created_at ASC, rowid ASC
     LIMIT 100`
  ).bind(tid).all();

  const scored = [];
  for (const r of res.results || []) {
    const entry = rowToWaitlist(r);
    let score = 0;

    // Doctor match (empty = wildcard for any doctor)
    if (entry.doctorId || entry.doctorName) {
      const eDocName = entry.doctorName.toLowerCase();
      const idMatch = Boolean(entry.doctorId && slotDocId && entry.doctorId === slotDocId);
      const nameMatch = Boolean(eDocName && slotDocName && eDocName === slotDocName);
      if (!idMatch && !nameMatch) continue;
      score += 2;
    }

    // Preferred day match (empty = wildcard for any day)
    if (entry.preferredDays.length > 0 && dayKey) {
      if (!entry.preferredDays.includes(dayKey)) continue;
      score += 1;
    }

    // Preferred time window match (empty = wildcard for any time)
    if (entry.preferredWindow && windowKey) {
      if (entry.preferredWindow.toLowerCase() !== windowKey) continue;
      score += 1;
    }

    scored.push({ entry, score });
  }

  scored.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return String(a.entry.createdAt || '').localeCompare(String(b.entry.createdAt || ''));
  });

  return scored.slice(0, Math.max(1, limit)).map((x) => x.entry);
}

module.exports = {
  normalizeDoctorId,
  normalizeDoctorName,
  normalizePreferredWindow,
  normalizePreferredDays,
  normalizeWaitlistStatus,
  rowToWaitlist,
  listWaitlist,
  addWaitlistEntry,
  updateWaitlistEntry,
  deleteWaitlistEntry,
  findMatchingWaitlistForSlot
};
