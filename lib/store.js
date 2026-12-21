const seed = require('./seed');

const clone = (v) => JSON.parse(JSON.stringify(v));
const getSeedState = (doctorProfile = null) =>
  (typeof seed.createSeedData === 'function' ? seed.createSeedData(doctorProfile) : clone(seed));

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_NAME_MAP = MONTHS.reduce((acc, m, idx) => {
  acc[m.toLowerCase()] = idx + 1;
  return acc;
}, {});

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

const CLINIC_TIMEZONE = 'Asia/Kolkata';

const IST_DATE_PARTS_FMT = new Intl.DateTimeFormat('en-GB', {
  timeZone: CLINIC_TIMEZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hour12: true
});

function getClinicDateParts(now = new Date()) {
  const dt = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  const parts = IST_DATE_PARTS_FMT.formatToParts(dt);
  const map = {};
  for (const p of parts) {
    if (p.type !== 'literal') map[p.type] = p.value;
  }
  const dd = String(map.day || '01').padStart(2, '0');
  const mm = String(map.month || '01').padStart(2, '0');
  const yyyy = String(map.year || dt.getUTCFullYear());
  const hh = String(map.hour || '09').padStart(2, '0');
  const min = String(map.minute || '00').padStart(2, '0');
  const dayPeriod = String(map.dayPeriod || 'AM').toUpperCase();
  return {
    dd,
    mm,
    yyyy,
    dateDDMMYYYY: `${dd}/${mm}/${yyyy}`,
    time12h: `${hh}:${min} ${dayPeriod}`
  };
}

