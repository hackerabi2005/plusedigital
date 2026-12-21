const store = require('../store');
const {
  normalizeDateDDMMYYYY,
  getClinicAnchorDateDDMMYYYY: getStoreClinicAnchorDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  formatDDMMYYYY,
  escapeHtml: esc
} = store;

const tokenCacheByCss = new Map();
function getTokenColor(varName, fallbackRgb = 'rgb(11, 100, 102)', tokensCss = '') {
  const src = String(tokensCss || '');
  let map = tokenCacheByCss.get(src);
  if (!map) {
    map = {};
    if (src) {
      for (const m of src.matchAll(/(--ui-[a-z0-9-]+)\s*:\s*([^;]+);/gi)) {
        map[m[1].toLowerCase()] = m[2].trim();
      }
    }
    tokenCacheByCss.set(src, map);
  }
  return map[String(varName || '').toLowerCase()] || fallbackRgb;
}

const STATUS_CLASS = {
  confirmed: 'ui-status ui-status-confirmed',
  scheduled: 'ui-status ui-status-confirmed',
  waiting: 'ui-status ui-status-waiting',
  'in chair': 'ui-status ui-status-inchair',
  'checked in': 'ui-status ui-status-inchair',
  'checked-in': 'ui-status ui-status-inchair',
  completed: 'ui-status ui-status-done',
  cancelled: 'ui-status ui-status-cancelled',
  'no-show': 'ui-status ui-status-cancelled',
  voided: 'ui-status ui-status-cancelled',
  pending: 'ui-status ui-status-waiting',
  partial: 'ui-status ui-status-waiting',
  paid: 'ui-status ui-status-done',
  received: 'ui-status ui-status-done',
  delivered: 'ui-status ui-status-done',
  ordered: 'ui-status ui-status-inchair',
  new: 'ui-status ui-status-inchair'
};

const apptStatusChip = (status) => {
  const label = String(status || 'Confirmed');
  return `<span class="${STATUS_CLASS[label.toLowerCase()] || STATUS_CLASS.confirmed}">${esc(label)}</span>`;
};

const ALERT_BADGE = {
  critical: 'ui-alert-badge ui-alert-badge--critical',
  high: 'ui-alert-badge ui-alert-badge--high',
  medium: 'ui-alert-badge ui-alert-badge--medium'
};

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTH_NAMES = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function computePatientAgeYears(p) {
  if (!p) return null;
  const rawDob = String(p.dob || '').trim();
  if (rawDob) {
    let yr = 0;
    let mon = 0;
    let day = 0;
    const iso = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    const dmy = rawDob.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (iso) {
      yr = Number(iso[1]);
      mon = Number(iso[2]);
      day = Number(iso[3]);
    } else if (dmy) {
      day = Number(dmy[1]);
      mon = Number(dmy[2]);
      yr = Number(dmy[3]);
    }
    if (yr >= 1900 && mon >= 1 && mon <= 12 && day >= 1 && day <= 31) {
      const birth = new Date(yr, mon - 1, day);
      if (!Number.isNaN(birth.getTime()) && birth.getFullYear() === yr && birth.getMonth() === mon - 1 && birth.getDate() === day) {
        const now = new Date();
        if (birth.getTime() <= now.getTime()) {
          let years = now.getFullYear() - birth.getFullYear();
          const m = now.getMonth() - birth.getMonth();
          if (m < 0 || (m === 0 && now.getDate() < birth.getDate())) years -= 1;
          return Math.max(0, years);
        }
      }
    }
  }
  if (p.age !== undefined && p.age !== null && String(p.age).trim() !== '' && Number.isFinite(Number(p.age))) {
    return Math.max(0, Math.floor(Number(p.age)));
  }
  return null;
}

function parsePatientActivityDateMs(dateStr) {
  const raw = String(dateStr || '').trim();
  if (!raw) return null;
  const iso = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3])).getTime();
  const dmy = raw.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) return new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1])).getTime();
  const ts = Date.parse(raw);
  return Number.isFinite(ts) ? ts : null;
}

function formatGenderLabel(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g === '2' || g === 'female' || g === 'f') return 'Female';
  if (g === '3' || g === 'other' || g === 'o') return 'Other';
  return 'Male';
}

function formatGenderShort(gender) {
  const g = String(gender || '').trim().toLowerCase();
  if (g === '2' || g === 'female' || g === 'f') return 'F';
  if (g === '1' || g === 'male' || g === 'm') return 'M';
  if (g === '3' || g === 'other' || g === 'o') return 'Other';
  return '';
}

