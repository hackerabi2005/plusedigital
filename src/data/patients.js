const store = require('../../lib/store');
const {
  PATIENT_SCOPED_TABLES,
  RESOLVED_PID_SQL,
  requireTenantId,
  safeJsonParse,
  runBatched,
  cleanRawPid,
  nextSeqStmt,
  nextSeq,
  touchSavedAtStmt,
  deleteR2KeysSafe,
  collectTenantR2Keys
} = require('./core');
const {
  rowToPatient,
  rowToAppointment,
  rowToCheckin,
  rowToBlockedSlot,
  rowToFile,
  rowToVital
} = require('./mappers');

async function getTenantFileUsageBytes(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const row = await db.prepare(
    `SELECT COALESCE(SUM(size_bytes), 0) AS used_bytes FROM patient_files WHERE tenant_id = ?`
  ).bind(tid).first();
  return Number((row && row.used_bytes) || 0);
}

async function getPatientFileById(db, tenantId, fileId) {
  const tid = requireTenantId(tenantId);
  const fid = String(fileId || '').trim();
  if (!fid) return null;
  const row = await db.prepare(
    `SELECT * FROM patient_files WHERE tenant_id = ? AND id = ? LIMIT 1`
  ).bind(tid, fid).first();
  return row ? rowToFile(row) : null;
}

async function listPatientFiles(db, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(patientId);
  if (!cleaned) return [];
  const res = await db.prepare(
    `SELECT * FROM patient_files WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`
  ).bind(tid, tid, cleaned, cleaned).all();
  return (res.results || []).map(rowToFile);
}

async function resolvePatientIdDb(db, tenantId, rawPid, fallback = '') {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(rawPid);
  if (!cleaned) return fallback;
  const row = await db.prepare(`SELECT patient_id FROM legacy_patient_id_map WHERE tenant_id = ? AND legacy_id = ?`).bind(tid, cleaned).first();
  return row ? String(row.patient_id) : cleaned;
}

async function getPatientRowByRawId(db, tenantId, rawPid) {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(rawPid);
  if (!cleaned) return null;
  const row = await db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${RESOLVED_PID_SQL} LIMIT 1`).bind(tid, tid, cleaned, cleaned).first();
  return row ? rowToPatient(row) : null;
}

function buildInsertPatientStmt(db, tenantId, p) {
  const tid = requireTenantId(tenantId);
  return db.prepare(
    `INSERT INTO patients (
      tenant_id, id, file_number, title, first_name, last_name, full_name, gender, mobile, email,
      location_id, location_name, added_date, avatar, color, active, dob, age,
      marital_status, children, phone, fax, address1, address2, country, state, city,
      region, zip, patient_group, note, referred_by, allergies, medical_history,
      blood_group, occupation, emergency_contact, notes, last_visit_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    tid,
    String(p.id),
    String(p.fileNumber || ''),
    String(p.title || ''),
    String(p.firstName || ''),
    String(p.lastName || ''),
    String(p.fullName || ''),
    String(p.gender || '1'),
    String(p.mobile || ''),
    String(p.email || ''),
    String(p.locationId || 'loc-1'),
    String(p.locationName || store.resolveLocationName(p.locationId)),
    String(p.addedDate || ''),
    String(p.avatar || ''),
    String(p.color || 'var(--ui-teal)'),
    p.active === false ? 0 : 1,
    String(p.dob || ''),
    p.age === undefined || p.age === null || p.age === '' ? null : Number(p.age),
    String(p.maritalStatus || ''),
    Number(p.children || 0),
    String(p.phone || ''),
    String(p.fax || ''),
    String(p.address1 || ''),
    String(p.address2 || ''),
    String(p.country || 'India'),
    String(p.state || ''),
    String(p.city || ''),
    String(p.region || ''),
    String(p.zip || ''),
    String(p.patientGroup || p.group || 'Regular Patients'),
    String(p.note || ''),
    String(p.referredBy || ''),
    String(p.allergies || ''),
    String(p.medicalHistory || ''),
    String(p.bloodGroup || ''),
    String(p.occupation || ''),
    String(p.emergencyContact || ''),
    String(p.notes || ''),
    String(p.lastVisitDate || '')
  );
}

