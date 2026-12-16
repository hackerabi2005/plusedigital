const store = require('../lib/store');
const { SETTINGS_SCHEMAS } = require('../lib/views');

const CATALOG_BY_STATE_KEY = Object.fromEntries(
  Object.values(SETTINGS_SCHEMAS).map((s) => [s.stateKey, s.stateKey])
);
const ALL_CATALOGS = Object.keys(CATALOG_BY_STATE_KEY);

const PATIENT_TABLES = [
  'patients', 'legacy_patient_id_map', 'appointments', 'checkins', 'blocked_slots',
  'dental_conditions', 'dental_procedures', 'prescriptions', 'notes',
  'clinical_exams', 'consultations', 'lab_order_files', 'lab_orders', 'communications',
  'payment_requests', 'wallet_transactions', 'support_tickets', 'expenses',
  'inventory', 'patient_bills', 'bill_payments', 'patient_conditions', 'patient_files',
  'patient_consents', 'patient_estimates', 'patient_vitals'
];

const PATIENT_SCOPED_TABLES = [
  'appointments', 'checkins', 'dental_conditions', 'dental_procedures',
  'prescriptions', 'notes', 'clinical_exams', 'consultations', 'lab_order_files', 'lab_orders',
  'communications', 'payment_requests', 'patient_bills', 'bill_payments',
  'patient_conditions', 'patient_files', 'patient_consents',
  'patient_estimates', 'patient_vitals'
];

const ALL_TENANT_TABLES = [
  ...PATIENT_TABLES,
  'settings_items', 'videos', 'clinic_meta', 'id_sequences'
];

function requireTenantId(tenantId) {
  const tid = String(tenantId || '').trim();
  if (!tid) throw new Error('Missing tenantId for D1 operation');
  return tid;
}

function newId() {
  return `${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
}

function safeJsonParse(raw, fallback) {
  if (raw == null || raw === '') return fallback;
  try {
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

async function runBatched(db, stmts, chunkSize = 40) {
  for (let i = 0; i < stmts.length; i += chunkSize) {
    const chunk = stmts.slice(i, i + chunkSize);
    if (chunk.length) await db.batch(chunk);
  }
}

// Inline SQL legacy ID resolution scoped strictly to tenant_id (binds: tid, rawPid, rawPid)
const RESOLVED_PID_SQL = `COALESCE((SELECT patient_id FROM legacy_patient_id_map WHERE tenant_id = ? AND legacy_id = ?), ?)`;

function cleanRawPid(rawPid) {
  const cleaned = String(rawPid ?? '').replace(/\.$/, '').trim();
  return !cleaned || cleaned === '0' ? '' : cleaned;
}

function nextSeqStmt(db, tenantId, name, defaultBase) {
  const tid = requireTenantId(tenantId);
  return db.prepare(
    `INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, ?, ?)
     ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = id_sequences.next_val + 1
     RETURNING next_val`
  ).bind(tid, name, defaultBase + 1);
}

async function nextSeq(db, tenantId, name, defaultBase) {
  const row = await nextSeqStmt(db, tenantId, name, defaultBase).first();
  return String(row ? row.next_val : defaultBase + 1);
}

function touchSavedAtStmt(db, tenantId, iso = new Date().toISOString()) {
  const tid = requireTenantId(tenantId);
  return db.prepare(
    `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'savedAt', ?)
     ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
  ).bind(tid, JSON.stringify(iso));
}

// ---------- Doctor Account Management (Multi-Tenant) ----------

function rowToDoctorAccount(r) {
  if (!r) return null;
  const branches = safeJsonParse(r.branches_json, []);
  const normalizedBranches = Array.isArray(branches) && branches.length
    ? branches.map((b, i) => ({
        id: String(b.id || `loc-${i + 1}`),
        code: String(b.code || `LOC-0${i + 1}`),
        name: String(b.name || 'Main Clinic'),
        city: String(b.city || r.city || ''),
        phone: String(b.phone || r.phone || ''),
        status: String(b.status || (i === 0 ? 'Primary Active' : 'Active Branch'))
      }))
    : [{
        id: 'loc-1',
        code: 'LOC-01',
        name: r.address ? String(r.address) : (r.clinic_name ? `${r.clinic_name} — Main` : 'Main Clinic'),
        city: String(r.city || ''),
        phone: String(r.phone || ''),
        status: 'Primary Active'
      }];
  const currencyObj = r.currency_json ? safeJsonParse(r.currency_json, null) : null;
  const currencyCode = store.normalizeCurrencyCode(
    (currencyObj && currencyObj.code) || r.currency_code || store.DEFAULT_CURRENCY_CODE
  );
  const currencyRates = (currencyObj && currencyObj.rates && typeof currencyObj.rates === 'object') ? currencyObj.rates : {};
  return {
    id: String(r.id),
    loginId: String(r.login_id),
    email: String(r.email || ''),
    role: String(r.role || 'doctor'),
    status: String(r.status || 'Active'),
    tokenVersion: Number(r.token_version || 1),
    profileCompleted: Boolean(r.profile_completed),
    doctorName: String(r.doctor_name || ''),
    clinicName: String(r.clinic_name || ''),
    qualification: String(r.qualification || ''),
    registrationNo: String(r.registration_no || ''),
    specialization: String(r.specialization || 'General Dentistry'),
    phone: String(r.phone || ''),
    address: String(r.address || ''),
    city: String(r.city || ''),
    state: String(r.state || ''),
    currencyCode,
    currencyRates,
    branches: normalizedBranches,
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || ''),
    lastLoginAt: String(r.last_login_at || '')
  };
}

function accountToDoctorMeta(acc) {
  if (!acc) return store.createMinimalState().doctor;
  const displayName = acc.doctorName || acc.loginId || 'Doctor';
  const displayClinic = acc.clinicName || (acc.doctorName ? `${acc.doctorName} Dental Clinic` : 'Dentagram Clinic');
  const curMeta = store.getCurrencyMeta(acc.currencyCode || store.DEFAULT_CURRENCY_CODE);
  return {
    userId: acc.id,
    loginId: acc.loginId,
    name: displayName,
    clinicName: displayClinic,
    qualification: acc.qualification || '',
    registrationNo: acc.registrationNo || '',
    specialization: acc.specialization || 'General Dentistry',
    email: acc.email || '',
    phone: acc.phone || '',
    address: acc.address || '',
    city: acc.city || '',
    state: acc.state || '',
    currencyCode: curMeta.code,
    currencySymbol: curMeta.symbol,
    currencyRates: (acc.currencyRates && typeof acc.currencyRates === 'object') ? acc.currencyRates : {},
    profileCompleted: Boolean(acc.profileCompleted),
    locations: (acc.branches || []).map((b) => ({
      id: String(b.id),
      name: String(b.name),
      city: String(b.city || ''),
      phone: String(b.phone || '')
    }))
  };
}

