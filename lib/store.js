const fs = require('fs');
const path = require('path');
const seed = require('./seed');

const CLINIC_STORE_PATH = process.env.CLINIC_STORE_PATH || path.join(__dirname, '..', 'local_clinic_store.json');
const clone = (v) => JSON.parse(JSON.stringify(v));
const getSeedState = () => (typeof seed.createSeedData === 'function' ? seed.createSeedData() : clone(seed));
let lastSavedAt = null;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const ARRAY_KEYS = [
  'patients', 'appointments', 'checkins', 'blockedSlots',
  'dentalConditions', 'dentalProcedures', 'prescriptions', 'notes',
  'clinicalExams', 'consultations', 'labOrders', 'communicationsList',
  'paymentRequests', 'walletTransactions', 'supportTickets',
  'expensesList', 'inventoryList', 'videos'
];

const MAP_KEYS = [
  'patientBills', 'patientConditions', 'patientLabs',
  'patientFiles', 'patientConsents', 'patientEstimates', 'patientVitals'
];

const PATIENT_COLLECTION_ARRAY_KEYS = [
  'patients', 'appointments', 'checkins', 'blockedSlots',
  'dentalConditions', 'dentalProcedures', 'prescriptions', 'notes',
  'clinicalExams', 'consultations', 'labOrders', 'communicationsList',
  'paymentRequests', 'walletTransactions', 'supportTickets',
  'expensesList', 'inventoryList'
];

const formatDDMMYYYY = (d) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

function normalizeDateDDMMYYYY(raw) {
  const s = String(raw || '').trim();
  if (!s) return getClinicTodayDDMMYYYY();
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  return m ? `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}` : s;
}

function getClinicTodayDDMMYYYY() {
  if (process.env.CLINIC_DEMO_DATE) {
    return normalizeDateDDMMYYYY(process.env.CLINIC_DEMO_DATE);
  }
  return formatDDMMYYYY(new Date());
}

function getClinicAnchorDateDDMMYYYY() {
  return getClinicTodayDDMMYYYY();
}

const resolveLocationName = (loc) => {
  const s = String(loc || '').trim();
  return s === '1396' || s.toLowerCase().includes('ooty') ? 'Band Lane, Ooty' : 'Vaiyapuri Nagar, Kurumbpalayam';
};

function migrateState(s) {
  if (!s || typeof s !== 'object') return s;
  const defaults = getSeedState();
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(s[key])) s[key] = clone(defaults[key] || []);
  }
  for (const key of MAP_KEYS) {
    if (!s[key] || typeof s[key] !== 'object' || Array.isArray(s[key])) s[key] = {};
  }
  if (!s.legacyPatientIdMap || typeof s.legacyPatientIdMap !== 'object' || Array.isArray(s.legacyPatientIdMap)) {
    s.legacyPatientIdMap = {};
  }
  if (typeof s.walletBalance !== 'number' || !Number.isFinite(s.walletBalance)) s.walletBalance = 0;

  for (const p of s.patients) {
    if (p.active === undefined) p.active = true;
    if (p.fullName) p.fullName = String(p.fullName).replace(/\s+/g, ' ').trim();
    if (p.locationId) p.locationName = resolveLocationName(p.locationId);
    else if (p.locationName) p.locationName = resolveLocationName(p.locationName);
    if (!p.avatar && p.firstName) p.avatar = String(p.firstName)[0].toUpperCase();
  }
  return s;
}

function mergeState(target, incoming) {
  if (!incoming || typeof incoming !== 'object') return migrateState(target);
  for (const k of Object.keys(target)) {
    if (incoming[k] !== undefined) target[k] = incoming[k];
  }
  return migrateState(target);
}

function loadPersistedState() {
  const base = getSeedState();
  try {
    if (fs.existsSync(CLINIC_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CLINIC_STORE_PATH, 'utf8'));
      lastSavedAt = parsed?.savedAt || null;
      mergeState(base, parsed?.state || parsed);
    }
  } catch (err) {
    console.warn('Local store load failed, using seed:', err.message);
  }
  return migrateState(base);
}

const state = loadPersistedState();

