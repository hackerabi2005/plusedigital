const store = require('../../lib/store');
const {
  ALL_CATALOGS,
  PATIENT_TABLES,
  ALL_TENANT_TABLES,
  requireTenantId,
  safeJsonParse,
  runAtomicBatch,
  touchSavedAtStmt,
  deleteR2KeysSafe,
  collectTenantR2Keys
} = require('./core');
const {
  rowToDoctorAccount,
  accountToDoctorMeta,
  rowToWalletTx
} = require('./mappers');
const { buildInsertPatientStmt } = require('./patients');
const { logAuditEvent, HIDDEN } = require('./audit');

async function getDoctorAccountById(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const row = await db.prepare(
    `SELECT da.*, cm.value_json AS currency_json, dc.value_json AS dial_code_json,
            cl.etag AS clinic_logo_etag
     FROM doctor_accounts da
     LEFT JOIN clinic_meta cm ON cm.tenant_id = da.id AND cm.key = 'currency'
     LEFT JOIN clinic_meta dc ON dc.tenant_id = da.id AND dc.key = 'dialCode'
     LEFT JOIN clinic_logos cl ON cl.tenant_id = da.id
     WHERE da.id = ? LIMIT 1`
  ).bind(tid).first();
  const acc = rowToDoctorAccount(row);
  if (acc && row && row.clinic_logo_etag) {
    acc.clinicLogoEtag = String(row.clinic_logo_etag);
  }
  return acc;
}

async function listDoctorAccountsWithStats(db) {
  const rows = await db.prepare(
    `SELECT d.*,
      COALESCE(ps.active_patient_count, 0) AS active_patient_count,
      COALESCE(ps.patient_count, 0) AS patient_count,
      COALESCE(ap.appointment_count, 0) AS appointment_count,
      COALESCE(bs.total_collected, 0) AS total_collected,
      COALESCE(bs.total_pending, 0) AS total_pending
     FROM doctor_accounts d
     LEFT JOIN (
       SELECT tenant_id,
         SUM(CASE WHEN active = 1 THEN 1 ELSE 0 END) AS active_patient_count,
         COUNT(*) AS patient_count
       FROM patients
       GROUP BY tenant_id
     ) ps ON ps.tenant_id = d.id
     LEFT JOIN (
       SELECT tenant_id, COUNT(*) AS appointment_count
       FROM appointments
       GROUP BY tenant_id
     ) ap ON ap.tenant_id = d.id
     LEFT JOIN (
       SELECT b.tenant_id,
         SUM(b.paid) AS total_collected,
         SUM(MAX(0, b.balance)) AS total_pending
       FROM patient_bills b
       LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
       WHERE lower(b.status) != 'voided' AND (p.id IS NULL OR p.active = 1)
       GROUP BY b.tenant_id
     ) bs ON bs.tenant_id = d.id
     ORDER BY d.created_at DESC`
  ).all();
  return (rows.results || []).map((r) => ({
    ...rowToDoctorAccount(r),
    stats: {
      patients: Number(r.active_patient_count || 0),
      activePatients: Number(r.active_patient_count || 0),
      totalPatients: Number(r.patient_count || 0),
      appointments: Number(r.appointment_count || 0),
      totalCollected: store.roundCurrency(r.total_collected || 0),
      totalPending: store.roundCurrency(r.total_pending || 0)
    }
  }));
}