function resolveProcedureDisplayDate(proc, notesList, fallbackDate, state = null) {
  if (proc && proc.date) return formatDisplayDate(proc.date);
  const rawNotes = String((proc && proc.notes) || '').trim();
  if (rawNotes) {
    const monMatch = rawNotes.match(/\b(\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})\b/i);
    if (monMatch) return formatDisplayDate(monMatch[1]);
    const numMatch = rawNotes.match(/\b(\d{1,2}[\/-]\d{1,2}[\/-]\d{4}|\d{4}-\d{2}-\d{2})\b/);
    if (numMatch) return formatDisplayDate(numMatch[1]);
  }
  const pid = proc && proc.patientId ? String(proc.patientId) : '';
  const noteHit = Array.isArray(notesList) ? notesList.find((n) => n && n.date) : null;
  if (noteHit && noteHit.date) return formatDisplayDate(noteHit.date);
  const consultHit = pid && state && Array.isArray(state.consultations)
    ? state.consultations.find((c) => String(c.patientId) === pid && c.date)
    : null;
  if (consultHit && consultHit.date) return formatDisplayDate(consultHit.date);
  const examHit = pid && state && Array.isArray(state.clinicalExams)
    ? state.clinicalExams.find((ex) => String(ex.patientId) === pid && ex.date)
    : null;
  if (examHit && examHit.date) return formatDisplayDate(examHit.date);
  return fallbackDate ? formatDisplayDate(fallbackDate) : '—';
}

function renderClinicalTableHtml(headers, rowCellsList, emptyTitle, emptyDesc) {
  if (!rowCellsList.length) {
    return `<div class="ui-empty-state"><p class="ui-empty-state-title">${esc(emptyTitle)}</p><p class="ui-empty-state-desc">${esc(emptyDesc)}</p></div>`;
  }
  const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${esc(h)}</th>`).join('')}</tr></thead>`;
  const tbody = `<tbody>${rowCellsList.map((cells) => `<tr>${cells.map((c, idx) => `<td data-label="${esc(headers[idx] || 'Detail')}">${c}</td>`).join('')}</tr>`).join('')}</tbody>`;
  return `<div class="table-responsive mt-3"><table class="table table-sm table-bordered mb-0 ui-responsive-cards">${thead}${tbody}</table></div>`;
}

function stripSamplePatientLiterals(html, p) {
  const safeId = esc(p ? p.id : '');
  const safeName = esc(p ? p.fullName : 'No Patient Selected');
  const safeFirst = esc(p ? p.firstName : '');
  const safeMobile = esc(p ? p.mobile : '');
  const safeFile = esc(p ? p.fileNumber : '');
  return String(html || '')
    .replace(/Ms\.\s+Yalini\s*-\s*\d+/gi, p ? `${safeName} - #${safeFile}` : safeName)
    .replace(/Ms\.\s+Yalini/gi, safeName)
    .replace(/Yalini/gi, safeFirst)
    .replace(/7548801024/g, safeMobile)
    .replace(/\b2223997\b/g, safeId)
    .replace(/\b223997\b/g, safeFile)
    .replace(/\b7241\b/g, safeFile);
}

function stripInternalBillMeta(notes) {
  return String(notes || '').replace(/\s*\[procs:[^\]]+\]/g, '').trim();
}

function getBilledProcIdSetFromBills(bills) {
  const set = new Set();
  for (const b of (bills || [])) {
    if (!b || String(b.status || '').toLowerCase() === 'voided') continue;
    const m = String(b.notes || '').match(/\[procs:([^\]]+)\]/);
    if (m && m[1]) {
      for (const id of m[1].split(',')) {
        const clean = id.trim();
        if (clean) set.add(clean);
      }
    }
  }
  return set;
}

function formatFileSizeBytes(bytes) {
  const n = Number(bytes || 0);
  if (!Number.isFinite(n) || n <= 0) return '0 B';
  if (n < 1024) return `${Math.round(n)} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1).replace(/\.0$/, '')} KB`;
  return `${(n / (1024 * 1024)).toFixed(2).replace(/\.00$/, '')} MB`;
}