const formatDDMMYYYY = (d) =>
  `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;

function normalizeDateDDMMYYYY(raw, env = null) {
  const s = String(raw || '').trim();
  if (!s) return getClinicTodayDDMMYYYY(env);
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) {
    const dt = new Date(s);
    if (!Number.isNaN(dt.getTime())) return getClinicDateParts(dt).dateDDMMYYYY;
  }
  let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})(?:\s+.*)?$/);
  if (m) return `${m[1].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[3]}`;
  m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})(?:\s+.*)?$/);
  if (m) return `${m[3].padStart(2, '0')}/${m[2].padStart(2, '0')}/${m[1]}`;
  m = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})(?:[\s,]+.*)?$/);
  if (m) {
    const monIdx = MONTH_NAME_MAP[m[2].slice(0, 3).toLowerCase()];
    if (monIdx) return `${m[1].padStart(2, '0')}/${String(monIdx).padStart(2, '0')}/${m[3]}`;
  }
  return s;
}

function isValidCalendarDateDDMMYYYY(raw, { minYear = 2000, maxYear = 2035 } = {}) {
  const m = String(raw || '').trim().match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
  if (!m) return false;
  const d = parseInt(m[1], 10);
  const mo = parseInt(m[2], 10);
  const y = parseInt(m[3], 10);
  if (y < minYear || y > maxYear || mo < 1 || mo > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

function getClinicTodayDDMMYYYY(env = null, now = new Date()) {
  const demoDate = env && env.CLINIC_DEMO_DATE;
  if (demoDate) {
    return normalizeDateDDMMYYYY(demoDate, env);
  }
  return getClinicDateParts(now).dateDDMMYYYY;
}

function getClinicTime12h(now = new Date()) {
  return getClinicDateParts(now).time12h;
}

function getClinicNowMinutes(now = new Date()) {
  const d = now instanceof Date && !Number.isNaN(now.getTime()) ? now : new Date();
  try {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: CLINIC_TIMEZONE,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(d);
    const map = {};
    for (const p of parts) map[p.type] = p.value;
    const h = Number(map.hour || 0);
    const m = Number(map.minute || 0);
    return (h === 24 ? 0 : h) * 60 + m;
  } catch {
    const ist = new Date(d.getTime() + 330 * 60000);
    return ist.getUTCHours() * 60 + ist.getUTCMinutes();
  }
}

function getClinicDateTimeDisplay(now = new Date()) {
  const parts = getClinicDateParts(now);
  return `${formatDisplayDate(parts.dateDDMMYYYY)}, ${parts.time12h}`;
}

function getClinicAnchorDateDDMMYYYY(env = null, now = new Date()) {
  return getClinicTodayDDMMYYYY(env, now);
}

const resolveLocationName = (loc, locations = null) => {
  const s = String(loc || '').trim();
  if (Array.isArray(locations) && locations.length) {
    const byId = locations.find((l) => String(l.id) === s);
    if (byId && byId.name) return String(byId.name);
    const byName = locations.find((l) => String(l.name || '').toLowerCase() === s.toLowerCase());
    if (byName && byName.name) return String(byName.name);
    if (!s) return String(locations[0].name || 'Main Clinic');
  }
  if (!s || s === 'loc-1') return 'Main Clinic';
  return s;
};

const resolveLocationId = (loc, locations = null) => {
  const s = String(loc || '').trim();
  if (Array.isArray(locations) && locations.length) {
    const byId = locations.find((l) => String(l.id) === s);
    if (byId) return String(byId.id);
    const byName = locations.find((l) => String(l.name || '').toLowerCase() === s.toLowerCase());
    if (byName) return String(byName.id);
    return String(locations[0].id || 'loc-1');
  }
  return s || 'loc-1';
};

const INR_FORMATTER = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const INR_DEC_FORMATTER = new Intl.NumberFormat('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const HTML_ESCAPE_TEST = /[&<>"']/;
const HTML_ESCAPE_MAP = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
const HTML_ESCAPE_REPLACE = /[&<>"']/g;

function roundCurrency(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  const r = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

function createMinimalState(doctorMeta = null) {
  const doc = doctorMeta || {
    userId: '',
    loginId: '',
    name: 'Doctor',
    clinicName: 'Dentagram Dental Clinic',
    qualification: '',
    registrationNo: '',
    specialization: 'General Dentistry',
    email: '',
    phone: '',
    address: '',
    city: '',
    state: '',
    locations: [{ id: 'loc-1', name: 'Main Clinic', city: '', phone: '' }]
  };
  return {
    doctor: {
      ...doc,
      locations: Array.isArray(doc.locations) && doc.locations.length
        ? doc.locations.map((l) => ({ ...l }))
        : [{ id: 'loc-1', name: 'Main Clinic', city: '', phone: '' }]
    },
    patients: [],
    legacyPatientIdMap: {},
    checkins: [],
    appointments: [],
    blockedSlots: [],
    dentalConditions: [],
    dentalProcedures: [],
    prescriptions: [],
    notes: [],
    clinicalExams: [],
    consultations: [],
    labOrders: [],
    communicationsList: [],
    paymentRequests: [],
    patientBills: {},
    patientConditions: {},
    patientLabs: {},
    patientFiles: {},
    patientConsents: {},
    patientEstimates: {},
    patientVitals: {},
    walletBalance: 0,
    walletTransactions: [],
    supportTickets: [],
    expensesList: [],
    inventoryList: [],
    videos: []
  };
}

function migrateState(s, doctorProfile = null) {
  if (!s || typeof s !== 'object') return s;
  let defaults = null;
  for (const key of ARRAY_KEYS) {
    if (!Array.isArray(s[key])) {
      if (!defaults) defaults = getSeedState(doctorProfile);
      s[key] = clone(defaults[key] || []);
    }
  }
  for (const key of MAP_KEYS) {
    if (!s[key] || typeof s[key] !== 'object' || Array.isArray(s[key])) s[key] = {};
  }
  if (!s.legacyPatientIdMap || typeof s.legacyPatientIdMap !== 'object' || Array.isArray(s.legacyPatientIdMap)) {
    s.legacyPatientIdMap = {};
  }
  if (typeof s.walletBalance !== 'number' || !Number.isFinite(s.walletBalance)) s.walletBalance = 0;

  const locs = (s.doctor && Array.isArray(s.doctor.locations) && s.doctor.locations.length)
    ? s.doctor.locations
    : [{ id: 'loc-1', name: 'Main Clinic' }];

  for (const p of s.patients) {
    if (p.active === undefined) p.active = true;
    if (p.fullName) p.fullName = String(p.fullName).replace(/\s+/g, ' ').trim();
    if (p.locationId) p.locationName = p.locationName || resolveLocationName(p.locationId, locs);
    else if (p.locationName) p.locationName = resolveLocationName(p.locationName, locs);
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

function createEmptyState(doctorProfile = null) {
  return migrateState(getSeedState(doctorProfile), doctorProfile);
}

function getStateCounts(state) {
  const s = state || {};
  const pats = s.patients || [];
  return {
    patients: pats.filter((p) => p && p.active !== false).length,
    totalPatients: pats.length,
    appointments: (s.appointments || []).length,
    checkins: (s.checkins || []).length,
    dentalConditions: (s.dentalConditions || []).length,
    dentalProcedures: (s.dentalProcedures || []).length,
    prescriptions: (s.prescriptions || []).length,
    notes: (s.notes || []).length,
    clinicalExams: (s.clinicalExams || []).length,
    consultations: (s.consultations || []).length,
    labOrders: (s.labOrders || []).length,
    communications: (s.communicationsList || []).length,
    paymentRequests: (s.paymentRequests || []).length,
    videos: (s.videos || []).length,
    blockedSlots: (s.blockedSlots || []).length,
    patientBillsCount: Object.values(s.patientBills || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
    patientVitalsCount: Object.values(s.patientVitals || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
    patientFilesCount: Object.values(s.patientFiles || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0),
    patientEstimatesCount: Object.values(s.patientEstimates || {}).reduce((n, l) => n + (Array.isArray(l) ? l.length : 0), 0)
  };
}

function resolvePatientId(state, rawPid, fallback = '') {
  const cleaned = String(rawPid ?? '').replace(/\.$/, '').trim();
  if (!cleaned || cleaned === '0') return fallback;
  const map = (state && state.legacyPatientIdMap) || {};
  return map[cleaned] || cleaned;
}

function findPatient(state, rawPid) {
  const pid = resolvePatientId(state, rawPid, '');
  if (!pid) return null;
  return ((state && state.patients) || []).find((p) => String(p.id) === pid) || null;
}

function getNextPatientId(state) {
  const maxId = ((state && state.patients) || []).reduce((max, p) => {
    const n = parseInt(String(p.id || '').replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > max ? n : max;
  }, 2224000);
  return String(maxId + 1);
}

function getNextFileNumber(state) {
  const maxFile = ((state && state.patients) || []).reduce((max, p) => {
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

function normalizePhone(raw, dialCode = '91') {
  const d = String(raw || '').replace(/\D/g, '');
  const dc = String(dialCode || '91').replace(/\D/g, '') || '91';
  if (dc && d.length === dc.length + 10 && d.startsWith(dc)) return d.slice(dc.length);
  if (d.length === 11 && d.startsWith('0')) return d.slice(1);
  return d;
}

const getPatientPendingAmount = (state, pid) => {
  const resolved = resolvePatientId(state, pid, '');
  if (!resolved) return 0;
  const total = (((state && state.patientBills) || {})[resolved] || []).reduce((sum, b) => {
    if (String(b.status || '').toLowerCase() === 'voided') return sum;
    const amt = roundCurrency(b.amount || 0);
    const paid = roundCurrency(b.paid || 0);
    const due = b.balance !== undefined ? roundCurrency(b.balance) : roundCurrency(amt - paid);
    return sum + Math.max(0, due);
  }, 0);
  return roundCurrency(total);
};

function formatDisplayDate(d) {
  if (!d || typeof d !== 'string') return d || '';
  const trimmed = d.trim();
  const m = trimmed.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})(.*)$/);
  if (m) {
    const mm = parseInt(m[2], 10);
    if (mm >= 1 && mm <= 12) return `${String(m[1]).padStart(2, '0')} ${MONTHS[mm - 1]} ${m[3]}${m[4] || ''}`;
  }
  const iso = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})(.*)$/);
  if (iso) {
    const mm = parseInt(iso[2], 10);
    if (mm >= 1 && mm <= 12) return `${iso[3]} ${MONTHS[mm - 1]} ${iso[1]}${iso[4] || ''}`;
  }
  return d;
}

function parseTimeMinutes(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    if (m12[3] === 'PM' && h < 12) h += 12;
    if (m12[3] === 'AM' && h === 12) h = 0;
    return h * 60 + min;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
  return 9 * 60;
}

function compareAppointmentsChronological(a, b) {
  const da = parseDDMMYYYY(a && a.date);
  const db = parseDDMMYYYY(b && b.date);
  const ta = Number.isFinite(da.getTime()) ? da.getTime() : 0;
  const tb = Number.isFinite(db.getTime()) ? db.getTime() : 0;
  if (ta !== tb) return ta - tb;
  return parseTimeMinutes(a && a.time) - parseTimeMinutes(b && b.time);
}

const SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', decimals: 2, ratePerUsd: 1 },
  { code: 'EUR', symbol: '€', name: 'Euro', locale: 'en-US', decimals: 2, ratePerUsd: 0.92 },
  { code: 'GBP', symbol: '£', name: 'British Pound', locale: 'en-GB', decimals: 2, ratePerUsd: 0.79 },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee', locale: 'en-IN', decimals: 2, ratePerUsd: 84.0 },
  { code: 'AED', symbol: 'د.إ', name: 'UAE Dirham', locale: 'en-US', decimals: 2, ratePerUsd: 3.6725 },
  { code: 'SAR', symbol: '﷼', name: 'Saudi Riyal', locale: 'en-US', decimals: 2, ratePerUsd: 3.75 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU', decimals: 2, ratePerUsd: 1.53 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA', decimals: 2, ratePerUsd: 1.39 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG', decimals: 2, ratePerUsd: 1.34 },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen', locale: 'ja-JP', decimals: 0, ratePerUsd: 153.0 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', locale: 'en-US', decimals: 2, ratePerUsd: 0.88 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', locale: 'en-NZ', decimals: 2, ratePerUsd: 1.68 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', locale: 'en-MY', decimals: 2, ratePerUsd: 4.42 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', locale: 'en-ZA', decimals: 2, ratePerUsd: 18.1 }
];
const DEFAULT_CURRENCY_CODE = 'INR';
const CURRENCY_MAP = SUPPORTED_CURRENCIES.reduce((acc, c) => { acc[c.code] = c; return acc; }, {});
const MONEY_FMT_CACHE = new Map();

function isSupportedCurrency(code) {
  return Boolean(CURRENCY_MAP[String(code || '').trim().toUpperCase()]);
}

function normalizeCurrencyCode(code, fallback = DEFAULT_CURRENCY_CODE) {
  const up = String(code || '').trim().toUpperCase();
  if (CURRENCY_MAP[up]) return up;
  const fb = String(fallback || DEFAULT_CURRENCY_CODE).trim().toUpperCase();
  return CURRENCY_MAP[fb] ? fb : DEFAULT_CURRENCY_CODE;
}

function getCurrencyMeta(code) {
  return CURRENCY_MAP[normalizeCurrencyCode(code)] || CURRENCY_MAP[DEFAULT_CURRENCY_CODE];
}

function getMoneyFormatter(locale, decimals) {
  const key = `${locale}|${decimals}`;
  let fmt = MONEY_FMT_CACHE.get(key);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, {
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals
    });
    MONEY_FMT_CACHE.set(key, fmt);
  }
  return fmt;
}

function roundForCurrency(val, currencyCode = DEFAULT_CURRENCY_CODE) {
  const meta = getCurrencyMeta(currencyCode);
  const n = Number(val);
  if (!Number.isFinite(n)) return 0;
  if (meta.decimals === 0) return Math.round(n);
  return roundCurrency(n);
}

function formatMoney(val, currencyCode = DEFAULT_CURRENCY_CODE) {
  const meta = getCurrencyMeta(currencyCode);
  const sym = meta.code === 'CHF' || meta.code === 'AED' || meta.code === 'SAR' || meta.code === 'MYR'
    ? `${meta.symbol} `
    : meta.symbol;
  const n = Number(val);
  if (!Number.isFinite(n)) return `${sym}0`;
  const rounded = roundForCurrency(n, meta.code);
  const sign = rounded < 0 ? '-' : '';
  const abs = Math.abs(rounded);
  const isWhole = meta.decimals === 0 || Math.abs(abs - Math.trunc(abs)) < 1e-9;
  const fmt = getMoneyFormatter(meta.locale, isWhole ? 0 : meta.decimals);
  return `${sign}${sym}${fmt.format(abs)}`;
}

function convertCurrency(amount, fromCode, toCode, customRates = null) {
  const fromMeta = getCurrencyMeta(fromCode);
  const toMeta = getCurrencyMeta(toCode);
  const amt = Number(amount);
  const safeAmt = Number.isFinite(amt) ? amt : 0;
  const custom = customRates && typeof customRates === 'object' ? customRates : {};
  const fromRate = (Number(custom[fromMeta.code]) > 0) ? Number(custom[fromMeta.code]) : fromMeta.ratePerUsd;
  const toRate = (Number(custom[toMeta.code]) > 0) ? Number(custom[toMeta.code]) : toMeta.ratePerUsd;
  const rate = fromMeta.code === toMeta.code ? 1 : (toRate / fromRate);
  const rawConverted = fromMeta.code === toMeta.code ? safeAmt : (safeAmt * rate);
  const converted = roundForCurrency(rawConverted, toMeta.code);
  return {
    amount: safeAmt,
    from: fromMeta.code,
    to: toMeta.code,
    rate: Number(rate.toFixed(6)),
    converted,
    formatted: formatMoney(converted, toMeta.code)
  };
}

const formatINR = (val) => formatMoney(val, 'INR');

function parseDDMMYYYY(str) {
  const raw = String(str || '').trim();
  const monMatch = raw.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})$/);
  if (monMatch) {
    const monIdx = MONTH_NAME_MAP[monMatch[2].slice(0, 3).toLowerCase()];
    if (monIdx) {
      return new Date(parseInt(monMatch[3], 10), monIdx - 1, parseInt(monMatch[1], 10));
    }
  }
  const p = raw.split(/[\/\-]/);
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

const escapeHtml = (s) => {
  const str = String(s ?? '');
  return HTML_ESCAPE_TEST.test(str) ? str.replace(HTML_ESCAPE_REPLACE, (ch) => HTML_ESCAPE_MAP[ch]) : str;
};

module.exports = {
  ARRAY_KEYS,
  MAP_KEYS,
  PATIENT_COLLECTION_ARRAY_KEYS,
  getSeedState,
  createEmptyState,
  createMinimalState,
  migrateState,
  mergeState,
  getStateCounts,
  resolvePatientId,
  findPatient,
  getNextPatientId,
  getNextFileNumber,
  parseBool,
  normalizePhone,
  normalizeDateDDMMYYYY,
  isValidCalendarDateDDMMYYYY,
  CLINIC_TIMEZONE,
  getClinicDateParts,
  getClinicTodayDDMMYYYY,
  getClinicTime12h,
  getClinicNowMinutes,
  getClinicDateTimeDisplay,
  getClinicAnchorDateDDMMYYYY,
  roundCurrency,
  resolveLocationName,
  resolveLocationId,
  getPatientPendingAmount,
  formatDisplayDate,
  SUPPORTED_CURRENCIES,
  DEFAULT_CURRENCY_CODE,
  isSupportedCurrency,
  normalizeCurrencyCode,
  getCurrencyMeta,
  roundForCurrency,
  formatMoney,
  convertCurrency,
  formatINR,
  formatDDMMYYYY,
  parseDDMMYYYY,
  parseTimeMinutes,
  compareAppointmentsChronological,
  formatLocalISO,
  escapeHtml
};