async function getDoctorAccountById(db, tenantId) {
  const tid = requireTenantId(tenantId);
  const row = await db.prepare(
    `SELECT da.*, cm.value_json AS currency_json
     FROM doctor_accounts da
     LEFT JOIN clinic_meta cm ON cm.tenant_id = da.id AND cm.key = 'currency'
     WHERE da.id = ? LIMIT 1`
  ).bind(tid).first();
  return rowToDoctorAccount(row);
}

async function saveTenantCurrency(db, tenantId, { currencyCode, rates = null } = {}) {
  const tid = requireTenantId(tenantId);
  const code = store.normalizeCurrencyCode(currencyCode);
  const cleanRates = {};
  if (rates && typeof rates === 'object') {
    for (const [k, v] of Object.entries(rates)) {
      const up = String(k || '').trim().toUpperCase();
      const num = Number(v);
      if (store.isSupportedCurrency(up) && Number.isFinite(num) && num > 0) cleanRates[up] = num;
    }
  }
  const payload = JSON.stringify({ code, rates: cleanRates });
  await db.batch([
    db.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'currency', ?)
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
    ).bind(tid, payload),
    touchSavedAtStmt(db, tid)
  ]);
  return { code, rates: cleanRates };
}

async function listDoctorAccountsWithStats(db) {
  const rows = await db.prepare(
    `SELECT d.*,
      (SELECT COUNT(*) FROM patients p WHERE p.tenant_id = d.id AND p.active = 1) AS active_patient_count,
      (SELECT COUNT(*) FROM patients p WHERE p.tenant_id = d.id) AS patient_count,
      (SELECT COUNT(*) FROM appointments a WHERE a.tenant_id = d.id) AS appointment_count,
      COALESCE((SELECT SUM(b.paid) FROM patient_bills b WHERE b.tenant_id = d.id AND lower(b.status) != 'voided' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)), 0) AS total_collected,
      COALESCE((SELECT SUM(MAX(0, b.balance)) FROM patient_bills b WHERE b.tenant_id = d.id AND lower(b.status) != 'voided' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)), 0) AS total_pending
     FROM doctor_accounts d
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

  await runBatched(db, stmts);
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
  return rowToDoctorAccount(res);
}

async function deleteR2KeysSafe(r2Bucket, keys) {
  if (!r2Bucket || typeof r2Bucket.delete !== 'function') return;
  const unique = Array.from(new Set((keys || []).map((k) => String(k || '').trim()).filter(Boolean)));
  if (!unique.length) return;
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    try {
      await r2Bucket.delete(chunk);
    } catch (err) {
      console.error(JSON.stringify({ message: 'r2 delete warning', count: chunk.length, error: err && err.message ? err.message : String(err) }));
    }
  }
}

async function collectTenantR2Keys(db, tid, extraWhere = '', extraBinds = []) {
  const res = await db.prepare(
    `SELECT r2_key, thumb_r2_key FROM patient_files WHERE tenant_id = ?${extraWhere}`
  ).bind(tid, ...extraBinds).all();
  const keys = [];
  for (const r of res.results || []) {
    if (r.r2_key) keys.push(String(r.r2_key));
    if (r.thumb_r2_key) keys.push(String(r.thumb_r2_key));
  }
  return keys;
}

async function deleteDoctorAccount(db, tenantId, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const r2Keys = r2Bucket ? await collectTenantR2Keys(db, tid) : [];
  const stmts = [
    ...ALL_TENANT_TABLES.map((tbl) => db.prepare(`DELETE FROM ${tbl} WHERE tenant_id = ?`).bind(tid)),
    db.prepare(`DELETE FROM doctor_accounts WHERE id = ?`).bind(tid)
  ];
  await runBatched(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
}

async function touchDoctorLastLogin(db, tenantId) {
  const tid = requireTenantId(tenantId);
  await db.prepare(`UPDATE doctor_accounts SET last_login_at = ? WHERE id = ?`).bind(new Date().toISOString(), tid).run();
}

// ---------- Row -> App Model Mappers ----------

function rowToPatient(r) {
  return {
    id: String(r.id),
    fileNumber: String(r.file_number || ''),
    title: String(r.title || ''),
    firstName: String(r.first_name || ''),
    lastName: String(r.last_name || ''),
    fullName: String(r.full_name || ''),
    gender: String(r.gender || '1'),
    mobile: String(r.mobile || ''),
    email: String(r.email || ''),
    locationId: String(r.location_id || 'loc-1'),
    locationName: String(r.location_name || store.resolveLocationName(r.location_id)),
    addedDate: String(r.added_date || ''),
    avatar: String(r.avatar || (r.first_name ? String(r.first_name)[0].toUpperCase() : '')),
    color: String(r.color || 'var(--ui-teal)'),
    active: r.active !== 0 && r.active !== false,
    dob: String(r.dob || ''),
    age: r.age === null || r.age === undefined ? undefined : Number(r.age),
    maritalStatus: String(r.marital_status || ''),
    children: Number(r.children || 0),
    phone: String(r.phone || ''),
    fax: String(r.fax || ''),
    address1: String(r.address1 || ''),
    address2: String(r.address2 || ''),
    country: String(r.country || 'India'),
    state: String(r.state || ''),
    city: String(r.city || ''),
    region: String(r.region || ''),
    zip: String(r.zip || ''),
    group: String(r.patient_group || 'Regular Patients'),
    patientGroup: String(r.patient_group || 'Regular Patients'),
    note: String(r.note || ''),
    referredBy: String(r.referred_by || ''),
    allergies: String(r.allergies || ''),
    medicalHistory: String(r.medical_history || ''),
    bloodGroup: String(r.blood_group || ''),
    occupation: String(r.occupation || ''),
    emergencyContact: String(r.emergency_contact || ''),
    notes: String(r.notes || ''),
    lastVisitDate: String(r.last_visit_date || ''),
    version: Number(r.version || 1)
  };
}

function rowToAppointment(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    title: String(r.title || ''),
    mobile: String(r.mobile || ''),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    locationId: String(r.location_id || 'loc-1'),
    locationName: String(r.location_name || store.resolveLocationName(r.location_id)),
    date: String(r.date || ''),
    time: String(r.time || ''),
    duration: Number(r.duration || 15),
    status: String(r.status || 'Confirmed'),
    treatment: String(r.treatment || 'Consultation'),
    consultationCode: String(r.consultation_code || 'dental')
  };
}

function rowToCheckin(r) {
  return {
    checkInId: String(r.check_in_id),
    appointmentId: String(r.appointment_id || ''),
    patientId: String(r.patient_id),
    patientName: String(r.patient_name || ''),
    mobile: String(r.mobile || ''),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    time: String(r.time || ''),
    checkinDate: String(r.checkin_date || ''),
    consultationCode: String(r.consultation_code || 'dental')
  };
}

function rowToBlockedSlot(r) {
  return {
    id: String(r.id),
    startDate: String(r.start_date || ''),
    endDate: String(r.end_date || ''),
    startTime: String(r.start_time || ''),
    endTime: String(r.end_time || ''),
    userId: String(r.user_id || ''),
    title: String(r.title || 'Blocked Time')
  };
}

function rowToDentalCondition(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    consultationId: String(r.consultation_id || ''),
    arch: String(r.arch || ''),
    teeth: String(r.teeth || ''),
    conditionId: String(r.condition_id || ''),
    conditionName: String(r.condition_name || ''),
    note: String(r.note || ''),
    date: String(r.date || '')
  };
}

function rowToDentalProcedure(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    teeth: String(r.teeth || '16'),
    name: String(r.name || ''),
    cost: store.roundCurrency(r.cost || 0),
    discount: store.roundCurrency(r.discount || 0),
    total: store.roundCurrency(r.total || 0),
    notes: String(r.notes || '')
  };
}

function rowToPrescription(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    medicine: String(r.medicine || ''),
    dosage: String(r.dosage || ''),
    duration: String(r.duration || ''),
    instruction: String(r.instruction || ''),
    date: String(r.date || '')
  };
}

function rowToNote(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    consultationId: String(r.consultation_id || ''),
    arch: String(r.arch || 'General'),
    teeth: String(r.teeth || ''),
    title: String(r.title || ''),
    note: String(r.note || ''),
    date: String(r.date || ''),
    createdAt: String(r.created_at || '')
  };
}

function rowToExam(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    date: String(r.date || ''),
    chiefComplaint: String(r.chief_complaint || ''),
    oralExam: String(r.oral_exam || ''),
    diagnosis: String(r.diagnosis || ''),
    treatmentPlan: String(r.treatment_plan || ''),
    notes: String(r.notes || ''),
    bp: String(r.bp || ''),
    pulse: String(r.pulse || ''),
    temp: String(r.temp || '')
  };
}

function rowToConsultation(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    patientName: String(r.patient_name || ''),
    date: String(r.date || ''),
    followupDate: String(r.followup_date || ''),
    selectChart: String(r.select_chart || 'adult'),
    status: String(r.status || 'Completed'),
    completedAt: String(r.completed_at || '')
  };
}

function rowToLabOrder(r) {
  return {
    id: String(r.id),
    labId: String(r.lab_id || '1'),
    labName: String(r.lab_name || ''),
    date: String(r.date || ''),
    patientId: r.patient_id ? String(r.patient_id) : undefined,
    patientName: String(r.patient_name || ''),
    title: String(r.title || ''),
    tooth: String(r.tooth || ''),
    cost: Number(r.cost || 0),
    status: String(r.status || 'New'),
    message: String(r.message || ''),
    allottedFiles: []
  };
}

function rowToCommunication(r) {
  return {
    id: String(r.id),
    patientId: r.patient_id ? String(r.patient_id) : undefined,
    date: String(r.date || ''),
    type: String(r.type || 'SMS'),
    lang: r.lang ? String(r.lang) : undefined,
    recipient: String(r.recipient || ''),
    recipientIds: safeJsonParse(r.recipient_ids_json, undefined),
    message: String(r.message || ''),
    status: String(r.status || 'SMS Coming Soon (Saved Locally)')
  };
}

function rowToPaymentRequest(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    date: String(r.date || ''),
    amount: Number(r.amount || 0),
    status: String(r.status || ''),
    notes: String(r.notes || '')
  };
}

function rowToWalletTx(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    product: String(r.product || ''),
    amount: Number(r.amount || 0),
    type: String(r.type || 'Credit'),
    status: String(r.status || 'Completed')
  };
}

function rowToSupportTicket(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    name: String(r.name || ''),
    email: String(r.email || ''),
    subject: String(r.subject || ''),
    message: String(r.message || ''),
    status: String(r.status || '')
  };
}

function rowToExpense(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    category: String(r.category || ''),
    vendor: String(r.vendor || ''),
    amount: Number(r.amount || 0),
    mode: String(r.mode || ''),
    notes: String(r.notes || '')
  };
}

function rowToInventory(r) {
  return {
    id: String(r.id),
    sku: String(r.sku || ''),
    name: String(r.name || ''),
    category: String(r.category || ''),
    stock: Number(r.stock || 0),
    unit: String(r.unit || 'Units'),
    reorderLevel: Number(r.reorder_level || 5),
    status: String(r.status || 'In Stock')
  };
}

function rowToVideo(r) {
  return {
    id: String(r.id),
    title: String(r.title || ''),
    category: String(r.category || ''),
    summary: String(r.summary || ''),
    duration: String(r.duration || '3:00'),
    embedUrl: String(r.embed_url || '')
  };
}

function rowToBill(r) {
  const amount = store.roundCurrency(r.amount || 0);
  const paid = store.roundCurrency(r.paid || 0);
  const rawStatus = String(r.status || '').trim();
  const isVoid = rawStatus.toLowerCase() === 'voided';
  const balance = isVoid ? 0 : store.roundCurrency(Math.max(0, r.balance !== undefined && r.balance !== null ? Number(r.balance) : (amount - paid)));
  const statusStr = isVoid ? 'Voided' : (balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'));
  return {
    id: String(r.id),
    billNo: String(r.bill_no || ''),
    date: String(r.date || ''),
    title: String(r.title || ''),
    description: String(r.description || r.title || ''),
    amount,
    paid,
    balance,
    mode: String(r.mode || ''),
    notes: String(r.notes || ''),
    invoiceType: String(r.invoice_type || 'op'),
    status: statusStr,
    voidReason: String(r.void_reason || ''),
    voidedAt: String(r.voided_at || ''),
    payments: []
  };
}

function rowToBillPayment(r) {
  return {
    id: String(r.id),
    billId: String(r.bill_id || ''),
    patientId: String(r.patient_id || ''),
    date: String(r.date || ''),
    amount: store.roundCurrency(r.amount || 0),
    mode: String(r.mode || 'UPI / GPay'),
    notes: String(r.notes || ''),
    createdAt: String(r.created_at || '')
  };
}

function attachPaymentsToBills(bills, paymentRows) {
  const byBill = new Map();
  for (const r of paymentRows || []) {
    const p = r && r.billId !== undefined ? r : rowToBillPayment(r);
    if (!p.billId) continue;
    if (!byBill.has(p.billId)) byBill.set(p.billId, []);
    byBill.get(p.billId).push(p);
  }
  return (bills || []).map((b) => ({ ...b, payments: byBill.get(String(b.id)) || [] }));
}

function rowToFile(r) {
  const id = String(r.id);
  const r2Key = String(r.r2_key || '');
  const thumbR2Key = String(r.thumb_r2_key || '');
  return {
    id,
    patientId: String(r.patient_id || ''),
    kind: String(r.kind || 'file'),
    date: String(r.date || ''),
    title: String(r.title || ''),
    fileName: String(r.file_name || ''),
    notes: String(r.notes || ''),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    uploadedAt: String(r.uploaded_at || ''),
    r2Key,
    thumbR2Key,
    sizeBytes: Number(r.size_bytes || 0),
    sha256: String(r.sha256 || ''),
    category: String(r.category || ''),
    tooth: String(r.tooth || ''),
    hasBinary: Boolean(r2Key),
    hasThumb: Boolean(thumbR2Key),
    contentUrl: `/api/files/${encodeURIComponent(id)}/content`,
    thumbUrl: `/api/files/${encodeURIComponent(id)}/thumb`,
    downloadUrl: `/api/files/${encodeURIComponent(id)}/content?download=1`,
    isLegacyRef: !r2Key
  };
}

function rowToAllottedFile(r) {
  const id = String(r.id);
  const r2Key = String(r.r2_key || '');
  const thumbR2Key = String(r.thumb_r2_key || '');
  return {
    id,
    patientId: String(r.patient_id || ''),
    title: String(r.title || ''),
    fileName: String(r.file_name || ''),
    category: String(r.category || ''),
    tooth: String(r.tooth || ''),
    mimeType: String(r.mime_type || 'application/octet-stream'),
    sizeBytes: Number(r.size_bytes || 0),
    hasBinary: Boolean(r2Key),
    hasThumb: Boolean(thumbR2Key),
    contentUrl: `/api/files/${encodeURIComponent(id)}/content`,
    thumbUrl: `/api/files/${encodeURIComponent(id)}/thumb`,
    downloadUrl: `/api/files/${encodeURIComponent(id)}/content?download=1`
  };
}

function attachAllottedFilesToLabOrders(orders, joinRows) {
  const byOrder = new Map();
  for (const r of joinRows || []) {
    const oid = String(r.lab_order_id || '');
    if (!oid) continue;
    if (!byOrder.has(oid)) byOrder.set(oid, []);
    byOrder.get(oid).push(rowToAllottedFile(r));
  }
  return (orders || []).map((ord) => {
    ord.allottedFiles = byOrder.get(String(ord.id)) || [];
    return ord;
  });
}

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

async function listLabOrdersWithFiles(db, tenantId, { patientId = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(patientId);
  const [ordRes, joinRes] = cleaned
    ? await db.batch([
        db.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`).bind(tid, tid, cleaned, cleaned),
        db.prepare(
          `SELECT lof.lab_order_id, pf.*
           FROM lab_order_files lof
           JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
           WHERE lof.tenant_id = ? AND lof.patient_id = ${RESOLVED_PID_SQL}
           ORDER BY lof.rowid ASC`
        ).bind(tid, tid, cleaned, cleaned)
      ])
    : await db.batch([
        db.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
        db.prepare(
          `SELECT lof.lab_order_id, pf.*
           FROM lab_order_files lof
           JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
           WHERE lof.tenant_id = ?
           ORDER BY lof.rowid ASC`
        ).bind(tid)
      ]);
  const orders = (ordRes.results || []).map(rowToLabOrder);
  return attachAllottedFilesToLabOrders(orders, joinRes.results || []);
}

