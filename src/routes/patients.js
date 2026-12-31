const store = require('../../lib/store');
const shell = require('../../lib/shell');
const { apptStatusChip, renderClinicalTableHtml } = require('../../lib/views');
const { buildSignedConsentPanelHtml } = require('../../lib/views/patients');
const sec = require('../security');
const messaging = require('../messaging');
const db = require('../db');
const mut = require('../mutations');
const { logAuditEvent } = require('../data/audit');
const {
  TOKENS_CSS,
  MAX_MULTIPART_BYTES,
  TENANT_FILE_QUOTA_BYTES,
  TITLE_MAP,
  MARITAL_MAP,
  esc,
  createViews,
  readPage,
  sendHtml,
  sendPartialHtml,
  sendJson,
  sendPlain,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  getRawPatientId,
  validateVitalsInput,
  attachKpiHeader,
  normalizeGenderCode,
  defaultTitleForGender,
  getActorMeta,
  hasPermission,
  canDeletePatients,
  canDeleteFiles
} = require('./shared');
const { handleMultipartPatientFileUpload } = require('./ops');

const MAX_SIGNATURE_BYTES = 150 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A];
const MAX_ANNOTATIONS = 100;
const MAX_FREEHAND_POINTS = 800;
const MAX_ANNOTATIONS_JSON_BYTES = 128 * 1024;
const ANNOTATION_TYPES = new Set(['arrow', 'circle', 'line', 'freehand']);
const ANNOTATION_COLORS = new Set(['red', 'amber', 'teal', 'sky', 'white']);

function sanitizeAnnotations(rawList) {
  if (!Array.isArray(rawList)) {
    return { ok: false, error: 'Annotations must be an array.' };
  }
  if (rawList.length > MAX_ANNOTATIONS) {
    return { ok: false, error: `Maximum ${MAX_ANNOTATIONS} annotations are allowed per image.` };
  }
  const clean = [];
  for (let i = 0; i < rawList.length; i++) {
    const item = rawList[i];
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      return { ok: false, error: `Annotation #${i + 1} is invalid.` };
    }
    const type = String(item.type || '').trim().toLowerCase();
    if (!ANNOTATION_TYPES.has(type)) {
      return { ok: false, error: `Annotation #${i + 1} uses an unsupported shape type.` };
    }
    const color = String(item.color || 'red').trim().toLowerCase();
    if (!ANNOTATION_COLORS.has(color)) {
      return { ok: false, error: `Annotation #${i + 1} uses an unsupported color.` };
    }
    const lwRaw = item.lineWidth === undefined ? 3 : Number(item.lineWidth);
    if (!Number.isFinite(lwRaw) || lwRaw < 1 || lwRaw > 10) {
      return { ok: false, error: `Annotation #${i + 1} line width must be between 1 and 10.` };
    }
    if (!Array.isArray(item.points)) {
      return { ok: false, error: `Annotation #${i + 1} points must be an array.` };
    }
    if (item.points.length % 2 !== 0 || item.points.length < 4) {
      return { ok: false, error: `Annotation #${i + 1} must contain valid coordinate pairs.` };
    }
    if (type === 'freehand' ? item.points.length > MAX_FREEHAND_POINTS : item.points.length !== 4) {
      return { ok: false, error: `Annotation #${i + 1} has an invalid number of points.` };
    }
    const pts = [];
    for (let j = 0; j < item.points.length; j++) {
      const v = item.points[j];
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || v > 1) {
        return { ok: false, error: `Annotation #${i + 1} coordinates must be finite numbers between 0 and 1.` };
      }
      pts.push(Math.round(v * 10000) / 10000);
    }
    const rawId = String(item.id || '').replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 40);
    clean.push({
      id: rawId || `ann_${i + 1}`,
      type,
      color,
      lineWidth: Math.round(lwRaw * 10) / 10,
      points: pts
    });
  }
  const serialized = JSON.stringify(clean);
  if (serialized.length > MAX_ANNOTATIONS_JSON_BYTES) {
    return { ok: false, error: 'Annotations payload is too large. Remove a few strokes and try again.' };
  }
  return { ok: true, annotations: clean, json: serialized };
}

function validatePngSignatureDataUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return { ok: true, dataUrl: '' };
  if (s.length > 210000) {
    return { ok: false, status: 413, error: 'Signature image exceeds the 150 KB limit. Please clear and sign again.' };
  }
  const m = s.match(/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/);
  if (!m) {
    return { ok: false, status: 400, error: 'Signature must be a valid PNG image data URL.' };
  }
  const b64 = m[1];
  const padLen = b64.endsWith('==') ? 2 : (b64.endsWith('=') ? 1 : 0);
  const decodedBytes = Math.floor((b64.length * 3) / 4) - padLen;
  if (decodedBytes < 8) {
    return { ok: false, status: 400, error: 'Signature image is empty or corrupted.' };
  }
  if (decodedBytes > MAX_SIGNATURE_BYTES) {
    return { ok: false, status: 413, error: 'Signature image exceeds the 150 KB limit. Please clear and sign again.' };
  }
  try {
    const head = atob(b64.slice(0, 16));
    for (let i = 0; i < PNG_MAGIC.length; i++) {
      if (head.charCodeAt(i) !== PNG_MAGIC[i]) {
        return { ok: false, status: 400, error: 'Signature data is not a valid PNG image.' };
      }
    }
  } catch {
    return { ok: false, status: 400, error: 'Signature image could not be decoded.' };
  }
  return { ok: true, dataUrl: s };
}

async function loadConsentRow(d1, tenantId, patientId) {
  if (!patientId) return null;
  const r = await d1.prepare(
    `SELECT treatment_consent, photo_consent, sms_consent, email_consent, notes, email, email_sent_at, updated_at, signature_data, signed_at, signed_name
     FROM patient_consents WHERE tenant_id = ? AND patient_id = ? LIMIT 1`
  ).bind(tenantId, String(patientId)).first();
  if (!r) return null;
  return {
    treatmentConsent: r.treatment_consent === null ? undefined : Boolean(r.treatment_consent),
    photoConsent: r.photo_consent === null ? undefined : Boolean(r.photo_consent),
    smsConsent: r.sms_consent === null ? undefined : Boolean(r.sms_consent),
    emailConsent: r.email_consent === null ? undefined : Boolean(r.email_consent),
    notes: String(r.notes || ''),
    email: String(r.email || ''),
    emailSentAt: String(r.email_sent_at || ''),
    updatedAt: String(r.updated_at || ''),
    signatureData: String(r.signature_data || ''),
    signedAt: String(r.signed_at || ''),
    signedName: String(r.signed_name || '')
  };
}

