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
  rowToVital
} = require('./mappers');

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
    ).bind(tid),
    db.prepare(`SELECT * FROM doctor_rx_kits WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid)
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