function createViewContext(state, tokensCss = '', env = null) {
  const activeCurrencyCode = (state && state.doctor && state.doctor.currencyCode) || (state && state.currencyCode) || 'INR';
  const activeCurrencyMeta = typeof store.getCurrencyMeta === 'function'
    ? store.getCurrencyMeta(activeCurrencyCode)
    : { code: activeCurrencyCode, symbol: (state && state.doctor && state.doctor.currencySymbol) || '₹' };
  const activeCurrencySymbol = (state && state.doctor && state.doctor.currencySymbol) || activeCurrencyMeta.symbol || '₹';
  const formatINR = (val) => (typeof store.formatMoney === 'function' ? store.formatMoney(val, activeCurrencyCode) : store.formatINR(val));
  const resolvePatientId = (rawPid, fallback = '') => store.resolvePatientId(state, rawPid, fallback);
  let patientByIdMap = null;
  let checkinByPatientIdMap = null;
  const findPatient = (rawPid) => {
    const pid = resolvePatientId(rawPid, '');
    if (!pid) return null;
    if (!patientByIdMap) {
      patientByIdMap = new Map();
      for (const p of (state && state.patients) || []) patientByIdMap.set(String(p.id), p);
    }
    return patientByIdMap.get(pid) || null;
  };
  let checkinByApptIdMap = null;
  let legacyCheckinByPatientIdMap = null;
  const getCheckinForAppointment = (a) => {
    if (!a) return null;
    if (!checkinByApptIdMap) {
      checkinByApptIdMap = new Map();
      legacyCheckinByPatientIdMap = new Map();
      for (const c of (state && state.checkins) || []) {
        if (c.appointmentId) checkinByApptIdMap.set(String(c.appointmentId), c);
        else legacyCheckinByPatientIdMap.set(String(c.patientId), c);
      }
    }
    const direct = checkinByApptIdMap.get(String(a.id));
    if (direct) return direct;
    const legacy = legacyCheckinByPatientIdMap.get(String(a.patientId));
    if (legacy && a.date === getClinicAnchorDateDDMMYYYY()) return legacy;
    return null;
  };
  const getStateCounts = () => store.getStateCounts(state);
  const getPatientPendingAmount = (pid) => store.getPatientPendingAmount(state, pid);
  const getClinicAnchorDateDDMMYYYY = () => store.getClinicAnchorDateDDMMYYYY(env);

function getEffectiveAppointmentStatus(a) {
  const raw = String((a && a.status) || 'Confirmed');
  if (/complete|cancel|no-show|chair/i.test(raw)) return raw;
  const activeCheckin = getCheckinForAppointment(a);
  if (activeCheckin) return 'Checked In';
  if (/check/i.test(raw)) return raw;
  return raw;
}

function buildNoPatientSelectedHtml(contextLabel = 'patient chart') {
  const noPatientsYet = state.patients.length === 0;
  const title = noPatientsYet ? 'No patients registered yet' : 'No patient selected';
  const desc = noPatientsYet
    ? `Your local clinic store has 0 patients. Register a patient first before opening ${esc(contextLabel)}.`
    : `Select a patient from Patient Search or register a new patient before opening ${esc(contextLabel)}.`;
  return `<div class="ui-empty-state" role="status">
    <p class="ui-empty-state-title">${esc(title)}</p>
    <p class="ui-empty-state-desc">${esc(desc)}</p>
    <div class="ui-empty-state-actions">
      <a href="/home/search" class="btn btn-sm btn-primary">Open Patient Search</a>
      <button type="button" class="btn btn-sm btn-outline-secondary" data-ui-new-patient="1">Register First Patient</button>
    </div>
  </div>`;
}

function renderClinicalPanelHtml({ patient, title, formId, actionUrl, submitLabel, fieldsHtml, headers, rows, emptyTitle, emptyDesc, extraHtml = '', formDataAttrs = '' }) {
  if (!patient) return buildNoPatientSelectedHtml(title.toLowerCase());
  const novalidateAttr = formId && formId.startsWith('uiAddBillForm_') ? ' novalidate' : '';
  const extraFormAttrs = formDataAttrs ? ` ${formDataAttrs}` : '';
  const formBlock = formId ? `<form id="${esc(formId)}" action="${esc(actionUrl)}" method="post"${novalidateAttr}${extraFormAttrs} data-ui-clinical-submit="1" data-patient-id="${esc(patient.id)}" class="mt-2">
    <input type="hidden" name="patientId" value="${esc(patient.id)}">
    ${fieldsHtml}
    <div class="d-flex align-items-center justify-content-end mt-2 ui-gap-2">
      <button type="submit" class="btn btn-sm btn-primary">${esc(submitLabel || 'Save')}</button>
    </div>
    <div class="ui-clinical-feedback" role="status" aria-live="polite"></div>
  </form>` : '';
  return `<div class="ui-clinical-modal-panel">
    <div class="d-flex flex-wrap align-items-center justify-content-between pb-2 mb-3 border-bottom small text-muted">
      <span><strong class="ui-text-ink">${esc(patient.fullName)}</strong> &middot; File #${esc(patient.fileNumber)}</span>
    </div>
    ${formBlock}
    ${extraHtml || renderClinicalTableHtml(headers, rows, emptyTitle, emptyDesc)}
  </div>`;
}

  return {
    state,
    tokensCss,
    env,
    activeCurrencyCode,
    activeCurrencyMeta,
    activeCurrencySymbol,
    formatINR,
    resolvePatientId,
    findPatient,
    getCheckinForAppointment,
    getStateCounts,
    getPatientPendingAmount,
    getClinicAnchorDateDDMMYYYY,
    getEffectiveAppointmentStatus,
    buildNoPatientSelectedHtml,
    renderClinicalPanelHtml
  };
}

module.exports = {
  store,
  esc,
  normalizeDateDDMMYYYY,
  getStoreClinicAnchorDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  formatDDMMYYYY,
  getTokenColor,
  STATUS_CLASS,
  apptStatusChip,
  ALERT_BADGE,
  DAY_NAMES,
  MONTH_NAMES,
  computePatientAgeYears,
  parsePatientActivityDateMs,
  formatGenderLabel,
  formatGenderShort,
  resolveProcedureDisplayDate,
  renderClinicalTableHtml,
  stripSamplePatientLiterals,
  stripInternalBillMeta,
  getBilledProcIdSetFromBills,
  formatFileSizeBytes,
  createViewContext
};