async function createDoctorAccount(db, { loginId, passwordHash, email = '', doctorName = '', clinicName = '', phone = '' }) {
  const now = new Date().toISOString();
  const id = `doc_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  const cleanLogin = String(loginId || '').trim();
  const defaultBranches = [{ id: 'loc-1', code: 'LOC-01', name: 'Main Clinic', city: '', phone: String(phone || ''), status: 'Primary Active' }];

  const seedState = store.createEmptyState({
    id,
    loginId: cleanLogin,
    doctorName: doctorName || cleanLogin,
    clinicName: clinicName || (doctorName ? `${doctorName} Dental Clinic` : 'Dentagram Dental Clinic'),
    email,
    phone,
    locations: defaultBranches
  });

  const stmts = [
    db.prepare(
      `INSERT INTO doctor_accounts (
        id, login_id, email, password_hash, token_version, role, status, profile_completed,
        doctor_name, clinic_name, qualification, registration_no, specialization,
        phone, address, city, state, branches_json, created_at, updated_at, last_login_at
      ) VALUES (?, ?, ?, ?, 1, 'doctor', 'Active', 0, ?, ?, '', '', 'General Dentistry', ?, '', '', '', ?, ?, ?, '')`
    ).bind(
      id, cleanLogin, String(email || '').trim(), String(passwordHash),
      String(doctorName || '').trim(), String(clinicName || '').trim(), String(phone || '').trim(),
      JSON.stringify(defaultBranches), now, now
    ),
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'doctor', ?)`).bind(id, JSON.stringify(seedState.doctor)),
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'walletBalance', '0')`).bind(id),
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'savedAt', ?)`).bind(id, JSON.stringify(now)),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'patient_id', 2224000)`).bind(id),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'file_number', 1000)`).bind(id),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'appointment_id', 900100)`).bind(id),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'lab_order_id', 100)`).bind(id)
  ];

  for (const cat of ALL_CATALOGS) {
    (seedState[cat] || []).forEach((item, idx) => {
      stmts.push(
        db.prepare(`INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json) VALUES (?, ?, ?, ?, ?)`).bind(
          id, cat, String(item.id ?? idx), idx, JSON.stringify(item)
        )
      );
    });
  }
  for (const v of seedState.videos || []) {
    stmts.push(
      db.prepare(`INSERT INTO videos (tenant_id, id, title, category, summary, duration, embed_url) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
        id, String(v.id), String(v.title || ''), String(v.category || ''), String(v.summary || ''), String(v.duration || '3:00'), String(v.embedUrl || '')
      )
    );
  }

  await runAtomicBatch(db, stmts);
  return getDoctorAccountById(db, id);
}

async function updateDoctorProfile(db, tenantId, profile) {
  const tid = requireTenantId(tenantId);
  const existing = await getDoctorAccountById(db, tid);
  if (!existing) return null;

  const now = new Date().toISOString();
  const doctorName = String(profile.doctorName ?? existing.doctorName).trim() || existing.loginId;
  const clinicName = String(profile.clinicName ?? existing.clinicName).trim() || `${doctorName} Dental Clinic`;
  const qualification = String(profile.qualification ?? existing.qualification).trim();
  const registrationNo = String(profile.registrationNo ?? existing.registrationNo).trim();
  const specialization = String(profile.specialization ?? existing.specialization).trim() || 'General Dentistry';
  const email = String(profile.email ?? existing.email).trim();
  const phone = String(profile.phone ?? existing.phone).trim();
  const address = String(profile.address ?? existing.address).trim();
  const city = String(profile.city ?? existing.city).trim();
  const stateVal = String(profile.state ?? existing.state).trim();

  let branches = existing.branches;
  if (Array.isArray(profile.branches) && profile.branches.length) {
    branches = profile.branches
      .map((b, i) => ({
        id: String(b.id || `loc-${i + 1}`),
        code: String(b.code || `LOC-0${i + 1}`),
        name: String(b.name || '').trim(),
        city: String(b.city || city).trim(),
        phone: String(b.phone || phone).trim(),
        status: i === 0 ? 'Primary Active' : 'Active Branch'
      }))
      .filter((b) => b.name);
  }
  if (!branches.length) {
    branches = [{ id: 'loc-1', code: 'LOC-01', name: address || `${clinicName} — Main`, city, phone, status: 'Primary Active' }];
  }

  const nextCurrencyCode = profile.currencyCode
    ? store.normalizeCurrencyCode(profile.currencyCode, existing.currencyCode || store.DEFAULT_CURRENCY_CODE)
    : (existing.currencyCode || store.DEFAULT_CURRENCY_CODE);
  const nextDialCode = profile.dialCode !== undefined
    ? (String(profile.dialCode || '').replace(/\D/g, '').slice(0, 4) || '91')
    : (existing.dialCode || '91');
  const updatedAccount = {
    ...existing,
    profileCompleted: true,
    doctorName,
    clinicName,
    qualification,
    registrationNo,
    specialization,
    email,
    phone,
    address,
    city,
    state: stateVal,
    currencyCode: nextCurrencyCode,
    dialCode: nextDialCode,
    branches,
    updatedAt: now
  };
  const docMeta = accountToDoctorMeta(updatedAccount);

  const stmts = [
    db.prepare(
      `UPDATE doctor_accounts SET
         profile_completed = 1,
         doctor_name = ?, clinic_name = ?, qualification = ?, registration_no = ?,
         specialization = ?, email = ?, phone = ?, address = ?, city = ?, state = ?,
         branches_json = ?, updated_at = ?
       WHERE id = ?`
    ).bind(
      doctorName, clinicName, qualification, registrationNo,
      specialization, email, phone, address, city, stateVal,
      JSON.stringify(branches), now, tid
    ),
    db.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'doctor', ?)
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
    ).bind(tid, JSON.stringify(docMeta)),
    ...(profile.dialCode !== undefined ? [
      db.prepare(
        `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'dialCode', ?)
         ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
      ).bind(tid, JSON.stringify(nextDialCode))
    ] : []),
    ...(profile.currencyCode ? [
      db.prepare(
        `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'currency', ?)
         ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
      ).bind(tid, JSON.stringify({ code: nextCurrencyCode, rates: existing.currencyRates || {} }))
    ] : []),
    db.prepare(`DELETE FROM settings_items WHERE tenant_id = ? AND catalog = 'locationsList'`).bind(tid),
    ...branches.map((b, i) =>
      db.prepare(`INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json) VALUES (?, 'locationsList', ?, ?, ?)`).bind(
        tid, String(b.id), i, JSON.stringify(b)
      )
    ),
    db.prepare(
      `INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json) VALUES (?, 'users', ?, 0, ?)
       ON CONFLICT(tenant_id, catalog, id) DO UPDATE SET data_json = excluded.data_json`
    ).bind(
      tid, tid, JSON.stringify({ id: tid, name: doctorName, role: 'Doctor / Clinic Admin', email, mobile: phone, status: 'Active' })
    ),
    db.prepare(`UPDATE appointments SET doctor_name = ? WHERE tenant_id = ?`).bind(doctorName, tid),
    db.prepare(`UPDATE checkins SET doctor_name = ? WHERE tenant_id = ?`).bind(doctorName, tid),
    ...branches.flatMap((b) => [
      db.prepare(`UPDATE patients SET location_name = ? WHERE tenant_id = ? AND location_id = ?`).bind(String(b.name), tid, String(b.id)),
      db.prepare(`UPDATE appointments SET location_name = ? WHERE tenant_id = ? AND location_id = ?`).bind(String(b.name), tid, String(b.id))
    ]),
    touchSavedAtStmt(db, tid, now)
  ];

  await db.batch(stmts);
  return updatedAccount;
}

async function updateDoctorPassword(db, tenantId, newPasswordHash) {
  const tid = requireTenantId(tenantId);
  const now = new Date().toISOString();
  const res = await db.prepare(
    `UPDATE doctor_accounts SET password_hash = ?, token_version = token_version + 1, updated_at = ? WHERE id = ? RETURNING *`
  ).bind(String(newPasswordHash), now, tid).first();
  if (res) {
    await logAuditEvent(db, tid, {
      actorId: tid,
      actorName: res.doctor_name || res.login_id || 'Doctor',
      action: 'PASSWORD_CHANGE',
      entityType: 'account',
      entityId: tid,
      entityLabel: res.login_id || tid,
      diff: { passwordHash: HIDDEN, tokenVersion: Number(res.token_version || 1) }
    });
  }
  return rowToDoctorAccount(res);
}

async function setDoctorStatus(db, tenantId, status) {
  const tid = requireTenantId(tenantId);
  const cleanStatus = String(status).toLowerCase() === 'suspended' ? 'Suspended' : 'Active';
  const now = new Date().toISOString();
  const bumpVersion = cleanStatus === 'Suspended' ? 1 : 0;
  const res = await db.prepare(
    `UPDATE doctor_accounts SET status = ?, token_version = token_version + ?, updated_at = ? WHERE id = ? RETURNING *`
  ).bind(cleanStatus, bumpVersion, now, tid).first();
  if (res) {
    await logAuditEvent(db, tid, {
      actorId: 'admin',
      actorName: 'Clinic Admin',
      action: 'STATUS_CHANGE',
      entityType: 'account',
      entityId: tid,
      entityLabel: res.login_id || tid,
      diff: { status: cleanStatus }
    });
  }
  return rowToDoctorAccount(res);
}

async function deleteDoctorAccount(db, tenantId, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const r2Keys = r2Bucket ? await collectTenantR2Keys(db, tid) : [];
  const stmts = [
    ...ALL_TENANT_TABLES.map((tbl) => db.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ?`).bind(tid)),
    db.prepare(`DELETE FROM doctor_accounts WHERE id = ?`).bind(tid)
  ];
  await runAtomicBatch(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
}