async function insertPatient(db, tenantId, data) {
  const tid = requireTenantId(tenantId);
  let id = data.id ? String(data.id) : '';
  let fileNumber = data.fileNumber ? String(data.fileNumber) : '';
  if (!id && !fileNumber) {
    const seqRes = await db.batch([
      nextSeqStmt(db, tid, 'patient_id', 2224000),
      nextSeqStmt(db, tid, 'file_number', 1000)
    ]);
    id = String((seqRes[0].results && seqRes[0].results[0] && seqRes[0].results[0].next_val) || 2224001);
    fileNumber = String((seqRes[1].results && seqRes[1].results[0] && seqRes[1].results[0].next_val) || 1001);
  } else if (!id) {
    id = await nextSeq(db, tid, 'patient_id', 2224000);
  } else if (!fileNumber) {
    fileNumber = await nextSeq(db, tid, 'file_number', 1000);
  }
  const p = { ...data, id, fileNumber };
  await db.batch([buildInsertPatientStmt(db, tid, p), touchSavedAtStmt(db, tid)]);
  return p;
}

async function updatePatient(db, tenantId, p, expectedVersion = null) {
  const tid = requireTenantId(tenantId);
  const useVersionCheck = expectedVersion !== null && expectedVersion !== undefined && expectedVersion !== '' && Number.isFinite(Number(expectedVersion));
  const binds = [
    String(p.fileNumber || ''),
    String(p.title || ''),
    String(p.firstName || ''),
    String(p.lastName || ''),
    String(p.fullName || ''),
    String(p.gender || '1'),
    String(p.mobile || ''),
    String(p.email || ''),
    String(p.locationId || 'loc-1'),
    String(p.locationName || ''),
    String(p.addedDate || ''),
    String(p.avatar || ''),
    p.active === false ? 0 : 1,
    String(p.dob || ''),
    p.age === undefined || p.age === null || p.age === '' ? null : Number(p.age),
    String(p.maritalStatus || ''),
    Number(p.children || 0),
    String(p.phone || ''),
    String(p.fax || ''),
    String(p.address1 || ''),
    String(p.address2 || ''),
    String(p.country || 'India'),
    String(p.state || ''),
    String(p.city || ''),
    String(p.region || ''),
    String(p.zip || ''),
    String(p.patientGroup || p.group || 'Regular Patients'),
    String(p.note || ''),
    String(p.referredBy || ''),
    String(p.allergies || ''),
    String(p.medicalHistory || ''),
    String(p.bloodGroup || ''),
    String(p.occupation || ''),
    String(p.emergencyContact || ''),
    String(p.notes || ''),
    String(p.lastVisitDate || ''),
    tid,
    String(p.id)
  ];
  const updateSql = `UPDATE patients SET
        file_number = ?, title = ?, first_name = ?, last_name = ?, full_name = ?,
        gender = ?, mobile = ?, email = ?, location_id = ?, location_name = ?,
        added_date = ?, avatar = ?, active = ?, dob = ?, age = ?, marital_status = ?,
        children = ?, phone = ?, fax = ?, address1 = ?, address2 = ?, country = ?,
        state = ?, city = ?, region = ?, zip = ?, patient_group = ?, note = ?,
        referred_by = ?, allergies = ?, medical_history = ?, blood_group = ?,
        occupation = ?, emergency_contact = ?, notes = ?, last_visit_date = ?,
        version = version + 1
       WHERE tenant_id = ? AND id = ?${useVersionCheck ? ' AND version = ?' : ''}`;
  if (useVersionCheck) binds.push(Number(expectedVersion));

  const updRes = await db.prepare(updateSql).bind(...binds).run();
  if (useVersionCheck && (!updRes || !updRes.meta || Number(updRes.meta.changes || 0) === 0)) {
    return { conflict: true };
  }
  p.version = Number(p.version || 1) + 1;
  await db.batch([
    db.prepare(`UPDATE appointments SET title = ?, mobile = ? WHERE tenant_id = ? AND patient_id = ?`).bind(
      String(p.fullName || ''), String(p.mobile || ''), tid, String(p.id)
    ),
    db.prepare(`UPDATE checkins SET patient_name = ?, mobile = ? WHERE tenant_id = ? AND patient_id = ?`).bind(
      String(p.fullName || ''), String(p.mobile || ''), tid, String(p.id)
    ),
    db.prepare(`UPDATE lab_orders SET patient_name = ? WHERE tenant_id = ? AND patient_id = ?`).bind(
      String(p.fullName || ''), tid, String(p.id)
    ),
    touchSavedAtStmt(db, tid)
  ]);
  return { ok: true, version: p.version };
}