function rowToConsent(r) {
  return {
    treatmentConsent: r.treatment_consent === null ? undefined : Boolean(r.treatment_consent),
    photoConsent: r.photo_consent === null ? undefined : Boolean(r.photo_consent),
    smsConsent: r.sms_consent === null ? undefined : Boolean(r.sms_consent),
    emailConsent: r.email_consent === null ? undefined : Boolean(r.email_consent),
    notes: String(r.notes || ''),
    email: String(r.email || ''),
    emailSentAt: String(r.email_sent_at || ''),
    updatedAt: String(r.updated_at || '')
  };
}

function rowToEstimate(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id),
    name: String(r.name || ''),
    total: Number(r.total || 0),
    active: r.active !== 0 && r.active !== false,
    items: safeJsonParse(r.items_json, []),
    createdAt: String(r.created_at || '')
  };
}

function rowToVital(r) {
  return {
    id: String(r.id),
    date: String(r.date || ''),
    bp: String(r.bp || ''),
    pulse: String(r.pulse || ''),
    temp: String(r.temp || ''),
    spo2: String(r.spo2 || ''),
    weight: String(r.weight || ''),
    height: String(r.height || ''),
    recordedAt: String(r.recorded_at || '')
  };
}

function groupByPatient(rows, mapper) {
  const out = {};
  for (const r of rows || []) {
    const pid = String(r.patient_id || '');
    if (!pid) continue;
    (out[pid] = out[pid] || []).push(mapper(r));
  }
  return out;
}