async function touchDoctorLastLogin(db, tenantId) {
  const tid = requireTenantId(tenantId);
  await db.prepare(`UPDATE doctor_accounts SET last_login_at = ? WHERE id = ?`).bind(new Date().toISOString(), tid).run();
}

async function clearPatientsData(db, tenantId, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const r2Keys = r2Bucket ? await collectTenantR2Keys(db, tid) : [];
  const stmts = PATIENT_TABLES.map((tbl) => db.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ?`).bind(tid));
  stmts.push(
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'walletBalance', '0') ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = '0'`).bind(tid),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'patient_id', 2224000) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = 2224000`).bind(tid),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'file_number', 1000) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = 1000`).bind(tid),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'appointment_id', 900100) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = 900100`).bind(tid),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'lab_order_id', 100) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = 100`).bind(tid),
    touchSavedAtStmt(db, tid)
  );
  const grpRows = await db.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'groupsList'`).bind(tid).all();
  for (const r of grpRows.results || []) {
    const obj = safeJsonParse(r.data_json, null);
    if (obj && typeof obj === 'object') {
      obj.count = 0;
      stmts.push(db.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = 'groupsList' AND id = ?`).bind(JSON.stringify(obj), tid, String(r.id)));
    }
  }
  await runAtomicBatch(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
}

function backupValidationError(msg) {
  return Object.assign(new Error(`${msg} Existing clinic data was not modified.`), { status: 400, code: 'INVALID_BACKUP' });
}

function isPlainObject(v) {
  return Boolean(v && typeof v === 'object' && !Array.isArray(v));
}

function checkOptionalFiniteNumber(val, label) {
  if (val === undefined || val === null || val === '') return;
  const n = Number(val);
  if (!Number.isFinite(n)) throw backupValidationError(`Invalid numeric value for ${label}.`);
}

function validateUniqueArrayTable(arr, tableName, idGetter, numericFields = []) {
  if (!Array.isArray(arr)) throw backupValidationError(`Invalid backup field "${tableName}": expected an array.`);
  const seen = new Set();
  for (let i = 0; i < arr.length; i++) {
    const item = arr[i];
    if (!isPlainObject(item)) throw backupValidationError(`Invalid entry at ${tableName}[${i}]: expected an object.`);
    const id = String(idGetter(item, i) ?? '').trim();
    if (!id) throw backupValidationError(`Missing ID at ${tableName}[${i}].`);
    if (seen.has(id)) throw backupValidationError(`Duplicate ID "${id}" in ${tableName}.`);
    seen.add(id);
    for (const f of numericFields) {
      checkOptionalFiniteNumber(item[f], `${tableName}[${i}].${f}`);
    }
  }
}

function validatePatientMapArrays(mapObj, tableName, idGetter, numericFields = []) {
  if (mapObj === undefined) return;
  if (!isPlainObject(mapObj)) throw backupValidationError(`Invalid backup field "${tableName}": expected an object map.`);
  const seen = new Set();
  for (const [pid, list] of Object.entries(mapObj)) {
    if (!String(pid || '').trim()) throw backupValidationError(`Empty patient ID key in ${tableName}.`);
    if (!Array.isArray(list)) throw backupValidationError(`Invalid list for patient "${pid}" in ${tableName}: expected an array.`);
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (!isPlainObject(item)) throw backupValidationError(`Invalid entry at ${tableName}["${pid}"][${i}]: expected an object.`);
      const id = String(idGetter(item, pid, i) ?? '').trim();
      if (!id) throw backupValidationError(`Missing ID at ${tableName}["${pid}"][${i}].`);
      if (seen.has(id)) throw backupValidationError(`Duplicate ID "${id}" in ${tableName}.`);
      seen.add(id);
      for (const f of numericFields) {
        checkOptionalFiniteNumber(item[f], `${tableName}["${pid}"][${i}].${f}`);
      }
    }
  }
}