async function setPatientActive(db, tenantId, pid, active) {
  const tid = requireTenantId(tenantId);
  await db.batch([
    db.prepare(`UPDATE patients SET active = ? WHERE tenant_id = ? AND id = ?`).bind(active ? 1 : 0, tid, String(pid)),
    touchSavedAtStmt(db, tid)
  ]);
}

async function deletePatient(db, tenantId, pid, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const idStr = String(pid || '').trim();
  if (!idStr) return false;
  const r2Keys = r2Bucket ? await collectTenantR2Keys(db, tid, ' AND patient_id = ?', [idStr]) : [];
  const stmts = [
    ...PATIENT_SCOPED_TABLES.map((tbl) =>
      db.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ? AND patient_id = ?`).bind(tid, idStr)
    ),
    db.prepare(`DELETE FROM legacy_patient_id_map WHERE tenant_id = ? AND patient_id = ?`).bind(tid, idStr),
    db.prepare(`DELETE FROM patients WHERE tenant_id = ? AND id = ?`).bind(tid, idStr),
    touchSavedAtStmt(db, tid)
  ];
  await runBatched(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
  return true;
}

async function insertAppointment(db, tenantId, appt, { checkConflict = false } = {}) {
  const tid = requireTenantId(tenantId);
  const id = appt.id ? String(appt.id) : await nextSeq(db, tid, 'appointment_id', 900100);
  const rec = { ...appt, id };
  if (checkConflict) {
    const newStart = store.parseTimeMinutes(rec.time);
    const newDur = Number(rec.duration || 15) || 15;
    const newEnd = newStart + newDur;
    const sqlStartMins = `((CASE WHEN upper(substr(time, 7, 2)) = 'PM' AND CAST(substr(time, 1, 2) AS INTEGER) != 12 THEN CAST(substr(time, 1, 2) AS INTEGER) + 12 WHEN upper(substr(time, 7, 2)) = 'AM' AND CAST(substr(time, 1, 2) AS INTEGER) = 12 THEN 0 ELSE CAST(substr(time, 1, 2) AS INTEGER) END) * 60 + CAST(substr(time, 4, 2) AS INTEGER))`;
    // Atomic single-statement interval-overlap guard eliminates two-tab double-booking race in SQLite/D1
    const insRes = await db.prepare(
      `INSERT INTO appointments (tenant_id, id, patient_id, title, mobile, doctor_id, doctor_name, location_id, location_name, date, time, duration, status, treatment, consultation_code)
       SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM appointments
         WHERE tenant_id = ? AND date = ? AND location_id = ?
           AND lower(status) NOT IN ('cancelled', 'no-show', 'no show')
           AND (
             time = ?
             OR (${sqlStartMins} < ? AND ? < (${sqlStartMins} + COALESCE(NULLIF(duration, 0), 15)))
           )
       )`
    ).bind(
      tid, rec.id, String(rec.patientId), String(rec.title || ''), String(rec.mobile || ''),
      String(rec.doctorId || tid), String(rec.doctorName || ''), String(rec.locationId || 'loc-1'),
      String(rec.locationName || ''), String(rec.date || ''), String(rec.time || ''),
      newDur, String(rec.status || 'Confirmed'),
      String(rec.treatment || 'Consultation'), String(rec.consultationCode || 'dental'),
      tid, String(rec.date || ''), String(rec.locationId || 'loc-1'),
      String(rec.time || ''), newEnd, newStart
    ).run();
    if (!insRes || !insRes.meta || Number(insRes.meta.changes || 0) === 0) {
      return { conflict: true };
    }
    await db.batch([touchSavedAtStmt(db, tid)]);
    return rec;
  }
  await db.batch([
    db.prepare(
      `INSERT INTO appointments (tenant_id, id, patient_id, title, mobile, doctor_id, doctor_name, location_id, location_name, date, time, duration, status, treatment, consultation_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, rec.id, String(rec.patientId), String(rec.title || ''), String(rec.mobile || ''),
      String(rec.doctorId || tid), String(rec.doctorName || ''), String(rec.locationId || 'loc-1'),
      String(rec.locationName || ''), String(rec.date || ''), String(rec.time || ''),
      Number(rec.duration || 15), String(rec.status || 'Confirmed'),
      String(rec.treatment || 'Consultation'), String(rec.consultationCode || 'dental')
    ),
    touchSavedAtStmt(db, tid)
  ]);
  return rec;
}