function applyPatientFieldEdit(patient, fieldName, rawVal, state, doctorMeta = null) {
  const key = String(fieldName || '').toLowerCase();
  const val = sec.clampString(rawVal, 300);
  const locs = (doctorMeta && doctorMeta.locations) || (state && state.doctor && state.doctor.locations) || [];

  if (key === 'title') patient.title = TITLE_MAP[val] || val || patient.title;
  else if (key === 'firstname') patient.firstName = val || patient.firstName;
  else if (key === 'lastname') patient.lastName = val;
  else if (key === 'gender') patient.gender = normalizeGenderCode(val, '1');
  else if (key === 'dob' || key === 'dob1' || key === 'birthdate') patient.dob = val ? store.normalizeDateDDMMYYYY(val) : '';
  else if (key === 'age') patient.age = val === '' ? undefined : sec.safeNumber(val, { min: 0, max: 150, fallback: 0 });
  else if (key === 'maritalstatus') patient.maritalStatus = MARITAL_MAP[val] || val;
  else if (key === 'nochildren' || key === 'children') patient.children = Math.max(0, Math.min(20, parseInt(val || '0', 10) || 0));
  else if (key === 'patientadded' || key === 'addeddate') patient.addedDate = store.normalizeDateDDMMYYYY(val);
  else if (key === 'cellphone' || key === 'calling' || key === 'mobile') {
    const mob = store.normalizePhone(val, doctorMeta && doctorMeta.dialCode);
    if (mob.length === 10) patient.mobile = mob;
  } else if (key === 'email') patient.email = val;
  else if (key === 'ph1' || key === 'phone') patient.phone = val;
  else if (key === 'fx1' || key === 'fax') patient.fax = val;
  else if (key === 'address' || key === 'address1') patient.address1 = val;
  else if (key === 'address2') patient.address2 = val;
  else if (key === 'country') patient.country = val || 'India';
  else if (key === 'state') patient.state = val;
  else if (key === 'city') patient.city = val;
  else if (key === 'region') patient.region = val;
  else if (key === 'zip') patient.zip = val;
  else if (key === 'fname' || key === 'filenumber') { if (val) patient.fileNumber = val; }
  else if (key === 'location' || key === 'locationid') {
    patient.locationId = store.resolveLocationId(val, locs);
    patient.locationName = store.resolveLocationName(patient.locationId, locs);
  } else if (key === 'group' || key === 'patientgroup') {
    const grp = (state.groupsList || []).find((g) => String(g.id) === val);
    const gVal = grp ? grp.name : val;
    patient.group = gVal;
    patient.patientGroup = gVal;
  } else if (key === 'patientnote' || key === 'note') patient.note = val;
  else if (key === 'notes') patient.notes = sec.clampString(rawVal, 500);
  else if (key === 'allergies') patient.allergies = sec.clampString(rawVal, 500);
  else if (key === 'medicalhistory') patient.medicalHistory = sec.clampString(rawVal, 500);
  else if (key === 'bloodgroup') patient.bloodGroup = sec.clampString(rawVal, 40);
  else if (key === 'occupation') patient.occupation = sec.clampString(rawVal, 120);
  else if (key === 'emergencycontact' || key === 'guardian' || key === 'guardiancontact') patient.emergencyContact = sec.clampString(rawVal, 160);
  else if (key === 'referredby') {
    const ref = (state.referralsList || []).find((r) => String(r.id) === val);
    patient.referredBy = ref ? ref.name : val;
  }

  patient.fullName = `${patient.title || ''} ${patient.firstName || ''} ${patient.lastName || ''}`.replace(/\s+/g, ' ').trim();
  if (patient.firstName) patient.avatar = patient.firstName[0].toUpperCase();
}