function validateBackupPayload(incoming) {
  if (!isPlainObject(incoming)) {
    throw backupValidationError('Invalid backup payload: expected a JSON object.');
  }
  if (!Array.isArray(incoming.patients) || !Array.isArray(incoming.appointments)) {
    throw backupValidationError('Invalid backup payload: "patients" and "appointments" arrays are required.');
  }
  if (incoming.walletBalance !== undefined) {
    checkOptionalFiniteNumber(incoming.walletBalance, 'walletBalance');
  }
  if (incoming.legacyPatientIdMap !== undefined) {
    if (!isPlainObject(incoming.legacyPatientIdMap)) {
      throw backupValidationError('Invalid backup field "legacyPatientIdMap": expected an object.');
    }
    for (const [k, v] of Object.entries(incoming.legacyPatientIdMap)) {
      if (!String(k || '').trim() || !String(v ?? '').trim()) {
        throw backupValidationError('Invalid empty mapping in "legacyPatientIdMap".');
      }
    }
  }

  validateUniqueArrayTable(incoming.patients, 'patients', (p) => p.id, ['age', 'children']);
  validateUniqueArrayTable(incoming.appointments, 'appointments', (a) => a.id, ['duration']);

  const optionalArraySpecs = [
    ['blockedSlots', (x) => x.id, []],
    ['dentalConditions', (x) => x.id, []],
    ['dentalProcedures', (x) => x.id, ['cost', 'discount', 'total', 'catalogCost']],
    ['prescriptions', (x) => x.id, []],
    ['notes', (x) => x.id, []],
    ['clinicalExams', (x) => x.id, []],
    ['consultations', (x) => x.id, []],
    ['labOrders', (x) => x.id, ['cost']],
    ['communicationsList', (x) => x.id, []],
    ['paymentRequests', (x) => x.id, ['amount']],
    ['walletTransactions', (x) => x.id, ['amount']],
    ['supportTickets', (x) => x.id, []],
    ['expensesList', (x) => x.id, ['amount']],
    ['inventoryList', (x) => x.id, ['stock', 'reorderLevel']],
    ['videos', (x) => x.id, []],
    ['doctorRxKits', (x) => x.id, []]
  ];
  for (const [key, idFn, numFields] of optionalArraySpecs) {
    if (incoming[key] !== undefined) validateUniqueArrayTable(incoming[key], key, idFn, numFields);
  }

  if (incoming.checkins !== undefined) {
    validateUniqueArrayTable(incoming.checkins, 'checkins', (c) => c.checkInId, []);
    const seenCheckinPids = new Set();
    for (let i = 0; i < incoming.checkins.length; i++) {
      const pid = String(incoming.checkins[i].patientId || '').trim();
      if (!pid) throw backupValidationError(`Missing patientId at checkins[${i}].`);
      if (seenCheckinPids.has(pid)) throw backupValidationError(`Duplicate patientId "${pid}" in checkins.`);
      seenCheckinPids.add(pid);
    }
  }

  for (const cat of ALL_CATALOGS) {
    if (incoming[cat] !== undefined) {
      validateUniqueArrayTable(incoming[cat], cat, (item, idx) => item.id ?? idx, []);
    }
  }

  validatePatientMapArrays(incoming.patientBills, 'patientBills', (b) => b.id, ['amount', 'paid', 'balance']);
  validatePatientMapArrays(incoming.patientFiles, 'patientFiles', (f) => f.id, ['sizeBytes']);
  validatePatientMapArrays(incoming.patientEstimates, 'patientEstimates', (e) => e.id, ['total']);
  validatePatientMapArrays(incoming.patientVitals, 'patientVitals', (v) => v.id, []);

  if (incoming.patientConditions !== undefined) {
    validatePatientMapArrays(
      incoming.patientConditions,
      'patientConditions',
      (c, pid) => {
        const name = String(c.name || '').trim();
        return name ? `${pid}\0${name}` : '';
      },
      []
    );
  }

  if (incoming.patientConsents !== undefined) {
    if (!isPlainObject(incoming.patientConsents)) {
      throw backupValidationError('Invalid backup field "patientConsents": expected an object map.');
    }
    for (const [pid, co] of Object.entries(incoming.patientConsents)) {
      if (!String(pid || '').trim()) throw backupValidationError('Empty patient ID key in patientConsents.');
      if (co !== null && !isPlainObject(co)) {
        throw backupValidationError(`Invalid consent record for patient "${pid}" in patientConsents.`);
      }
    }
  }

  // Validate nested bill_payments and optional top-level billPayments
  const nestedPaymentIds = new Map();
  for (const [pid, bills] of Object.entries(incoming.patientBills || {})) {
    for (const b of bills) {
      if (b.payments === undefined) continue;
      if (!Array.isArray(b.payments)) {
        throw backupValidationError(`Invalid payments list on bill "${b.id}" for patient "${pid}".`);
      }
      for (let i = 0; i < b.payments.length; i++) {
        const pay = b.payments[i];
        if (!isPlainObject(pay)) throw backupValidationError(`Invalid payment entry on bill "${b.id}".`);
        const payId = String(pay.id || '').trim();
        if (!payId) throw backupValidationError(`Missing payment ID on bill "${b.id}".`);
        if (nestedPaymentIds.has(payId)) throw backupValidationError(`Duplicate payment ID "${payId}" in bill_payments.`);
        checkOptionalFiniteNumber(pay.amount, `bill_payments["${payId}"].amount`);
        nestedPaymentIds.set(payId, String(b.id));
      }
    }
  }
  if (incoming.billPayments !== undefined) {
    const flatPayments = Array.isArray(incoming.billPayments)
      ? incoming.billPayments
      : (isPlainObject(incoming.billPayments) ? Object.values(incoming.billPayments).flat() : null);
    if (!flatPayments) {
      throw backupValidationError('Invalid backup field "billPayments": expected an array or object map.');
    }
    const topPaymentIds = new Set();
    for (let i = 0; i < flatPayments.length; i++) {
      const pay = flatPayments[i];
      if (!isPlainObject(pay)) throw backupValidationError(`Invalid entry at billPayments[${i}].`);
      const payId = String(pay.id || '').trim();
      const billId = String(pay.billId || pay.bill_id || '').trim();
      if (!payId || !billId) throw backupValidationError(`Missing id or billId at billPayments[${i}].`);
      if (topPaymentIds.has(payId)) throw backupValidationError(`Duplicate payment ID "${payId}" in billPayments.`);
      if (nestedPaymentIds.has(payId) && nestedPaymentIds.get(payId) !== billId) {
        throw backupValidationError(`Conflicting billId for payment ID "${payId}" in billPayments.`);
      }
      checkOptionalFiniteNumber(pay.amount, `billPayments[${i}].amount`);
      topPaymentIds.add(payId);
    }
  }

  // Validate nested labOrders[].allottedFiles and optional top-level labOrderFiles
  for (const lo of incoming.labOrders || []) {
    if (lo.allottedFiles === undefined) continue;
    if (!Array.isArray(lo.allottedFiles)) {
      throw backupValidationError(`Invalid allottedFiles on lab order "${lo.id}".`);
    }
    const seenFiles = new Set();
    for (let i = 0; i < lo.allottedFiles.length; i++) {
      const af = lo.allottedFiles[i];
      if (!isPlainObject(af)) throw backupValidationError(`Invalid allottedFiles entry on lab order "${lo.id}".`);
      const fid = String(af.id || af.fileId || af.file_id || '').trim();
      if (!fid) throw backupValidationError(`Missing file ID in allottedFiles on lab order "${lo.id}".`);
      if (seenFiles.has(fid)) throw backupValidationError(`Duplicate file ID "${fid}" in allottedFiles on lab order "${lo.id}".`);
      seenFiles.add(fid);
    }
  }
  if (incoming.labOrderFiles !== undefined) {
    if (!Array.isArray(incoming.labOrderFiles)) {
      throw backupValidationError('Invalid backup field "labOrderFiles": expected an array.');
    }
    const seenPairs = new Set();
    for (let i = 0; i < incoming.labOrderFiles.length; i++) {
      const row = incoming.labOrderFiles[i];
      if (!isPlainObject(row)) throw backupValidationError(`Invalid entry at labOrderFiles[${i}].`);
      const oid = String(row.labOrderId || row.lab_order_id || '').trim();
      const fid = String(row.fileId || row.file_id || '').trim();
      if (!oid || !fid) throw backupValidationError(`Missing labOrderId or fileId at labOrderFiles[${i}].`);
      const pair = `${oid}\0${fid}`;
      if (seenPairs.has(pair)) throw backupValidationError(`Duplicate lab_order_files pair ("${oid}", "${fid}").`);
      seenPairs.add(pair);
    }
  }
}