async function updateAppointment(db, tenantId, appt) {
  const tid = requireTenantId(tenantId);
  const cleanStatus = String(appt.status || 'Confirmed').trim();
  const isTerminal = /^(completed|cancelled|no-show|no show)$/i.test(cleanStatus);
  const stmts = [
    db.prepare(
      `UPDATE appointments SET date = ?, time = ?, duration = ?, doctor_id = ?, location_id = ?, location_name = ?, treatment = ?, mobile = ?, status = ? WHERE tenant_id = ? AND id = ?`
    ).bind(
      String(appt.date), String(appt.time), Number(appt.duration || 15), String(appt.doctorId || tid),
      String(appt.locationId || 'loc-1'), String(appt.locationName || ''), String(appt.treatment || 'Consultation'),
      String(appt.mobile || ''), cleanStatus, tid, String(appt.id)
    )
  ];
  if (isTerminal) {
    stmts.push(
      db.prepare(
        `DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR ((appointment_id = '' OR appointment_id IS NULL) AND patient_id = (SELECT patient_id FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1)))`
      ).bind(tid, String(appt.id), tid, String(appt.id))
    );
  }
  stmts.push(touchSavedAtStmt(db, tid));
  await db.batch(stmts);
}

async function deleteAppointment(db, tenantId, id) {
  const tid = requireTenantId(tenantId);
  const idStr = String(id || '').trim();
  if (!idStr) return;
  await db.batch([
    db.prepare(`UPDATE appointments SET status = 'Cancelled' WHERE tenant_id = ? AND id = ?`).bind(tid, idStr),
    db.prepare(
      `DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR ((appointment_id = '' OR appointment_id IS NULL) AND patient_id = (SELECT patient_id FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1)))`
    ).bind(tid, idStr, tid, idStr),
    touchSavedAtStmt(db, tid)
  ]);
}

async function updateAppointmentStatus(db, tenantId, id, status) {
  const tid = requireTenantId(tenantId);
  const idStr = String(id || '').trim();
  if (!idStr) return null;
  const cleanStatus = String(status || 'Confirmed').trim();
  const isTerminal = /^(completed|cancelled|no-show|no show)$/i.test(cleanStatus);
  const stmts = [
    db.prepare(`UPDATE appointments SET status = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(cleanStatus, tid, idStr)
  ];
  if (isTerminal) {
    stmts.push(
      db.prepare(
        `DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR ((appointment_id = '' OR appointment_id IS NULL) AND patient_id = (SELECT patient_id FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1)))`
      ).bind(tid, idStr, tid, idStr)
    );
  }
  stmts.push(touchSavedAtStmt(db, tid));
  const res = await db.batch(stmts);
  const row = res[0].results && res[0].results[0];
  return row ? rowToAppointment(row) : null;
}

async function insertCheckin(db, tenantId, rec, returnMode = null, todayIST = '') {
  const tid = requireTenantId(tenantId);
  let targetApptId = String(rec.appointmentId || '').trim();
  if (!targetApptId && todayIST) {
    const todayAppt = await db.prepare(
      `SELECT id FROM appointments
       WHERE tenant_id = ? AND patient_id = ? AND date = ?
         AND lower(status) NOT IN ('completed', 'cancelled', 'no-show')
       ORDER BY rowid ASC LIMIT 1`
    ).bind(tid, String(rec.patientId), String(todayIST)).first();
    if (todayAppt && todayAppt.id) targetApptId = String(todayAppt.id);
  }
  const checkinDate = String(rec.checkinDate || todayIST || store.getClinicTodayDDMMYYYY(null));
  const stmts = [
    db.prepare(
      `INSERT INTO checkins (tenant_id, check_in_id, appointment_id, patient_id, patient_name, mobile, doctor_id, doctor_name, time, checkin_date, consultation_code)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, patient_id) DO UPDATE SET
         check_in_id = excluded.check_in_id,
         appointment_id = CASE WHEN excluded.appointment_id != '' THEN excluded.appointment_id ELSE checkins.appointment_id END,
         patient_name = excluded.patient_name,
         mobile = excluded.mobile,
         time = excluded.time,
         checkin_date = CASE WHEN excluded.checkin_date != '' THEN excluded.checkin_date ELSE checkins.checkin_date END`
    ).bind(
      tid, String(rec.checkInId), targetApptId, String(rec.patientId), String(rec.patientName || ''), String(rec.mobile || ''),
      String(rec.doctorId || tid), String(rec.doctorName || ''), String(rec.time || ''), checkinDate, String(rec.consultationCode || 'dental')
    )
  ];
  if (targetApptId) {
    stmts.push(
      db.prepare(`UPDATE appointments SET status = 'Checked In' WHERE tenant_id = ? AND id = ? AND lower(status) NOT IN ('completed', 'cancelled', 'no-show', 'no show')`).bind(tid, targetApptId)
    );
  }
  stmts.push(touchSavedAtStmt(db, tid));
  if (returnMode === 'count') stmts.push(db.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND (? = '' OR checkin_date = ?)`).bind(tid, checkinDate, checkinDate));
  else if (returnMode === 'list') stmts.push(db.prepare(`SELECT * FROM checkins WHERE tenant_id = ? AND (? = '' OR checkin_date = ?) ORDER BY rowid ASC`).bind(tid, checkinDate, checkinDate));
  const res = await db.batch(stmts);
  if (returnMode === 'count') {
    const last = res[res.length - 1];
    return Number((last.results && last.results[0] && last.results[0].cnt) || 0);
  }
  if (returnMode === 'list') {
    const last = res[res.length - 1];
    return (last.results || []).map(rowToCheckin);
  }
  return null;
}

