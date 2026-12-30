const store = require('../../lib/store');
const { SETTINGS_SCHEMAS } = require('../../lib/views');

const CATALOG_BY_STATE_KEY = Object.fromEntries(
  Object.values(SETTINGS_SCHEMAS).map((s) => [s.stateKey, s.stateKey])
);
const ALL_CATALOGS = Object.keys(CATALOG_BY_STATE_KEY);

const PATIENT_TABLES = [
  'patients', 'legacy_patient_id_map', 'appointments', 'checkins', 'blocked_slots', 'waitlist',
  'dental_conditions', 'dental_procedures', 'prescriptions', 'notes',
  'clinical_exams', 'clinical_note_addendums', 'perio_charts', 'consultations',
  'lab_order_files', 'lab_orders', 'communications',
  'payment_requests', 'wallet_transactions', 'support_tickets', 'expenses',
  'inventory', 'patient_bills', 'bill_payments', 'patient_wallet_tx', 'payment_schedules',
  'patient_conditions', 'patient_file_blobs', 'patient_files',
  'patient_consents', 'patient_estimates', 'patient_vitals'
];

const PATIENT_SCOPED_TABLES = [
  'appointments', 'checkins', 'waitlist', 'dental_conditions', 'dental_procedures',
  'prescriptions', 'notes', 'clinical_exams', 'clinical_note_addendums', 'perio_charts', 'consultations',
  'lab_order_files', 'lab_orders',
  'communications', 'payment_requests', 'patient_bills', 'bill_payments', 'patient_wallet_tx', 'payment_schedules',
  'patient_conditions', 'patient_file_blobs', 'patient_files', 'patient_consents',
  'patient_estimates', 'patient_vitals'
];

const ALL_TENANT_TABLES = [
  ...PATIENT_TABLES,
  'settings_items', 'videos', 'clinic_meta', 'id_sequences', 'ui_events', 'clinic_logos',
  'clinic_signatures', 'doctor_rx_kits', 'procedure_inventory_links',
  'sterilization_logs', 'biomedical_waste_logs', 'cash_drawer_closings', 'staff_accounts', 'audit_logs'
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

const MAX_ATOMIC_BATCH_STMTS = 5000;

async function runAtomicBatch(db, stmts, maxStmts = MAX_ATOMIC_BATCH_STMTS) {
  if (!Array.isArray(stmts) || !stmts.length) return [];
  if (stmts.length > maxStmts) {
    throw Object.assign(
      new Error(`Backup exceeds safe atomic batch limit (${maxStmts} statements). Existing clinic data was not modified.`),
      { status: 413, code: 'BATCH_TOO_LARGE' }
    );
  }
  return db.batch(stmts);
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
    if (r.r2_key && !String(r.r2_key).startsWith('d1:')) keys.push(String(r.r2_key));
    if (r.thumb_r2_key && !String(r.thumb_r2_key).startsWith('d1-thumb:')) keys.push(String(r.thumb_r2_key));
  }
  return keys;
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

function normalizeBranchFilter(locationId) {
  const raw = String(locationId || '').trim();
  if (!raw || raw === '0' || raw.toLowerCase() === 'all' || raw.toLowerCase() === 'n/a') return '';
  return raw;
}

function parseSettingsRows(rows) {
  return (rows || []).map((r) => safeJsonParse(r.data_json, { id: r.id }));
}

function selectCatalogStmt(d1, tenantId, catalog) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tid, catalog);
}

module.exports = {
  CATALOG_BY_STATE_KEY,
  ALL_CATALOGS,
  PATIENT_TABLES,
  PATIENT_SCOPED_TABLES,
  ALL_TENANT_TABLES,
  requireTenantId,
  newId,
  safeJsonParse,
  MAX_ATOMIC_BATCH_STMTS,
  runAtomicBatch,
  runBatched,
  RESOLVED_PID_SQL,
  cleanRawPid,
  nextSeqStmt,
  nextSeq,
  touchSavedAtStmt,
  deleteR2KeysSafe,
  collectTenantR2Keys,
  groupByPatient,
  applyMetaAndSettings,
  createBlankStateSkeleton,
  buildSettingsCatalogStmt,
  normalizeBranchFilter,
  parseSettingsRows,
  selectCatalogStmt
};
