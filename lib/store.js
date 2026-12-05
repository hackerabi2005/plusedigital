const fs = require('fs');
const path = require('path');
const DEFAULT_STATE = require('./seed');

const CLINIC_STORE_PATH = process.env.CLINIC_STORE_PATH || path.join(__dirname, '..', 'local_clinic_store.json');
const clone = (v) => JSON.parse(JSON.stringify(v));
let lastSavedAt = null;

function mergeState(target, incoming) {
  if (!incoming || typeof incoming !== 'object') return target;
  for (const k of Object.keys(target)) {
    if (incoming[k] !== undefined) target[k] = incoming[k];
  }
  return target;
}

function loadPersistedState() {
  const base = clone(DEFAULT_STATE);
  try {
    if (fs.existsSync(CLINIC_STORE_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(CLINIC_STORE_PATH, 'utf8'));
      lastSavedAt = parsed?.savedAt || null;
      mergeState(base, parsed?.state || parsed);
    }
  } catch (err) {
    console.warn('Local store load failed, using seed:', err.message);
  }
  return base;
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
    console.warn('Local store save skipped:', err.message);
  }
}

function replaceStateFromObject(incoming) {
  Object.assign(state, mergeState(clone(DEFAULT_STATE), incoming));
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
  labOrders: state.labOrders.length,
  communications: state.communicationsList.length,
  patientBillsCount: Object.values(state.patientBills || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
});

function normalizePhone(raw) {
  const d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) return d.slice(2);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

function normalizeDateDDMMYYYY(raw) {
  const s = String(raw || '').trim();
  if (!s) return '24/10/2026';
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  return m ? `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}` : s;
}

const resolveLocationName = (loc) => {
  const s = String(loc || '').trim();
  return s === '1396' || s.toLowerCase().includes('ooty') ? 'Band lane, ooty' : 'Vaiyapuri Nagar, Kurumbpalayam';
};

const getPatientPendingAmount = (pid) =>
  (state.patientBills[String(pid)] || []).reduce((sum, b) => sum + Math.max(0, Number(b.balance || 0)), 0);

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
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

const formatDDMMYYYY = (d) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

function parseDDMMYYYY(str) {
  const p = String(str || '').split('/');
  return p.length === 3 ? new Date(parseInt(p[2], 10), parseInt(p[1], 10) - 1, parseInt(p[0], 10)) : new Date(2026, 9, 24);
}

const escapeHtml = (s) => String(s ?? '')
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

module.exports = {
  state, saveState, resetState, replaceStateFromObject, getStateCounts, getLastSavedAt, getStoreFilename,
  normalizePhone, normalizeDateDDMMYYYY, resolveLocationName, getPatientPendingAmount,
  formatDisplayDate, formatINR, formatDDMMYYYY, parseDDMMYYYY, escapeHtml
};