async function deleteCheckin(db, tenantId, { cid, pid, rawPid, appointmentId, todayIST = '' }, returnCount = false) {
  const tid = requireTenantId(tenantId);
  const cleanedPid = cleanRawPid(rawPid ?? pid);
  let targetApptId = String(appointmentId || '').trim();
  let resolvedPid = cleanedPid;

  let existing = null;
  if (cid) {
    existing = await db.prepare(`SELECT check_in_id, appointment_id, patient_id FROM checkins WHERE tenant_id = ? AND check_in_id = ? LIMIT 1`).bind(tid, String(cid)).first();
  } else if (targetApptId) {
    existing = await db.prepare(`SELECT check_in_id, appointment_id, patient_id FROM checkins WHERE tenant_id = ? AND appointment_id = ? LIMIT 1`).bind(tid, targetApptId).first();
  } else if (cleanedPid) {
    existing = await db.prepare(`SELECT check_in_id, appointment_id, patient_id FROM checkins WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} LIMIT 1`).bind(tid, tid, cleanedPid, cleanedPid).first();
  }

  if (existing) {
    if (!targetApptId && existing.appointment_id) targetApptId = String(existing.appointment_id);
    if (!resolvedPid && existing.patient_id) resolvedPid = String(existing.patient_id);
  }

  const stmts = [];
  if (cid) stmts.push(db.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND check_in_id = ?`).bind(tid, String(cid)));
  if (targetApptId) {
    stmts.push(db.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR (appointment_id = '' AND patient_id = ?))`).bind(tid, targetApptId, resolvedPid || ''));
  } else if (cleanedPid) {
    stmts.push(db.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL}`).bind(tid, tid, cleanedPid, cleanedPid));
  }

  if (targetApptId) {
    stmts.push(
      db.prepare(`UPDATE appointments SET status = 'Completed' WHERE tenant_id = ? AND id = ? AND lower(status) != 'cancelled'`).bind(tid, targetApptId)
    );
  } else if (resolvedPid) {
    stmts.push(
      db.prepare(
        `UPDATE appointments SET status = 'Completed'
         WHERE tenant_id = ? AND id = (
           SELECT id FROM appointments
           WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} AND lower(status) IN ('checked in', 'in chair')
           ORDER BY rowid ASC LIMIT 1
         )`
      ).bind(tid, tid, tid, resolvedPid, resolvedPid)
    );
  }

  if (stmts.length) stmts.push(touchSavedAtStmt(db, tid));
  const countDate = String(todayIST || store.getClinicTodayDDMMYYYY(null));
  if (returnCount) stmts.push(db.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND checkin_date = ?`).bind(tid, countDate));
  if (!stmts.length) return 0;
  const res = await db.batch(stmts);
  if (returnCount) {
    const last = res[res.length - 1];
    return Number((last.results && last.results[0] && last.results[0].cnt) || 0);
  }
  return null;
}