function applyMetaAndSettings(base, metaRows, settingsRows, requestedCatalogs = null) {
  for (const r of metaRows || []) {
    if (r.key === 'doctor') base.doctor = safeJsonParse(r.value_json, base.doctor);
    else if (r.key === 'walletBalance') base.walletBalance = Number(safeJsonParse(r.value_json, 0)) || 0;
  }
  if (settingsRows) {
    const grouped = {};
    for (const r of settingsRows) {
      const cat = String(r.catalog);
      (grouped[cat] = grouped[cat] || []).push(safeJsonParse(r.data_json, { id: r.id }));
    }
    const cats = requestedCatalogs || ALL_CATALOGS;
    for (const cat of cats) {
      base[cat] = grouped[cat] || [];
    }
    if (grouped.remediesMasterList !== undefined) {
      base.medicinesMasterList = base.remediesMasterList.map((m) => ({
        ...m,
        dosage: m.dosage || m.defaultDosage || ''
      }));
    }
  }
}

function createBlankStateSkeleton(doctorMeta = null) {
  const s = store.createMinimalState(doctorMeta);
  for (const cat of ALL_CATALOGS) s[cat] = [];
  s.medicinesMasterList = [];
  return s;
}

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

function buildSettingsCatalogStmt(db, tenantId, catalogs) {
  const tid = requireTenantId(tenantId);
  if (catalogs.length === 1) {
    return db.prepare(
      `SELECT catalog, id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`
    ).bind(tid, catalogs[0]);
  }
  const placeholders = catalogs.map(() => '?').join(', ');
  return db.prepare(
    `SELECT catalog, id, data_json FROM settings_items WHERE tenant_id = ? AND catalog IN (${placeholders}) ORDER BY sort_order ASC, rowid ASC`
  ).bind(tid, ...catalogs);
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
    db.prepare(`SELECT
      (SELECT COUNT(*) FROM patients WHERE tenant_id = ? AND active = 1) AS patients,
      (SELECT COUNT(*) FROM patients WHERE tenant_id = ?) AS totalPatients,
      (SELECT COUNT(*) FROM appointments WHERE tenant_id = ?) AS appointments,
      (SELECT COUNT(*) FROM checkins WHERE tenant_id = ?) AS checkins,
      (SELECT COUNT(*) FROM dental_conditions WHERE tenant_id = ?) AS dentalConditions,
      (SELECT COUNT(*) FROM dental_procedures WHERE tenant_id = ?) AS dentalProcedures,
      (SELECT COUNT(*) FROM prescriptions WHERE tenant_id = ?) AS prescriptions,
      (SELECT COUNT(*) FROM notes WHERE tenant_id = ?) AS notes,
      (SELECT COUNT(*) FROM clinical_exams WHERE tenant_id = ?) AS clinicalExams,
      (SELECT COUNT(*) FROM consultations WHERE tenant_id = ?) AS consultations,
      (SELECT COUNT(*) FROM lab_orders WHERE tenant_id = ?) AS labOrders,
      (SELECT COUNT(*) FROM communications WHERE tenant_id = ?) AS communications,
      (SELECT COUNT(*) FROM payment_requests WHERE tenant_id = ?) AS paymentRequests,
      (SELECT COUNT(*) FROM videos WHERE tenant_id = ?) AS videos,
      (SELECT COUNT(*) FROM blocked_slots WHERE tenant_id = ?) AS blockedSlots,
      (SELECT COUNT(*) FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided') AS patientBillsCount,
      (SELECT COUNT(*) FROM patient_vitals WHERE tenant_id = ?) AS patientVitalsCount,
      (SELECT COUNT(*) FROM patient_files WHERE tenant_id = ?) AS patientFilesCount,
      (SELECT COUNT(*) FROM patient_estimates WHERE tenant_id = ?) AS patientEstimatesCount`).bind(
      tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid, tid
    )
  ]);
  const savedRow = res[0].results && res[0].results[0];
  const c = (res[1].results && res[1].results[0]) || {};
  return {
    lastSavedAt: savedRow ? safeJsonParse(savedRow.value_json, null) : null,
    counts: {
      patients: Number(c.patients || 0),
      totalPatients: Number(c.totalPatients || 0),
      appointments: Number(c.appointments || 0),
      checkins: Number(c.checkins || 0),
      dentalConditions: Number(c.dentalConditions || 0),
      dentalProcedures: Number(c.dentalProcedures || 0),
      prescriptions: Number(c.prescriptions || 0),
      notes: Number(c.notes || 0),
      clinicalExams: Number(c.clinicalExams || 0),
      consultations: Number(c.consultations || 0),
      labOrders: Number(c.labOrders || 0),
      communications: Number(c.communications || 0),
      paymentRequests: Number(c.paymentRequests || 0),
      videos: Number(c.videos || 0),
      blockedSlots: Number(c.blockedSlots || 0),
      patientBillsCount: Number(c.patientBillsCount || 0),
      patientVitalsCount: Number(c.patientVitalsCount || 0),
      patientFilesCount: Number(c.patientFilesCount || 0),
      patientEstimatesCount: Number(c.patientEstimatesCount || 0)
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
      COALESCE((SELECT SUM(b.paid) FROM patient_bills b WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)), 0) AS totalCollected,
      COALESCE((SELECT SUM(MAX(0, b.balance)) FROM patient_bills b WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)), 0) AS totalPending`).bind(tid, tid, tid, tid, tid, tid),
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

function normalizeBranchFilter(locationId) {
  const raw = String(locationId || '').trim();
  if (!raw || raw === '0' || raw.toLowerCase() === 'all' || raw.toLowerCase() === 'n/a') return '';
  return raw;
}

function buildFinancialSummaryStmt(db, tid, todayStr, todayDisplay, locFilter) {
  if (locFilter) {
    return db.prepare(
      `SELECT
        COALESCE((
          SELECT SUM(b.paid) FROM patient_bills b
          JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
          WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(b.status) != 'voided'
        ), 0) AS total_collected,
        COALESCE((
          SELECT SUM(MAX(0, b.balance)) FROM patient_bills b
          JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
          WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(b.status) != 'voided'
        ), 0) AS total_pending,
        (
          COALESCE((
            SELECT SUM(bill_today) FROM (
              SELECT MIN(MAX(0, b.paid), COALESCE(SUM(bp.amount), 0)) AS bill_today
              FROM bill_payments bp
              JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided'
              JOIN patients p ON p.tenant_id = bp.tenant_id AND p.id = bp.patient_id
              WHERE bp.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND (bp.date = ? OR bp.date = ?)
              GROUP BY bp.bill_id, b.paid
            )
          ), 0) +
          COALESCE((
            SELECT SUM(b.paid) FROM patient_bills b
            JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
            WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(b.status) != 'voided' AND (b.date = ? OR b.date = ?)
              AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.tenant_id = b.tenant_id AND bp.bill_id = b.id)
          ), 0)
        ) AS today_collected,
        (
          SELECT COUNT(*) FROM patient_bills b
          JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
          WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? AND lower(b.status) != 'voided'
        ) AS bill_count`
    ).bind(
      tid, locFilter,
      tid, locFilter,
      tid, locFilter, String(todayStr || ''), String(todayDisplay || ''),
      tid, locFilter, String(todayStr || ''), String(todayDisplay || ''),
      tid, locFilter
    );
  }
  return db.prepare(
    `SELECT
      COALESCE((
        SELECT SUM(b.paid) FROM patient_bills b
        WHERE b.tenant_id = ? AND lower(b.status) != 'voided'
          AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)
      ), 0) AS total_collected,
      COALESCE((
        SELECT SUM(MAX(0, b.balance)) FROM patient_bills b
        WHERE b.tenant_id = ? AND lower(b.status) != 'voided'
          AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)
      ), 0) AS total_pending,
      (
        COALESCE((
          SELECT SUM(bill_today) FROM (
            SELECT MIN(MAX(0, b.paid), COALESCE(SUM(bp.amount), 0)) AS bill_today
            FROM bill_payments bp
            JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id AND lower(b.status) != 'voided'
            WHERE bp.tenant_id = ? AND (bp.date = ? OR bp.date = ?)
              AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = bp.tenant_id AND p.id = bp.patient_id AND p.active != 1)
            GROUP BY bp.bill_id, b.paid
          )
        ), 0) +
        COALESCE((
          SELECT SUM(b.paid) FROM patient_bills b
          WHERE b.tenant_id = ? AND lower(b.status) != 'voided' AND (b.date = ? OR b.date = ?)
            AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.tenant_id = b.tenant_id AND bp.bill_id = b.id)
            AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)
        ), 0)
      ) AS today_collected,
      (
        SELECT COUNT(*) FROM patient_bills b
        WHERE b.tenant_id = ? AND lower(b.status) != 'voided'
          AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1)
      ) AS bill_count`
  ).bind(
    tid,
    tid,
    tid, String(todayStr || ''), String(todayDisplay || ''),
    tid, String(todayStr || ''), String(todayDisplay || ''),
    tid
  );
}

async function loadDashboardActivityOnly(db, tenantId, locationId = '', env = null) {
  const tid = requireTenantId(tenantId);
  const locFilter = normalizeBranchFilter(locationId);
  const res = await db.batch([
    locFilter
      ? db.prepare(`SELECT c.date, c.patient_id FROM consultations c JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND p.location_id = ?`).bind(tid, locFilter)
      : db.prepare(`SELECT c.date, c.patient_id FROM consultations c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (p.id IS NULL OR p.active != 0)`).bind(tid),
    locFilter
      ? db.prepare(`SELECT a.date, a.status, a.location_id FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tid, locFilter)
      : db.prepare(`SELECT a.date, a.status, a.location_id FROM appointments a WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tid),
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
      ? db.prepare(`SELECT COUNT(*) AS cnt FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tid, locFilter, String(todayStr || ''))
      : db.prepare(`SELECT COUNT(*) AS cnt FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tid, String(todayStr || '')),
    locFilter
      ? db.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? AND (? = '' OR c.checkin_date = ?) ORDER BY c.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND (? = '' OR c.checkin_date = ?) AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
    locFilter
      ? db.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND (? = '' OR a.date = ?) AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND (? = '' OR a.date = ?) AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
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
      ? db.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tid, locFilter)
      : db.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tid),
    locFilter
      ? db.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? AND (? = '' OR c.checkin_date = ?) ORDER BY c.rowid ASC`).bind(tid, locFilter, String(todayStr || ''), String(todayStr || ''))
      : db.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND (? = '' OR c.checkin_date = ?) AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tid, String(todayStr || ''), String(todayStr || '')),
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