function saveState() {
  lastSavedAt = new Date().toISOString();
  try {
    fs.mkdirSync(path.dirname(CLINIC_STORE_PATH), { recursive: true });
    const tmp = `${CLINIC_STORE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ version: 1, savedAt: lastSavedAt, state }, null, 2), 'utf8');
    fs.renameSync(tmp, CLINIC_STORE_PATH);
  } catch (err) {
    // Graceful fallback on read-only serverless filesystems (e.g., Vercel)
    console.warn('Local store save skipped:', err.message);
  }
}

function replaceStateFromObject(incoming) {
  Object.assign(state, mergeState(getSeedState(), incoming));
  saveState();
}

function clearPatientsState() {
  for (const key of PATIENT_COLLECTION_ARRAY_KEYS) {
    state[key] = [];
  }
  for (const key of MAP_KEYS) {
    state[key] = {};
  }
  state.legacyPatientIdMap = {};
  state.walletBalance = 0;
  if (Array.isArray(state.groupsList)) {
    for (const grp of state.groupsList) {
      if (grp && typeof grp === 'object') grp.count = 0;
    }
  }
  saveState();
}

const resetState = () => replaceStateFromObject(null);
const getLastSavedAt = () => lastSavedAt;
const getStoreFilename = () => path.basename(CLINIC_STORE_PATH);

const getStateCounts = () => ({
  patients: state.patients.length,
  appointments: state.appointments.length,
  checkins: state.checkins.length,
  dentalConditions: state.dentalConditions.length,
  dentalProcedures: state.dentalProcedures.length,
  prescriptions: state.prescriptions.length,
  notes: state.notes.length,
  clinicalExams: (state.clinicalExams || []).length,
  consultations: (state.consultations || []).length,
  labOrders: state.labOrders.length,
  communications: state.communicationsList.length,
  paymentRequests: (state.paymentRequests || []).length,
  videos: (state.videos || []).length,
  blockedSlots: (state.blockedSlots || []).length,
  patientBillsCount: Object.values(state.patientBills || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
  patientVitalsCount: Object.values(state.patientVitals || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
  patientFilesCount: Object.values(state.patientFiles || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
  patientEstimatesCount: Object.values(state.patientEstimates || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
});

function resolvePatientId(rawPid, fallback = '') {
  const cleaned = String(rawPid ?? '').replace(/\.$/, '').trim();
  if (!cleaned || cleaned === '0') return fallback;
  return (state.legacyPatientIdMap && state.legacyPatientIdMap[cleaned]) || cleaned;
}

function findPatient(rawPid) {
  const pid = resolvePatientId(rawPid, '');
  if (!pid) return null;
  return state.patients.find((p) => String(p.id) === pid) || null;
}

function getNextPatientId() {
  const maxId = state.patients.reduce((max, p) => {
    const n = parseInt(String(p.id || '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 2224000);
  return String(maxId + 1);
}

function getNextFileNumber() {
  const maxFile = state.patients.reduce((max, p) => {
    const n = parseInt(String(p.fileNumber || '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 1000);
  return String(maxFile + 1);
}

function parseBool(raw, defaultVal = false) {
  if (typeof raw === 'boolean') return raw;
  const s = String(raw ?? '').trim().toLowerCase();
  if (s === 'true' || s === '1' || s === 'yes') return true;
  if (s === 'false' || s === '0' || s === 'no') return false;
  return defaultVal;
}

function normalizePhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

const getPatientPendingAmount = (pid) => {
  const resolved = resolvePatientId(pid, '');
  if (!resolved) return 0;
  return (state.patientBills[resolved] || []).reduce((sum, b) => sum + Math.max(0, Number(b.balance || 0)), 0);
};

function formatDisplayDate(d) {
  if (!d || typeof d !== 'string') return d || '';
  const m = d.trim().match(/^(\d{2})[\/-](\d{2})[\/-](\d{4})(.*)$/);
  const mm = m ? parseInt(m[2], 10) : 0;
  return m && mm >= 1 && mm <= 12 ? `${m[1]} ${MONTHS[mm - 1]} ${m[3]}${m[4] || ''}` : d;
}

const formatINR = (val) => {
  const n = Number(val);
  return Number.isFinite(n) ? `₹${n.toLocaleString('en-IN')}` : `₹${val || '0'}`;
};

function parseDDMMYYYY(str) {
  const p = String(str || '').split(/[\/\-]/);
  if (p.length === 3) {
    if (p[0].length === 4) {
      return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
    }
    return new Date(parseInt(p[2], 10), parseInt(p[1], 10) - 1, parseInt(p[0], 10));
  }
  return new Date();
}

function formatLocalISO(d) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  const ss = String(d.getSeconds()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}T${hh}:${mi}:${ss}`;
}

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

module.exports = {
  state, saveState, resetState, clearPatientsState, replaceStateFromObject,
  getStateCounts, getLastSavedAt, getStoreFilename,
  resolvePatientId, findPatient, getNextPatientId, getNextFileNumber, parseBool,
  normalizePhone, normalizeDateDDMMYYYY, getClinicTodayDDMMYYYY, getClinicAnchorDateDDMMYYYY,
  resolveLocationName, getPatientPendingAmount,
  formatDisplayDate, formatINR, formatDDMMYYYY, parseDDMMYYYY, formatLocalISO, escapeHtml
};