async function handlePatientRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, hasFileStorage, parsedUrl, pathname, query, method, activeKey, finish }) {
  const actor = getActorMeta(doctorAccount);
  if (pathname === '/api/patients/family/link' && method === 'POST') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const unlink = store.parseBool(body.unlink, false);
    if (unlink) {
      await d1.prepare(`UPDATE patients SET household_id = '' WHERE tenant_id = ? AND id = ?`).bind(tenantId, patient.id).run();
      return finish(sendJson({ ok: true, patientId: patient.id, householdId: '', family: [] }));
    }
    const rawTargetId = db.cleanRawPid(body.linkPatientId || body.familyPatientId || body.targetPatientId || '');
    const explicitHousehold = sec.clampString(body.householdId || body.household_id || '', 80);
    let hhId = explicitHousehold;
    if (rawTargetId) {
      const target = await db.getPatientRowByRawId(d1, tenantId, rawTargetId);
      if (!target) return finish(sendJson({ ok: false, error: 'Target family member not found.' }, 404));
      const pRow = await d1.prepare(`SELECT household_id FROM patients WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, patient.id).first();
      const tRow = await d1.prepare(`SELECT household_id FROM patients WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, target.id).first();
      hhId = String((pRow && pRow.household_id) || (tRow && tRow.household_id) || hhId || `hh_${db.newId()}`);
      await d1.batch([
        d1.prepare(`UPDATE patients SET household_id = ? WHERE tenant_id = ? AND id = ?`).bind(hhId, tenantId, patient.id),
        d1.prepare(`UPDATE patients SET household_id = ? WHERE tenant_id = ? AND id = ?`).bind(hhId, tenantId, target.id)
      ]);
    } else if (hhId) {
      await d1.prepare(`UPDATE patients SET household_id = ? WHERE tenant_id = ? AND id = ?`).bind(hhId, tenantId, patient.id).run();
    } else {
      return finish(sendJson({ ok: false, error: 'Select a patient or household ID to link.' }, 400));
    }
    const famRes = await d1.prepare(
      `SELECT id, full_name, mobile, file_number, age, gender FROM patients WHERE tenant_id = ? AND household_id = ? AND active = 1 ORDER BY rowid ASC`
    ).bind(tenantId, hhId).all();
    const family = (famRes.results || []).map((r) => ({
      id: String(r.id), fullName: String(r.full_name || ''), mobile: String(r.mobile || ''),
      fileNumber: String(r.file_number || ''), age: r.age === null ? undefined : Number(r.age), gender: String(r.gender || '1')
    }));
    return finish(sendJson({ ok: true, patientId: patient.id, householdId: hhId, family }));
  }

  if (pathname === '/api/patients') {
    const q = String(query.q || query.term || '').trim().toLowerCase();
    const activeParam = String(query.active || '').trim().toLowerCase();
    const parsedLimit = parseInt(query.limit, 10);
    const limit = Number.isFinite(parsedLimit) && parsedLimit > 0 ? Math.min(5000, parsedLimit) : 2000;
    const parsedOffset = parseInt(query.offset, 10);
    const offset = Number.isFinite(parsedOffset) && parsedOffset > 0 ? parsedOffset : 0;
    const where = ['tenant_id = ?'];
    const binds = [tenantId];
    if (activeParam === 'true' || activeParam === '1') where.push('active = 1');
    else if (activeParam === 'false' || activeParam === '0') where.push('active = 0');
    // activeParam === 'all' or '' returns both active and deactivated patients
    if (q) {
      const like = `%${q}%`;
      const cleanedQ = db.cleanRawPid(query.q || query.term || '') || q;
      where.push('(lower(full_name) LIKE ? OR mobile LIKE ? OR lower(file_number) LIKE ? OR id LIKE ? OR id = (SELECT patient_id FROM legacy_patient_id_map WHERE tenant_id = ? AND (legacy_id = ? COLLATE NOCASE OR legacy_id = ? COLLATE NOCASE) LIMIT 1))');
      binds.push(like, like, like, like, tenantId, q, cleanedQ);
    }
    const sql = offset > 0
      ? `SELECT * FROM patients WHERE ${where.join(' AND ')} ORDER BY rowid DESC LIMIT ? OFFSET ?`
      : `SELECT * FROM patients WHERE ${where.join(' AND ')} ORDER BY rowid DESC LIMIT ?`;
    const sqlBinds = offset > 0 ? [...binds, limit, offset] : [...binds, limit];
    const rows = await d1.prepare(sql).bind(...sqlBinds).all();
    const patientRows = rows.results || [];
    if (!patientRows.length) {
      return finish(sendJson({ ok: true, count: 0, patients: [] }));
    }

    const patientIds = Array.from(new Set(patientRows.map((r) => String(r.id || '')).filter(Boolean)));
    const condStmts = [];
    const dueStmts = [];
    for (let i = 0; i < patientIds.length; i += 80) {
      const chunk = patientIds.slice(i, i + 80);
      const ph = chunk.map(() => '?').join(', ');
      condStmts.push(
        d1.prepare(
          `SELECT patient_id, condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? AND patient_id IN (${ph}) ORDER BY rowid ASC`
        ).bind(tenantId, ...chunk)
      );
      dueStmts.push(
        d1.prepare(
          `SELECT patient_id, COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id IN (${ph}) AND lower(status) != 'voided' GROUP BY patient_id`
        ).bind(tenantId, ...chunk)
      );
    }

    const allAuxStmts = [...condStmts, ...dueStmts];
    const auxResults = [];
    for (let i = 0; i < allAuxStmts.length; i += 40) {
      const batchRes = await d1.batch(allAuxStmts.slice(i, i + 40));
      auxResults.push(...batchRes);
    }

    const condsByPatient = {};
    for (const res of auxResults.slice(0, condStmts.length)) {
      for (const r of (res && res.results) || []) {
        const pidKey = String(r.patient_id || '');
        if (!pidKey) continue;
        (condsByPatient[pidKey] = condsByPatient[pidKey] || []).push({
          id: r.condition_id || String(r.id),
          name: String(r.name || ''),
          alertLevel: String(r.alert_level || 'Medium'),
          flag: String(r.flag || '')
        });
      }
    }

    const dueByPatient = {};
    for (const res of auxResults.slice(condStmts.length)) {
      for (const r of (res && res.results) || []) {
        const pidKey = String(r.patient_id || '');
        if (!pidKey) continue;
        dueByPatient[pidKey] = store.roundCurrency((dueByPatient[pidKey] || 0) + Number(r.pending || 0));
      }
    }

    const list = patientRows.map((r) => {
      const p = db.rowToPatient(r);
      const conds = condsByPatient[p.id] || [];
      p.medicalConditions = conds;
      p.medicalAlerts = db.buildPatientMedicalAlerts(p, conds);
      p.pending = dueByPatient[p.id] || 0;
      return p;
    });
    return finish(sendJson({ ok: true, count: list.length, patients: list }));
  }

  const patientSummaryMatch = pathname.match(/^\/api\/patients\/([^/]+)\/summary$/);
  if (patientSummaryMatch && method === 'GET') {
    const rawPid = decodeURIComponent(patientSummaryMatch[1] || '');
    const patient = await db.getPatientRowByRawId(d1, tenantId, rawPid);
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const [condRes, billRes, apptRes, consRes, countsRes, procCatRes] = await d1.batch([
      d1.prepare(`SELECT condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid ASC`).bind(tenantId, patient.id),
      d1.prepare(`SELECT COALESCE(SUM(amount), 0) AS total_billed, COALESCE(SUM(paid), 0) AS total_paid, COALESCE(SUM(MAX(0, balance)), 0) AS due_amount, SUM(CASE WHEN balance > 0 THEN 1 ELSE 0 END) AS pending_bills FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tenantId, patient.id),
      d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC LIMIT 5`).bind(tenantId, patient.id),
      d1.prepare(`SELECT * FROM consultations WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC LIMIT 1`).bind(tenantId, patient.id),
      d1.prepare(
        `SELECT 'procedures' AS k, COUNT(*) AS cnt FROM dental_procedures WHERE tenant_id = ? AND patient_id = ?
         UNION ALL SELECT 'prescriptions', COUNT(*) FROM prescriptions WHERE tenant_id = ? AND patient_id = ?
         UNION ALL SELECT 'labOrders', COUNT(*) FROM lab_orders WHERE tenant_id = ? AND patient_id = ?
         UNION ALL SELECT 'files', COUNT(*) FROM patient_files WHERE tenant_id = ? AND patient_id = ?`
      ).bind(tenantId, patient.id, tenantId, patient.id, tenantId, patient.id, tenantId, patient.id),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId)
    ]);
    const conditions = (condRes.results || []).map((r) => ({
      id: r.condition_id || String(r.id),
      name: String(r.name || ''),
      alertLevel: String(r.alert_level || 'Medium'),
      flag: String(r.flag || '')
    }));
    const billAgg = (billRes.results && billRes.results[0]) || {};
    const cntMap = {};
    for (const r of (countsRes.results || [])) cntMap[r.k] = Number(r.cnt || 0);
    const latestConsRow = consRes.results && consRes.results[0];
    return finish(sendJson({
      ok: true,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      patient: {
        id: patient.id,
        fileNumber: patient.fileNumber,
        fullName: patient.fullName,
        mobile: patient.mobile,
        email: patient.email,
        age: patient.age,
        gender: patient.gender,
        locationId: patient.locationId,
        locationName: patient.locationName,
        allergies: patient.allergies || '',
        bloodGroup: patient.bloodGroup || '',
        medicalHistory: patient.medicalHistory || '',
        notes: patient.notes || '',
        active: Boolean(patient.active),
        lastVisitDate: patient.lastVisitDate || ''
      },
      conditions,
      medicalAlerts: db.buildPatientMedicalAlerts(patient, conditions),
      dueAmount: store.roundCurrency(billAgg.due_amount || 0),
      totalBilled: store.roundCurrency(billAgg.total_billed || 0),
      totalPaid: store.roundCurrency(billAgg.total_paid || 0),
      pendingBillsCount: Number(billAgg.pending_bills || 0),
      recentAppointments: (apptRes.results || []).map(db.rowToAppointment),
      latestConsultation: latestConsRow ? db.rowToConsultation(latestConsRow) : null,
      proceduresCount: cntMap.procedures || 0,
      prescriptionsCount: cntMap.prescriptions || 0,
      labOrdersCount: cntMap.labOrders || 0,
      filesCount: cntMap.files || 0,
      proceduresMasterList: (procCatRes.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }))
    }));
  }

  if (pathname === '/home/quickaddpatient') {
    if (method !== 'POST') {
      const firstP = await d1.prepare(`SELECT id FROM patients WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1`).bind(tenantId).first();
      return finish(sendJson(firstP ? String(firstP.id) : ''));
    }
    const body = await parseBody(request);
    const fn = sec.clampString(body.FirstName || body.firstName2 || '', 80);
    const ln = sec.clampString(body.LastName || body.lastName2 || '', 80);
    const gender = normalizeGenderCode(body.Gender ?? body.Gender2, '1');
    const title = sec.clampString(body.Title || defaultTitleForGender(gender), 20);
    const mobile = store.normalizePhone(body.CellPhone || body.cellPhone2 || '', doctorMeta.dialCode);
    if (!fn || mobile.length !== 10) return finish(sendJson({ error: 'Enter first name and a 10-digit mobile number' }, 400));
    const reqFileNumber = sec.clampString(body.FileNumber || body.fileNumber2 || '', 40);
    if (body.CheckDuplicates === true || String(body.CheckDuplicates || '') === '1') {
      const dupStmts = [
        d1.prepare(`SELECT id FROM patients WHERE tenant_id = ? AND mobile = ? AND lower(first_name) = ? LIMIT 1`).bind(tenantId, mobile, fn.toLowerCase())
      ];
      if (reqFileNumber) {
        dupStmts.push(d1.prepare(`SELECT file_number FROM patients WHERE tenant_id = ? AND file_number = ? COLLATE NOCASE LIMIT 1`).bind(tenantId, reqFileNumber));
      }
      const dupRes = await d1.batch(dupStmts);
      if (dupRes[0].results && dupRes[0].results.length) {
        return finish(sendJson({ ok: false, field: 'duplicate', error: 'A patient with this name and mobile number already exists.' }, 409));
      }
      if (reqFileNumber && dupRes[1] && dupRes[1].results && dupRes[1].results.length) {
        return finish(sendJson({ ok: false, field: 'fileNumber', error: 'File number already exists. Leave blank to auto-assign.' }, 409));
      }
    }
    const locRaw = sec.clampString(body.Location || body.LocationID || body.Lname2 || '', 120);
    const locId = store.resolveLocationId(locRaw, doctorMeta.locations);
    const locName = store.resolveLocationName(locId, doctorMeta.locations);
    const rawDob = sec.clampString(body.dob || body.DOB || body.DateOfBirth2 || '', 30);
    const normDob = rawDob ? store.normalizeDateDDMMYYYY(rawDob) : '';
    const rawAge = body.age !== undefined ? body.age : body.Age;
    let ageVal = undefined;
    if (rawAge !== undefined && String(rawAge).trim() !== '') {
      const parsedAge = Number(String(rawAge).trim());
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 150) {
        return finish(sendJson({ ok: false, error: 'Patient age must be a valid number between 0 and 150.' }, 400));
      }
      ageVal = Math.floor(parsedAge);
    }
    const allergies = sec.clampString(body.allergies || body.Allergies || '', 500);
    const medicalHistory = sec.clampString(body.medicalHistory || body.MedicalHistory || '', 500);
    const rawGName = sec.clampString(body.guardianName || body.guardian || '', 100);
    const rawGPhone = sec.clampString(body.guardianPhone || '', 40);
    const combinedGuardian = (rawGName && rawGPhone) ? `${rawGName} (${rawGPhone})` : (rawGName || rawGPhone);
    const emergencyContact = sec.clampString(body.emergencyContact || combinedGuardian || '', 160);
    const created = await db.insertPatient(d1, tenantId, {
      title, firstName: fn, lastName: ln, fullName: `${title} ${fn} ${ln}`.replace(/\s+/g, ' ').trim(),
      gender, mobile, email: sec.clampString(body.Email || '', 120),
      fileNumber: reqFileNumber || undefined,
      locationId: locId, locationName: locName,
      addedDate: store.getClinicTodayDDMMYYYY(env), avatar: fn[0].toUpperCase(), color: 'var(--ui-teal)',
      active: true, dob: normDob, age: ageVal,
      maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
      country: 'India', state: doctorMeta.state || '', city: doctorMeta.city || '', region: '', zip: '',
      group: sec.clampString(body.group || body.Group || body.patientGroup || 'Regular Patients', 80) || 'Regular Patients',
      patientGroup: sec.clampString(body.patientGroup || body.group || body.Group || 'Regular Patients', 80) || 'Regular Patients',
      allergies, medicalHistory, emergencyContact,
      note: '', referredBy: sec.clampString(body.referredBy || body.referred_by || '', 120)
    });
    const autoCheckIn = store.parseBool(body.autoCheckIn || body.walkInCheckIn, false);
    if (autoCheckIn) {
      const todayStr = store.getClinicTodayDDMMYYYY(env);
      const nowTime = store.getClinicTime12h();
      const apptId = await db.nextSeq(d1, tenantId, 'appointment_id', 900100);
      await db.insertAppointment(d1, tenantId, {
        id: apptId, patientId: created.id, title: created.fullName, mobile: created.mobile,
        doctorId: doctorMeta.userId || tenantId, doctorName: doctorMeta.name || 'Doctor',
        locationId: locId, locationName: locName, date: todayStr, time: nowTime,
        duration: 15, status: 'Checked In', treatment: sec.clampString(body.treatment || 'Walk-In Consultation', 120),
        consultationCode: 'dental'
      });
      await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(), appointmentId: apptId, patientId: created.id,
        patientName: created.fullName, mobile: created.mobile,
        doctorId: doctorMeta.userId || tenantId, doctorName: doctorMeta.name || 'Doctor',
        time: nowTime, checkinDate: todayStr, consultationCode: 'dental'
      }, null, todayStr);
    }
    const kpiLoc = db.normalizeBranchFilter(body.DashboardLocationId || query.dashboardLocationId || '');
    const [kpis, seqRow] = await Promise.all([
      db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), kpiLoc || 'all'),
      d1.prepare(`SELECT next_val FROM id_sequences WHERE tenant_id = ? AND name = 'file_number'`).bind(tenantId).first()
    ]);
    const resp = attachKpiHeader(sendJson(created.id), kpis);
    resp.headers.set('X-Next-File-Number', String((seqRow ? Number(seqRow.next_val) : 1000) + 1));
    return finish(resp);
  }

  if (pathname === '/home/checkduplicatephone') {
    const mob = store.normalizePhone(query.cellPhone || query.mobile || '', doctorMeta.dialCode);
    if (mob.length !== 10) return finish(sendJson({ duplicate: false, count: 0, matches: [] }));
    const rows = await d1.prepare(`SELECT id, full_name, file_number, active FROM patients WHERE tenant_id = ? AND mobile = ? ORDER BY rowid DESC LIMIT 5`).bind(tenantId, mob).all();
    const matches = (rows.results || []).map((r) => ({ id: String(r.id), fullName: String(r.full_name || ''), fileNumber: String(r.file_number || ''), active: r.active !== 0 }));
    return finish(sendJson({ duplicate: matches.length > 0, count: matches.length, matches }));
  }

  if (pathname === '/home/checkduplicatepatient') {
    const fn = sec.clampString(query.firstname || '', 80).toLowerCase();
    const mob = store.normalizePhone(query.cellPhone || '', doctorMeta.dialCode);
    if (!fn || !mob) return finish(sendJson(''));
    const dup = await d1.prepare(`SELECT id FROM patients WHERE tenant_id = ? AND mobile = ? AND lower(first_name) = ? LIMIT 1`).bind(tenantId, mob, fn).first();
    return finish(sendJson(dup ? 'True' : ''));
  }

  if (pathname === '/home/patientsearch' || pathname === '/calendar/patientautocomplete' || pathname === '/calendar/patientnameautocomplete') {
    const term = String(query.term || query.prefix || '').trim().toLowerCase();
    const rows = term
      ? await d1.prepare(
          `SELECT id, full_name, mobile, file_number FROM patients
           WHERE tenant_id = ? AND active = 1 AND (lower(full_name) LIKE ? OR mobile LIKE ? OR lower(file_number) LIKE ? OR id LIKE ?)
           ORDER BY rowid DESC`
        ).bind(tenantId, `%${term}%`, `%${term}%`, `%${term}%`, `%${term}%`).all()
      : await d1.prepare(`SELECT id, full_name, mobile, file_number FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tenantId).all();
    const list = (rows.results || []).map((p) => `${p.id} - ${p.full_name} - ${p.mobile} - ${p.file_number}`);
    return finish(sendJson(list));
  }

  // Patient Detail & Scoped Partials
  if (pathname === '/patient/detail' || pathname === '/patient/patientdetail') {
    const requestedPid = getRawPatientId(query) || String(query.id || '').trim();
    const [{ state, pid }, fileUsageBytes] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, requestedPid, {
        meta: true,
        doctorMeta,
        catalogs: ['medicalConditionsMaster', 'consentsList'],
        tables: ['appointments', 'checkins', 'dental_conditions', 'dental_procedures', 'prescriptions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments', 'patient_conditions', 'communications', 'lab_orders', 'patient_files']
      }),
      db.getTenantFileUsageBytes(d1, tenantId)
    ]);
    if (requestedPid && (!pid || !(state.patients || []).some((pt) => pt.id === pid))) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
    }
    state.fileUsageBytes = fileUsageBytes;
    state.fileQuotaBytes = TENANT_FILE_QUOTA_BYTES;
    if (pid) {
      const fullConsent = await loadConsentRow(d1, tenantId, pid);
      if (fullConsent) state.patientConsents = { ...(state.patientConsents || {}), [pid]: fullConsent };
    }
    const views = createViews(state, TOKENS_CSS, env);
    const html = readPage('patient_detail.html')
      .replace(/<div id="divid"[^>]*><\/div>/, `<div id="divid">${views.buildPatientTimelineHtml(pid, 'all')}</div>`)
      .replace('<div id="billingDetail"></div>', `<div id="billingDetail">${views.buildPatientBillingHtml(pid)}</div>`)
      .replace('<div id="PatientDetailsAccordions"></div>', `<div id="PatientDetailsAccordions">${views.buildPatientAccordionsHtml(pid, 'all')}</div>`);
    return finish(sendHtml(views.customizePatientPage(html, pid), 200, activeKey, doctorMeta));
  }
  if (pathname === '/patient/gettimelineview') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      meta: true,
      doctorMeta,
      tables: ['appointments', 'checkins', 'dental_conditions', 'dental_procedures', 'prescriptions', 'notes', 'patient_bills', 'bill_payments', 'communications', 'lab_orders', 'patient_files']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientTimelineHtml(pid, 'all')));
  }
  if (pathname === '/patient/gettimelinesmsview') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['communications'] });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientTimelineHtml(pid, 'sms')));
  }
  if (pathname === '/patient/gettableview') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['appointments', 'checkins', 'dental_procedures', 'prescriptions', 'patient_bills', 'notes', 'lab_orders', 'patient_files']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientTableViewHtml(pid)));
  }
  if (pathname === '/patient/getbillinginformation' || pathname === '/patient/getindoorbillinginformation') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_bills', 'bill_payments'] });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientBillingHtml(pid)));
  }
  if (pathname === '/patient/getpatientinformation') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['medicalConditionsMaster', 'consentsList'],
      tables: ['patient_conditions']
    });
    if (pid) {
      const fullConsent = await loadConsentRow(d1, tenantId, pid);
      if (fullConsent) state.patientConsents = { ...(state.patientConsents || {}), [pid]: fullConsent };
    }
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientAccordionsHtml(pid, 'all')));
  }
  if (pathname === '/patient/getpersonalinformation') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientAccordionsHtml(pid, 'personal')));
  }
  if (pathname === '/patient/getcontactdetail') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientAccordionsHtml(pid, 'contact')));
  }
  if (pathname === '/patient/getotherinformation') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientAccordionsHtml(pid, 'other')));
  }

  if (pathname === '/patient/patientcommunication') {
    const requestedPid = getRawPatientId(query) || String(query.id || '').trim();
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, requestedPid, { doctorMeta, tables: ['communications'] });
    if (requestedPid && (!pid || !(state.patients || []).some((pt) => pt.id === pid))) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
    }
    const views = createViews(state, TOKENS_CSS, env);
    const bodyHtml = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">${views.buildPatientCommunicationHtml(pid)}</div></div>`;
    return finish(sendHtml(views.injectIntoSettingsShell(readPage, bodyHtml, 'Patient Communication', doctorMeta.clinicName), 200, activeKey, doctorMeta));
  }
  if (pathname === '/patient/sendcommunication') {
    const body = await parseBody(request);
    const cleaned = db.cleanRawPid(getRawPatientId({}, body));
    const pRow = cleaned ? await d1.prepare(`SELECT id, full_name, mobile FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleaned, cleaned).first() : null;
    const recName = sec.clampString(body.name || (pRow && pRow.full_name) || 'Patient', 120);
    const recMob = sec.clampString(body.mobile || (pRow && pRow.mobile) || '', 20);
    const channel = sec.clampString(body.type || 'SMS', 40);
    await mut.saveCommunication(d1, tenantId, {
      id: db.newId(),
      patientId: pRow ? String(pRow.id) : '',
      date: store.getClinicDateTimeDisplay(),
      type: channel,
      recipient: recMob ? `${recName} (${recMob})` : recName,
      message: sec.clampString(body.message || 'Clinic reminder', 1000),
      status: messaging.getLocalDeliveryStatus(channel)
    });
    return finish(sendJson({ success: true, comingSoon: true, status: messaging.getLocalDeliveryStatus(channel) }));
  }
  if (pathname === '/patient/savepatientnote') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const note = sec.clampString(body.note || '', 2000);
    if (!note) return finish(sendJson({ ok: false, error: 'Note text is required.' }, 400));
    await mut.saveNote(d1, tenantId, { id: db.newId(), patientId: patient.id, date: store.getClinicTodayDDMMYYYY(env), note, createdAt: new Date().toISOString() });
    return finish(sendJson(true));
  }
  if (pathname === '/patient/delete' && method === 'POST') {
    if (!canDeletePatients(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to permanently delete patient records.' }, 403));
    }
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    await db.deletePatient(d1, tenantId, patient.id, env && env.CLINIC_FILES);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'PATIENT_DELETE',
      entityType: 'patient',
      entityId: patient.id,
      entityLabel: patient.fullName || patient.fileNumber || patient.id,
      diff: {
        fileNumber: patient.fileNumber || '',
        mobile: patient.mobile || ''
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Patient deleted.', deletedId: patient.id, kpis }), kpis));
  }
  if (pathname === '/patient/getmedicalconditionlist') {
    const cleaned = db.cleanRawPid(query.patientID || query.patientid);
    if (!cleaned) return finish(sendJson([]));
    const rows = await d1.prepare(
      `SELECT condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} ORDER BY rowid ASC`
    ).bind(tenantId, tenantId, cleaned, cleaned).all();
    return finish(sendJson((rows.results || []).map((r) => ({
      id: r.condition_id || String(r.id),
      name: String(r.name),
      alertLevel: String(r.alert_level || 'Medium'),
      flag: String(r.flag || '')
    }))));
  }
  if (pathname === '/patient/addpatientmedicalconditionspk') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, body.PatientID || body.patientId || body.patientID || body.pk);
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 404));
    const rawList = sec.clampString(body.medicalConditionList || body.value || '', 500);
    const tokens = rawList.split(',').map((s) => s.trim()).filter(Boolean);
    const masterRes = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'medicalConditionsMaster' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const masterList = (masterRes.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const items = tokens.map((tok) => {
      const master = masterList.find((m) => String(m.id) === tok || String(m.name || '').toLowerCase() === tok.toLowerCase());
      return master
        ? { id: master.id, name: master.name, alertLevel: master.alertLevel, flag: master.flag }
        : { id: db.newId(), name: tok, alertLevel: 'Medium', flag: '' };
    });
    const conditions = await mut.addPatientMedicalConditions(d1, tenantId, patient.id, items, true);
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['medicalConditionsMaster', 'consentsList'],
        tables: ['patient_conditions']
      });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientAccordionsHtml(pid, 'all')));
    }
    const medicalAlerts = db.buildPatientMedicalAlerts(patient, conditions);
    return finish(sendJson({ ok: true, patientId: patient.id, conditions, medicalAlerts }));
  }
  if (
    pathname === '/patient/editpersonalinformationpk' ||
    pathname === '/patient/editcontactdetailpk' ||
    pathname === '/patient/editotherinformationpk'
  ) {
    const body = await parseBody(request);
    const { state, patient } = await db.loadPatientWithTables(
      d1, tenantId,
      body.pk || body.patientId || body.patientID,
      { doctorMeta, catalogs: ['groupsList', 'referralsList'], tables: ['patient_conditions'] }
    );
    if (!patient) return finish(sendJson({ error: 'Patient not found' }, 404));
    if (body.name !== undefined && body.value !== undefined) {
      applyPatientFieldEdit(patient, body.name, body.value, state, doctorMeta);
      if (/^(dob|dob1|birthdate)$/i.test(String(body.name || ''))) {
        patient.age = undefined;
      }
    } else {
      for (const [k, v] of Object.entries(body)) {
        if (!['pk', 'patientid', 'patientId', 'patientID', 'expectedVersion', 'guardianName', 'guardianPhone'].includes(k)) {
          applyPatientFieldEdit(patient, k, v, state, doctorMeta);
        }
      }
      if (body.emergencyContact === undefined && body.guardian === undefined && (body.guardianName !== undefined || body.guardianPhone !== undefined)) {
        const gName = sec.clampString(body.guardianName || '', 100);
        const gPhone = sec.clampString(body.guardianPhone || '', 40);
        patient.emergencyContact = sec.clampString((gName && gPhone) ? `${gName} (${gPhone})` : (gName || gPhone), 160);
      }
      if ((body.dob !== undefined || body.dob1 !== undefined || body.birthdate !== undefined) && (body.age === undefined || String(body.age).trim() === '')) {
        patient.age = undefined;
      }
    }
    const upd = await db.updatePatient(d1, tenantId, patient, body.expectedVersion);
    if (upd && upd.conflict) {
      return finish(sendJson({
        ok: false,
        conflict: true,
        error: 'This patient record was updated in another tab or window. Reload to see the latest details before saving.'
      }, 409));
    }
    const pConds = (state.patientConditions && (state.patientConditions[patient.id] || state.patientConditions[String(patient.id)])) || [];
    patient.medicalConditions = pConds;
    patient.medicalAlerts = db.buildPatientMedicalAlerts(patient, pConds);
    return finish(sendJson({ ok: true, patient }));
  }
  if (pathname === '/patient/deactivate' || pathname === '/patient/deactivatepatient' || pathname === '/patient/activate') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, body.patientId || body.patientID || body.patientid);
    if (!patient) return finish(sendJson({ error: 'Patient not found' }, 404));
    const active = pathname === '/patient/activate';
    await db.setPatientActive(d1, tenantId, patient.id, active);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: active ? 'PATIENT_ACTIVATE' : 'PATIENT_DEACTIVATE',
      entityType: 'patient',
      entityId: patient.id,
      entityLabel: patient.fullName || patient.fileNumber || patient.id,
      diff: {
        fileNumber: patient.fileNumber || '',
        active
      }
    });
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, patientId: patient.id, active, kpis }), kpis));
  }
  if (pathname === '/patient/getclinicalexamination') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const vitalsCheck = validateVitalsInput({ bp: body.bp, pulse: body.pulse, temp: body.temp }, { requireAtLeastOne: false });
      if (!vitalsCheck.ok) return finish(sendJson({ ok: false, error: vitalsCheck.error }, 400));
      const exam = {
        id: db.newId(),
        patientId: patient.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        chiefComplaint: sec.clampString(body.chiefComplaint || body.complaint || '', 500),
        oralExam: sec.clampString(body.oralExam || body.findings || '', 1000),
        diagnosis: sec.clampString(body.diagnosis || '', 500),
        treatmentPlan: sec.clampString(body.treatmentPlan || body.plan || '', 1000),
        notes: sec.clampString(body.notes || '', 1000),
        bp: vitalsCheck.values.bp,
        pulse: vitalsCheck.values.pulse,
        temp: vitalsCheck.values.temp
      };
      const items = await mut.saveClinicalExam(d1, tenantId, exam, true);
      return finish(sendJson({ ok: true, message: 'Clinical examination saved.', exam, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['clinical_exams'] });
    const items = patient ? (state.clinicalExams || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildClinicalExamPanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/getpatientnotes') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const noteText = sec.clampString(body.note || body.text || '', 2000);
      if (!noteText) return finish(sendJson({ ok: false, error: 'Note text is required' }, 400));
      const noteRec = {
        id: db.newId(),
        patientId: patient.id,
        arch: sec.clampString(body.arch || 'General', 40),
        title: sec.clampString(body.title || '', 120),
        note: noteText,
        date: store.getClinicTodayDDMMYYYY(env),
        createdAt: new Date().toISOString()
      };
      const items = await mut.saveNote(d1, tenantId, noteRec, true);
      return finish(sendJson({ ok: true, message: 'Note saved.', note: noteRec, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['notes'] });
    const items = patient ? (state.notes || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientNotesPanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/addpatientvitals1') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const vCheck = validateVitalsInput(body, { requireAtLeastOne: true });
      if (!vCheck.ok) return finish(sendJson({ ok: false, error: vCheck.error }, 400));
      const entry = {
        id: db.newId(),
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        bp: vCheck.values.bp,
        pulse: vCheck.values.pulse,
        temp: vCheck.values.temp,
        spo2: vCheck.values.spo2,
        weight: vCheck.values.weight,
        height: vCheck.values.height,
        rbs: sec.clampString(body.rbs || body.bloodSugar || '', 30),
        recordedAt: new Date().toISOString()
      };
      const items = await mut.saveVital(d1, tenantId, patient.id, entry, true);
      return finish(sendJson({ ok: true, message: 'Vitals saved.', vitals: entry, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_vitals'] });
    const items = patient ? (state.patientVitals[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildVitalsPanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/addpatientfile' || pathname === '/patient/addpatientreport') {
    const kind = pathname.includes('report') ? 'report' : 'file';
    if (method === 'POST') {
      if (!hasPermission(actor, 'files_upload')) {
        return finish(sendJson({ ok: false, error: 'You do not have permission to upload patient files.' }, 403));
      }
      const ct = String(request.headers.get('content-type') || '').toLowerCase();
      if (ct.includes('multipart/form-data')) {
        const cl = parseInt(request.headers.get('content-length') || '0', 10);
        if (Number.isFinite(cl) && cl > MAX_MULTIPART_BYTES) {
          return finish(sendJson({ ok: false, error: 'Upload exceeds 21 MB multipart request limit.' }, 413));
        }
        let fd;
        try {
          fd = await request.formData();
        } catch {
          return finish(sendJson({ ok: false, error: 'Invalid multipart form-data upload.' }, 400));
        }
        const rawPid = fd.get('patientId') || fd.get('patientID') || fd.get('patientid') || fd.get('PatientID') || fd.get('pk') || getRawPatientId(query, {});
        const patient = await db.getPatientRowByRawId(d1, tenantId, rawPid);
        if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 404));
        const fileEntry = fd.get('file');
        const hasBinaryFile = Boolean(fileEntry && typeof fileEntry !== 'string' && typeof fileEntry.arrayBuffer === 'function' && (fileEntry.size > 0 || fileEntry.name));
        if (hasBinaryFile) {
          const uploadRes = await handleMultipartPatientFileUpload({ request, env, d1, tenantId, patient, defaultKind: kind, fd });
          if (uploadRes.status !== 200) return finish(sendJson(uploadRes.body, uploadRes.status));
          const filteredItems = uploadRes.body.items.filter((f) => f.kind === kind || kind === 'file');
          return finish(sendJson({ ...uploadRes.body, items: filteredItems }));
        }
        const entry = {
          id: db.newId(),
          kind,
          date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
          title: sec.clampString(fd.get('title') || fd.get('fileName') || 'Clinical Record', 160),
          fileName: sec.sanitizeFilename(fd.get('fileName') || ''),
          notes: sec.clampString(fd.get('notes') || '', 500),
          mimeType: sec.clampString(fd.get('mimeType') || 'application/octet-stream', 80),
          category: sec.clampString(fd.get('category') || '', 60),
          tooth: sec.clampString(fd.get('tooth') || '', 60),
          uploadedAt: new Date().toISOString()
        };
        const allFiles = await mut.savePatientFile(d1, tenantId, patient.id, entry, true);
        const savedFile = allFiles.find((f) => f.id === entry.id) || entry;
        const items = allFiles.filter((f) => f.kind === kind || kind === 'file');
        return finish(sendJson({ ok: true, message: 'File metadata saved.', file: savedFile, items }));
      }

      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const entry = {
        id: db.newId(),
        kind,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        title: sec.clampString(body.title || body.fileName || 'Clinical Record', 160),
        fileName: sec.sanitizeFilename(body.fileName || ''),
        notes: sec.clampString(body.notes || '', 500),
        mimeType: sec.clampString(body.mimeType || 'application/octet-stream', 80),
        category: sec.clampString(body.category || '', 60),
        tooth: sec.clampString(body.tooth || '', 60),
        uploadedAt: new Date().toISOString()
      };
      const allFiles = await mut.savePatientFile(d1, tenantId, patient.id, entry, true);
      const savedFile = allFiles.find((f) => f.id === entry.id) || entry;
      const items = allFiles.filter((f) => f.kind === kind || kind === 'file');
      return finish(sendJson({ ok: true, r2Enabled: hasFileStorage, message: 'File metadata saved.', file: savedFile, items }));
    }
    const [{ state, patient }, fileUsageBytes] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, getRawPatientId(query, {}), { doctorMeta, tables: ['patient_files'] }),
      db.getTenantFileUsageBytes(d1, tenantId)
    ]);
    state.fileUsageBytes = fileUsageBytes;
    state.fileQuotaBytes = TENANT_FILE_QUOTA_BYTES;
    const items = patient ? (state.patientFiles[patient.id] || []).filter((f) => (kind === 'report' ? f.kind === 'report' : f.kind !== 'report')) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items, usedBytes: fileUsageBytes, quotaBytes: TENANT_FILE_QUOTA_BYTES }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildFileReportPanelHtml(patient ? patient.id : '', kind)));
  }
  if (pathname === '/patient/getannotations') {
    const fileId = sec.clampString(query.fileId || query.id || '', 100);
    if (!fileId) return finish(sendJson({ ok: false, error: 'File ID is required.' }, 400));
    const row = await d1.prepare(
      `SELECT id, annotations_json FROM patient_files WHERE tenant_id = ? AND id = ? LIMIT 1`
    ).bind(tenantId, fileId).first();
    if (!row) return finish(sendJson({ ok: false, error: 'File not found.' }, 404));
    let parsed = [];
    try {
      const raw = JSON.parse(String(row.annotations_json || '[]'));
      const check = sanitizeAnnotations(raw);
      parsed = check.ok ? check.annotations : [];
    } catch {
      parsed = [];
    }
    return finish(sendJson({ ok: true, fileId: String(row.id), annotations: parsed }));
  }
  if (pathname === '/patient/saveannotations') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    if (!hasPermission(actor, 'files_upload')) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to annotate patient files.' }, 403));
    }
    const body = await parseBody(request);
    const fileId = sec.clampString(body.fileId || body.id || '', 100);
    if (!fileId) return finish(sendJson({ ok: false, error: 'File ID is required.' }, 400));
    const row = await d1.prepare(
      `SELECT id, patient_id FROM patient_files WHERE tenant_id = ? AND id = ? LIMIT 1`
    ).bind(tenantId, fileId).first();
    if (!row) return finish(sendJson({ ok: false, error: 'File not found.' }, 404));
    const check = sanitizeAnnotations(body.annotations);
    if (!check.ok) return finish(sendJson({ ok: false, error: check.error }, 400));
    await d1.batch([
      d1.prepare(`UPDATE patient_files SET annotations_json = ? WHERE tenant_id = ? AND id = ?`).bind(check.json, tenantId, String(row.id)),
      db.touchSavedAtStmt(d1, tenantId)
    ]);
    return finish(sendJson({
      ok: true,
      message: 'Annotations saved.',
      fileId: String(row.id),
      patientId: String(row.patient_id || ''),
      annotations: check.annotations
    }));
  }
  if (pathname === '/patient/deletepatientfile' && method === 'POST') {
    if (!canDeleteFiles(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete patient files.' }, 403));
    }
    const body = await parseBody(request);
    const fileId = sec.clampString(body.fileId || body.id || '', 100);
    const delRes = await mut.deletePatientFile(d1, tenantId, fileId, env && env.CLINIC_FILES);
    if (!delRes.ok) return finish(sendJson({ ok: false, error: delRes.error }, delRes.status || 404));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'DELETE',
      entityType: 'patient_file',
      entityId: delRes.id,
      entityLabel: `Patient #${delRes.patientId || ''}`,
      diff: { patientId: delRes.patientId || '' }
    });
    const usedBytes = await db.getTenantFileUsageBytes(d1, tenantId);
    return finish(sendJson({ ok: true, deletedId: delRes.id, patientId: delRes.patientId, usedBytes, quotaBytes: TENANT_FILE_QUOTA_BYTES }));
  }
  if (pathname === '/patient/addpatienttoqueue') {
    const body = method === 'POST' ? await parseBody(request) : {};
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query, body), { doctorMeta, tables: ['checkins'] });
    if (!patient) {
      return finish(method === 'POST'
        ? sendJson({ ok: false, error: 'Patient not found' }, 400)
        : sendPartialHtml(createViews(state, TOKENS_CSS, env).buildNoPatientSelectedHtml('waiting queue')));
    }
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const alreadyToday = state.checkins.some((c) => String(c.checkinDate || '') === todayStr);
    let checkins;
    if (!alreadyToday) {
      checkins = await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(),
        patientId: patient.id,
        patientName: patient.fullName,
        mobile: patient.mobile,
        doctorId: doctorMeta.userId,
        doctorName: doctorMeta.name,
        time: store.getClinicTime12h(),
        checkinDate: todayStr,
        consultationCode: 'dental'
      }, 'list', todayStr);
    } else {
      const rows = await d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? AND checkin_date = ? ORDER BY rowid ASC`).bind(tenantId, todayStr).all();
      checkins = (rows.results || []).map(db.rowToCheckin);
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, todayStr);
    return finish(attachKpiHeader(isJsonRequest(request, query) || method === 'POST'
      ? sendJson({ ok: true, message: 'Patient added to waiting queue.', patientId: patient.id, count: checkins.length, checkins, kpis })
      : sendPlain('True'), kpis));
  }
  if (pathname === '/patient/sendmessage') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const channel = sec.clampString(body.type || 'SMS', 40);
      const status = messaging.getLocalDeliveryStatus(channel);
      const entry = {
        id: db.newId(),
        patientId: patient.id,
        date: store.getClinicDateTimeDisplay(),
        type: channel,
        recipient: patient.mobile ? `${patient.fullName} (${patient.mobile})` : patient.fullName,
        message: sec.clampString(body.message || 'Clinic message', 1000),
        status
      };
      await mut.saveCommunication(d1, tenantId, entry);
      return finish(sendJson({ ok: true, comingSoon: true, message: `Saved locally (${status}).`, entry }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['communications'] });
    const items = patient ? (state.communicationsList || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildSendMessagePanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/emailconsent') {
    const body = await parseBody(request);
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId({}, body), { doctorMeta, tables: ['patient_consents'] });
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const cur = state.patientConsents[patient.id] || {};
    const next = { ...cur, emailConsent: true, emailSentAt: new Date().toISOString(), email: patient.email || '' };
    await mut.upsertConsentAndLog(d1, tenantId, patient.id, next, {
      id: db.newId(),
      patientId: patient.id,
      date: store.getClinicDateTimeDisplay(),
      type: 'Email Consent',
      recipient: patient.email ? `${patient.fullName} (${patient.email})` : patient.fullName,
      message: 'Digital consent summary logged.',
      status: 'Saved Locally'
    });
    return finish(isJsonRequest(request, query) ? sendJson({ ok: true, patientId: patient.id, consent: next }) : sendPlain('true'));
  }
  if (pathname === '/patient/saveconsent') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    const cur = (await loadConsentRow(d1, tenantId, patient.id)) || {};
    const rawSig = body.signatureData !== undefined ? body.signatureData : body.signature_data;
    const clearSig = store.parseBool(body.clearSignature, false);
    const hasNewSigInput = rawSig !== undefined && String(rawSig || '').trim() !== '';

    let nextSigData = cur.signatureData || '';
    let nextSignedAt = cur.signedAt || '';
    let nextSignedName = cur.signedName || '';

    if (hasNewSigInput) {
      const sigCheck = validatePngSignatureDataUrl(rawSig);
      if (!sigCheck.ok) {
        return finish(sendJson({ ok: false, field: 'signature', error: sigCheck.error }, sigCheck.status || 400));
      }
      const signerName = sec.clampString(body.signedName || body.signed_name || '', 120);
      if (!signerName) {
        return finish(sendJson({ ok: false, field: 'signedName', error: 'Signer name is required before saving the signature.' }, 400));
      }
      if (!store.parseBool(body.agreed, false)) {
        return finish(sendJson({ ok: false, field: 'agreed', error: 'Please confirm that you have read and agree to the consent terms.' }, 400));
      }
      nextSigData = sigCheck.dataUrl;
      nextSignedAt = new Date().toISOString();
      nextSignedName = signerName;
    } else if (clearSig) {
      nextSigData = '';
      nextSignedAt = '';
      nextSignedName = '';
    }

    const next = {
      treatmentConsent: body.treatmentConsent !== undefined ? store.parseBool(body.treatmentConsent, true) : cur.treatmentConsent,
      photoConsent: body.photoConsent !== undefined ? store.parseBool(body.photoConsent, true) : cur.photoConsent,
      smsConsent: body.smsConsent !== undefined ? store.parseBool(body.smsConsent, true) : cur.smsConsent,
      emailConsent: body.emailConsent !== undefined ? store.parseBool(body.emailConsent, true) : cur.emailConsent,
      notes: body.notes !== undefined ? sec.clampString(body.notes, 500) : (cur.notes || ''),
      email: cur.email || patient.email || '',
      emailSentAt: cur.emailSentAt || '',
      updatedAt: new Date().toISOString(),
      signatureData: nextSigData,
      signedAt: nextSignedAt,
      signedName: nextSignedName
    };

    await d1.batch([
      d1.prepare(
        `INSERT INTO patient_consents (
           tenant_id, patient_id, treatment_consent, photo_consent, sms_consent, email_consent,
           notes, email, email_sent_at, updated_at, signature_data, signed_at, signed_name
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, patient_id) DO UPDATE SET
           treatment_consent = excluded.treatment_consent,
           photo_consent = excluded.photo_consent,
           sms_consent = excluded.sms_consent,
           email_consent = excluded.email_consent,
           notes = excluded.notes,
           email = excluded.email,
           email_sent_at = excluded.email_sent_at,
           updated_at = excluded.updated_at,
           signature_data = excluded.signature_data,
           signed_at = excluded.signed_at,
           signed_name = excluded.signed_name`
      ).bind(
        tenantId,
        String(patient.id),
        next.treatmentConsent === undefined ? null : (next.treatmentConsent ? 1 : 0),
        next.photoConsent === undefined ? null : (next.photoConsent ? 1 : 0),
        next.smsConsent === undefined ? null : (next.smsConsent ? 1 : 0),
        next.emailConsent === undefined ? null : (next.emailConsent ? 1 : 0),
        next.notes,
        next.email,
        next.emailSentAt,
        next.updatedAt,
        next.signatureData,
        next.signedAt,
        next.signedName
      ),
      db.touchSavedAtStmt(d1, tenantId)
    ]);

    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'CONSENT_SIGNED',
      entityType: 'patient_consent',
      entityId: patient.id,
      entityLabel: patient.fullName || patient.fileNumber || patient.id,
      diff: {
        signedName: next.signedName || '',
        signedAt: next.signedAt || '',
        hasSignature: Boolean(next.signatureData),
        clearedSignature: Boolean(!hasNewSigInput && clearSig),
        treatmentConsent: next.treatmentConsent,
        photoConsent: next.photoConsent,
        smsConsent: next.smsConsent,
        emailConsent: next.emailConsent
      }
    });

    const msg = hasNewSigInput
      ? 'Consent and signature saved.'
      : (clearSig ? 'Saved signature removed.' : 'Consents updated.');
    return finish(sendJson({ ok: true, message: msg, patientId: patient.id, consent: next }));
  }
  if (pathname === '/patient/editconsentlist') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId({}, body), { doctorMeta, tables: ['patient_consents'] });
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const cur = state.patientConsents[patient.id] || {};
      const next = {
        ...cur,
        treatmentConsent: body.treatmentConsent !== undefined ? store.parseBool(body.treatmentConsent, true) : cur.treatmentConsent,
        photoConsent: body.photoConsent !== undefined ? store.parseBool(body.photoConsent, true) : cur.photoConsent,
        smsConsent: body.smsConsent !== undefined ? store.parseBool(body.smsConsent, true) : cur.smsConsent,
        emailConsent: body.emailConsent !== undefined ? store.parseBool(body.emailConsent, true) : cur.emailConsent,
        notes: body.notes !== undefined ? sec.clampString(body.notes, 500) : (cur.notes || ''),
        updatedAt: new Date().toISOString()
      };
      await mut.upsertConsent(d1, tenantId, patient.id, next);
      return finish(sendJson({ ok: true, message: 'Consents updated.', patientId: patient.id, consent: next }));
    }
    const { patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    const consent = patient ? ((await loadConsentRow(d1, tenantId, patient.id)) || {}) : {};
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', consent }));
    return finish(sendPartialHtml(buildSignedConsentPanelHtml(patient, consent)));
  }
  if (pathname === '/patient/editotherinformation') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId({}, body), { doctorMeta });
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      for (const k of ['allergies', 'medicalHistory', 'bloodGroup', 'patientGroup', 'occupation', 'emergencyContact', 'notes']) {
        if (body[k] !== undefined) patient[k] = sec.clampString(body[k], 500);
      }
      await db.updatePatient(d1, tenantId, patient);
      return finish(sendJson({ ok: true, message: 'Patient clinical profile saved.', patient }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', patient }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildOtherInfoPanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/updatepatientactive') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const active = store.parseBool(body.active, true);
    await db.setPatientActive(d1, tenantId, patient.id, active);
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, patientId: patient.id, active, kpis }), kpis));
  }
  if (pathname === '/home/getappointmentdetail') {
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['appointments'] });
    const items = patient ? state.appointments : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', appointments: items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Time', 'Treatment', 'Status'],
      items.map((a) => [esc(store.formatDisplayDate(a.date)), esc(a.time), esc(a.treatment || 'Consultation'), apptStatusChip(a.status)]),
      'No appointments scheduled',
      'Schedule a follow-up visit from the Calendar or Quick Book dialog.'
    )));
  }
  if (pathname === '/home/quickconsultationpatientdetails') {
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta });
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patient }));
    if (!patient) return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildNoPatientSelectedHtml('quick consultation')));
    return finish(sendPartialHtml(`<div class="card p-3 ui-border ui-bg-surface">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <strong class="ui-text-ink">${esc(patient.fullName)}</strong>
        <span class="ui-chip ui-chip-mint">#${esc(patient.fileNumber)}</span>
      </div>
      <div class="small ui-text-muted">${esc(patient.mobile)} · ${esc(patient.locationName)}</div>
      <div class="small mt-1 ui-text-secondary">Allergies: ${esc(patient.allergies || 'None reported')}</div>
    </div>`));
  }
  if (pathname === '/patient/getheaingcentreclinicalexamination' || pathname === '/patient/gethomeopathyclinicalexamination') {
    return finish(sendPartialHtml(`<div class="ui-empty-state"><p class="ui-empty-state-title">Dental clinic workspace</p><p class="ui-empty-state-desc">Use Clinical Examination or Dental Consultation to record findings.</p></div>`));
  }

  return null;
}

module.exports = {
  applyPatientFieldEdit,
  handlePatientRoutes
};