async function loadFullState(db, tenantId, doctorMeta = null) {
  const tid = requireTenantId(tenantId);
  const res = await db.batch([
    db.prepare(`SELECT key, value_json FROM clinic_meta WHERE tenant_id = ?`).bind(tid),
    db.prepare(`SELECT catalog, id, data_json FROM settings_items WHERE tenant_id = ? ORDER BY sort_order ASC, rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM patients WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT legacy_id, patient_id FROM legacy_patient_id_map WHERE tenant_id = ?`).bind(tid),
    db.prepare(`SELECT * FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM blocked_slots WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM dental_conditions WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM notes WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM clinical_exams WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM consultations WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM communications WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM payment_requests WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM support_tickets WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM patient_conditions WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
    db.prepare(`SELECT * FROM patient_files WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM patient_consents WHERE tenant_id = ?`).bind(tid),
    db.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(`SELECT * FROM patient_vitals WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
    db.prepare(
      `SELECT lof.lab_order_id, pf.*
       FROM lab_order_files lof
       JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
       WHERE lof.tenant_id = ?
       ORDER BY lof.rowid ASC`
    ).bind(tid)
  ]);

  const base = createBlankStateSkeleton(doctorMeta);
  applyMetaAndSettings(base, res[0].results, res[1].results);
  if (doctorMeta) base.doctor = { ...base.doctor, ...doctorMeta };
  const savedAtRow = (res[0].results || []).find((r) => r.key === 'savedAt');
  const lastSavedAt = savedAtRow ? safeJsonParse(savedAtRow.value_json, null) : null;

  base.videos = (res[2].results || []).map(rowToVideo);
  base.patients = (res[3].results || []).map(rowToPatient);
  base.legacyPatientIdMap = Object.fromEntries((res[4].results || []).map((r) => [String(r.legacy_id), String(r.patient_id)]));
  base.appointments = (res[5].results || []).map(rowToAppointment);
  base.checkins = (res[6].results || []).map(rowToCheckin);
  base.blockedSlots = (res[7].results || []).map(rowToBlockedSlot);
  base.dentalConditions = (res[8].results || []).map(rowToDentalCondition);
  base.dentalProcedures = (res[9].results || []).map(rowToDentalProcedure);
  base.prescriptions = (res[10].results || []).map(rowToPrescription);
  base.notes = (res[11].results || []).map(rowToNote);
  base.clinicalExams = (res[12].results || []).map(rowToExam);
  base.consultations = (res[13].results || []).map(rowToConsultation);
  base.labOrders = attachAllottedFilesToLabOrders(
    (res[14].results || []).map(rowToLabOrder),
    res[27].results || []
  );
  base.communicationsList = (res[15].results || []).map(rowToCommunication);
  base.paymentRequests = (res[16].results || []).map(rowToPaymentRequest);
  base.walletTransactions = (res[17].results || []).map(rowToWalletTx);
  base.supportTickets = (res[18].results || []).map(rowToSupportTicket);
  base.expensesList = (res[19].results || []).map(rowToExpense);
  base.inventoryList = (res[20].results || []).map(rowToInventory);
  base.patientBills = groupByPatient(res[21].results, rowToBill);
  base.patientConditions = groupByPatient(res[22].results, (r) => ({
    id: r.condition_id || String(r.id),
    name: String(r.name),
    alertLevel: String(r.alert_level || 'Medium'),
    flag: String(r.flag || '')
  }));
  base.patientLabs = {};
  for (const ord of base.labOrders) {
    if (ord.patientId) (base.patientLabs[ord.patientId] = base.patientLabs[ord.patientId] || []).push(ord);
  }
  base.patientFiles = groupByPatient(res[23].results, rowToFile);
  base.patientConsents = {};
  for (const r of res[24].results || []) {
    base.patientConsents[String(r.patient_id)] = rowToConsent(r);
  }
  base.patientEstimates = groupByPatient(res[25].results, rowToEstimate);
  base.patientVitals = groupByPatient(res[26].results, rowToVital);

  return { state: base, lastSavedAt };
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

const PATIENT_TABLE_SPECS = {
  appointments: { sql: `SELECT * FROM appointments WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid ASC`, apply: (b, rows) => { b.appointments = rows.map(rowToAppointment); } },
  checkins: { sql: `SELECT * FROM checkins WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid ASC`, apply: (b, rows) => { b.checkins = rows.map(rowToCheckin); } },
  dental_conditions: { sql: `SELECT * FROM dental_conditions WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid ASC`, apply: (b, rows) => { b.dentalConditions = rows.map(rowToDentalCondition); } },
  dental_procedures: { sql: `SELECT * FROM dental_procedures WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.dentalProcedures = rows.map(rowToDentalProcedure); } },
  prescriptions: { sql: `SELECT * FROM prescriptions WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.prescriptions = rows.map(rowToPrescription); } },
  notes: { sql: `SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.notes = rows.map(rowToNote); } },
  clinical_exams: { sql: `SELECT * FROM clinical_exams WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.clinicalExams = rows.map(rowToExam); } },
  consultations: { sql: `SELECT * FROM consultations WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.consultations = rows.map(rowToConsultation); } },
  lab_orders: { sql: `SELECT * FROM lab_orders WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows, pid) => { b.labOrders = rows.map(rowToLabOrder); b.patientLabs = { [pid]: b.labOrders }; } },
  communications: { sql: `SELECT * FROM communications WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.communicationsList = rows.map(rowToCommunication); } },
  payment_requests: { sql: `SELECT * FROM payment_requests WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows) => { b.paymentRequests = rows.map(rowToPaymentRequest); } },
  patient_bills: { sql: `SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows, pid) => { b.patientBills = { [pid]: rows.map(rowToBill) }; } },
  bill_payments: {
    sql: `SELECT * FROM bill_payments WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`,
    apply: (b, rows, pid) => {
      const pays = rows.map(rowToBillPayment);
      b.billPayments = { [pid]: pays };
      if (b.patientBills && Array.isArray(b.patientBills[pid])) {
        b.patientBills[pid] = attachPaymentsToBills(b.patientBills[pid], pays);
      }
    }
  },
  patient_conditions: {
    sql: `SELECT * FROM patient_conditions WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid ASC`,
    apply: (b, rows, pid) => {
      b.patientConditions = {
        [pid]: rows.map((r) => ({ id: r.condition_id || String(r.id), name: String(r.name), alertLevel: String(r.alert_level || 'Medium'), flag: String(r.flag || '') }))
      };
    }
  },
  patient_files: { sql: `SELECT * FROM patient_files WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows, pid) => { b.patientFiles = { [pid]: rows.map(rowToFile) }; } },
  patient_consents: {
    sql: `SELECT * FROM patient_consents WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL}`,
    apply: (b, rows, pid) => { if (rows[0]) b.patientConsents = { [pid]: rowToConsent(rows[0]) }; }
  },
  patient_estimates: { sql: `SELECT * FROM patient_estimates WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows, pid) => { b.patientEstimates = { [pid]: rows.map(rowToEstimate) }; } },
  patient_vitals: { sql: `SELECT * FROM patient_vitals WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`, apply: (b, rows, pid) => { b.patientVitals = { [pid]: rows.map(rowToVital) }; } }
};

async function loadPatientWithTables(db, tenantId, rawPid, { meta = false, catalogs = [], tables = [], notesArch = '', doctorMeta = null } = {}) {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(rawPid);
  const base = createBlankStateSkeleton(doctorMeta);
  if (!cleaned) {
    if (!meta && !catalogs.length) return { state: base, patient: null, pid: '' };
    const stmts = [];
    let metaIdx = -1;
    let catIdx = -1;
    if (meta) { metaIdx = stmts.length; stmts.push(db.prepare(`SELECT key, value_json FROM clinic_meta WHERE tenant_id = ?`).bind(tid)); }
    if (catalogs.length) { catIdx = stmts.length; stmts.push(buildSettingsCatalogStmt(db, tid, catalogs)); }
    const res = await db.batch(stmts);
    applyMetaAndSettings(base, metaIdx >= 0 ? res[metaIdx].results : null, catIdx >= 0 ? res[catIdx].results : null, catalogs);
    if (doctorMeta) base.doctor = { ...base.doctor, ...doctorMeta };
    return { state: base, patient: null, pid: '' };
  }

  const stmts = [
    db.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${RESOLVED_PID_SQL} LIMIT 1`).bind(tid, tid, cleaned, cleaned)
  ];
  let metaIdx = -1;
  let catIdx = -1;
  if (meta) { metaIdx = stmts.length; stmts.push(db.prepare(`SELECT key, value_json FROM clinic_meta WHERE tenant_id = ?`).bind(tid)); }
  if (catalogs.length) { catIdx = stmts.length; stmts.push(buildSettingsCatalogStmt(db, tid, catalogs)); }

  const tableEntries = [];
  let labFilesIdx = -1;
  for (const t of tables) {
    if (t === 'notes' && notesArch) {
      tableEntries.push({ key: t, idx: stmts.length, apply: PATIENT_TABLE_SPECS.notes.apply });
      stmts.push(db.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} AND arch = ? COLLATE NOCASE ORDER BY rowid DESC`).bind(tid, tid, cleaned, cleaned, notesArch));
    } else if (PATIENT_TABLE_SPECS[t]) {
      tableEntries.push({ key: t, idx: stmts.length, apply: PATIENT_TABLE_SPECS[t].apply });
      stmts.push(db.prepare(PATIENT_TABLE_SPECS[t].sql).bind(tid, tid, cleaned, cleaned));
      if (t === 'lab_orders') {
        labFilesIdx = stmts.length;
        stmts.push(db.prepare(
          `SELECT lof.lab_order_id, pf.*
           FROM lab_order_files lof
           JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
           WHERE lof.tenant_id = ? AND lof.patient_id = ${RESOLVED_PID_SQL}
           ORDER BY lof.rowid ASC`
        ).bind(tid, tid, cleaned, cleaned));
      }
    }
  }

  const res = await db.batch(stmts);
  if (metaIdx >= 0 || catIdx >= 0) {
    applyMetaAndSettings(base, metaIdx >= 0 ? res[metaIdx].results : null, catIdx >= 0 ? res[catIdx].results : null, catalogs);
  }
  if (doctorMeta) base.doctor = { ...base.doctor, ...doctorMeta };
  const pRows = res[0].results || [];
  const patient = pRows[0] ? rowToPatient(pRows[0]) : null;
  const pid = patient ? patient.id : cleaned;
  if (patient) base.patients = [patient];
  for (const entry of tableEntries) {
    entry.apply(base, res[entry.idx].results || [], pid);
  }
  if (labFilesIdx >= 0) {
    attachAllottedFilesToLabOrders(base.labOrders, res[labFilesIdx].results || []);
  }
  return { state: base, patient, pid };
}

// ---------- Statement Builders for Inserts ----------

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

// ---------- Mutations ----------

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
  await runBatched(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
}

async function replaceFullState(db, tenantId, incoming, doctorMeta = null, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const r2Keys = r2Bucket ? await collectTenantR2Keys(db, tid) : [];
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
    db.prepare(`DELETE FROM videos WHERE tenant_id = ?`).bind(tid)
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
    stmts.push(db.prepare(`INSERT OR IGNORE INTO checkins (tenant_id, check_in_id, appointment_id, patient_id, patient_name, mobile, doctor_id, doctor_name, time, checkin_date, consultation_code) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(c.checkInId), String(c.appointmentId || ''), String(c.patientId), String(c.patientName || ''), String(c.mobile || ''), String(c.doctorId || tid), String(c.doctorName || ''), String(c.time || ''), String(c.checkinDate || ''), String(c.consultationCode || 'dental')));
  }
  for (const b of merged.blockedSlots || []) {
    stmts.push(db.prepare(`INSERT INTO blocked_slots (tenant_id, id, start_date, end_date, start_time, end_time, user_id, title) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(b.id), String(b.startDate || ''), String(b.endDate || ''), String(b.startTime || ''), String(b.endTime || ''), String(b.userId || tid), String(b.title || 'Blocked Time')));
  }
  for (const c of merged.dentalConditions || []) {
    stmts.push(db.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(c.id), String(c.patientId || ''), String(c.consultationId || ''), String(c.arch || ''), String(c.teeth || ''), String(c.conditionId || ''), String(c.conditionName || ''), String(c.note || ''), String(c.date || '')));
  }
  for (const pr of [...(merged.dentalProcedures || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO dental_procedures (tenant_id, id, patient_id, teeth, name, cost, discount, total, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(pr.id), String(pr.patientId || ''), String(pr.teeth || '16'), String(pr.name || ''), Number(pr.cost || 0), Number(pr.discount || 0), Number(pr.total || 0), String(pr.notes || '')));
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
  for (const lo of [...(merged.labOrders || [])].reverse()) {
    stmts.push(db.prepare(`INSERT INTO lab_orders (tenant_id, id, lab_id, lab_name, date, patient_id, patient_name, title, tooth, cost, status, message) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(lo.id), String(lo.labId || '1'), String(lo.labName || ''), String(lo.date || ''), String(lo.patientId || ''), String(lo.patientName || ''), String(lo.title || ''), String(lo.tooth || ''), Number(lo.cost || 0), String(lo.status || 'New'), String(lo.message || '')));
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
  for (const [pid, list] of Object.entries(merged.patientBills || {})) {
    for (const b of [...(list || [])].reverse()) {
      stmts.push(db.prepare(`INSERT INTO patient_bills (tenant_id, id, patient_id, bill_no, date, title, description, amount, paid, balance, mode, notes, invoice_type, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(b.id), String(pid), String(b.billNo || ''), String(b.date || ''), String(b.title || ''), String(b.description || b.title || ''), Number(b.amount || 0), Number(b.paid || 0), Number(b.balance || 0), String(b.mode || ''), String(b.notes || ''), String(b.invoiceType || 'op'), String(b.status || 'Pending')));
    }
  }
  for (const [pid, list] of Object.entries(merged.patientConditions || {})) {
    for (const c of list || []) {
      stmts.push(db.prepare(`INSERT OR IGNORE INTO patient_conditions (tenant_id, patient_id, condition_id, name, alert_level, flag) VALUES (?, ?, ?, ?, ?, ?)`).bind(tid, String(pid), String(c.id || ''), String(c.name || ''), String(c.alertLevel || 'Medium'), String(c.flag || '')));
    }
  }
  for (const [pid, list] of Object.entries(merged.patientFiles || {})) {
    for (const f of [...(list || [])].reverse()) {
      stmts.push(db.prepare(`INSERT INTO patient_files (tenant_id, id, patient_id, kind, date, title, file_name, notes, mime_type, uploaded_at, category, tooth) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(tid, String(f.id), String(pid), String(f.kind || 'file'), String(f.date || ''), String(f.title || ''), String(f.fileName || ''), String(f.notes || ''), String(f.mimeType || 'application/octet-stream'), String(f.uploadedAt || ''), String(f.category || ''), String(f.tooth || '')));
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

  await runBatched(db, stmts);
  await deleteR2KeysSafe(r2Bucket, r2Keys);
}

module.exports = {
  requireTenantId,
  RESOLVED_PID_SQL,
  cleanRawPid,
  safeJsonParse,
  createBlankStateSkeleton,
  newId,
  nextSeq,
  touchSavedAtStmt,
  rowToDoctorAccount,
  accountToDoctorMeta,
  getDoctorAccountById,
  saveTenantCurrency,
  listDoctorAccountsWithStats,
  createDoctorAccount,
  updateDoctorProfile,
  updateDoctorPassword,
  setDoctorStatus,
  deleteDoctorAccount,
  touchDoctorLastLogin,
  getLastSavedAt,
  getDoctorMeta,
  getMetaAndCatalogs,
  getDbCountsAndSavedAt,
  getUsageState,
  loadFullState,
  loadDashboardHomeState,
  loadSchedulePatientsAndConditions,
  attachMedicalAlertsToSchedule,
  buildPatientMedicalAlerts,
  loadDashboardKpisOnly,
  loadDashboardActivityOnly,
  mergeCheckedInAppointmentsIntoCheckins,
  normalizeBranchFilter,
  loadAudienceState,
  getPatientRowByRawId,
  loadPatientWithTables,
  resolvePatientIdDb,
  rowToPatient,
  rowToAppointment,
  rowToCheckin,
  rowToBlockedSlot,
  rowToDentalCondition,
  rowToDentalProcedure,
  rowToPrescription,
  rowToNote,
  rowToExam,
  rowToConsultation,
  rowToLabOrder,
  rowToCommunication,
  rowToPaymentRequest,
  rowToWalletTx,
  rowToSupportTicket,
  rowToExpense,
  rowToInventory,
  rowToVideo,
  rowToBill,
  rowToBillPayment,
  attachPaymentsToBills,
  rowToFile,
  rowToAllottedFile,
  attachAllottedFilesToLabOrders,
  getTenantFileUsageBytes,
  getPatientFileById,
  listPatientFiles,
  listLabOrdersWithFiles,
  deleteR2KeysSafe,
  rowToConsent,
  rowToEstimate,
  rowToVital,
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
  clearPatientsData,
  replaceFullState
};