async function insertBlockedSlot(db, tenantId, slot) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    db.prepare(
      `INSERT INTO blocked_slots (tenant_id, id, start_date, end_date, start_time, end_time, user_id, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(tid, String(slot.id), String(slot.startDate), String(slot.endDate), String(slot.startTime), String(slot.endTime), String(slot.userId || tid), String(slot.title || 'Blocked Time'))
  ];
  if (slot.locationId) {
    stmts.push(
      db.prepare(
        `INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json) VALUES (?, 'blockedSlotMeta', ?, 0, ?)
         ON CONFLICT(tenant_id, catalog, id) DO UPDATE SET data_json = excluded.data_json`
      ).bind(tid, String(slot.id), JSON.stringify({ locationId: String(slot.locationId) }))
    );
  }
  stmts.push(touchSavedAtStmt(db, tid));
  await db.batch(stmts);
}

async function deleteBlockedSlot(db, tenantId, slotId) {
  const tid = requireTenantId(tenantId);
  const idStr = String(slotId || '').trim();
  if (!idStr) return false;
  const res = await db.batch([
    db.prepare(`DELETE FROM blocked_slots WHERE tenant_id = ? AND id = ?`).bind(tid, idStr),
    db.prepare(`DELETE FROM settings_items WHERE tenant_id = ? AND catalog = 'blockedSlotMeta' AND id = ?`).bind(tid, idStr),
    touchSavedAtStmt(db, tid)
  ]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

async function loadBlockedSlotsWithMeta(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const [blkRes, metaRes] = await db.batch([
    db.prepare(`SELECT * FROM blocked_slots WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'blockedSlotMeta'`).bind(tid)
  ]);
  const blkLocMap = new Map();
  for (const mRow of metaRes.results || []) {
    const meta = safeJsonParse(mRow.data_json, {});
    if (meta && meta.locationId) blkLocMap.set(String(mRow.id), String(meta.locationId));
  }
  return (blkRes.results || []).map((r) => {
    const s = rowToBlockedSlot(r);
    s.locationId = blkLocMap.get(s.id) || '';
    return s;
  });
}

async function saveVital(d1, tenantId, pid, v, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO patient_vitals (tenant_id, id, patient_id, date, bp, pulse, temp, spo2, weight, height, rbs, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(v.id), String(pid), String(v.date), String(v.bp), String(v.pulse), String(v.temp), String(v.spo2), String(v.weight), String(v.height), String(v.rbs || ''), String(v.recordedAt)
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_vitals WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(pid)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(rowToVital) : null;
}

async function savePatientFile(d1, tenantId, pid, f, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO patient_files (
         tenant_id, id, patient_id, kind, date, title, file_name, notes, mime_type, uploaded_at,
         r2_key, thumb_r2_key, size_bytes, sha256, category, tooth
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(f.id), String(pid), String(f.kind || 'file'), String(f.date || ''), String(f.title || ''),
      String(f.fileName || ''), String(f.notes || ''), String(f.mimeType || 'application/octet-stream'),
      String(f.uploadedAt || ''), String(f.r2Key || ''), String(f.thumbR2Key || ''),
      Number(f.sizeBytes || 0), String(f.sha256 || ''), String(f.category || ''), String(f.tooth || '')
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_files WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(pid)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(rowToFile) : null;
}

async function deletePatientFile(d1, tenantId, fileId, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const fid = String(fileId || '').trim();
  if (!fid) return { ok: false, status: 400, error: 'File ID is required.' };
  const row = await d1.prepare(
    `SELECT id, patient_id, r2_key, thumb_r2_key FROM patient_files WHERE tenant_id = ? AND id = ? LIMIT 1`
  ).bind(tid, fid).first();
  if (!row) return { ok: false, status: 404, error: 'File not found.' };

  await d1.batch([
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND file_id = ?`).bind(tid, fid),
    d1.prepare(`DELETE FROM patient_file_blobs WHERE tenant_id = ? AND file_id = ?`).bind(tid, fid),
    d1.prepare(`DELETE FROM patient_files WHERE tenant_id = ? AND id = ?`).bind(tid, fid),
    touchSavedAtStmt(d1, tid)
  ]);
  if (r2Bucket && row.r2_key && !String(row.r2_key).startsWith('d1:')) {
    await deleteR2KeysSafe(r2Bucket, [row.r2_key, row.thumb_r2_key]);
  }
  return { ok: true, id: String(row.id), patientId: String(row.patient_id || '') };
}

