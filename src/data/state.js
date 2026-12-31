const {
  RESOLVED_PID_SQL,
  requireTenantId,
  safeJsonParse,
  cleanRawPid,
  groupByPatient,
  applyMetaAndSettings,
  createBlankStateSkeleton,
  buildSettingsCatalogStmt
} = require('./core');
const {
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
  attachAllottedFilesToLabOrders,
  rowToConsent,
  rowToEstimate,
  rowToVital,
  rowToClinicalNoteAddendum,
  rowToPerioChart,
  rowToProcedureInventoryLink,
  rowToSterilizationLog,
  rowToBiomedicalWasteLog,
  rowToPatientWalletTx,
  rowToPaymentSchedule,
  rowToCashDrawerClosing,
  rowToStaffAccount
} = require('./mappers');

function blobToBase64(raw) {
  if (!raw) return '';
  if (typeof raw === 'string') return raw;
  let bytes;
  if (raw instanceof Uint8Array) bytes = raw;
  else if (raw instanceof ArrayBuffer) bytes = new Uint8Array(raw);
  else if (Array.isArray(raw)) bytes = new Uint8Array(raw);
  else return '';
  let bin = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

async function loadFullState(db, tenantId, doctorMeta = null, opts = {}) {
  const tid = requireTenantId(tenantId);
  const includeFiles = Boolean(opts && opts.includeFiles);
  const stmts = [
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
    ).bind(tid),
    db.prepare(`SELECT * FROM doctor_rx_kits WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid)
  ];
  if (includeFiles) {
    stmts.push(
      db.prepare(`SELECT file_id, patient_id, mime_type, data_b64, thumb_mime_type, thumb_b64, size_bytes, updated_at FROM patient_file_blobs WHERE tenant_id = ?`).bind(tid),
      db.prepare(`SELECT mime_type, data, etag, updated_at FROM clinic_logos WHERE tenant_id = ? LIMIT 1`).bind(tid),
      db.prepare(`SELECT doctor_key, mime_type, data, etag, updated_at FROM clinic_signatures WHERE tenant_id = ?`).bind(tid),
      db.prepare(`SELECT id, actor_id, actor_name, action, entity_type, entity_id, entity_label, diff_json, created_at FROM audit_logs WHERE tenant_id = ? ORDER BY created_at DESC LIMIT 2000`).bind(tid),
      db.prepare(`SELECT * FROM waitlist WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM clinical_note_addendums WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
      db.prepare(`SELECT * FROM perio_charts WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM procedure_inventory_links WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid),
      db.prepare(`SELECT * FROM sterilization_logs WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM biomedical_waste_logs WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM patient_wallet_tx WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM payment_schedules WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT * FROM cash_drawer_closings WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
      db.prepare(`SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json, created_at FROM staff_accounts WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tid)
    );
  }
  const res = await db.batch(stmts);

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
  base.doctorRxKits = (res[28] && res[28].results ? res[28].results : []).map((r) => ({
    id: String(r.id),
    doctorId: String(r.doctor_id || ''),
    doctorName: String(r.doctor_name || ''),
    name: String(r.name || ''),
    items: safeJsonParse(r.items_json, []),
    indications: String(r.indications || ''),
    createdAt: String(r.created_at || ''),
    updatedAt: String(r.updated_at || '')
  }));

  if (includeFiles) {
    base.fileBlobs = ((res[29] && res[29].results) || []).map((b) => ({
      fileId: String(b.file_id || ''),
      patientId: String(b.patient_id || ''),
      mimeType: String(b.mime_type || ''),
      dataBase64: String(b.data_b64 || ''),
      thumbMimeType: String(b.thumb_mime_type || ''),
      thumbBase64: String(b.thumb_b64 || ''),
      sizeBytes: Number(b.size_bytes || 0),
      updatedAt: String(b.updated_at || '')
    }));
    base.clinicLogos = ((res[30] && res[30].results) || []).map((l) => ({
      mimeType: String(l.mime_type || 'image/png'),
      dataBase64: blobToBase64(l.data),
      etag: String(l.etag || ''),
      updatedAt: String(l.updated_at || '')
    }));
    base.clinicSignatures = ((res[31] && res[31].results) || []).map((s) => ({
      doctorKey: String(s.doctor_key || 'default'),
      mimeType: String(s.mime_type || 'image/png'),
      dataBase64: blobToBase64(s.data),
      etag: String(s.etag || ''),
      updatedAt: String(s.updated_at || '')
    }));
    base.auditLogs = ((res[32] && res[32].results) || []).map((a) => ({
      id: String(a.id || ''),
      actorId: String(a.actor_id || ''),
      actorName: String(a.actor_name || ''),
      action: String(a.action || ''),
      entityType: String(a.entity_type || ''),
      entityId: String(a.entity_id || ''),
      entityLabel: String(a.entity_label || ''),
      diff: safeJsonParse(a.diff_json, {}),
      createdAt: String(a.created_at || '')
    }));
    base.waitlist = ((res[33] && res[33].results) || []).map((w) => ({
      id: String(w.id || ''),
      patientId: String(w.patient_id || ''),
      patientName: String(w.patient_name || ''),
      mobile: String(w.mobile || ''),
      doctorId: String(w.doctor_id || ''),
      doctorName: String(w.doctor_name || ''),
      preferredDays: String(w.preferred_days || ''),
      preferredWindow: String(w.preferred_window || 'Any'),
      reason: String(w.reason || ''),
      notes: String(w.notes || ''),
      status: String(w.status || 'Waiting'),
      createdAt: String(w.created_at || '')
    }));
    base.clinicalNoteAddendums = ((res[34] && res[34].results) || []).map(rowToClinicalNoteAddendum);
    base.perioCharts = ((res[35] && res[35].results) || []).map(rowToPerioChart);
    base.procedureInventoryLinks = ((res[36] && res[36].results) || []).map(rowToProcedureInventoryLink);
    base.sterilizationLogs = ((res[37] && res[37].results) || []).map(rowToSterilizationLog);
    base.biomedicalWasteLogs = ((res[38] && res[38].results) || []).map(rowToBiomedicalWasteLog);
    base.patientWalletTx = ((res[39] && res[39].results) || []).map(rowToPatientWalletTx);
    base.paymentSchedules = ((res[40] && res[40].results) || []).map(rowToPaymentSchedule);
    base.cashDrawerClosings = ((res[41] && res[41].results) || []).map(rowToCashDrawerClosing);
    // Export safe staff metadata only (never password_hash or password_salt)
    base.staffAccounts = ((res[42] && res[42].results) || []).map(rowToStaffAccount);
  }

  return { state: base, lastSavedAt };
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

module.exports = {
  loadFullState,
  loadPatientWithTables
};