function resolveRestoredFileStorage(existingFilesById, fileId) {
  const existing = existingFilesById.get(String(fileId));
  if (!existing) {
    return { r2Key: '', thumbR2Key: '', sizeBytes: 0, sha256: '' };
  }
  return {
    r2Key: String(existing.r2Key || ''),
    thumbR2Key: String(existing.thumbR2Key || ''),
    sizeBytes: Number(existing.sizeBytes || 0),
    sha256: String(existing.sha256 || '')
  };
}

async function replaceFullState(db, tenantId, incoming, doctorMeta = null, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  // Validate complete payload structure, types, and unique IDs BEFORE deleting anything
  validateBackupPayload(incoming);

  const [existingFilesRes, existingBlobsRes] = await db.batch([
    db.prepare(
      `SELECT id, r2_key, thumb_r2_key, size_bytes, sha256 FROM patient_files WHERE tenant_id = ?`
    ).bind(tid),
    db.prepare(
      `SELECT file_id, patient_id, mime_type, data_b64, thumb_mime_type, thumb_b64, size_bytes, updated_at FROM patient_file_blobs WHERE tenant_id = ?`
    ).bind(tid)
  ]);
  const existingFilesById = new Map();
  const existingBlobsById = new Map();
  const oldR2Keys = [];
  for (const r of existingFilesRes.results || []) {
    const info = {
      r2Key: String(r.r2_key || ''),
      thumbR2Key: String(r.thumb_r2_key || ''),
      sizeBytes: Number(r.size_bytes || 0),
      sha256: String(r.sha256 || '')
    };
    existingFilesById.set(String(r.id), info);
    if (info.r2Key && !info.r2Key.startsWith('d1:')) oldR2Keys.push(info.r2Key);
    if (info.thumbR2Key && !info.thumbR2Key.startsWith('d1-thumb:')) oldR2Keys.push(info.thumbR2Key);
  }
  for (const b of existingBlobsRes.results || []) {
    existingBlobsById.set(String(b.file_id), b);
  }
  const preservedR2Keys = new Set();

  const baseEmpty = store.createEmptyState(doctorMeta);
  const merged = store.migrateState(store.mergeState(baseEmpty, incoming), doctorMeta);
  // Preserve authenticated doctor identity so JSON import cannot spoof another clinic's account ID
  if (doctorMeta) {
    merged.doctor = {
      ...merged.doctor,
      userId: doctorMeta.userId,
      loginId: doctorMeta.loginId,
      name: doctorMeta.name,
      clinicName: doctorMeta.clinicName,
      email: doctorMeta.email
    };
  }

  const stmts = [
    ...PATIENT_TABLES.map((tbl) => db.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ?`).bind(tid)),
    db.prepare(`DELETE FROM settings_items WHERE tenant_id = ?`).bind(tid),
    db.prepare(`DELETE FROM videos WHERE tenant_id = ?`).bind(tid),
    ...(Array.isArray(incoming.doctorRxKits) ? [db.prepare(`DELETE FROM doctor_rx_kits WHERE tenant_id = ?`).bind(tid)] : [])
  ];

  stmts.push(
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'doctor', ?) ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`).bind(tid, JSON.stringify(merged.doctor)),
    db.prepare(`INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'walletBalance', ?) ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`).bind(tid, JSON.stringify(merged.walletBalance || 0)),
    touchSavedAtStmt(db, tid)
  );

  for (const cat of ALL_CATALOGS) {
    (merged[cat] || []).forEach((item, idx) => {
      stmts.push(db.prepare(`INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json) VALUES (?, ?, ?, ?, ?)`).bind(tid, cat, String(item.id ?? idx), idx, JSON.stringify(item)));
    });
  }
  for (const v of merged.videos || []) {
    stmts.push(db.prepare(`INSERT INTO videos (tenant_id, id, title, category, summary, duration, embed_url) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(v.id), String(v.title || ''), String(v.category || ''), String(v.summary || ''), String(v.duration || '3:00'), String(v.embedUrl || '')));
  }

  const patientsAsc = [...(merged.patients || [])].reverse();
  for (const p of patientsAsc) stmts.push(buildInsertPatientStmt(db, tid, p));
  for (const [leg, pid] of Object.entries(merged.legacyPatientIdMap || {})) {
    stmts.push(db.prepare(`INSERT INTO legacy_patient_id_map (tenant_id, legacy_id, patient_id) VALUES (?, ?, ?)`).bind(tid, String(leg), String(pid)));
  }
  for (const a of merged.appointments || []) {
    stmts.push(db.prepare(`INSERT INTO appointments (tenant_id, id, patient_id, title, mobile, doctor_id, doctor_name, location_id, location_name, date, time, duration, status, treatment, consultation_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(a.id), String(a.patientId), String(a.title || ''), String(a.mobile || ''), String(a.doctorId || tid), String(a.doctorName || ''), String(a.locationId || 'loc-1'), String(a.locationName || ''), String(a.date || ''), String(a.time || ''), Number(a.duration || 15), String(a.status || 'Confirmed'), String(a.treatment || 'Consultation'), String(a.consultationCode || 'dental')));
  }
  for (const c of merged.checkins || []) {
    stmts.push(db.prepare(`INSERT INTO checkins (tenant_id, check_in_id, appointment_id, patient_id, patient_name, mobile, doctor_id, doctor_name, time, checkin_date, consultation_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(c.checkInId), String(c.appointmentId || ''), String(c.patientId), String(c.patientName || ''), String(c.mobile || ''), String(c.doctorId || tid), String(c.doctorName || ''), String(c.time || ''), String(c.checkinDate || ''), String(c.consultationCode || 'dental')));
  }
  for (const b of merged.blockedSlots || []) {
    stmts.push(db.prepare(`INSERT INTO blocked_slots (tenant_id, id, start_date, end_date, start_time, end_time, user_id, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(b.id), String(b.startDate || ''), String(b.endDate || ''), String(b.startTime || ''), String(b.endTime || ''), String(b.userId || tid), String(b.title || 'Blocked Time')));
  }
  for (const c of merged.dentalConditions || []) {
    stmts.push(db.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(c.id), String(c.patientId || ''), String(c.consultationId || ''), String(c.arch || ''), String(c.teeth || ''), String(c.conditionId || ''), String(c.conditionName || ''), String(c.note || ''), String(c.date || '')));
  }
  for (const pr of [...(merged.dentalProcedures || [])].reverse()) {
    const rawCatCost = pr.catalogCost !== undefined ? pr.catalogCost : pr.catalog_cost;
    const catCost = rawCatCost === undefined || rawCatCost === null || rawCatCost === '' ? null : Number(rawCatCost);
    stmts.push(db.prepare(
      `INSERT INTO dental_procedures (tenant_id, id, patient_id, teeth, name, cost, discount, total, notes, catalog_cost, price_override_reason, price_override_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(pr.id), String(pr.patientId || ''), String(pr.teeth || '16'), String(pr.name || ''),
      Number(pr.cost || 0), Number(pr.discount || 0), Number(pr.total || 0), String(pr.notes || ''),
      catCost, String(pr.priceOverrideReason || pr.price_override_reason || ''), String(pr.priceOverrideBy || pr.price_override_by || '')
    ));
  }
  for (const rx of [...(merged.prescriptions || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO prescriptions (tenant_id, id, patient_id, medicine, dosage, duration, instruction, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(rx.id), String(rx.patientId || ''), String(rx.medicine || ''), String(rx.dosage || ''), String(rx.duration || ''), String(rx.instruction || ''), String(rx.date || '')));
  }
  for (const n of [...(merged.notes || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO notes (tenant_id, id, patient_id, consultation_id, arch, teeth, title, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(n.id), String(n.patientId || ''), String(n.consultationId || ''), String(n.arch || 'General'), String(n.teeth || ''), String(n.title || ''), String(n.note || ''), String(n.date || ''), String(n.createdAt || '')));
  }
  for (const ex of [...(merged.clinicalExams || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO clinical_exams (tenant_id, id, patient_id, date, chief_complaint, oral_exam, diagnosis, treatment_plan, notes, bp, pulse, temp) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(ex.id), String(ex.patientId || ''), String(ex.date || ''), String(ex.chiefComplaint || ''), String(ex.oralExam || ''), String(ex.diagnosis || ''), String(ex.treatmentPlan || ''), String(ex.notes || ''), String(ex.bp || ''), String(ex.pulse || ''), String(ex.temp || '')));
  }
  for (const co of [...(merged.consultations || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO consultations (tenant_id, id, patient_id, patient_name, date, followup_date, select_chart, status, completed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(co.id), String(co.patientId || ''), String(co.patientName || ''), String(co.date || ''), String(co.followupDate || ''), String(co.selectChart || 'adult'), String(co.status || 'Completed'), String(co.completedAt || '')));
  }
  const seenLabFilePairs = new Set();
  const labOrderFileRows = [];
  for (const lo of [...(merged.labOrders || [])].reverse()) {
    stmts.push(db.prepare(
      `INSERT INTO lab_orders (tenant_id, id, lab_id, lab_name, date, patient_id, patient_name, title, tooth, cost, status, message, due_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(lo.id), String(lo.labId || '1'), String(lo.labName || ''), String(lo.date || ''),
      String(lo.patientId || ''), String(lo.patientName || ''), String(lo.title || ''), String(lo.tooth || ''),
      Number(lo.cost || 0), String(lo.status || 'New'), String(lo.message || ''), String(lo.dueDate || lo.due_date || '')
    ));
    for (const af of lo.allottedFiles || []) {
      const fid = String(af.id || af.fileId || af.file_id || '').trim();
      const pairKey = `${lo.id}\0${fid}`;
      if (!fid || seenLabFilePairs.has(pairKey)) continue;
      seenLabFilePairs.add(pairKey);
      labOrderFileRows.push({
        labOrderId: String(lo.id),
        fileId: fid,
        patientId: String(af.patientId || af.patient_id || lo.patientId || ''),
        allottedAt: String(af.allottedAt || af.allotted_at || lo.date || ''),
        notes: String(af.notes || '')
      });
    }
  }
  for (const row of incoming.labOrderFiles || []) {
    const oid = String(row.labOrderId || row.lab_order_id || '').trim();
    const fid = String(row.fileId || row.file_id || '').trim();
    const pairKey = `${oid}\0${fid}`;
    if (!oid || !fid || seenLabFilePairs.has(pairKey)) continue;
    seenLabFilePairs.add(pairKey);
    labOrderFileRows.push({
      labOrderId: oid,
      fileId: fid,
      patientId: String(row.patientId || row.patient_id || ''),
      allottedAt: String(row.allottedAt || row.allotted_at || ''),
      notes: String(row.notes || '')
    });
  }
  for (const lof of labOrderFileRows) {
    stmts.push(db.prepare(
      `INSERT INTO lab_order_files (tenant_id, lab_order_id, file_id, patient_id, allotted_at, notes) VALUES (?, ?, ?, ?, ?, ?)`
    ).bind(tid, lof.labOrderId, lof.fileId, lof.patientId, lof.allottedAt, lof.notes));
  }
  for (const cm of [...(merged.communicationsList || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO communications (tenant_id, id, patient_id, date, type, lang, recipient, recipient_ids_json, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(cm.id), String(cm.patientId || ''), String(cm.date || ''), String(cm.type || 'SMS'), String(cm.lang || ''), String(cm.recipient || ''), JSON.stringify(cm.recipientIds || []), String(cm.message || ''), String(cm.status || 'Saved Locally')));
  }
  for (const pr of [...(merged.paymentRequests || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO payment_requests (tenant_id, id, patient_id, date, amount, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(pr.id), String(pr.patientId || ''), String(pr.date || ''), Number(pr.amount || 0), String(pr.status || ''), String(pr.notes || '')));
  }
  for (const wt of [...(merged.walletTransactions || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO wallet_transactions (tenant_id, id, date, product, amount, type, status) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(wt.id), String(wt.date || ''), String(wt.product || ''), Number(wt.amount || 0), String(wt.type || 'Credit'), String(wt.status || 'Completed')));
  }
  for (const st of [...(merged.supportTickets || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO support_tickets (tenant_id, id, date, name, email, subject, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(st.id), String(st.date || ''), String(st.name || ''), String(st.email || ''), String(st.subject || ''), String(st.message || ''), String(st.status || 'Logged')));
  }
  for (const e of [...(merged.expensesList || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO expenses (tenant_id, id, date, category, vendor, amount, mode, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(e.id), String(e.date || ''), String(e.category || ''), String(e.vendor || ''), Number(e.amount || 0), String(e.mode || ''), String(e.notes || '')));
  }
  for (const it of [...(merged.inventoryList || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO inventory (tenant_id, id, sku, name, category, stock, unit, reorder_level, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(it.id), String(it.sku || ''), String(it.name || ''), String(it.category || ''), Number(it.stock || 0), String(it.unit || 'Units'), Number(it.reorderLevel || 5), String(it.status || 'In Stock')));
  }
  const insertedPaymentIds = new Set();
  const billsWithPayments = new Set();
  const billPaymentRows = [];
  for (const [pid, list] of Object.entries(merged.patientBills || {})) {
    for (const b of [...(list || [])].reverse()) {
      stmts.push(db.prepare(
        `INSERT INTO patient_bills (tenant_id, id, patient_id, bill_no, date, title, description, amount, paid, balance, mode, notes, invoice_type, status, void_reason, voided_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tid, String(b.id), String(pid), String(b.billNo || ''), String(b.date || ''), String(b.title || ''),
        String(b.description || b.title || ''), Number(b.amount || 0), Number(b.paid || 0), Number(b.balance || 0),
        String(b.mode || ''), String(b.notes || ''), String(b.invoiceType || 'op'), String(b.status || 'Pending'),
        String(b.voidReason || b.void_reason || ''), String(b.voidedAt || b.voided_at || '')
      ));
      for (const pay of [...(b.payments || [])].reverse()) {
        const payId = String(pay.id || '').trim();
        if (!payId || insertedPaymentIds.has(payId)) continue;
        insertedPaymentIds.add(payId);
        billsWithPayments.add(String(b.id));
        billPaymentRows.push({
          id: payId,
          billId: String(pay.billId || pay.bill_id || b.id),
          patientId: String(pay.patientId || pay.patient_id || pid),
          date: String(pay.date || b.date || ''),
          amount: Number(pay.amount || 0),
          mode: String(pay.mode || 'Cash'),
          notes: String(pay.notes || ''),
          createdAt: String(pay.createdAt || pay.created_at || pay.date || '')
        });
      }
    }
  }
  const topBillPayments = Array.isArray(incoming.billPayments)
    ? [...incoming.billPayments].reverse()
    : (isPlainObject(incoming.billPayments)
      ? Object.entries(incoming.billPayments).flatMap(([pid, list]) =>
          [...(Array.isArray(list) ? list : [])].reverse().map((pay) => ({ ...pay, patientId: pay.patientId || pay.patient_id || pid }))
        )
      : []);
  for (const pay of topBillPayments) {
    const payId = String(pay.id || '').trim();
    const billId = String(pay.billId || pay.bill_id || '').trim();
    if (!payId || !billId || insertedPaymentIds.has(payId)) continue;
    insertedPaymentIds.add(payId);
    billsWithPayments.add(billId);
    billPaymentRows.push({
      id: payId,
      billId,
      patientId: String(pay.patientId || pay.patient_id || ''),
      date: String(pay.date || ''),
      amount: Number(pay.amount || 0),
      mode: String(pay.mode || 'Cash'),
      notes: String(pay.notes || ''),
      createdAt: String(pay.createdAt || pay.created_at || pay.date || '')
    });
  }
  // Backfill ledger row for legacy backups that recorded bill.paid without explicit bill_payments
  for (const [pid, list] of Object.entries(merged.patientBills || {})) {
    for (const b of list || []) {
      const paidNum = Number(b.paid || 0);
      const isVoid = String(b.status || '').toLowerCase() === 'voided';
      if (paidNum > 0 && !isVoid && !billsWithPayments.has(String(b.id))) {
        const fallbackId = `restored-pay-${b.id}`;
        if (!insertedPaymentIds.has(fallbackId)) {
          insertedPaymentIds.add(fallbackId);
          const modeStr = String(b.mode || '').trim();
          billPaymentRows.push({
            id: fallbackId,
            billId: String(b.id),
            patientId: String(pid),
            date: String(b.date || ''),
            amount: paidNum,
            mode: (!modeStr || modeStr.toLowerCase() === 'pending') ? 'Cash' : modeStr,
            notes: 'Restored payment',
            createdAt: String(b.date || '')
          });
        }
      }
    }
  }
  for (const bp of billPaymentRows) {
    stmts.push(db.prepare(
      `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(tid, bp.id, bp.billId, bp.patientId, bp.date, bp.amount, bp.mode, bp.notes, bp.createdAt));
  }
  for (const [pid, list] of Object.entries(merged.patientConditions || {})) {
    for (const c of list || []) {
      stmts.push(db.prepare(`INSERT OR IGNORE INTO patient_conditions (tenant_id, patient_id, condition_id, name, alert_level, flag) VALUES (?, ?, ?, ?, ?, ?)`).bind(tid, String(pid), String(c.id || ''), String(c.name || ''), String(c.alertLevel || 'Medium'), String(c.flag || '')));
    }
  }
  for (const [pid, list] of Object.entries(merged.patientFiles || {})) {
    for (const f of [...(list || [])].reverse()) {
      const storage = resolveRestoredFileStorage(existingFilesById, f.id);
      if (storage.r2Key && !storage.r2Key.startsWith('d1:')) preservedR2Keys.add(storage.r2Key);
      if (storage.thumbR2Key && !storage.thumbR2Key.startsWith('d1-thumb:')) preservedR2Keys.add(storage.thumbR2Key);
      stmts.push(db.prepare(
        `INSERT INTO patient_files (tenant_id, id, patient_id, kind, date, title, file_name, notes, mime_type, uploaded_at, r2_key, thumb_r2_key, size_bytes, sha256, category, tooth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tid, String(f.id), String(pid), String(f.kind || 'file'), String(f.date || ''), String(f.title || ''),
        String(f.fileName || ''), String(f.notes || ''), String(f.mimeType || 'application/octet-stream'),
        String(f.uploadedAt || ''), storage.r2Key, storage.thumbR2Key, storage.sizeBytes, storage.sha256,
        String(f.category || ''), String(f.tooth || '')
      ));
      const existingBlob = existingBlobsById.get(String(f.id));
      if (existingBlob) {
        stmts.push(db.prepare(
          `INSERT INTO patient_file_blobs (tenant_id, file_id, patient_id, mime_type, data_b64, thumb_mime_type, thumb_b64, size_bytes, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          tid, String(f.id), String(pid), String(existingBlob.mime_type || ''), String(existingBlob.data_b64 || ''),
          String(existingBlob.thumb_mime_type || ''), String(existingBlob.thumb_b64 || ''),
          Number(existingBlob.size_bytes || 0), String(existingBlob.updated_at || '')
        ));
      }
    }
  }
  if (Array.isArray(incoming.doctorRxKits)) {
    for (const kit of [...incoming.doctorRxKits].reverse()) {
      const itemsJson = typeof kit.itemsJson === 'string'
        ? kit.itemsJson
        : (typeof kit.items_json === 'string' ? kit.items_json : JSON.stringify(Array.isArray(kit.items) ? kit.items : []));
      stmts.push(db.prepare(
        `INSERT INTO doctor_rx_kits (tenant_id, id, doctor_id, doctor_name, name, items_json, indications, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tid, String(kit.id), String(kit.doctorId || kit.doctor_id || tid), String(kit.doctorName || kit.doctor_name || ''),
        String(kit.name || ''), itemsJson, String(kit.indications || ''),
        String(kit.createdAt || kit.created_at || ''), String(kit.updatedAt || kit.updated_at || '')
      ));
    }
  }
  for (const [pid, co] of Object.entries(merged.patientConsents || {})) {
    if (!co || typeof co !== 'object') continue;
    stmts.push(db.prepare(`INSERT INTO patient_consents (tenant_id, patient_id, treatment_consent, photo_consent, sms_consent, email_consent, notes, email, email_sent_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(pid), co.treatmentConsent === undefined ? null : (co.treatmentConsent ? 1 : 0), co.photoConsent === undefined ? null : (co.photoConsent ? 1 : 0), co.smsConsent === undefined ? null : (co.smsConsent ? 1 : 0), co.emailConsent === undefined ? null : (co.emailConsent ? 1 : 0), String(co.notes || ''), String(co.email || ''), String(co.emailSentAt || ''), String(co.updatedAt || '')));
  }
  for (const [pid, list] of Object.entries(merged.patientEstimates || {})) {
    for (const est of [...(list || [])].reverse()) {
      stmts.push(db.prepare(`INSERT INTO patient_estimates (tenant_id, id, patient_id, name, total, active, items_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(est.id), String(pid), String(est.name || ''), Number(est.total || 0), est.active === false ? 0 : 1, JSON.stringify(est.items || []), String(est.createdAt || '')));
    }
  }
  for (const [pid, list] of Object.entries(merged.patientVitals || {})) {
    for (const v of [...(list || [])].reverse()) {
      stmts.push(db.prepare(`INSERT INTO patient_vitals (tenant_id, id, patient_id, date, bp, pulse, temp, spo2, weight, height, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(v.id), String(pid), String(v.date || ''), String(v.bp || ''), String(v.pulse || ''), String(v.temp || ''), String(v.spo2 || ''), String(v.weight || ''), String(v.height || ''), String(v.recordedAt || '')));
    }
  }

  const maxNum = (arr, fn, floor) => arr.reduce((m, x) => { const n = parseInt(String(fn(x) || '').replace(/\D/g, ''), 10); return Number.isFinite(n) && n > m ? n : m; }, floor);
  stmts.push(
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'patient_id', ?) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = excluded.next_val`).bind(tid, maxNum(merged.patients, (x) => x.id, 2224000)),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'file_number', ?) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = excluded.next_val`).bind(tid, maxNum(merged.patients, (x) => x.fileNumber, 1000)),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'appointment_id', ?) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = excluded.next_val`).bind(tid, maxNum(merged.appointments, (x) => x.id, 900100)),
    db.prepare(`INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'lab_order_id', ?) ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = excluded.next_val`).bind(tid, maxNum(merged.labOrders, (x) => x.id, 100))
  );

  // Execute full restore atomically; only prune unreferenced R2 objects after DB commit succeeds
  await runAtomicBatch(db, stmts);
  const unreferencedR2Keys = oldR2Keys.filter((k) => !preservedR2Keys.has(k));
  await deleteR2KeysSafe(r2Bucket, unreferencedR2Keys);
}

async function addWalletCredit(d1, tenantId, tx, returnState = false) {
  const tid = requireTenantId(tenantId);
  const delta = Number(tx.amount || 0);
  const stmts = [
    d1.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'walletBalance', CAST(? AS TEXT))
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = CAST(CAST(clinic_meta.value_json AS REAL) + ? AS TEXT)
       RETURNING value_json`
    ).bind(tid, delta, delta),
    d1.prepare(`INSERT INTO wallet_transactions (tenant_id, id, date, product, amount, type, status) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(tx.id), String(tx.date), String(tx.product), delta, String(tx.type), String(tx.status)
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnState) stmts.push(d1.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  const balRow = res[0].results && res[0].results[0];
  const walletBalance = balRow ? Number(balRow.value_json || 0) || 0 : delta;
  if (returnState) {
    return { walletBalance, transactions: (res[3].results || []).map(rowToWalletTx) };
  }
  return walletBalance;
}

async function saveSupportTicket(d1, tenantId, ticket) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    d1.prepare(`INSERT INTO support_tickets (tenant_id, id, date, name, email, subject, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(ticket.id), String(ticket.date), String(ticket.name), String(ticket.email), String(ticket.subject), String(ticket.message), String(ticket.status)
    ),
    touchSavedAtStmt(d1, tid)
  ]);
}

module.exports = {
  getDoctorAccountById,
  listDoctorAccountsWithStats,
  createDoctorAccount,
  updateDoctorProfile,
  updateDoctorPassword,
  setDoctorStatus,
  deleteDoctorAccount,
  touchDoctorLastLogin,
  clearPatientsData,
  validateBackupPayload,
  resolveRestoredFileStorage,
  replaceFullState,
  addWalletCredit,
  saveSupportTicket
};