function buildCommunicationStmt(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(`INSERT INTO communications (tenant_id, id, patient_id, date, type, lang, recipient, recipient_ids_json, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    tid, String(c.id), String(c.patientId || ''), String(c.date), String(c.type || 'SMS'), String(c.lang || ''),
    String(c.recipient || ''), JSON.stringify(c.recipientIds || []), String(c.message || ''), String(c.status || 'SMS Coming Soon (Saved Locally)')
  );
}

async function saveCommunication(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  await d1.batch([buildCommunicationStmt(d1, tid, c), touchSavedAtStmt(d1, tid)]);
}

function buildUpsertConsentStmt(d1, tenantId, pid, next) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(
    `INSERT INTO patient_consents (tenant_id, patient_id, treatment_consent, photo_consent, sms_consent, email_consent, notes, email, email_sent_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tenant_id, patient_id) DO UPDATE SET
       treatment_consent = excluded.treatment_consent,
       photo_consent = excluded.photo_consent,
       sms_consent = excluded.sms_consent,
       email_consent = excluded.email_consent,
       notes = excluded.notes,
       email = excluded.email,
       email_sent_at = excluded.email_sent_at,
       updated_at = excluded.updated_at`
  ).bind(
    tid,
    String(pid),
    next.treatmentConsent === undefined ? null : (next.treatmentConsent ? 1 : 0),
    next.photoConsent === undefined ? null : (next.photoConsent ? 1 : 0),
    next.smsConsent === undefined ? null : (next.smsConsent ? 1 : 0),
    next.emailConsent === undefined ? null : (next.emailConsent ? 1 : 0),
    String(next.notes || ''),
    String(next.email || ''),
    String(next.emailSentAt || ''),
    String(next.updatedAt || '')
  );
}

async function upsertConsent(d1, tenantId, pid, next) {
  const tid = requireTenantId(tenantId);
  await d1.batch([buildUpsertConsentStmt(d1, tid, pid, next), touchSavedAtStmt(d1, tid)]);
}

async function upsertConsentAndLog(d1, tenantId, pid, next, comm) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    buildUpsertConsentStmt(d1, tid, pid, next),
    buildCommunicationStmt(d1, tid, comm),
    touchSavedAtStmt(d1, tid)
  ]);
}

async function addPatientMedicalConditions(d1, tenantId, pid, items, returnList = false) {
  const tid = requireTenantId(tenantId);
  if (!pid) return returnList ? [] : null;
  const stmts = items.map((item) =>
    d1.prepare(`INSERT OR IGNORE INTO patient_conditions (tenant_id, patient_id, condition_id, name, alert_level, flag) VALUES (?, ?, ?, ?, ?, ?)`).bind(
      tid, String(pid), String(item.id || ''), String(item.name), String(item.alertLevel || 'Medium'), String(item.flag || '')
    )
  );
  if (stmts.length) stmts.push(touchSavedAtStmt(d1, tid));
  if (returnList) stmts.push(d1.prepare(`SELECT condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid ASC`).bind(tid, String(pid)));
  if (!stmts.length) return null;
  const res = await d1.batch(stmts);
  if (!returnList) return null;
  const last = res[res.length - 1];
  return (last.results || []).map((r) => ({ id: r.condition_id || String(r.id), name: String(r.name), alertLevel: String(r.alert_level || 'Medium'), flag: String(r.flag || '') }));
}

module.exports = {
  getTenantFileUsageBytes,
  getPatientFileById,
  listPatientFiles,
  resolvePatientIdDb,
  getPatientRowByRawId,
  buildInsertPatientStmt,
  insertPatient,
  updatePatient,
  setPatientActive,
  deletePatient,
  insertAppointment,
  updateAppointment,
  updateAppointmentStatus,
  deleteAppointment,
  insertCheckin,
  deleteCheckin,
  insertBlockedSlot,
  deleteBlockedSlot,
  loadBlockedSlotsWithMeta,
  saveVital,
  savePatientFile,
  deletePatientFile,
  buildCommunicationStmt,
  saveCommunication,
  buildUpsertConsentStmt,
  upsertConsent,
  upsertConsentAndLog,
  addPatientMedicalConditions
};
