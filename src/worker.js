import store from '../lib/store';
import shell from '../lib/shell';
import {
  createViews as rawCreateViews,
  formatTime12h,
  buildClinicSlotsForDate,
  getTokenColor,
  SETTINGS_SCHEMAS,
  SOCIAL_POSTERS,
  PATIENT_CONNECT_PRESETS,
  apptStatusChip,
  buildDayScrollHtml,
  buildSocialCardsHtml,
  generateSocialImageSvg,
  renderClinicalTableHtml
} from '../lib/views';
import templates from './generated/templates';
import auth from './auth';
import sec from './security';
import messaging from './messaging';
import db from './db';
import mut from './mutations';
import router from './router';

const { PAGES, PARTIALS, TOKENS_CSS, STATIC_BASENAME_MAP } = templates;
const { escapeHtml: esc } = store;

const D1_BOOKMARK_COOKIE = 'PulseD1Bookmark';
const MAX_BODY_BYTES = 512 * 1024;
const MAX_IMPORT_BYTES = 5 * 1024 * 1024;
const MAX_MULTIPART_BYTES = 21 * 1024 * 1024;
const MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024;
const MAX_THUMB_BYTES = 512 * 1024;
const TENANT_FILE_QUOTA_BYTES = 250 * 1024 * 1024;

function createViews(state, tokensCss, env) {
  if (state && typeof state === 'object') {
    state.r2Enabled = Boolean(env && env.CLINIC_FILES);
  }
  return rawCreateViews(state, tokensCss, env);
}

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject', '.otf': 'font/otf',
  '.csv': 'text/csv; charset=utf-8'
};

const readPage = (name) => PAGES[name] || '';
const readPartial = (name) => PARTIALS[name] || '';

function resolveShellOpts(doctor, opts = null) {
  const o = opts && typeof opts === 'object' ? opts : {};
  const r2Enabled = o.r2Enabled !== undefined ? Boolean(o.r2Enabled) : Boolean(doctor && (doctor.r2Enabled || doctor.hasFileStorage));
  const dialCode = String(o.dialCode || (doctor && doctor.dialCode) || '91').replace(/\D/g, '').slice(0, 4) || '91';
  return { ...o, r2Enabled, hasFileStorage: r2Enabled, dialCode };
}

function sendStaticPage(pageName, activeKey = '', doctor = null, status = 200, opts = null) {
  const out = shell.normalizeHtml(readPage(pageName), activeKey, doctor, resolveShellOpts(doctor, opts));
  return new Response(out, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private'
    }
  });
}

function sendStaticPartial(partialName, activeKey = '', doctor = null, status = 200, opts = null) {
  const out = shell.normalizeHtml(readPartial(partialName), activeKey, doctor, resolveShellOpts(doctor, opts));
  return new Response(out, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache'
    }
  });
}

function sendHtml(html, status = 200, activeKey = '', doctor = null, opts = null) {
  const out = shell.normalizeHtml(html, activeKey, doctor, resolveShellOpts(doctor, opts));
  return new Response(out, {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache'
    }
  });
}

const PRICE_OVERRIDE_ROLES = new Set(['doctor', 'admin', 'owner', 'clinic_admin', 'doctor / clinic admin']);
function isPriceOverrideAuthorized(role) {
  const norm = String(role || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return PRICE_OVERRIDE_ROLES.has(norm);
}

const ALLOWED_EVENT_KEYS = new Set(['event', 'event_name', 'eventName', 'device', 'device_type', 'deviceType', 'bucket', 'screen_bucket', 'screenBucket']);
const ALLOWED_DEVICE_TYPES = new Set(['desktop', 'tablet', 'mobile', 'unknown']);
const ALLOWED_SCREEN_BUCKETS = new Set(['xs', 'sm', 'md', 'lg', 'xl', '<768', '768-1024', '1025-1439', '>=1440', 'unknown']);
function sanitizeUiEventPayload(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Invalid event payload.' };
  }
  for (const k of Object.keys(rawBody)) {
    if (!ALLOWED_EVENT_KEYS.has(k)) {
      return { ok: false, error: `Disallowed event field: ${sec.clampString(k, 32)}` };
    }
  }
  const eventName = String(rawBody.event ?? rawBody.event_name ?? rawBody.eventName ?? '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_.:-]{1,47}$/.test(eventName) || /\d{7,}/.test(eventName)) {
    return { ok: false, error: 'Invalid event name.' };
  }
  const rawDevice = String(rawBody.device ?? rawBody.device_type ?? rawBody.deviceType ?? 'unknown').trim().toLowerCase();
  if (!ALLOWED_DEVICE_TYPES.has(rawDevice)) {
    return { ok: false, error: 'Invalid device type.' };
  }
  const rawBucket = String(rawBody.bucket ?? rawBody.screen_bucket ?? rawBody.screenBucket ?? 'unknown').trim().toLowerCase();
  const screenBucket = ALLOWED_SCREEN_BUCKETS.has(rawBucket) ? rawBucket : 'unknown';
  return { ok: true, eventName, deviceType: rawDevice, screenBucket };
}

function isLabOrderOverdue(order, todayDt) {
  if (!order || !todayDt) return false;
  const st = String(order.status || '').trim().toLowerCase();
  if (st === 'fitted' || st === 'delivered' || st === 'received' || st === 'completed' || st === 'cancelled') return false;
  const due = String(order.dueDate || '').trim();
  if (!due) return false;
  const dueDt = store.parseDDMMYYYY(due);
  if (!dueDt || Number.isNaN(dueDt.getTime())) return false;
  return dueDt.getTime() < todayDt.getTime();
}

async function loadTenantRecalls(d1, tenantId, env, { days = 30, limit = 50, locFilter = '' } = {}) {
  const todayStr = store.getClinicTodayDDMMYYYY(env);
  const todayDt = store.parseDDMMYYYY(todayStr);
  const res = locFilter
    ? await d1.prepare(
        `SELECT c.id AS consultation_id, c.patient_id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS patient_name,
                p.mobile, p.file_number, p.location_id, p.location_name, c.followup_date
         FROM consultations c
         JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
         WHERE c.tenant_id = ? AND c.followup_date != '' AND p.active = 1 AND p.location_id = ?
         ORDER BY c.rowid DESC`
      ).bind(tenantId, locFilter).all()
    : await d1.prepare(
        `SELECT c.id AS consultation_id, c.patient_id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS patient_name,
                p.mobile, p.file_number, p.location_id, p.location_name, c.followup_date
         FROM consultations c
         JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
         WHERE c.tenant_id = ? AND c.followup_date != '' AND p.active = 1
         ORDER BY c.rowid DESC`
      ).bind(tenantId).all();
  const seen = new Set();
  const list = [];
  for (const r of (res.results || [])) {
    const pid = String(r.patient_id || '');
    if (!pid || seen.has(pid)) continue;
    const fuStr = store.normalizeDateDDMMYYYY(r.followup_date, env);
    const fuDt = store.parseDDMMYYYY(fuStr);
    if (!fuDt || Number.isNaN(fuDt.getTime()) || !todayDt) continue;
    const daysDelta = Math.round((fuDt.getTime() - todayDt.getTime()) / 86400000);
    if (daysDelta > days) continue;
    seen.add(pid);
    list.push({
      patientId: pid,
      patientName: String(r.patient_name || 'Patient'),
      mobile: String(r.mobile || ''),
      fileNumber: String(r.file_number || ''),
      followupDate: fuStr,
      followupDisplay: store.formatDisplayDate(fuStr),
      daysDelta,
      status: daysDelta < 0 ? 'overdue' : (daysDelta === 0 ? 'today' : 'upcoming'),
      consultationId: String(r.consultation_id || ''),
      locationId: String(r.location_id || 'loc-1'),
      locationName: String(r.location_name || '')
    });
  }
  list.sort((a, b) => a.daysDelta - b.daysDelta);
  return { today: todayStr, total: list.length, recalls: list.slice(0, limit) };
}

function sendPartialHtml(html, status = 200) {
  return new Response(String(html || ''), {
    status,
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache'
    }
  });
}

function sendRawJson(bodyStr, status = 200) {
  return new Response(bodyStr, {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache'
    }
  });
}

function sendJson(data, status = 200) {
  let bodyStr;
  if (typeof data === 'string') {
    const t = data.trim();
    if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) {
      bodyStr = t;
    } else {
      bodyStr = JSON.stringify(data);
    }
  } else {
    bodyStr = JSON.stringify(data);
  }
  return sendRawJson(bodyStr, status);
}

function sendPlain(text, status = 200) {
  return new Response(String(text || ''), {
    status,
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
      'Pragma': 'no-cache'
    }
  });
}

function redirectResponse(location, setCookies = null) {
  const headers = new Headers({ Location: location });
  if (Array.isArray(setCookies)) {
    for (const c of setCookies) if (c) headers.append('Set-Cookie', c);
  } else if (setCookies) {
    headers.set('Set-Cookie', setCookies);
  }
  return new Response(null, { status: 302, headers });
}

const COUNTRY_CITY_STATE_JSON = JSON.stringify([{ CountryID: 1, CountryName: 'India', StateID: 1, StateName: 'Tamil Nadu', CityID: 1, CityName: 'Chennai' }]);
const STATES_JSON = JSON.stringify([{ StateID: 1, StateName: 'Tamil Nadu' }]);
const CITIES_JSON = JSON.stringify([{ CityID: 1, CityName: 'Chennai' }, { CityID: 2, CityName: 'Coimbatore' }]);
const INSTAFEES_JSON = JSON.stringify('0-0');
const ENABLE_PAYMENT_JSON = JSON.stringify('false');

async function parseBody(request, maxBytes = MAX_BODY_BYTES) {
  const cl = parseInt(request.headers.get('content-length') || '0', 10);
  if (Number.isFinite(cl) && cl > maxBytes) {
    throw Object.assign(new Error('Payload too large'), { status: 413 });
  }
  const ct = (request.headers.get('content-type') || '').toLowerCase();
  if (ct.includes('application/json')) {
    const text = await request.text();
    if (text.length > maxBytes) throw Object.assign(new Error('Payload too large'), { status: 413 });
    try {
      return sec.stripProtoPollution(JSON.parse(text) || {});
    } catch {
      return {};
    }
  }
  if (ct.includes('multipart/form-data')) {
    try {
      const fd = await request.formData();
      const obj = {};
      for (const [k, v] of fd.entries()) {
        if (typeof v === 'string') obj[k] = v;
        else if (v && typeof v.name === 'string') obj[k] = sec.sanitizeFilename(v.name);
      }
      return sec.stripProtoPollution(obj);
    } catch {
      return {};
    }
  }
  const raw = await request.text();
  if (raw.length > maxBytes) throw Object.assign(new Error('Payload too large'), { status: 413 });
  if (!raw) return {};
  const sp = new URLSearchParams(raw);
  const out = {};
  for (const [k, v] of sp.entries()) {
    if (out[k] !== undefined) {
      out[k] = Array.isArray(out[k]) ? [...out[k], v] : [out[k], v];
    } else {
      out[k] = v;
    }
  }
  return sec.stripProtoPollution(out);
}

function isJsonRequest(request, query = {}) {
  if (String(query.format || '').toLowerCase() === 'json') return true;
  const accept = String(request.headers.get('accept') || '').toLowerCase();
  const ct = String(request.headers.get('content-type') || '').toLowerCase();
  return accept.includes('application/json') || ct.includes('application/json');
}

function isApiOrAjaxRequest(request, pathname, query = {}) {
  if (pathname.startsWith('/api/')) return true;
  if (isJsonRequest(request, query)) return true;
  if (request.headers.get('hx-request') === 'true') return true;
  if (String(request.headers.get('x-requested-with') || '').toLowerCase() === 'xmlhttprequest') return true;
  return false;
}

function getRawPatientId(query = {}, body = {}) {
  const candidates = [
    body.patientId, body.patientID, body.patientid, body.PatientID, body.pk,
    query.patientId, query.patientID, query.patientid, query.PatientID, query.pk
  ];
  for (const val of candidates) {
    if (val !== undefined && val !== null && String(val).trim() !== '') return val;
  }
  return '';
}

function toIsoDate(ddmmyyyy) {
  const d = store.parseDDMMYYYY(ddmmyyyy);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function normalizeTime12h(raw) {
  const s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  const m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
  if (m12) {
    let h = parseInt(m12[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    if (h < 1) h = 12;
    if (h > 12) h = ((h - 1) % 12) + 1;
    return `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} ${m12[3]}`;
  }
  const m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (m24) {
    const h = parseInt(m24[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    const mer = h >= 12 ? 'PM' : 'AM';
    let h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${mer}`;
  }
  return s || '09:00 AM';
}

function parseStrictMoney(raw, fieldLabel, { allowZero = false, allowEmptyZero = false } = {}) {
  const s = raw === undefined || raw === null ? '' : String(raw).trim();
  if (!s) {
    if (allowEmptyZero) return { ok: true, value: 0 };
    return { ok: false, error: `${fieldLabel} is required.` };
  }
  const cleaned = s.replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
  const n = cleaned ? Number(cleaned) : Number.NaN;
  if (!Number.isFinite(n)) {
    return { ok: false, error: `${fieldLabel} must be a valid number.` };
  }
  const rounded = store.roundCurrency(n);
  if (n < 0 || rounded < 0 || (!allowZero && rounded <= 0)) {
    return { ok: false, error: allowZero ? `${fieldLabel} cannot be negative.` : `${fieldLabel} must be greater than zero.` };
  }
  if (rounded > 100000000) {
    return { ok: false, error: `${fieldLabel} exceeds the maximum allowed amount.` };
  }
  return { ok: true, value: rounded };
}

function validateVitalsInput(raw = {}, { requireAtLeastOne = true } = {}) {
  const bp = sec.clampString(raw.bp || '', 30);
  const pulse = sec.clampString(raw.pulse || '', 30);
  const temp = sec.clampString(raw.temp || '', 30);
  const spo2 = sec.clampString(raw.spo2 || '', 30);
  const weight = sec.clampString(raw.weight || '', 30);
  const height = sec.clampString(raw.height || '', 30);

  if (requireAtLeastOne && !bp && !pulse && !temp && !spo2 && !weight && !height) {
    return { ok: false, error: 'Please enter at least one vital measurement before saving.' };
  }

  if (bp) {
    const m = bp.match(/^(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*(?:mmhg)?$/i);
    if (!m) {
      return { ok: false, error: 'Blood pressure must be in positive systolic/diastolic format (e.g. 120/80).' };
    }
    const sys = Number(m[1]);
    const dia = Number(m[2]);
    if (!Number.isFinite(sys) || !Number.isFinite(dia) || sys < 40 || sys > 300 || dia < 20 || dia > 200 || sys <= dia) {
      return { ok: false, error: 'Blood pressure must have systolic 40–300, diastolic 20–200, and systolic greater than diastolic.' };
    }
  }

  if (pulse) {
    const m = pulse.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:bpm|\/min)?$/i);
    const n = m ? Number(m[1]) : Number.NaN;
    if (!Number.isFinite(n) || n < 20 || n > 250) {
      return { ok: false, error: 'Pulse must be between 20 and 250 bpm.' };
    }
  }

  if (temp) {
    const m = temp.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:°?\s*F)?$/i);
    const n = m ? Number(m[1]) : Number.NaN;
    if (!Number.isFinite(n) || n < 90 || n > 110) {
      return { ok: false, error: 'Temperature must be between 90 and 110 °F.' };
    }
  }

  if (spo2) {
    const m = spo2.match(/^([+-]?\d+(?:\.\d+)?)\s*%?$/i);
    const n = m ? Number(m[1]) : Number.NaN;
    if (!Number.isFinite(n) || n < 50 || n > 100) {
      return { ok: false, error: 'SpO2 must be between 50% and 100%.' };
    }
  }

  if (weight) {
    const m = weight.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:kg)?$/i);
    const n = m ? Number(m[1]) : Number.NaN;
    if (!Number.isFinite(n) || n <= 0 || n > 500) {
      return { ok: false, error: 'Weight must be a positive number up to 500 kg.' };
    }
  }

  if (height) {
    const m = height.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:cm)?$/i);
    const n = m ? Number(m[1]) : Number.NaN;
    if (!Number.isFinite(n) || n <= 0 || n > 300) {
      return { ok: false, error: 'Height must be a positive number up to 300 cm.' };
    }
  }

  return { ok: true, values: { bp, pulse, temp, spo2, weight, height } };
}

const CANDIDATE_TIME_SLOTS = (() => {
  const out = [];
  for (let h = 9; h <= 20; h++) {
    for (let m = 0; m < 60; m += 15) {
      if (h === 20 && m > 30) continue;
      out.push(normalizeTime12h(`${h}:${String(m).padStart(2, '0')}`));
    }
  }
  return out;
})();

function attachKpiHeader(response, kpis) {
  if (!response || !kpis) return response;
  try {
    response.headers.set('X-Dentagram-Kpis', JSON.stringify(kpis));
  } catch {}
  return response;
}

function getClinicNowMinutesIST(env) {
  try {
    const tz = (env && env.CLINIC_TIMEZONE) || 'Asia/Kolkata';
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: tz,
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    }).formatToParts(new Date());
    const hRaw = parseInt((parts.find((p) => p.type === 'hour') || {}).value || '0', 10) || 0;
    const h = hRaw === 24 ? 0 : hRaw;
    const m = parseInt((parts.find((p) => p.type === 'minute') || {}).value || '0', 10) || 0;
    return h * 60 + m;
  } catch {
    return 0;
  }
}

function parseReportDateFilter(query = {}) {
  const fromStr = String(query.fromDate || query.DateOfBirthStart || '').trim();
  const toStr = String(query.toDate || query.DateOfBirthEnd || '').trim();
  const parseOpt = (s) => {
    if (!s) return null;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
      const [y, m, d] = s.split('-').map((n) => parseInt(n, 10));
      return new Date(y, m - 1, d);
    }
    return store.parseDDMMYYYY(s);
  };
  const fromDt = parseOpt(fromStr);
  const toDt = parseOpt(toStr);
  const invalid = Boolean(fromDt && toDt && fromDt > toDt);
  return { fromStr, toStr, fromDt, toDt, invalid };
}

function inDateRange(rawDate, range) {
  if (!range || (!range.fromDt && !range.toDt)) return true;
  if (!rawDate) return false;
  const s = String(rawDate).trim();
  let dt = null;
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) {
    const [y, m, d] = s.slice(0, 10).split('-').map((n) => parseInt(n, 10));
    dt = new Date(y, m - 1, d);
  } else if (/^\d{1,2}\/\d{1,2}\/\d{4}$/.test(s)) {
    dt = store.parseDDMMYYYY(s);
  } else {
    const parsed = Date.parse(s);
    if (!Number.isNaN(parsed)) {
      const tmp = new Date(parsed);
      dt = new Date(tmp.getFullYear(), tmp.getMonth(), tmp.getDate());
    }
  }
  if (!dt || Number.isNaN(dt.getTime())) return false;
  if (range.fromDt && dt < range.fromDt) return false;
  if (range.toDt && dt > range.toDt) return false;
  return true;
}

function dateDDMMYYYYToUtcMs(dateStr) {
  const dt = store.parseDDMMYYYY(dateStr);
  if (!dt || Number.isNaN(dt.getTime())) return NaN;
  return Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate());
}

function getBlockedSlotsForDate(allBlockedSlots, dateStr, locFilter = '') {
  const targetUtc = dateDDMMYYYYToUtcMs(dateStr);
  if (!Number.isFinite(targetUtc)) return [];
  const normLoc = db.normalizeBranchFilter(locFilter || '');
  const out = [];
  for (const blk of allBlockedSlots || []) {
    if (!blk) continue;
    const blkLoc = db.normalizeBranchFilter(blk.locationId || '');
    if (normLoc && blkLoc && blkLoc !== normLoc) continue;
    const sdUtc = dateDDMMYYYYToUtcMs(blk.startDate);
    const edUtc = dateDDMMYYYYToUtcMs(blk.endDate || blk.startDate);
    if (!Number.isFinite(sdUtc) || !Number.isFinite(edUtc)) continue;
    if (targetUtc < sdUtc || targetUtc > edUtc) continue;
    let startMins = store.parseTimeMinutes(blk.startTime || '09:00 AM');
    let endMins = store.parseTimeMinutes(blk.endTime || '10:00 AM');
    if (sdUtc !== edUtc) {
      if (targetUtc === sdUtc) endMins = 24 * 60;
      else if (targetUtc === edUtc) startMins = 0;
      else { startMins = 0; endMins = 24 * 60; }
    }
    if (!Number.isFinite(startMins) || !Number.isFinite(endMins) || endMins <= startMins) continue;
    const reason = String(blk.title || 'Blocked Time').trim() || 'Blocked Time';
    out.push({
      id: String(blk.id || ''),
      startTime: normalizeTime12h(blk.startTime || '09:00 AM'),
      endTime: normalizeTime12h(blk.endTime || '10:00 AM'),
      startMins,
      endMins,
      reason,
      title: reason,
      locationId: blkLoc || ''
    });
  }
  return out;
}

function findBlockedSlotConflict(allBlockedSlots, dateStr, locId, startMins, endMins) {
  const dayBlocked = getBlockedSlotsForDate(allBlockedSlots, dateStr, locId);
  return dayBlocked.find((b) => b.startMins < endMins && startMins < b.endMins) || null;
}

async function loadTenantTimings(d1, tenantId) {
  try {
    const res = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'appointmentTimingsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    return (res.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
  } catch {
    return [];
  }
}

function hydrateClinicTimingsScript(timingsList) {
  const safeJson = JSON.stringify(Array.isArray(timingsList) ? timingsList : []).replace(/</g, '\\u003c');
  return `<script id="dentagram-clinic-timings" type="application/json">${safeJson}</script>`;
}

async function hydrateLabDueDates(d1, tenantId, orders) {
  if (!Array.isArray(orders) || !orders.length) return orders;
  try {
    const res = await d1.prepare(`SELECT id, due_date FROM lab_orders WHERE tenant_id = ?`).bind(tenantId).all();
    const map = new Map();
    for (const r of res.results || []) map.set(String(r.id), String(r.due_date || ''));
    for (const o of orders) {
      if (o && o.id !== undefined) o.dueDate = map.get(String(o.id)) || '';
    }
  } catch {
    for (const o of orders) {
      if (o && o.dueDate === undefined) o.dueDate = '';
    }
  }
  return orders;
}

function getBookedTimesForDate(appointments, dateStr, env, dayBlockedSlots = [], timingsList = null) {
  const norm = store.normalizeDateDDMMYYYY(dateStr || store.getClinicAnchorDateDDMMYYYY(env), env);
  const slotPlan = Array.isArray(timingsList) && timingsList.length
    ? buildClinicSlotsForDate(timingsList, norm)
    : buildClinicSlotsForDate(null, norm);
  const candidateSlots = slotPlan.closed ? [] : (slotPlan.slots.length ? slotPlan.slots : CANDIDATE_TIME_SLOTS);
  const appts = (appointments || []).filter(
    (a) => a.date === norm && String(a.status || '').toLowerCase() !== 'cancelled'
  );
  const bookedSet = new Set(appts.map((a) => normalizeTime12h(a.time)));
  const blockedList = Array.isArray(dayBlockedSlots) ? dayBlockedSlots : [];
  const blockedTimes = candidateSlots.filter((t) => {
    const mins = store.parseTimeMinutes(t);
    return blockedList.some((b) => mins >= b.startMins && mins < b.endMins);
  });
  const blockedSet = new Set(blockedTimes);
  const isToday = norm === store.getClinicTodayDDMMYYYY(env) && !(env && env.CLINIC_DEMO_DATE);
  const nowMins = isToday ? getClinicNowMinutesIST(env) : -1;
  const pastTimes = isToday
    ? candidateSlots.filter((t) => store.parseTimeMinutes(t) < nowMins)
    : [];
  const nextOpenSlot = candidateSlots.find((t) => {
    if (bookedSet.has(t) || blockedSet.has(t)) return false;
    if (isToday && store.parseTimeMinutes(t) < nowMins) return false;
    return true;
  }) || '';
  return {
    date: norm,
    isToday,
    nowMinutesIST: nowMins,
    nextOpenSlot,
    closed: slotPlan.closed,
    slotDuration: slotPlan.slotDuration,
    slots: candidateSlots,
    ranges: slotPlan.ranges,
    pastTimes,
    bookedTimes: Array.from(bookedSet),
    blockedTimes,
    blockedSlots: blockedList,
    appointments: appts.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      title: a.title,
      time: normalizeTime12h(a.time),
      duration: a.duration || slotPlan.slotDuration || 15,
      treatment: a.treatment || 'Consultation',
      status: a.status || 'Confirmed'
    }))
  };
}

async function findNextAvailableDateAndSlot(d1, tenantId, startDateStr, locationId, env, preloadedBlockedSlots = null, preloadedTimingsList = null) {
  const baseDateStr = store.normalizeDateDDMMYYYY(startDateStr || store.getClinicAnchorDateDDMMYYYY(env), env);
  const baseDt = store.parseDDMMYYYY(baseDateStr);
  if (!baseDt || Number.isNaN(baseDt.getTime())) {
    return { date: baseDateStr, nextOpenSlot: '09:00 AM', info: getBookedTimesForDate([], baseDateStr, env, [], preloadedTimingsList), appts: [] };
  }
  const dateCandidates = [];
  for (let i = 0; i < 14; i++) {
    const dt = new Date(baseDt.getFullYear(), baseDt.getMonth(), baseDt.getDate() + i);
    dateCandidates.push(store.formatDDMMYYYY(dt));
  }
  const locFilter = db.normalizeBranchFilter(locationId || '');
  const ph = dateCandidates.map(() => '?').join(',');
  const stmt = locFilter
    ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, ...dateCandidates, locFilter)
    : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date IN (${ph}) AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, ...dateCandidates);
  const [rows, allBlocked, timingsList] = await Promise.all([
    stmt.all(),
    preloadedBlockedSlots ? Promise.resolve(preloadedBlockedSlots) : db.loadBlockedSlotsWithMeta(d1, tenantId),
    Array.isArray(preloadedTimingsList) ? Promise.resolve(preloadedTimingsList) : loadTenantTimings(d1, tenantId)
  ]);
  const allAppts = (rows.results || []).map(db.rowToAppointment);
  for (const d of dateCandidates) {
    const dayAppts = allAppts.filter((a) => a.date === d);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, d, locFilter);
    const info = getBookedTimesForDate(dayAppts, d, env, dayBlocked, timingsList);
    if (info.nextOpenSlot) {
      return { date: d, nextOpenSlot: info.nextOpenSlot, info, appts: dayAppts };
    }
  }
  const fallbackDate = dateCandidates[1] || baseDateStr;
  const fallbackAppts = allAppts.filter((a) => a.date === fallbackDate);
  const fallbackBlocked = getBlockedSlotsForDate(allBlocked, fallbackDate, locFilter);
  const fallbackInfo = getBookedTimesForDate(fallbackAppts, fallbackDate, env, fallbackBlocked, timingsList);
  return { date: fallbackDate, nextOpenSlot: fallbackInfo.nextOpenSlot || '09:00 AM', info: fallbackInfo, appts: fallbackAppts };
}

async function loadDayStripStats(d1, tenantId, startOffset, locFilter, env, preloadedTimings = null, preloadedBlocked = null) {
  const base = store.parseDDMMYYYY(store.getClinicAnchorDateDDMMYYYY(env));
  if (!base || Number.isNaN(base.getTime())) return {};
  base.setDate(base.getDate() + (parseInt(startOffset, 10) || 0));
  const dates = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    dates.push(store.formatDDMMYYYY(d));
  }
  const normLoc = db.normalizeBranchFilter(locFilter || '');
  const ph = dates.map(() => '?').join(',');
  const apptStmt = normLoc
    ? d1.prepare(`SELECT a.date, a.time, a.status FROM appointments a WHERE a.tenant_id = ? AND a.date IN (${ph}) AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tenantId, ...dates, normLoc)
    : d1.prepare(`SELECT a.date, a.time, a.status FROM appointments a WHERE a.tenant_id = ? AND a.date IN (${ph}) AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0)`).bind(tenantId, ...dates);
  const [apptRes, allBlocked, timingsList] = await Promise.all([
    apptStmt.all(),
    preloadedBlocked ? Promise.resolve(preloadedBlocked) : db.loadBlockedSlotsWithMeta(d1, tenantId),
    Array.isArray(preloadedTimings) ? Promise.resolve(preloadedTimings) : loadTenantTimings(d1, tenantId)
  ]);
  const apptsByDate = new Map();
  for (const r of apptRes.results || []) {
    const key = String(r.date || '');
    if (!apptsByDate.has(key)) apptsByDate.set(key, []);
    apptsByDate.get(key).push({ date: key, time: r.time, status: r.status || 'Confirmed' });
  }
  const stats = {};
  for (const ds of dates) {
    const dayAppts = apptsByDate.get(ds) || [];
    const dayBlocked = getBlockedSlotsForDate(allBlocked, ds, normLoc);
    const info = getBookedTimesForDate(dayAppts, ds, env, dayBlocked, timingsList);
    if (info.closed) {
      stats[ds] = { closed: true, open: 0, booked: dayAppts.length, total: 0 };
    } else {
      const blockedSet = new Set(info.blockedTimes || []);
      const bookedSet = new Set(info.bookedTimes || []);
      const pastSet = new Set(info.pastTimes || []);
      const open = (info.slots || []).filter((t) => !bookedSet.has(t) && !blockedSet.has(t) && !pastSet.has(t)).length;
      const booked = dayAppts.length;
      stats[ds] = { closed: false, open, booked, total: open + booked };
    }
  }
  return stats;
}

const TITLE_MAP = { '1': 'Mr.', '2': 'Mrs.', '3': 'Ms.', '4': 'Dr.', '5': 'Prof.', '6': 'Others.' };
const MARITAL_MAP = { '1': 'Married', '2': 'Single', '3': 'Widowed', '4': 'Separated', '5': 'Divorced' };

function normalizeGenderCode(raw, fallback = '1') {
  const g = String(raw ?? '').trim().toLowerCase();
  if (!g) return fallback;
  if (g === '2' || g === 'female' || g === 'f') return '2';
  if (g === '3' || g === 'other' || g === 'o') return '3';
  if (g === '1' || g === 'male' || g === 'm') return '1';
  return fallback;
}

function defaultTitleForGender(gender) {
  if (gender === '2') return 'Ms.';
  if (gender === '3') return '';
  return 'Mr.';
}

function formatGenderLabel(gender) {
  const g = String(gender || '').trim();
  if (g === '2') return 'Female';
  if (g === '3') return 'Other';
  return 'Male';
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
    const mob = store.normalizePhone(val);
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

const STATIC_PAGES = {
  '/': 'home_index.html', '/home': 'home_index.html', '/home/index': 'home_index.html',
  '/calendar': 'calendar.html', '/calendar/index': 'calendar.html',
  '/videos': 'videos.html', '/home/videos': 'videos.html',
  '/lab': 'lab.html', '/lab/laboratory': 'lab.html',
  '/patientconnect': 'patientconnect.html', '/patientconnect/index': 'patientconnect.html',
  '/reports': 'reports.html', '/report/reports': 'reports.html',
  '/social': 'social.html', '/social/index': 'social.html',
  '/settings': 'settings.html', '/home/settings': 'settings.html',
  '/profileview': 'profileview.html', '/home/profileview': 'profileview.html',
  '/support': 'support.html', '/home/support': 'support.html',
  '/faq': 'faq.html', '/home/faq': 'faq.html'
};

const SETTINGS_ROUTES = {
  '/home/users': 'users', '/users': 'users', '/home/locations': 'locations', '/locations': 'locations',
  '/home/fees': 'fees', '/fees': 'fees', '/home/appointmenttiming': 'timings', '/home/appointmenttimings': 'timings',
  '/home/consents': 'consents', '/consents': 'consents', '/home/groups': 'groups', '/groups': 'groups',
  '/home/procedure': 'procedures', '/home/procedures': 'procedures', '/procedure': 'procedures',
  '/home/treatmentpackages': 'procedures', '/treatmentpackages': 'procedures',
  '/home/medicalconditions': 'medical', '/medicalconditions': 'medical',
  '/inventory/supplier': 'suppliers', '/home/supplier': 'suppliers', '/supplier': 'suppliers',
  '/home/remedies': 'remedies', '/remedies': 'remedies',
  '/home/packageremedies': 'packageremedies', '/packageremedies': 'packageremedies',
  '/home/referral': 'referral', '/referral': 'referral',
  '/home/grades': 'fees', '/home/vitalcategories': 'fees', '/home/vitals': 'fees', '/home/shortcuts': 'fees'
};

const PROFILE_SUB_ROUTES = {
  '/home/profile': 'profile', '/home/myaccount': 'profile',
  '/home/usage': 'usage', '/home/usageview': 'usage', '/home/paymenthistory': 'usage',
  '/home/expenses': 'expenses', '/expense/expense': 'expenses', '/expense/index': 'expenses',
  '/home/inventory': 'inventory', '/inventory/index': 'inventory', '/inventory/inventory': 'inventory'
};

const PARTIAL_ROUTES = {
  '/home/getpatientqueue': 'patientqueue.html',
  '/home/getalertdetails': 'alertdetails.html',
  '/lab/labs': 'lab_menulab.html'
};

const KNOWN_PROTECTED_PATHS = new Set([
  '/', '/home', '/home/index', '/onboarding/profile',
  '/api/doctor/me', '/api/profile/update', '/api/profile/password', '/api/currency', '/api/currency/convert',
  '/api/local-store', '/api/local-store/import', '/api/local-store/reset', '/api/local-store/clear-patients',
  '/api/patients', '/api/appointments', '/api/videos', '/api/dashboard/activity', '/api/dashboard/kpis', '/api/dashboard/summary', '/api/settings/counts', '/api/recalls', '/api/events', '/home/kpis', '/api/booked-times',
  '/home/search', '/search', '/home/inventory', '/patientconnect', '/patientconnect/index', '/profileview', '/home/profileview',
  '/videos', '/home/videos', '/lab', '/lab/laboratory', '/home/getdoctor',
  '/patient/locationget', '/patient/groupget', '/patient/referredbyget', '/patient/conditionsget', '/patient/getconsentlist',
  '/home/countrycitystate', '/home/getstates', '/home/getcities', '/patient/getcountryid',
  '/expense/add', '/expense/update', '/expense/delete', '/inventory/add', '/inventory/update', '/inventory/delete',
  '/patient/detail', '/patient/patientdetail', '/patient/gettimelineview', '/patient/gettimelinesmsview',
  '/patient/gettableview', '/patient/getbillinginformation', '/patient/getindoorbillinginformation',
  '/patient/getpatientinformation', '/patient/getpersonalinformation', '/patient/getcontactdetail', '/patient/getotherinformation',
  '/dental/consultation', '/dental/consultationhistory', '/home/appointmentlist', '/appointmentlist',
  '/report/homeweekly2', '/home/getappointmentdays', '/home/getappointmenttimings', '/calendar/getappointmenttimingscalendar',
  '/home/getappointmentdetailspopover', '/home/todayappointments', '/home/todaycheckins', '/home/getrecentactivity',
  '/home/getdeativatepatients', '/home/getnotificationcount', '/home/getpatientcheckincount', '/home/getappointmentnotification',
  '/home/getnextfilenumber', '/home/checkduplicatefilenumber', '/home/getinstafees', '/home/enablepayment',
  '/home/getpatientpendingbill', '/home/patientcheckin', '/home/patientcheckout',
  '/home/patientremovecheckin', '/home/deletepatientqueue', '/home/appointmentstatus', '/home/quickaddpatient',
  '/home/checkduplicatephone', '/home/checkduplicatepatient', '/home/patientsearch',
  '/calendar/patientautocomplete', '/calendar/patientnameautocomplete', '/calendar/procedureautocomplete',
  '/calendar/getmobilenumber', '/calendar/getlocation', '/calendar/blockevent', '/calendar/deleteblockevent',
  '/calendar/unblockevent', '/calendar/saveevent', '/calendar/deleteevent', '/calendar/getdiaryevents',
  '/calendar/getdiarysummary', '/calendar/bookpatientappointment', '/calendar/bookappointment',
  '/patient/patientcommunication', '/patient/sendcommunication', '/patient/savepatientnote', '/patient/savebill',
  '/patient/getpendingamount', '/patient/payment', '/patient/addpayment', '/patient/editpayment', '/patient/editbill',
  '/patient/voidbill', '/patient/deletepayment', '/patient/deletebill', '/patient/delete', '/patient/getestimate',
  '/patient/saveestimate', '/patient/activateestimate', '/patient/estimate/convert', '/dental/deleteestimate', '/patient/getmedicalconditionlist',
  '/patient/addpatientmedicalconditionspk', '/patient/editpersonalinformationpk', '/patient/editcontactdetailpk',
  '/patient/editotherinformationpk', '/patient/deactivate', '/patient/deactivatepatient', '/patient/activate',
  '/patient/getclinicalexamination', '/patient/getaddprocedure', '/patient/updateprocedure', '/patient/deleteprocedure', '/patient/getaddprescription', '/patient/editprescription', '/patient/deleteprescription', '/patient/applypackage', '/patient/getaddbill',
  '/patient/getaddindoorbill', '/dermatology/getaddbill', '/home/updatebill', '/patient/getpatientnotes',
  '/patient/addpatientlaborder', '/patient/savepatientlaborder', '/patient/addpatientvitals1', '/patient/addpatientfile',
  '/patient/addpatientreport', '/patient/deletepatientfile', '/patient/addpatienttoqueue', '/patient/sendmessage', '/patient/emailconsent',
  '/patient/editconsentlist', '/patient/editotherinformation', '/patient/updatepatientactive', '/patient/getpaymentrequests',
  '/home/getappointmentdetail', '/home/quickconsultationpatientdetails', '/patient/getheaingcentreclinicalexamination',
  '/patient/gethomeopathyclinicalexamination', '/dental/completeconsultation', '/dental/reopenconsultation', '/dental/patientdentalnotesupper',
  '/dental/patientdentalnoteslower', '/dental/deletearchnote', '/dental/conditions', '/dental/getdentalconditions',
  '/dental/patientdentaldetailconditions', '/dental/deletecondition', '/dental/getteethimage', '/dental/addprocedure', '/dental/updateprocedure', '/dental/deleteprocedure', '/dental/addprescription', '/dental/editprescription', '/dental/deleteprescription', '/dental/applypackage',
  '/dental/procedures', '/dental/prescriptionremedies', '/dental/billing', '/dental/previewandprint',
  '/lab/getlabs', '/lab/checkduplicatelab', '/lab/laborders', '/lab/labnameautocomplete', '/lab/addlab', '/lab/updatepartner', '/lab/deletepartner',
  '/lab/quickaddpatient', '/lab/addlaborder', '/lab/updatelaborder', '/lab/updatelaborderstatus', '/lab/deletelaborder',
  '/lab/allotfiles', '/lab/unallotfile',
  '/api/patientconnect/audience', '/patientconnect/templates', '/patientconnect/getbulkpatientcount',
  '/patientconnect/addcredit', '/patientconnect/sendbulkpatientmessage', '/patientconnect/smshistorydetail',
  '/social/showimages', '/home/submitsupport', '/home/getvideos', '/home/videonameautocomplete',
  '/home/videos/save', '/home/videos/delete', '/report/patientreportresult', '/report/patientreportresult1', '/report/export.csv'
]);

function isKnownProtectedRoute(pathname) {
  if (KNOWN_PROTECTED_PATHS.has(pathname)) return true;
  if (STATIC_PAGES[pathname] || SETTINGS_ROUTES[pathname] || PROFILE_SUB_ROUTES[pathname] || PARTIAL_ROUTES[pathname] || REPORT_MODULE_ROUTES[pathname]) {
    return true;
  }
  if (/^\/settings\/[a-z]+\/(add|update|delete|table)$/.test(pathname)) return true;
  if (/^\/settings\/[a-z]+\/row\/[^/]+\/edit$/.test(pathname)) return true;
  if (/^\/settings\/[a-z]+\/row\/[^/]+$/.test(pathname)) return true;
  if (/^\/api\/patients\/[^/]+\/summary$/.test(pathname)) return true;
  if (pathname.startsWith('/social/image') || pathname.includes('/content/images/social/') || pathname.includes('/uploads/imagecategories/')) {
    return true;
  }
  return false;
}

const REPORT_MODULE_ROUTES = {
  '/report/patientreport': 'patient',
  '/report/appointmentreport': 'appointment',
  '/report/billingreport': 'billing',
  '/report/financialreport': 'financial',
  '/report/paymentreport': 'payment',
  '/report/labreport': 'lab',
  '/report/consultationreport': 'consultation',
  '/report/expensereport': 'expense',
  '/report/inventory': 'inventory',
  '/report/patientcheckinreport': 'checkin',
  '/report/followupsreport': 'followups',
  '/report/referralreport': 'referral'
};

const SOCIAL_NICE_MAP = {
  'independence day': 'Happy Independence Day',
  'world environment day': 'World Environment Day',
  'ganesh chathurthi': 'Ganesh Chaturthi',
  'ganesh chaturthi': 'Ganesh Chaturthi',
  'akshay tritiya': 'Akshay Tritiya',
  'eid mubarak': 'Eid Mubarak',
  'janmashtami': 'Happy Janmashtami',
  'uttarayan': 'Happy Uttarayan',
  'world health day': 'World Health Day',
  'diwali': 'Happy Diwali',
  'happy new year': 'Happy New Year',
  'republic day': 'Happy Republic Day'
};

const DENTAL_CONDITION_MAP = {
  '1': 'Caries', '2': 'Fracture', '3': 'Mobility', '4': 'Root Stump', '5': 'Missing Tooth',
  '6': 'Abrasion', '7': 'Attrition', '8': 'Impacted', '9': 'Supra Erupted', '10': 'Periapical Abscess'
};

const TINY_TRANSPARENT_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

const PLACEHOLDER_SVG_CACHE = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="${getTokenColor('--ui-teal', 'rgb(11, 100, 102)', TOKENS_CSS)}"/></svg>`;

async function sha256Hex(bytes) {
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildSafeContentDisposition(rawName, asAttachment = false) {
  const safeName = sec.sanitizeFilename(rawName || 'file').replace(/["\\;\r\n]/g, '_') || 'file';
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_') || 'file';
  const mode = asAttachment ? 'attachment' : 'inline';
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}

async function handleMultipartPatientFileUpload({ request, env, d1, tenantId, patient, defaultKind = 'file', fd = null }) {
  if (!fd) {
    const cl = parseInt(request.headers.get('content-length') || '0', 10);
    if (Number.isFinite(cl) && cl > MAX_MULTIPART_BYTES) {
      return { status: 413, body: { ok: false, error: 'Upload exceeds 21 MB multipart request limit.' } };
    }
    try {
      fd = await request.formData();
    } catch {
      return { status: 400, body: { ok: false, error: 'Invalid multipart form-data upload.' } };
    }
  }

  let totalBytes = 0;
  for (const [, val] of fd.entries()) {
    if (typeof val === 'string') totalBytes += val.length;
    else if (val && typeof val.size === 'number') totalBytes += val.size;
  }
  if (totalBytes > MAX_MULTIPART_BYTES) {
    return { status: 413, body: { ok: false, error: 'Upload exceeds 21 MB multipart request limit.' } };
  }

  if (!env || !env.CLINIC_FILES) {
    return { status: 503, body: { ok: false, error: 'Cloudflare R2 file storage (CLINIC_FILES) is not configured.' } };
  }

  const fileEntry = fd.get('file');
  if (!fileEntry || typeof fileEntry === 'string' || typeof fileEntry.arrayBuffer !== 'function' || fileEntry.size <= 0) {
    return { status: 400, body: { ok: false, error: 'Please select a non-empty PNG, JPEG, WebP, or PDF file.' } };
  }
  if (fileEntry.size > MAX_UPLOAD_FILE_BYTES) {
    return { status: 413, body: { ok: false, error: 'File exceeds the 20 MB maximum file size.' } };
  }

  const bytes = new Uint8Array(await fileEntry.arrayBuffer());
  if (bytes.byteLength <= 0) {
    return { status: 400, body: { ok: false, error: 'Uploaded file is empty.' } };
  }
  if (bytes.byteLength > MAX_UPLOAD_FILE_BYTES) {
    return { status: 413, body: { ok: false, error: 'File exceeds the 20 MB maximum file size.' } };
  }

  const fmt = sec.detectSafeFileFormat(bytes, fileEntry.type, fileEntry.name);
  if (!fmt.ok) {
    return { status: 415, body: { ok: false, error: fmt.error } };
  }

  const usedBytes = await db.getTenantFileUsageBytes(d1, tenantId);
  if (usedBytes + bytes.byteLength > TENANT_FILE_QUOTA_BYTES) {
    return {
      status: 413,
      body: {
        ok: false,
        error: 'Clinic file storage quota (250 MB) exceeded. Delete unused files to free space.',
        usedBytes,
        quotaBytes: TENANT_FILE_QUOTA_BYTES
      }
    };
  }

  let thumbBytes = null;
  let thumbFmt = null;
  const thumbEntry = fd.get('thumb');
  if (thumbEntry && typeof thumbEntry !== 'string' && typeof thumbEntry.arrayBuffer === 'function' && thumbEntry.size > 0) {
    if (thumbEntry.size > MAX_THUMB_BYTES) {
      return { status: 413, body: { ok: false, error: 'Thumbnail exceeds 512 KB limit.' } };
    }
    const tb = new Uint8Array(await thumbEntry.arrayBuffer());
    if (tb.byteLength > MAX_THUMB_BYTES) {
      return { status: 413, body: { ok: false, error: 'Thumbnail exceeds 512 KB limit.' } };
    }
    const tf = sec.detectSafeFileFormat(tb, thumbEntry.type, thumbEntry.name || 'thumb.webp');
    if (!tf.ok || !tf.isImage) {
      return { status: 415, body: { ok: false, error: 'Thumbnail must be a valid PNG, JPEG, or WebP image.' } };
    }
    thumbBytes = tb;
    thumbFmt = tf;
  }

  const sha256 = await sha256Hex(bytes);
  const fileId = db.newId();
  const r2Key = `t/${tenantId}/p/${patient.id}/${fileId}`;
  const thumbR2Key = thumbBytes ? `t/${tenantId}/p/${patient.id}/${fileId}-thumb` : '';

  await env.CLINIC_FILES.put(r2Key, bytes, {
    httpMetadata: { contentType: fmt.mime },
    customMetadata: { tenantId, patientId: patient.id, fileId, sha256 }
  });
  if (thumbR2Key) {
    try {
      await env.CLINIC_FILES.put(thumbR2Key, thumbBytes, {
        httpMetadata: { contentType: thumbFmt.mime },
        customMetadata: { tenantId, patientId: patient.id, fileId }
      });
    } catch (thumbErr) {
      await db.deleteR2KeysSafe(env.CLINIC_FILES, [r2Key]);
      throw thumbErr;
    }
  }

  const kind = sec.clampString(fd.get('kind') || defaultKind || 'file', 30).toLowerCase() === 'report' ? 'report' : 'file';
  const safeFileName = sec.sanitizeFilename(fileEntry.name || `upload.${fmt.ext}`);
  const title = sec.clampString(fd.get('title') || safeFileName || 'Clinical Record', 160);
  const category = sec.clampString(fd.get('category') || (kind === 'report' ? 'Report' : (fmt.isImage ? 'Radiograph' : 'Lab PDF')), 60);
  const tooth = sec.clampString(fd.get('tooth') || '', 60);
  const notes = sec.clampString(fd.get('notes') || '', 500);
  const entry = {
    id: fileId,
    kind,
    date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
    title,
    fileName: safeFileName,
    notes,
    mimeType: fmt.mime,
    uploadedAt: new Date().toISOString(),
    r2Key,
    thumbR2Key,
    sizeBytes: bytes.byteLength,
    sha256,
    category,
    tooth
  };

  let allFiles;
  try {
    allFiles = await mut.savePatientFile(d1, tenantId, patient.id, entry, true);
  } catch (dbErr) {
    await db.deleteR2KeysSafe(env.CLINIC_FILES, [r2Key, thumbR2Key]);
    throw dbErr;
  }

  const savedFile = allFiles.find((f) => f.id === fileId) || db.rowToFile({
    ...entry,
    patient_id: patient.id,
    file_name: safeFileName,
    mime_type: fmt.mime,
    uploaded_at: entry.uploadedAt,
    r2_key: r2Key,
    thumb_r2_key: thumbR2Key,
    size_bytes: bytes.byteLength
  });
  return {
    status: 200,
    body: {
      ok: true,
      message: 'File uploaded.',
      file: savedFile,
      items: allFiles,
      usedBytes: usedBytes + bytes.byteLength,
      quotaBytes: TENANT_FILE_QUOTA_BYTES
    }
  };
}

function formatDateAndTime(a) {
  return `${store.formatDisplayDate(a.date)} ${a.time}`;
}

function attachBookmarkCookie(response, d1, incomingBookmark, isHttps) {
  if (!response || !d1 || typeof d1.getBookmark !== 'function') return response;
  const nextBookmark = d1.getBookmark();
  if (!nextBookmark || nextBookmark === incomingBookmark) return response;
  const cookieVal = `${D1_BOOKMARK_COOKIE}=${nextBookmark}; Path=/; HttpOnly; SameSite=Lax; Max-Age=300${isHttps ? '; Secure' : ''}`;
  try {
    response.headers.append('Set-Cookie', cookieVal);
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.append('Set-Cookie', cookieVal);
    return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
  }
}

function renderOnboardingHtml(account, errorMsg = '', { openPasswordDetails = false } = {}) {
  let html = readPage('doctor_onboarding.html');
  const b1 = (account.branches && account.branches[0] && account.branches[0].name) || '';
  const b2 = (account.branches && account.branches[1] && account.branches[1].name) || '';
  const errHtml = errorMsg
    ? `<div class="alert alert-danger mb-3" role="alert">${esc(errorMsg)}</div>`
    : '';
  html = html
    .replace('<!-- ONBOARD_LOGIN_ID -->', esc(account.loginId || ''))
    .replace('<!-- ONBOARD_ERROR -->', errHtml)
    .replace('<!-- ONBOARD_DOCTOR_NAME -->', esc(account.doctorName || ''))
    .replace('<!-- ONBOARD_CLINIC_NAME -->', esc(account.clinicName || ''))
    .replace('<!-- ONBOARD_QUALIFICATION -->', esc(account.qualification || ''))
    .replace('<!-- ONBOARD_REG_NO -->', esc(account.registrationNo || ''))
    .replace('<!-- ONBOARD_PHONE -->', esc(account.phone || ''))
    .replace('<!-- ONBOARD_EMAIL -->', esc(account.email || ''))
    .replace('<!-- ONBOARD_BRANCH1 -->', esc(b1))
    .replace('<!-- ONBOARD_BRANCH2 -->', esc(b2))
    .replace('<!-- ONBOARD_CITY -->', esc(account.city || ''))
    .replace('<!-- ONBOARD_STATE -->', esc(account.state || ''))
    .replace('<!-- ONBOARD_ADDRESS -->', esc(account.address || ''));
  const spec = String(account.specialization || '').trim();
  if (spec) {
    const optNeedle = `<option value="${esc(spec)}">`;
    if (html.includes(optNeedle)) html = html.replace(optNeedle, `<option value="${esc(spec)}" selected>`);
  }
  const curCode = store.normalizeCurrencyCode(account.currencyCode || store.DEFAULT_CURRENCY_CODE);
  const curOptNeedle = `<option value="${esc(curCode)}">`;
  if (html.includes(curOptNeedle)) html = html.replace(curOptNeedle, `<option value="${esc(curCode)}" selected>`);
  html = html.replace('<!-- ONBOARD_CURRENCY_CODE -->', esc(curCode));
  if (openPasswordDetails) {
    html = html.replace('<details class="mb-4', '<details open class="mb-4');
  }
  return html;
}

function buildBranchesFromProfileBody(body, existingBranches = []) {
  const city = sec.clampString(body.city || '', 60);
  const phone = sec.clampString(body.phone || '', 20);
  if (Array.isArray(body.branches) && body.branches.length) {
    const parsed = body.branches
      .map((item, i) => {
        const rawName = typeof item === 'string' ? item : (item && item.name);
        const name = sec.clampString(rawName || '', 120);
        if (!name) return null;
        const prev = existingBranches && existingBranches[i];
        return {
          id: sec.clampString((typeof item === 'object' && item && item.id) || (prev && prev.id) || `loc-${i + 1}`, 40),
          code: sec.clampString((typeof item === 'object' && item && item.code) || (prev && prev.code) || `LOC-0${i + 1}`, 20),
          name,
          city: sec.clampString((typeof item === 'object' && item && item.city) || city, 60),
          phone: sec.clampString((typeof item === 'object' && item && item.phone) || phone, 20),
          status: i === 0 ? 'Primary Active' : 'Active Branch'
        };
      })
      .filter(Boolean);
    if (parsed.length) return parsed;
  }
  const b1 = sec.clampString(body.branch1Name || body.branch1 || body.address || 'Main Clinic', 120);
  const b2 = sec.clampString(body.branch2Name || body.branch2 || '', 120);
  const prev1 = existingBranches && existingBranches[0];
  const prev2 = existingBranches && existingBranches[1];
  const branches = [{
    id: (prev1 && prev1.id) || 'loc-1',
    code: (prev1 && prev1.code) || 'LOC-01',
    name: b1 || 'Main Clinic',
    city,
    phone,
    status: 'Primary Active'
  }];
  if (b2) {
    branches.push({
      id: (prev2 && prev2.id) || 'loc-2',
      code: (prev2 && prev2.code) || 'LOC-02',
      name: b2,
      city,
      phone,
      status: 'Active Branch'
    });
  }
  if (Array.isArray(existingBranches) && existingBranches.length > 2) {
    for (const extra of existingBranches.slice(2)) {
      if (extra && extra.name) branches.push(extra);
    }
  }
  return branches;
}

function buildDashboardKpiStripHtml(kpis, doctorMeta) {
  const k = kpis || {};
  const curCode = (doctorMeta && doctorMeta.currencyCode) || store.DEFAULT_CURRENCY_CODE;
  const pendingVal = store.roundForCurrency(k.totalPending || 0, curCode);
  const collectedVal = store.roundForCurrency(k.totalCollected || 0, curCode);
  const todayCollectedVal = store.roundForCurrency(k.todayCollected || 0, curCode);
  const locAttr = esc(k.locationId || 'all');
  const hasDue = pendingVal > 0;
  return `<section class="ui-kpi-strip" id="dentagramDashboardKpis" data-location-id="${locAttr}" data-currency="${esc(curCode)}" aria-label="Clinic summary metrics">
    <a class="ui-kpi-cell" href="/home/search" aria-label="Open patient directory">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Active patients</span>
        <span class="ui-kpi-ico" aria-hidden="true"><i class="fas fa-users"></i></span>
      </div>
      <span class="ui-kpi-value" data-kpi="activePatients">${esc(k.activePatients || 0)}</span>
      <span class="ui-kpi-sub"><span>Patient directory</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell" href="/calendar/index" aria-label="Open clinic calendar">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Today&rsquo;s appointments</span>
        <span class="ui-kpi-ico" aria-hidden="true"><i class="fas fa-calendar-check"></i></span>
      </div>
      <span class="ui-kpi-value" data-kpi="todayAppointments">${esc(k.todayAppointments || 0)}</span>
      <span class="ui-kpi-sub"><span>Open calendar</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell" href="/report/reports?module=billing" aria-label="Open billing and cashbook">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Total collected</span>
        <span class="ui-kpi-ico ui-kpi-ico-ok" aria-hidden="true"><i class="fas fa-money-bill-alt"></i></span>
      </div>
      <span class="ui-kpi-value ui-kpi-value-ok" data-kpi="totalCollected">${esc(store.formatMoney(collectedVal, curCode))}</span>
      <span class="ui-kpi-sub"><span data-kpi="todayCollected">Today: ${esc(store.formatMoney(todayCollectedVal, curCode))}</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell${hasDue ? ' ui-kpi-cell-action' : ''}" href="/report/reports?module=billing&amp;pendingOnly=1" aria-label="${hasDue ? 'Collect overdue patient balances' : 'Open billing reports'}">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Pending balance</span>
        <span class="ui-kpi-ico${hasDue ? ' ui-kpi-ico-warn' : ''}" aria-hidden="true"><i class="fas fa-${hasDue ? 'exclamation-circle' : 'check-circle'}"></i></span>
      </div>
      <span class="ui-kpi-value${hasDue ? ' ui-kpi-value-warn' : ''}" data-kpi="totalPending">${esc(store.formatMoney(pendingVal, curCode))}</span>
      <span class="ui-kpi-sub"><span>${hasDue ? 'Collect overdue dues' : 'All settled'}</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
  </section>`;
}

async function handleStaticAssets(request, env, parsedUrl, pathname) {
  if (
    pathname.startsWith('/api/') ||
    pathname.startsWith('/report/') ||
    pathname.startsWith('/social/image') ||
    pathname.includes('/content/images/social/') ||
    pathname.includes('/uploads/imagecategories/')
  ) return null;

  if (env.ASSETS) {
    const extMatch = pathname.match(/\.([a-z0-9]+)$/i);
    if (extMatch) {
      const directResp = await env.ASSETS.fetch(request);
      if (directResp.status !== 404) return directResp;
      const baseName = (pathname.split('/').pop() || '').toLowerCase();
      const mapped = STATIC_BASENAME_MAP[baseName];
      if (mapped) {
        const mappedUrl = new URL(mapped, parsedUrl.origin);
        const mappedResp = await env.ASSETS.fetch(new Request(mappedUrl.toString(), { method: 'GET' }));
        if (mappedResp.status !== 404) return mappedResp;
      }
    }
  }

  if (/\.(png|jpg|jpeg|gif|ico|svg|css|js)$/i.test(pathname)) {
    const ext = `.${pathname.split('.').pop().toLowerCase()}`;
    if (ext === '.svg') {
      return new Response(PLACEHOLDER_SVG_CACHE, {
        status: 200,
        headers: { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'public, max-age=3600' }
      });
    }
    if (ext === '.js' || ext === '.css') {
      return new Response('', {
        status: 200,
        headers: { 'Content-Type': MIME[ext], 'Cache-Control': 'public, max-age=3600' }
      });
    }
    return new Response(TINY_TRANSPARENT_PNG, {
      status: 200,
      headers: { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=3600' }
    });
  }
  return null;
}

function renderLegalPageHtml({ title, updated, otherHref, otherLabel, bodyHtml }) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex, nofollow">
  <title>${esc(title)} — Dentagram</title>
  <style>
    *, *::before, *::after { box-sizing: border-box; }
    body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #f8fafc; color: #0f172a; line-height: 1.6; overflow-x: hidden; }
    .skip { position: absolute; left: -9999px; top: 0; background: #0B6466; color: #fff; padding: 10px 14px; font-weight: 600; text-decoration: none; }
    .skip:focus { left: 12px; top: 12px; z-index: 10; border-radius: 6px; }
    .wrap { max-width: 760px; margin: 0 auto; padding: 20px 16px 40px; }
    .topbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 8px; margin-bottom: 16px; }
    .brand { font-size: 1.125rem; font-weight: 700; color: #0B6466; letter-spacing: -0.01em; }
    .nav-link { display: inline-flex; align-items: center; min-height: 44px; padding: 8px 12px; color: #0B6466; font-weight: 600; font-size: 0.9375rem; text-decoration: none; border-radius: 8px; }
    .nav-link:hover, .nav-link:focus-visible { background: #e6f4f4; text-decoration: underline; outline: 2px solid #0B6466; outline-offset: 2px; }
    main { background: #ffffff; border: 1px solid #e2e8f0; border-radius: 12px; padding: 24px 20px; box-shadow: 0 1px 3px rgba(15, 23, 42, 0.05); overflow-wrap: anywhere; }
    h1 { margin: 0 0 6px; font-size: 1.5rem; line-height: 1.25; color: #0f172a; }
    .meta { margin: 0 0 20px; font-size: 0.875rem; color: #475569; }
    h2 { margin: 20px 0 6px; font-size: 1.0625rem; color: #0B6466; }
    p, li { margin: 0 0 10px; font-size: 0.95rem; color: #1e293b; }
    ul { padding-left: 20px; margin: 0 0 12px; }
    footer { margin-top: 18px; display: flex; flex-wrap: wrap; gap: 12px; align-items: center; justify-content: space-between; font-size: 0.875rem; color: #475569; }
  </style>
</head>
<body>
  <a class="skip" href="#main-content">Skip to main content</a>
  <div class="wrap">
    <header class="topbar">
      <span class="brand">Dentagram</span>
      <nav aria-label="Legal page navigation">
        <a class="nav-link" href="/account/login">&larr; Back to Sign In</a>
      </nav>
    </header>
    <main id="main-content">
      <h1>${esc(title)}</h1>
      <p class="meta">Last updated: ${esc(updated)}</p>
      ${bodyHtml}
    </main>
    <footer>
      <span>&copy; Dentagram Clinic Management</span>
      <a class="nav-link" href="${esc(otherHref)}">${esc(otherLabel)}</a>
    </footer>
  </div>
</body>
</html>`;
}

async function routeRequest(request, env, ctx, parsedUrl) {
  const pathname = parsedUrl.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const query = Object.fromEntries(parsedUrl.searchParams.entries());
  const method = request.method.toUpperCase();
  const activeKey = shell.resolveActiveKeyFromPath(pathname);
  const isHttps = parsedUrl.protocol === 'https:';

  if ((method === 'GET' || method === 'HEAD') && pathname === '/robots.txt') {
    return sec.applySecurityHeaders(
      new Response('User-agent: *\nDisallow: /\n', {
        status: 200,
        headers: {
          'Content-Type': 'text/plain; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        }
      }),
      isHttps,
      { isHtml: false }
    );
  }

  if ((method === 'GET' || method === 'HEAD') && (pathname === '/privacy' || pathname === '/terms')) {
    const isPrivacy = pathname === '/privacy';
    const html = renderLegalPageHtml(isPrivacy ? {
      title: 'Privacy Policy & DPDP Act 2023 Notice',
      updated: 'December 2026',
      otherHref: '/terms',
      otherLabel: 'Terms of Service',
      bodyHtml: `
      <h2>1. Multi-Tenant Clinic Data Isolation</h2>
      <p>Dentagram partitions every clinic workspace by a dedicated tenant identifier. Patient records, appointments, clinical notes, prescriptions, billing ledgers, and clinic settings are strictly isolated and cannot be accessed across clinics.</p>
      <h2>2. Authentication &amp; Security</h2>
      <p>Doctor accounts are protected with PBKDF2-SHA256 password hashing (100,000 iterations), HMAC-SHA256 signed <code>HttpOnly</code> session cookies, brute-force login rate limiting, same-origin CSRF checks, and HTTPS transport security.</p>
      <h2>3. Cloud Storage</h2>
      <p>Clinic operational data is stored in normalized Cloudflare D1 SQLite databases scoped to your clinic tenant.</p>
      <h2>4. Clinic Ownership Under the Indian DPDP Act, 2023</h2>
      <p>Each participating clinic or practitioner acts as the <strong>Data Fiduciary</strong> for its patients' personal and health data and retains full ownership of its records. Dentagram operates solely as a software data processor on the clinic's behalf. Clinics are responsible for obtaining patient notice/consent and fulfilling correction or erasure requests.</p>
      <h2>5. Data Portability &amp; Backups</h2>
      <p>Authorized doctors can export a complete JSON backup of their clinic's records at any time from the Profile page, as well as UTF-8 CSV reports from the Reports module.</p>
      <h2>6. Privacy-Safe Usage Counters &amp; No Third-Party Ad Tracking</h2>
      <p>Dentagram does not embed third-party advertising trackers, cross-site behavioral analytics pixels, or data-brokering scripts. Essential cookies are used solely for authentication and session security. To improve clinic usability, Dentagram records strictly first-party aggregate UI counters (event name, date, device type, and screen-size bucket) scoped to your clinic—never patient names, phone numbers, IDs, clinical notes, or free-text input.</p>`
    } : {
      title: 'Terms of Service',
      updated: 'December 2026',
      otherHref: '/privacy',
      otherLabel: 'Privacy Policy',
      bodyHtml: `
      <h2>1. Clinical Decision-Support Disclaimer</h2>
      <p>Dentagram provides clinic workflow tools, including automated drug-allergy, pregnancy, and interaction alerts. These alerts are informational clinical decision-support aids only and are not a substitute for independent professional medical or dental judgment. The treating practitioner remains solely responsible for all diagnoses, prescriptions, and treatments.</p>
      <h2>2. Clinic Responsibility for Records &amp; Credentials</h2>
      <p>Each clinic and authorized doctor is responsible for safeguarding login credentials, maintaining accurate patient and financial records, and complying with applicable healthcare, taxation, and data-protection regulations (including the Indian DPDP Act, 2023).</p>
      <h2>3. Acceptable Use</h2>
      <p>You agree to use Dentagram solely for lawful clinic management. Unauthorized access attempts, cross-tenant probing, automated abuse, or disruption of service availability are prohibited.</p>
      <h2>4. Availability &amp; Clinic Backups</h2>
      <p>Dentagram is provided on a best-effort cloud availability basis. Clinics are encouraged to periodically export JSON backups from the Profile page for independent archival and continuity.</p>`
    });
    return sec.applySecurityHeaders(
      new Response(method === 'HEAD' ? null : html, {
        status: 200,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'public, max-age=3600'
        }
      }),
      isHttps,
      { isHtml: true }
    );
  }

  // 1. Static Assets (publicly accessible, zero D1 I/O)
  const staticResp = await handleStaticAssets(request, env, parsedUrl, pathname);
  if (staticResp) return sec.applySecurityHeaders(staticResp, isHttps, { isHtml: false });

  // 2. CSRF Same-Origin Protection on all state-changing requests
  if (!sec.isSameOriginMutation(request, parsedUrl)) {
    return sec.applySecurityHeaders(
      sendJson({ ok: false, error: 'Cross-origin request blocked by CSRF protection.' }, 403),
      isHttps
    );
  }

  const cookieHeader = request.headers.get('Cookie');
  const incomingBookmark = auth.getCookieValue(cookieHeader, D1_BOOKMARK_COOKIE);
  const d1 = typeof env.DB.withSession === 'function'
    ? env.DB.withSession(incomingBookmark || 'first-primary')
    : env.DB;

  let activeCurrencyCode = '';
  const finish = (resp, opts = {}) => {
    const ct = String(resp.headers.get('content-type') || '').toLowerCase();
    const isHtml = opts.isHtml !== undefined ? opts.isHtml : ct.includes('text/html');
    const noStore = opts.noStore !== undefined ? opts.noStore : true;
    const frameOptions = opts.frameOptions || 'DENY';
    const csp = opts.csp || '';
    const withBookmark = attachBookmarkCookie(resp, d1, incomingBookmark, isHttps);
    const secured = sec.applySecurityHeaders(withBookmark, isHttps, { isHtml, noStore, frameOptions, csp });
    if (activeCurrencyCode) {
      try { secured.headers.set('X-Dentagram-Currency', activeCurrencyCode); } catch { /* immutable */ }
    }
    return secured;
  };

  // 3. Public Auth Routes (Doctor Login / Logoff & Admin Login / Logout)
  const methodNotAllowed = (allow = 'POST') => new Response(JSON.stringify({ ok: false, error: `Method Not Allowed. Use ${allow}.` }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', Allow: allow, 'Cache-Control': 'no-store' }
  });
  if (pathname === '/account/logoff') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const curSess = await auth.getAuthenticatedSession(request, env);
    if (curSess && curSess.tid) {
      await d1.prepare(`UPDATE doctor_accounts SET token_version = token_version + 1 WHERE id = ?`).bind(String(curSess.tid)).run();
    }
    return finish(redirectResponse('/account/login', auth.buildClearCookie(isHttps)));
  }
  if (pathname === '/account/login' && method !== 'POST') {
    const flash = await auth.parseLoginFlashCookie(request, env.AUTH_SECRET);
    let html = readPage('account_login.html');
    if (flash && flash.u) {
      html = html.replace(
        '<input id="UserName" name="UserName" type="text" class="login-input" value=""',
        `<input id="UserName" name="UserName" type="text" class="login-input" value="${esc(flash.u)}"`
      );
    }
    if (flash && flash.error) {
      const errMsg = flash.error === 'locked'
        ? 'Too many failed sign-in attempts. Please wait 15 minutes and try again.'
        : (flash.error === 'suspended'
          ? 'Your account has been suspended. Please contact the clinic administrator.'
          : 'Invalid Doctor Login ID or password. Please check your credentials and try again.');
      html = html.replace(
        '<div id="loginErrorBanner" class="login-error" role="alert"></div>',
        `<div id="loginErrorBanner" class="login-error is-visible" role="alert">${esc(errMsg)}</div>`
      );
    }
    const resp = sendHtml(html, 200, activeKey, null);
    if (flash) resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
    return finish(resp);
  }
  if (pathname === '/admin/logout') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const curAdmin = await auth.getAuthenticatedAdmin(request, env, d1);
    if (curAdmin) await auth.bumpAdminTokenVersion(d1);
    return finish(redirectResponse('/admin/login', auth.buildAdminClearCookie(isHttps)));
  }
  if (pathname === '/admin/login' && method !== 'POST') {
    return finish(sendStaticPage('admin_login.html', '', null), { isHtml: true, noStore: true });
  }

  // Admin Login POST (with D1 rate limiting)
  if (pathname === '/admin/login' && method === 'POST') {
    const clientIp = sec.getClientIp(request);
    const rateKeys = [`admin_ip:${clientIp}`];
    const rl = await auth.checkRateLimit(d1, rateKeys);
    if (!rl.allowed) return finish(redirectResponse('/admin/login?error=locked'));

    const body = await parseBody(request);
    const res = await auth.verifyAdminPassword(body.Password || body.password, env);
    if (res.misconfigured) {
      console.error(JSON.stringify({ message: 'admin auth misconfigured: missing ADMIN_PASSWORD/CLINIC_PASSWORD or AUTH_SECRET' }));
      return finish(sendPlain('Server authentication secrets are not configured.', 500));
    }
    if (!res.ok) {
      await auth.recordFailedLogin(d1, rateKeys);
      return finish(redirectResponse('/admin/login?error=1'));
    }
    await auth.clearRateLimit(d1, rateKeys);
    const adminTv = await auth.getAdminTokenVersion(d1);
    const token = await auth.createAdminSessionToken(env, adminTv);
    return finish(redirectResponse('/admin/doctors', auth.buildAdminSessionCookie(token, isHttps)));
  }

  // 4. Super Admin Portal Routes (/admin/doctors & /api/admin/*)
  if (pathname === '/admin/doctors' || pathname.startsWith('/api/admin/')) {
    const adminSession = await auth.getAuthenticatedAdmin(request, env, d1);
    if (!adminSession) {
      if (pathname.startsWith('/api/')) return finish(sendJson({ ok: false, error: 'Admin authentication required' }, 401));
      return finish(redirectResponse('/admin/login'));
    }

    if (pathname === '/admin/doctors') {
      return finish(sendStaticPage('admin_doctors.html', '', null), { isHtml: true, noStore: true });
    }
    if (pathname === '/api/admin/doctors' && method === 'GET') {
      const doctors = await db.listDoctorAccountsWithStats(d1);
      return finish(sendJson({ ok: true, count: doctors.length, doctors }));
    }
    if (pathname === '/api/admin/doctors' && method === 'POST') {
      const body = await parseBody(request);
      const rawLoginId = String(body.loginId || body.username || '').trim();
      if (!/^[a-zA-Z0-9._@-]{3,64}$/.test(rawLoginId)) {
        return finish(sendJson({ ok: false, error: 'Login ID must be 3–64 characters using only letters, numbers, and . _ @ - (no spaces or special characters).' }, 400));
      }
      const loginId = rawLoginId;
      const password = String(body.password || '').trim() || auth.generateStrongPassword(12);
      if (password.length < 8 || password.length > 128) {
        return finish(sendJson({ ok: false, error: 'Password must be between 8 and 128 characters.' }, 400));
      }
      const existing = await d1.prepare(`SELECT id FROM doctor_accounts WHERE login_id = ? COLLATE NOCASE LIMIT 1`).bind(loginId).first();
      if (existing) {
        return finish(sendJson({ ok: false, error: `Login ID "${loginId}" already exists. Choose a unique Login ID.` }, 409));
      }
      const passwordHash = await auth.hashPassword(password);
      const doctor = await db.createDoctorAccount(d1, {
        loginId,
        passwordHash,
        email: sec.clampString(body.email || '', 120),
        doctorName: sec.clampString(body.doctorName || '', 100),
        clinicName: sec.clampString(body.clinicName || '', 120),
        phone: sec.clampString(body.phone || '', 20)
      });
      return finish(sendJson({ ok: true, doctor, initialPassword: password }));
    }
    if (pathname === '/api/admin/doctors/reset-password' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 64);
      const nextPw = String(body.password || '').trim() || auth.generateStrongPassword(12);
      if (!id || nextPw.length < 8) return finish(sendJson({ ok: false, error: 'Valid doctor ID and password (min 8 chars) required.' }, 400));
      const hash = await auth.hashPassword(nextPw);
      const updated = await db.updateDoctorPassword(d1, id, hash);
      if (!updated) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
      return finish(sendJson({ ok: true, doctor: updated, newPassword: nextPw }));
    }
    if (pathname === '/api/admin/doctors/status' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 64);
      if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
      const updated = await db.setDoctorStatus(d1, id, body.status || 'Active');
      if (!updated) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
      return finish(sendJson({ ok: true, doctor: updated }));
    }
    if (pathname === '/api/admin/doctors/delete' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 64);
      if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
      const existing = await db.getDoctorAccountById(d1, id);
      if (!existing) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
      await db.deleteDoctorAccount(d1, id, env && env.CLINIC_FILES);
      return finish(sendJson({ ok: true, deletedId: id }));
    }
    const adminDocDeleteMatch = pathname.match(/^\/api\/admin\/doctors\/([^/]+)$/);
    if (adminDocDeleteMatch && method === 'DELETE') {
      const id = sec.clampString(decodeURIComponent(adminDocDeleteMatch[1] || ''), 64);
      if (!id) return finish(sendJson({ ok: false, error: 'Doctor ID is required.' }, 400));
      const existing = await db.getDoctorAccountById(d1, id);
      if (!existing) return finish(sendJson({ ok: false, error: 'Doctor account not found.' }, 404));
      await db.deleteDoctorAccount(d1, id, env && env.CLINIC_FILES);
      return finish(sendJson({ ok: true, deletedId: id }));
    }
    return finish(sendJson({ ok: false, error: 'Admin endpoint not found' }, 404));
  }

  // 5. Doctor Login POST (PBKDF2-SHA256 + D1 rate limiting + Onboarding redirect)
  if (pathname === '/account/login' && method === 'POST') {
    const body = await parseBody(request);
    const loginIdent = sec.clampString(body.UserName || body.username || body.loginId || body.email || '', 120);
    const password = String(body.Password || body.password || '');
    const rawReturnUrl = String(body.returnUrl || query.returnUrl || '').trim();
    const safeReturnPath = (rawReturnUrl && rawReturnUrl.startsWith('/') && !rawReturnUrl.startsWith('//') && rawReturnUrl.charAt(1) !== '\\' && !rawReturnUrl.startsWith('/account/') && !rawReturnUrl.startsWith('/admin/'))
      ? rawReturnUrl
      : '';
    const failRedirect = safeReturnPath
      ? `/account/login?returnUrl=${encodeURIComponent(safeReturnPath)}`
      : '/account/login';
    const clientIp = sec.getClientIp(request);
    const rateKeys = [`ip:${clientIp}`, loginIdent ? `acct:${loginIdent.toLowerCase()}` : ''].filter(Boolean);

    const rl = await auth.checkRateLimit(d1, rateKeys);
    if (!rl.allowed) {
      if (isJsonRequest(request, query)) {
        return finish(sendJson({ ok: false, error: 'Too many failed attempts. Try again later.', retryAfter: rl.retryAfter }, 429));
      }
      return finish(redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'locked', u: loginIdent }, isHttps, env.AUTH_SECRET)));
    }

    const res = await auth.verifyDoctorCredentials(d1, loginIdent, password, env);
    if (res.misconfigured) {
      console.error(JSON.stringify({ message: 'doctor auth misconfigured: missing AUTH_SECRET' }));
      return finish(sendPlain('Server authentication secret is not configured.', 500));
    }
    if (res.suspended) {
      const suspMsg = 'Your account has been suspended. Please contact the clinic administrator.';
      return finish(isJsonRequest(request, query)
        ? sendJson({ ok: false, suspended: true, error: suspMsg }, 403)
        : redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'suspended', u: loginIdent }, isHttps, env.AUTH_SECRET)));
    }
    if (!res.ok) {
      await auth.recordFailedLogin(d1, rateKeys);
      return finish(isJsonRequest(request, query)
        ? sendJson({ ok: false, error: 'Invalid credentials' }, 401)
        : redirectResponse(failRedirect, await auth.buildLoginFlashCookie({ error: 'invalid', u: loginIdent }, isHttps, env.AUTH_SECRET)));
    }

    await auth.clearRateLimit(d1, rateKeys);
    await db.touchDoctorLastLogin(d1, res.account.id);
    const token = await auth.createSessionToken(res.account, env.AUTH_SECRET);
    const nextPath = res.account.profile_completed ? (safeReturnPath || '/home/index') : '/onboarding/profile';
    if (isJsonRequest(request, query)) {
      const resp = sendJson({ ok: true, redirect: nextPath, profileCompleted: Boolean(res.account.profile_completed) });
      resp.headers.append('Set-Cookie', auth.buildSessionCookie(token, isHttps));
      resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
      return finish(resp);
    }
    const resp = redirectResponse(nextPath, auth.buildSessionCookie(token, isHttps));
    resp.headers.append('Set-Cookie', auth.buildClearLoginFlashCookie(isHttps));
    return finish(resp);
  }

  // 6. Authenticated Doctor Gate & Tenant Resolution
  const session = await auth.getAuthenticatedSession(request, env);
  if (!session || !session.tid) {
    if (!pathname.startsWith('/api/') && !isKnownProtectedRoute(pathname)) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, null), 404, activeKey, null));
    }
    if (isApiOrAjaxRequest(request, pathname, query)) {
      return finish(sendJson({ ok: false, error: 'Authentication required' }, 401));
    }
    const targetPath = `${parsedUrl.pathname}${parsedUrl.search || ''}`;
    const loginDest = (targetPath && targetPath !== '/' && targetPath !== '/home' && !targetPath.startsWith('/account/'))
      ? `/account/login?returnUrl=${encodeURIComponent(targetPath)}`
      : '/account/login';
    return finish(redirectResponse(loginDest));
  }

  const doctorAccount = await db.getDoctorAccountById(d1, session.tid);
  if (
    !doctorAccount ||
    String(doctorAccount.status).toLowerCase() !== 'active' ||
    Number(doctorAccount.tokenVersion) !== Number(session.tv)
  ) {
    const clearCookie = auth.buildClearCookie(isHttps);
    if (isApiOrAjaxRequest(request, pathname, query)) {
      const resp = sendJson({ ok: false, error: 'Session expired or revoked' }, 401);
      resp.headers.append('Set-Cookie', clearCookie);
      return finish(resp);
    }
    return finish(redirectResponse('/account/login', clearCookie));
  }

  // STRICT TENANT ISOLATION KEY — derived exclusively from verified HMAC session + DB check!
  const tenantId = doctorAccount.id;
  const hasFileStorage = Boolean(env && env.CLINIC_FILES);
  const doctorMeta = {
    ...db.accountToDoctorMeta(doctorAccount),
    r2Enabled: hasFileStorage,
    hasFileStorage
  };
  activeCurrencyCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;

  // Enforce POST-only policy centrally for all strictly-mutating routes
  if (router.isPostOnlyRoute(pathname) && method !== 'POST') {
    return finish(methodNotAllowed('POST'));
  }

  // 7. Doctor Onboarding & Profile Setup Routes (separate page after first login!)
  if (pathname === '/onboarding/profile') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const doctorName = sec.clampString(body.doctorName || '', 100);
      const clinicName = sec.clampString(body.clinicName || '', 120);
      const newPw = String(body.newPassword || '').trim();
      const confirmPw = String(body.confirmPassword || '').trim();
      const draftAccount = {
        ...doctorAccount,
        doctorName,
        clinicName,
        qualification: sec.clampString(body.qualification || '', 100),
        registrationNo: sec.clampString(body.registrationNo || '', 60),
        specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
        phone: sec.clampString(body.phone || '', 20),
        email: sec.clampString(body.email || '', 120),
        address: sec.clampString(body.address || '', 200),
        city: sec.clampString(body.city || '', 60),
        state: sec.clampString(body.state || '', 60),
        currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : (doctorAccount.currencyCode || store.DEFAULT_CURRENCY_CODE),
        branches: [
          { id: 'loc-1', name: sec.clampString(body.branch1Name || body.branch1 || '', 120) },
          ...(sec.clampString(body.branch2Name || body.branch2 || '', 120) ? [{ id: 'loc-2', name: sec.clampString(body.branch2Name || body.branch2 || '', 120) }] : [])
        ]
      };
      if (!doctorName || !clinicName) {
        return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Please enter both Doctor Full Name and Clinic Name.'), 400, '', null));
      }
      if (draftAccount.phone && draftAccount.phone.replace(/\D/g, '').length < 10) {
        return finish(sendHtml(renderOnboardingHtml(draftAccount, 'Please enter a valid clinic contact phone number with at least 10 digits.'), 400, '', null));
      }
      if (newPw) {
        if (newPw.length < 8) {
          return finish(sendHtml(renderOnboardingHtml(draftAccount, 'New password must be at least 8 characters.', { openPasswordDetails: true }), 400, '', null));
        }
        if (newPw !== confirmPw) {
          return finish(sendHtml(renderOnboardingHtml(draftAccount, 'New password and confirmation do not match.', { openPasswordDetails: true }), 400, '', null));
        }
      }
      await db.updateDoctorProfile(d1, tenantId, {
        doctorName,
        clinicName,
        qualification: sec.clampString(body.qualification || '', 100),
        registrationNo: sec.clampString(body.registrationNo || '', 60),
        specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
        phone: sec.clampString(body.phone || '', 20),
        email: sec.clampString(body.email || '', 120),
        address: sec.clampString(body.address || '', 200),
        city: sec.clampString(body.city || '', 60),
        state: sec.clampString(body.state || '', 60),
        currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : undefined,
        branches: buildBranchesFromProfileBody(body, doctorAccount.branches)
      });
      if (body.currencyCode) activeCurrencyCode = store.normalizeCurrencyCode(body.currencyCode);
      let refreshedCookie = null;
      if (newPw) {
        const hash = await auth.hashPassword(newPw);
        const updatedAcc = await db.updateDoctorPassword(d1, tenantId, hash);
        const freshToken = await auth.createSessionToken(updatedAcc, env.AUTH_SECRET);
        refreshedCookie = auth.buildSessionCookie(freshToken, isHttps);
      }
      return finish(redirectResponse('/home/index', refreshedCookie));
    }
    return finish(sendHtml(renderOnboardingHtml(doctorAccount), 200, '', null));
  }

  // Redirect un-onboarded doctors on full HTML navigations straight to /onboarding/profile
  if (
    !doctorAccount.profileCompleted &&
    method === 'GET' &&
    !isApiOrAjaxRequest(request, pathname, query) &&
    !pathname.startsWith('/social/image') &&
    pathname !== '/home/profile'
  ) {
    return finish(redirectResponse('/onboarding/profile'));
  }

  // Doctor Profile & Messaging Status APIs
  if (pathname === '/api/doctor/me') {
    return finish(sendJson({
      ok: true,
      doctor: doctorMeta,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      hasFileStorage,
      messaging: messaging.getMessagingCapabilities(env)
    }));
  }
  if (pathname === '/api/profile/update' && method === 'POST') {
    const body = await parseBody(request);
    const doctorName = sec.clampString(body.doctorName || '', 100);
    const clinicName = sec.clampString(body.clinicName || '', 120);
    if (!doctorName || !clinicName) {
      return finish(sendJson({ ok: false, error: 'Doctor name and clinic name are required.' }, 400));
    }
    const updPhone = sec.clampString(body.phone || '', 20);
    if (updPhone && updPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid clinic contact phone number with at least 10 digits.' }, 400));
    }
    const updated = await db.updateDoctorProfile(d1, tenantId, {
      doctorName,
      clinicName,
      qualification: sec.clampString(body.qualification || '', 100),
      registrationNo: sec.clampString(body.registrationNo || '', 60),
      specialization: sec.clampString(body.specialization || 'General Dentistry', 80),
      phone: sec.clampString(body.phone || '', 20),
      email: sec.clampString(body.email || '', 120),
      address: sec.clampString(body.address || '', 200),
      city: sec.clampString(body.city || '', 60),
      state: sec.clampString(body.state || '', 60),
      dialCode: body.dialCode !== undefined ? String(body.dialCode).replace(/\D/g, '').slice(0, 4) : undefined,
      currencyCode: body.currencyCode ? store.normalizeCurrencyCode(body.currencyCode) : undefined,
      branches: buildBranchesFromProfileBody(body, doctorAccount.branches)
    });
    const nextMeta = { ...db.accountToDoctorMeta(updated), r2Enabled: hasFileStorage, hasFileStorage };
    activeCurrencyCode = nextMeta.currencyCode || activeCurrencyCode;
    return finish(sendJson({ ok: true, doctor: nextMeta, dialCode: nextMeta.dialCode, r2Enabled: hasFileStorage, hasFileStorage }));
  }
  if (pathname === '/api/currency') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const rawCode = String(body.currencyCode || body.code || '').trim().toUpperCase();
      if (!store.isSupportedCurrency(rawCode)) {
        return finish(sendJson({ ok: false, error: 'Unsupported currency code.' }, 400));
      }
      const prevCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;
      const nextRates = (body.rates && typeof body.rates === 'object') ? body.rates : (doctorMeta.currencyRates || {});
      const convertExisting = store.parseBool(body.convertExisting, false);
      let convResult = { converted: false, rate: 1 };
      if (convertExisting && prevCode !== rawCode) {
        convResult = await mut.convertTenantCurrencyAmounts(d1, tenantId, prevCode, rawCode, nextRates);
      }
      const saved = await db.saveTenantCurrency(d1, tenantId, { currencyCode: rawCode, rates: nextRates });
      activeCurrencyCode = saved.code;
      const curMeta = store.getCurrencyMeta(saved.code);
      const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), 'all');
      return finish(attachKpiHeader(sendJson({
        ok: true,
        previousCurrencyCode: prevCode,
        currencyCode: saved.code,
        currency: curMeta,
        rates: saved.rates,
        convertedExisting: Boolean(convResult.converted),
        rate: convResult.rate,
        kpis
      }), kpis));
    }
    const curMeta = store.getCurrencyMeta(doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE);
    return finish(sendJson({
      ok: true,
      currencyCode: curMeta.code,
      currency: curMeta,
      currencies: store.SUPPORTED_CURRENCIES,
      rates: doctorMeta.currencyRates || {}
    }));
  }
  if (pathname === '/api/currency/convert') {
    const rawAmt = String(query.amount ?? '').trim();
    const amt = Number(rawAmt);
    if (!rawAmt || !Number.isFinite(amt)) {
      return finish(sendJson({ ok: false, error: 'A valid numeric amount is required.' }, 400));
    }
    const fromCode = String(query.from || doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE).trim().toUpperCase();
    const toCode = String(query.to || 'USD').trim().toUpperCase();
    if (!store.isSupportedCurrency(fromCode) || !store.isSupportedCurrency(toCode)) {
      return finish(sendJson({ ok: false, error: 'Unsupported currency code.' }, 400));
    }
    const result = store.convertCurrency(amt, fromCode, toCode, doctorMeta.currencyRates || {});
    return finish(sendJson({ ok: true, ...result }));
  }
  if (pathname === '/api/profile/password' && method === 'POST') {
    const body = await parseBody(request);
    const curPw = String(body.currentPassword || '');
    const newPw = String(body.newPassword || '');
    const confirmPw = String(body.confirmPassword || '');
    if (!curPw || newPw.length < 8 || newPw.length > 128) {
      return finish(sendJson({ ok: false, error: 'Enter current password and a new password (min 8 characters).' }, 400));
    }
    if (newPw !== confirmPw) {
      return finish(sendJson({ ok: false, error: 'New password and confirmation do not match.' }, 400));
    }
    const row = await d1.prepare(`SELECT password_hash FROM doctor_accounts WHERE id = ? LIMIT 1`).bind(tenantId).first();
    const ok = row && await auth.verifyPassword(curPw, row.password_hash);
    if (!ok) return finish(sendJson({ ok: false, error: 'Current password is incorrect.' }, 403));
    const hash = await auth.hashPassword(newPw);
    const updatedAcc = await db.updateDoctorPassword(d1, tenantId, hash);
    const freshToken = await auth.createSessionToken(updatedAcc, env.AUTH_SECRET);
    const resp = sendJson({ ok: true, message: 'Password updated.' });
    resp.headers.append('Set-Cookie', auth.buildSessionCookie(freshToken, isHttps));
    return finish(resp);
  }

  // 8. Authenticated Social Posters SVG (Branded dynamically with logged-in doctor's clinic!)
  if (
    pathname.startsWith('/social/image') ||
    pathname.includes('/content/images/social/') ||
    pathname.includes('/uploads/imagecategories/')
  ) {
    let rawDecoded = parsedUrl.pathname;
    try { rawDecoded = decodeURIComponent(parsedUrl.pathname); } catch {}
    const parts = rawDecoded.split('/').filter(Boolean);
    const catIdx = parts.findIndex((seg) => seg.toLowerCase() === 'imagecategories');
    const derivedCat = catIdx >= 0 && parts[catIdx + 1] ? parts[catIdx + 1] : '';
    const rawFile = parts[parts.length - 1] || '';
    const stem = rawFile.replace(/\.(png|jpe?g|gif|svg)$/i, '').trim();
    const isUglyStem = !stem || /^\d+$/.test(stem) || /^(janma|uttaryan|health day|eid mubark|diwali-\d+|happy new year \d+)$/i.test(stem);
    const derivedTitle = isUglyStem
      ? (SOCIAL_NICE_MAP[derivedCat.toLowerCase()] || derivedCat || stem)
      : (SOCIAL_NICE_MAP[stem.toLowerCase()] || stem);
    const svg = generateSocialImageSvg(
      query.title || derivedTitle || derivedCat,
      query.category || derivedCat || 'Dental Care',
      query.kind || '',
      TOKENS_CSS,
      doctorMeta
    );
    return finish(new Response(svg, {
      status: 200,
      headers: {
        'Content-Type': 'image/svg+xml; charset=utf-8',
        'Cache-Control': 'private, no-store, no-cache, must-revalidate',
        'Vary': 'Cookie'
      }
    }), { isHtml: false });
  }

  // 9. D1 Store Backup/Import/Reset & JSON Data APIs (strictly scoped to tenantId!)
  if (pathname === '/api/local-store') {
    const { state, lastSavedAt } = await db.loadFullState(d1, tenantId, doctorMeta);
    state.r2Enabled = Boolean(env && env.CLINIC_FILES);
    return finish(sendJson({
      ok: true,
      version: 2,
      tenantId,
      savedAt: lastSavedAt,
      storePath: `dentagram-d1:${doctorMeta.loginId}`,
      r2Enabled: state.r2Enabled,
      counts: store.getStateCounts(state),
      messaging: messaging.getMessagingCapabilities(env),
      state
    }));
  }
  if (pathname === '/api/local-store/import' && method === 'POST') {
    const cl = parseInt(request.headers.get('content-length') || '0', 10);
    if (Number.isFinite(cl) && cl > MAX_IMPORT_BYTES) {
      return finish(sendJson({ ok: false, error: 'Payload too large' }, 413));
    }
    const rawText = await request.text();
    if (rawText.length > MAX_IMPORT_BYTES) {
      return finish(sendJson({ ok: false, error: 'Payload too large' }, 413));
    }
    if (!rawText.trim()) {
      return finish(sendJson({ ok: false, error: 'Backup file is empty. Existing clinic data was not modified.' }, 400));
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return finish(sendJson({ ok: false, error: 'Invalid JSON backup file. Existing clinic data was not modified.' }, 400));
    }
    const clean = sec.stripProtoPollution(parsed);
    if (!clean || typeof clean !== 'object' || Array.isArray(clean)) {
      return finish(sendJson({ ok: false, error: 'Invalid Dentagram clinic backup format. Existing clinic data was not modified.' }, 400));
    }
    const target = (clean.state && typeof clean.state === 'object' && !Array.isArray(clean.state)) ? clean.state : clean;
    const hasValidSchema = Array.isArray(target.patients) && Array.isArray(target.appointments)
      && (target.patientBills === undefined || (target.patientBills && typeof target.patientBills === 'object' && !Array.isArray(target.patientBills)));
    if (!hasValidSchema) {
      return finish(sendJson({ ok: false, error: 'Invalid Dentagram clinic backup file (missing patients/appointments). Existing clinic data was not modified.' }, 400));
    }
    await db.replaceFullState(d1, tenantId, target, doctorMeta, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/reset' && method === 'POST') {
    await db.replaceFullState(d1, tenantId, store.createEmptyState(doctorMeta), doctorMeta, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/clear-patients' && method === 'POST') {
    await db.clearPatientsData(d1, tenantId, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  const patientFilesApiMatch = pathname.match(/^\/api\/patients\/([^/]+)\/files$/);
  if (patientFilesApiMatch) {
    const rawPid = decodeURIComponent(patientFilesApiMatch[1] || '');
    const patient = await db.getPatientRowByRawId(d1, tenantId, rawPid);
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    if (method === 'GET') {
      const [items, usedBytes] = await Promise.all([
        db.listPatientFiles(d1, tenantId, patient.id),
        db.getTenantFileUsageBytes(d1, tenantId)
      ]);
      const kindFilter = String(query.kind || '').trim().toLowerCase();
      const reportCount = items.filter((f) => f.kind === 'report').length;
      const fileCount = items.length - reportCount;
      const filtered = kindFilter === 'report'
        ? items.filter((f) => f.kind === 'report')
        : (kindFilter === 'file' ? items.filter((f) => f.kind !== 'report') : items);
      return finish(sendJson({
        ok: true,
        patientId: patient.id,
        r2Enabled: Boolean(env && env.CLINIC_FILES),
        quotaBytes: TENANT_FILE_QUOTA_BYTES,
        usedBytes,
        fileCount,
        reportCount,
        items: filtered
      }));
    }
    if (method === 'POST') {
      const ct = String(request.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('multipart/form-data')) {
        return finish(sendJson({ ok: false, error: 'Multipart form-data upload with a file is required.' }, 400));
      }
      const res = await handleMultipartPatientFileUpload({ request, env, d1, tenantId, patient, defaultKind: 'file' });
      return finish(sendJson(res.body, res.status));
    }
    return finish(sendJson({ ok: false, error: 'Method not allowed.' }, 405));
  }

  const fileStreamMatch = pathname.match(/^\/api\/files\/([^/]+)\/(content|thumb)$/);
  if (fileStreamMatch && (method === 'GET' || method === 'HEAD')) {
    const fileId = sec.clampString(decodeURIComponent(fileStreamMatch[1] || ''), 100);
    const mode = fileStreamMatch[2];
    const file = fileId ? await db.getPatientFileById(d1, tenantId, fileId) : null;
    if (!file) return finish(sendJson({ ok: false, error: 'File not found.' }, 404));

    const isThumb = mode === 'thumb';
    const isImage = String(file.mimeType || '').toLowerCase().startsWith('image/');
    const r2Key = isThumb ? (file.thumbR2Key || (isImage ? file.r2Key : '')) : file.r2Key;
    if (!r2Key) {
      return finish(sendJson({ ok: false, error: isThumb ? 'Thumbnail not available.' : 'Binary content is not available for this legacy reference.' }, 404));
    }
    if (!env || !env.CLINIC_FILES) {
      return finish(sendJson({ ok: false, error: 'Cloudflare R2 file storage (CLINIC_FILES) is not configured.' }, 503));
    }
    const obj = await env.CLINIC_FILES.get(r2Key);
    if (!obj) return finish(sendJson({ ok: false, error: 'File object not found in storage.' }, 404));

    const allowedContentTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
    const candidateCt = isThumb
      ? String((obj.httpMetadata && obj.httpMetadata.contentType) || (file.thumbR2Key ? 'image/webp' : file.mimeType) || '').toLowerCase()
      : String(file.mimeType || (obj.httpMetadata && obj.httpMetadata.contentType) || '').toLowerCase();
    const contentType = allowedContentTypes.has(candidateCt) ? candidateCt : 'application/octet-stream';
    const isDownload = !isThumb && String(query.download || '') === '1';
    const isPdfInline = !isThumb && !isDownload && contentType === 'application/pdf';
    const dispName = buildSafeContentDisposition(file.fileName || file.title || 'file', isDownload);

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Content-Disposition', dispName);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    headers.set('Pragma', 'no-cache');
    if (typeof obj.size === 'number') headers.set('Content-Length', String(obj.size));

    const resp = new Response(method === 'HEAD' ? null : obj.body, { status: 200, headers });
    return finish(resp, {
      isHtml: false,
      noStore: true,
      frameOptions: isPdfInline ? 'SAMEORIGIN' : 'DENY',
      csp: isPdfInline ? "default-src 'none'; frame-ancestors 'self'" : ''
    });
  }

  const fileDeleteMatch = pathname.match(/^\/api\/files\/([^/]+)\/delete$/);
  if (fileDeleteMatch && method === 'POST') {
    const fileId = sec.clampString(decodeURIComponent(fileDeleteMatch[1] || ''), 100);
    const delRes = await mut.deletePatientFile(d1, tenantId, fileId, env && env.CLINIC_FILES);
    if (!delRes.ok) return finish(sendJson({ ok: false, error: delRes.error }, delRes.status || 404));
    const usedBytes = await db.getTenantFileUsageBytes(d1, tenantId);
    return finish(sendJson({
      ok: true,
      deletedId: delRes.id,
      patientId: delRes.patientId,
      usedBytes,
      quotaBytes: TENANT_FILE_QUOTA_BYTES
    }));
  }

  if (pathname === '/api/lab/orders' && method === 'GET') {
    const [orders, supRows, patRows] = await Promise.all([
      db.listLabOrdersWithFiles(d1, tenantId),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all(),
      d1.prepare(`SELECT id, full_name, mobile, file_number, age, gender FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tenantId).all()
    ]);
    await hydrateLabDueDates(d1, tenantId, orders);
    const todayDt = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY(env));
    const overdueCount = orders.filter((o) => isLabOrderOverdue(o, todayDt)).length;
    const partners = (supRows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const patients = (patRows.results || []).map((r) => ({
      id: String(r.id),
      fullName: String(r.full_name || ''),
      phone: String(r.mobile || ''),
      fileNumber: String(r.file_number || ''),
      age: r.age === null || r.age === undefined ? undefined : Number(r.age),
      gender: String(r.gender || '1')
    }));
    return finish(sendJson({ ok: true, r2Enabled: hasFileStorage, hasFileStorage, dialCode: doctorMeta.dialCode, overdueCount, orders, partners, patients }));
  }

  if (pathname === '/api/patients') {
    const q = String(query.q || query.term || '').trim().toLowerCase();
    const activeParam = query.active;
    const where = ['tenant_id = ?'];
    const binds = [tenantId];
    if (activeParam === 'true') where.push('active = 1');
    else if (activeParam === 'false') where.push('active = 0');
    if (q) {
      const like = `%${q}%`;
      const cleanedQ = db.cleanRawPid(query.q || query.term || '') || q;
      where.push('(lower(full_name) LIKE ? OR mobile LIKE ? OR lower(file_number) LIKE ? OR id LIKE ? OR id = (SELECT patient_id FROM legacy_patient_id_map WHERE tenant_id = ? AND (legacy_id = ? COLLATE NOCASE OR legacy_id = ? COLLATE NOCASE) LIMIT 1))');
      binds.push(like, like, like, like, tenantId, q, cleanedQ);
    }
    const sql = `SELECT * FROM patients WHERE ${where.join(' AND ')} ORDER BY rowid DESC`;
    const [rows, condRows, dueRows] = await d1.batch([
      d1.prepare(sql).bind(...binds),
      d1.prepare(`SELECT patient_id, condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT patient_id, COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided' GROUP BY patient_id`).bind(tenantId)
    ]);
    const dueByPatient = {};
    for (const r of (dueRows && dueRows.results) || []) {
      const pidKey = String(r.patient_id || '');
      if (pidKey) dueByPatient[pidKey] = store.roundCurrency(Number(r.pending || 0));
    }
    const condsByPatient = {};
    for (const r of condRows.results || []) {
      const pidKey = String(r.patient_id || '');
      if (!pidKey) continue;
      (condsByPatient[pidKey] = condsByPatient[pidKey] || []).push({
        id: r.condition_id || String(r.id),
        name: String(r.name || ''),
        alertLevel: String(r.alert_level || 'Medium'),
        flag: String(r.flag || '')
      });
    }
    const list = (rows.results || []).map((r) => {
      const p = db.rowToPatient(r);
      const conds = condsByPatient[p.id] || [];
      p.medicalConditions = conds;
      p.medicalAlerts = db.buildPatientMedicalAlerts(p, conds);
      p.pending = dueByPatient[p.id] || 0;
      return p;
    });
    return finish(sendJson({ ok: true, count: list.length, patients: list }));
  }
  if (pathname === '/api/videos') {
    const q = String(query.q || query.category || '').trim().toLowerCase();
    const rows = q
      ? await d1.prepare(
          `SELECT * FROM videos WHERE tenant_id = ? AND (lower(title) LIKE ? OR lower(category) LIKE ? OR lower(summary) LIKE ?) ORDER BY rowid ASC`
        ).bind(tenantId, `%${q}%`, `%${q}%`, `%${q}%`).all()
      : await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map(db.rowToVideo);
    return finish(sendJson({ ok: true, count: list.length, videos: list }));
  }
  if (pathname === '/api/dashboard/activity') {
    const locId = query.locationId || query.location || 'all';
    const activity = await db.loadDashboardActivityOnly(d1, tenantId, locId, env);
    return finish(sendJson({ ok: true, locationId: locId, ...activity }));
  }
  if (pathname === '/api/dashboard/kpis' || pathname === '/home/kpis') {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const locId = query.locationId || query.location || 'all';
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, anchorDate, locId);
    const kpiHtml = buildDashboardKpiStripHtml(kpis, doctorMeta);
    if (pathname === '/home/kpis' && !isJsonRequest(request, query)) {
      return finish(sendPartialHtml(kpiHtml));
    }
    return finish(sendJson({
      ok: true,
      today: anchorDate,
      todayDisplay: store.formatDisplayDate(anchorDate),
      locationId: kpis.locationId,
      currencyCode: doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE,
      currencySymbol: doctorMeta.currencySymbol || '₹',
      kpis,
      html: kpiHtml
    }));
  }
  if (pathname === '/api/booked-times') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || '');
    const apptStmt = locFilter
      ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate, locFilter)
      : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate);
    const [rows, allBlocked, timingsList] = await Promise.all([
      apptStmt.all(),
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId)
    ]);
    const appts = (rows.results || []).map(db.rowToAppointment);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, normDate, locFilter);
    const info = getBookedTimesForDate(appts, normDate, env, dayBlocked, timingsList);
    const bookedDetails = appts
      .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled')
      .map((a) => ({ id: String(a.id), time: normalizeTime12h(a.time), locationId: String(a.locationId || 'loc-1'), title: String(a.title || 'Patient') }));
    let rollover = null;
    if (String(query.findNext || '') === '1' && !info.nextOpenSlot) {
      rollover = await findNextAvailableDateAndSlot(d1, tenantId, normDate, locFilter, env, allBlocked, timingsList);
    }
    return finish(sendJson({
      ok: true,
      ...info,
      bookedDetails,
      ...(rollover ? { nextAvailableDate: rollover.date, nextAvailableSlot: rollover.nextOpenSlot } : {})
    }));
  }
  if (pathname === '/api/appointments') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const rawDate = String(query.date || '').trim();
    const normDate = rawDate && rawDate.toLowerCase() !== 'all' ? store.normalizeDateDDMMYYYY(rawDate, env) : '';
    const cleanedPid = db.cleanRawPid(query.patientId || query.patientID || query.patientid || '');
    const includeCancelled = String(query.includeCancelled || '') === '1';
    const where = ['a.tenant_id = ?', '(p.id IS NULL OR p.active = 1)'];
    const binds = [tenantId];
    if (!includeCancelled) where.push("lower(a.status) != 'cancelled'");
    if (locFilter) { where.push('a.location_id = ?'); binds.push(locFilter); }
    if (normDate) { where.push('a.date = ?'); binds.push(normDate); }
    if (cleanedPid) {
      where.push(`a.patient_id = ${db.RESOLVED_PID_SQL}`);
      binds.push(tenantId, cleanedPid, cleanedPid);
    }
    const [apptRows, chkRows, timingsList, blockedSlots] = await Promise.all([
      d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE ${where.join(' AND ')} ORDER BY a.rowid ASC`).bind(...binds).all(),
      d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND (p.id IS NULL OR p.active = 1) ORDER BY c.rowid ASC`).bind(tenantId).all(),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRows.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    return finish(sendJson({
      ok: true,
      count: state.appointments.length,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      appointments: state.appointments,
      patientConditions: state.patientConditions,
      patients: state.patients,
      checkins: (chkRows.results || []).map(db.rowToCheckin),
      appointmentTimingsList: timingsList,
      blockedSlots
    }));
  }
  if (pathname === '/api/settings/counts' && method === 'GET') {
    const [cntRes, savedRow] = await d1.batch([
      d1.prepare(`SELECT catalog, COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? GROUP BY catalog`).bind(tenantId),
      d1.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'savedAt' LIMIT 1`).bind(tenantId)
    ]);
    const catMap = {};
    for (const r of (cntRes.results || [])) {
      catMap[String(r.catalog)] = Number(r.cnt || 0);
    }
    const byTab = {};
    const byStoreKey = {};
    const counts = {};
    let total = 0;
    for (const [tabKey, schema] of Object.entries(SETTINGS_SCHEMAS)) {
      const n = Number(catMap[schema.stateKey] || 0);
      byTab[tabKey] = n;
      byStoreKey[schema.stateKey] = n;
      counts[tabKey] = n;
      counts[schema.stateKey] = n;
      total += n;
    }
    const savedAt = savedRow.results && savedRow.results[0] ? db.safeJsonParse(savedRow.results[0].value_json, null) : null;
    return finish(sendJson({ ok: true, counts, byTab, byStoreKey, total, updatedAt: savedAt }));
  }
  if (pathname === '/api/dashboard/summary' && method === 'GET') {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const todayDt = store.parseDDMMYYYY(anchorDate);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const apptStmt = locFilter
      ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, anchorDate, locFilter)
      : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, anchorDate);
    const [kpis, timingsList, allBlocked, todayApptRes, labRes, recallData, onboardRes, dueCntRes] = await Promise.all([
      db.loadDashboardKpisOnly(d1, tenantId, anchorDate, locFilter),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      apptStmt.all(),
      d1.prepare(`SELECT id, status, due_date FROM lab_orders WHERE tenant_id = ?`).bind(tenantId).all(),
      loadTenantRecalls(d1, tenantId, env, { days: 30, limit: 5, locFilter }),
      d1.batch([
        d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = 'appointmentTimingsList'`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments WHERE tenant_id = ? AND lower(status) != 'cancelled'`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM consultations WHERE tenant_id = ?`).bind(tenantId),
        d1.prepare(`SELECT COUNT(*) AS cnt FROM patient_bills WHERE tenant_id = ? AND lower(status) != 'voided'`).bind(tenantId)
      ]),
      d1.prepare(`SELECT COUNT(DISTINCT patient_id) AS cnt FROM patient_bills WHERE tenant_id = ? AND balance > 0 AND lower(status) != 'voided'`).bind(tenantId).first()
    ]);
    const todayAppts = (todayApptRes.results || []).map(db.rowToAppointment);
    const dayBlocked = getBlockedSlotsForDate(allBlocked, anchorDate, locFilter);
    const slotInfo = getBookedTimesForDate(todayAppts, anchorDate, env, dayBlocked, timingsList);
    let nextAvailableDate = anchorDate;
    let nextAvailableSlot = slotInfo.nextOpenSlot;
    if (!nextAvailableSlot) {
      const rollover = await findNextAvailableDateAndSlot(d1, tenantId, anchorDate, locFilter, env, allBlocked, timingsList);
      nextAvailableDate = rollover.date;
      nextAvailableSlot = rollover.nextOpenSlot;
    }
    const overdueLabCount = (labRes.results || []).filter((r) => isLabOrderOverdue({ status: r.status, dueDate: r.due_date }, todayDt)).length;
    const cntAt = (idx) => Number((onboardRes[idx] && onboardRes[idx].results && onboardRes[idx].results[0] && onboardRes[idx].results[0].cnt) || 0);
    const onboarding = {
      timingsConfigured: cntAt(0) > 0,
      hasPatients: cntAt(1) > 0,
      hasAppointments: cntAt(2) > 0,
      hasConsultations: cntAt(3) > 0,
      hasInvoices: cntAt(4) > 0
    };
    const completedCount = Object.values(onboarding).filter(Boolean).length;
    onboarding.completedCount = completedCount;
    onboarding.totalSteps = 5;
    onboarding.allDone = completedCount === 5;
    const totalSlots = slotInfo.slots.length;
    const bookedSlots = slotInfo.bookedTimes.length;
    const openSlots = Math.max(0, totalSlots - bookedSlots - slotInfo.blockedTimes.length);
    return finish(sendJson({
      ok: true,
      today: anchorDate,
      todayDisplay: store.formatDisplayDate(anchorDate),
      locationId: kpis.locationId,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      currencyCode: doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE,
      currencySymbol: doctorMeta.currencySymbol || '₹',
      kpis,
      slots: {
        total: totalSlots,
        booked: bookedSlots,
        open: openSlots,
        nextOpenSlot: slotInfo.nextOpenSlot,
        nextAvailableDate,
        nextAvailableSlot
      },
      dueCount: Number((dueCntRes && dueCntRes.cnt) || 0),
      overdueLabCount,
      recallCount: recallData.total,
      recalls: recallData.recalls,
      onboarding,
      doctor: {
        id: doctorMeta.userId,
        name: doctorMeta.name,
        clinicName: doctorMeta.clinicName,
        dialCode: doctorMeta.dialCode,
        branchCount: (doctorMeta.locations || []).length,
        locations: doctorMeta.locations || []
      }
    }));
  }
  if (pathname === '/api/recalls' && method === 'GET') {
    const days = Math.min(365, Math.max(1, parseInt(query.days || '30', 10) || 30));
    const limit = Math.min(200, Math.max(1, parseInt(query.limit || '50', 10) || 50));
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const data = await loadTenantRecalls(d1, tenantId, env, { days, limit, locFilter });
    return finish(sendJson({
      ok: true,
      today: data.today,
      dialCode: doctorMeta.dialCode,
      count: data.total,
      recalls: data.recalls
    }));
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
  if (pathname === '/api/events' && method === 'POST') {
    const body = await parseBody(request, 2048);
    const clean = sanitizeUiEventPayload(body);
    if (!clean.ok) return finish(sendJson({ ok: false, error: clean.error }, 400));
    const eventDate = toIsoDate(store.getClinicTodayDDMMYYYY(env));
    await d1.prepare(
      `INSERT INTO ui_events (tenant_id, event_name, event_date, device_type, screen_bucket, count)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT(tenant_id, event_date, event_name, device_type, screen_bucket)
       DO UPDATE SET count = ui_events.count + 1`
    ).bind(tenantId, clean.eventName, eventDate, clean.deviceType, clean.screenBucket).run();
    return finish(sendJson({ ok: true, recorded: true }, 202));
  }

  // 10. Primary Pages, Settings & Profile Sub-Pages
  if (pathname === '/home/search' || pathname === '/search') {
    return finish(sendStaticPage('search.html', activeKey, doctorMeta));
  }
  if (pathname === '/' || pathname === '/home' || pathname === '/home/index') {
    const anchorDate = store.getClinicAnchorDateDDMMYYYY(env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [{ state, activeCount, kpis }, timingsList, allBlocked] = await Promise.all([
      db.loadDashboardHomeState(d1, tenantId, doctorMeta, anchorDate, locFilter),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const dayStats = await loadDayStripStats(d1, tenantId, 0, locFilter, env, timingsList, allBlocked);
    state.appointmentTimingsList = timingsList;
    state.blockedSlots = getBlockedSlotsForDate(allBlocked, anchorDate, locFilter);
    const views = createViews(state, TOKENS_CSS, env);
    const locOptions = (doctorMeta.locations || [])
      .map((l, idx) => `<option value="${esc(l.id)}"${(locFilter ? String(l.id) === locFilter : idx === 0) ? ' selected' : ''}>${esc(l.name)}</option>`)
      .join('');
    const branchFilterOptions = `<option value="all"${!locFilter ? ' selected' : ''}>All Clinic Branches</option>` +
      (doctorMeta.locations || [])
        .map((l) => `<option value="${esc(l.id)}"${locFilter && String(l.id) === locFilter ? ' selected' : ''}>${esc(l.name)}</option>`)
        .join('');
    let html = readPage('home_index.html');
    html = html
      .replace(/<select id="dashboardBranchFilter"[^>]*>[\s\S]*?<\/select>/i, `<select id="dashboardBranchFilter" class="form-control form-control-sm" data-clinic-locations="all" data-loc-hydrated="1" aria-label="Filter dashboard by clinic branch" style="min-width:190px;width:auto;">${branchFilterOptions}</select>`)
      .replace('<div id="divalertApptNotification"></div>', `<div id="divalertApptNotification"></div>\n      ${buildDashboardKpiStripHtml(kpis, doctorMeta)}`)
      .replace(/<span class="badge badge-pill todaysSchedule tabular-nums">[^<]*<\/span>/i, `<span class="badge badge-pill todaysSchedule tabular-nums">${kpis.todayAppointments}</span>`)
      .replace(/<span class="badge badge-pill todayCheckInCount tabular-nums">[^<]*<\/span>/i, `<span class="badge badge-pill todayCheckInCount tabular-nums">${kpis.checkinsCount}</span>`)
      .replace(/<select class="form-control" id="Lname2" name="Location">[\s\S]*?<\/select>/i, `<select class="form-control" id="Lname2" name="Location">${locOptions}</select>`)
      .replace(/<span class="TsDoctorName small">[^<]*<\/span>/i, `<span class="TsDoctorName small">${esc(doctorMeta.name)}</span>`)
      .replace(/<div class="d-flex flex-nowrap text-center DayScrollContainer"[^>]*>[\s\S]*?<\/div>/i, `<div class="d-flex flex-nowrap text-center DayScrollContainer" style="flex:1 1 auto;min-width:0;overflow-x:auto;">${buildDayScrollHtml(0, env, dayStats)}</div>`)
      .replace('<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv"></div>', `<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv">${views.buildAppointmentTimingsHtml(anchorDate)}</div>`)
      .replace('<div class="p-3"><div class="ui-loading-skeleton mb-2" style="height:44px;"></div><div class="ui-loading-skeleton" style="height:44px;"></div></div>', views.buildTodayAppointmentsHtml(readPartial, anchorDate))
      .replace('<div class="p-3"><div class="ui-loading-skeleton" style="height:44px;"></div></div>', views.buildTodayCheckinsHtml())
      .replace(/<span id="recentActivityCount"[^>]*>[^<]*<\/span>/i, `<span id="recentActivityCount" class="badge badge-pill badge-secondary no-dot tabular-nums">${activeCount}</span>`)
      .replace('<div class="p-3"><div class="ui-loading-skeleton mb-2" style="height:40px;"></div><div class="ui-loading-skeleton" style="height:40px;"></div></div>', views.buildRecentActivityHtml(activeCount))
      .replace('</body>', `${hydrateClinicTimingsScript(timingsList)}\n</body>`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (pathname === '/calendar' || pathname === '/calendar/index') {
    const timingsList = await loadTenantTimings(d1, tenantId);
    const html = readPage('calendar.html').replace('</body>', `${hydrateClinicTimingsScript(timingsList)}\n</body>`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (pathname === '/patientconnect' || pathname === '/patientconnect/index') {
    const pRows = await d1.prepare(`SELECT mobile FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId).all();
    const activePts = (pRows.results || []).filter((r) => store.normalizePhone(r.mobile || '').length >= 7).length;
    let html = readPage('patientconnect.html')
      .replace('id="pcAudienceBadge">0 matching recipients<', `id="pcAudienceBadge">${activePts} matching recipient${activePts === 1 ? '' : 's'}<`)
      .replace('id="pcRecipientCount">&mdash;<', `id="pcRecipientCount">${activePts}<`)
      .replace('id="pcCreditEstimate">&mdash;<', `id="pcCreditEstimate">${activePts}<`)
      .replace('id="pcCostEstimate">&mdash;<', `id="pcCostEstimate">${esc(store.formatMoney(Math.ceil(activePts * 0.5), doctorMeta.currencyCode))}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (pathname === '/profileview' || pathname === '/home/profileview') {
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    const savedDisplay = lastSavedAt ? (() => {
      try {
        return new Intl.DateTimeFormat('en-GB', {
          timeZone: (env && env.CLINIC_TIMEZONE) || 'Asia/Kolkata',
          day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
        }).format(new Date(lastSavedAt)).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase()) + ' IST';
      } catch { return String(lastSavedAt); }
    })() : '—';
    let html = readPage('profileview.html')
      .replace(/(<div id="metricPatients"[^>]*>)&mdash;(<\/div>)/, `$1${counts.patients}$2`)
      .replace(/(<div id="metricAppointments"[^>]*>)&mdash;(<\/div>)/, `$1${counts.appointments}$2`)
      .replace(/(<div id="metricLabOrders"[^>]*>)&mdash;(<\/div>)/, `$1${counts.labOrders}$2`)
      .replace(/(<div id="metricSavedAt"[^>]*>)&mdash;(<\/div>)/, `$1${esc(savedDisplay)}$2`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (pathname === '/videos' || pathname === '/home/videos') {
    const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM videos WHERE tenant_id = ?`).bind(tenantId).first();
    const vidCount = Number(cntRow ? cntRow.cnt : 0);
    const html = readPage('videos.html')
      .replace('id="videoCountBadge" class="badge ui-badge ui-badge-teal tabular-nums text-nowrap">0 topics<', `id="videoCountBadge" class="badge ui-badge ui-badge-teal tabular-nums text-nowrap">${vidCount} ${vidCount === 1 ? 'topic' : 'topics'}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (pathname === '/lab' || pathname === '/lab/laboratory') {
    const [ordCntRes, supCntRes] = await d1.batch([
      d1.prepare(`SELECT COUNT(*) AS cnt FROM lab_orders WHERE tenant_id = ?`).bind(tenantId),
      d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId)
    ]);
    const ordCnt = Number((ordCntRes.results && ordCntRes.results[0] && ordCntRes.results[0].cnt) || 0);
    const supCnt = Number((supCntRes.results && supCntRes.results[0] && supCntRes.results[0].cnt) || 0);
    const html = readPage('lab.html')
      .replace('id="labOrderCountBadge" class="badge ui-badge ui-badge-teal tabular-nums">0 orders<', `id="labOrderCountBadge" class="badge ui-badge ui-badge-teal tabular-nums">${ordCnt} ${ordCnt === 1 ? 'order' : 'orders'}<`)
      .replace('id="labPartnerCountBadge" class="small text-muted tabular-nums">0 partners<', `id="labPartnerCountBadge" class="small text-muted tabular-nums">${supCnt} ${supCnt === 1 ? 'partner' : 'partners'}<`);
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if ((pathname === '/home/settings' || pathname === '/settings') && method === 'GET') {
    const reqTab = String(query.tab || '').trim().toLowerCase();
    const initKey = SETTINGS_SCHEMAS[reqTab] ? reqTab : 'users';
    const schema = SETTINGS_SCHEMAS[initKey];
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const views = createViews(state, TOKENS_CSS, env);
    const panelHtml = views.buildSettingsTabPanelHtml ? views.buildSettingsTabPanelHtml(initKey) : views.buildSettingsTableFragment(initKey);
    const SETTINGS_TAB_CAT = { users: 'clinic', locations: 'clinic', timings: 'clinic', fees: 'tariffs', procedures: 'tariffs', groups: 'tariffs', medical: 'formulary', remedies: 'formulary', packageremedies: 'formulary', consents: 'formulary', suppliers: 'labs', referral: 'labs' };
    const initCat = SETTINGS_TAB_CAT[initKey] || 'clinic';
    let html = readPage('settings.html');
    html = html
      .replace(/<button\b([^>]*class="ui-settings-cat[^"]*"[^>]*)>/gi, (full, attrs) => {
        const cm = attrs.match(/data-settings-cat="([^"]+)"/i);
        if (!cm) return full;
        const active = cm[1].toLowerCase() === initCat;
        let next = attrs.replace(/\bis-active\b/g, '').replace(/\s+aria-selected="(?:true|false)"/gi, '').replace(/\s{2,}/g, ' ').trim();
        next = next.replace(/class="([^"]*)"/, (_, c) => `class="${c.trim()}${active ? ' is-active' : ''}"`);
        return `<button ${next} aria-selected="${active ? 'true' : 'false'}">`;
      })
      .replace(/<button\b([^>]*class="ui-settings-tab[^"]*"[^>]*)>/gi, (full, attrs) => {
        const km = attrs.match(/data-settings-key="([^"]+)"/i);
        const cm = attrs.match(/data-settings-cat="([^"]+)"/i);
        if (!km) return full;
        const active = km[1].toLowerCase() === initKey;
        const inCat = cm && cm[1].toLowerCase() === initCat;
        let next = attrs
          .replace(/\bis-active\b/g, '')
          .replace(/\s+aria-selected="(?:true|false)"/gi, '')
          .replace(/\s+hidden(?=\s|$)/gi, '')
          .replace(/\s{2,}/g, ' ').trim();
        next = next.replace(/class="([^"]*)"/, (_, c) => `class="${c.trim()}${active ? ' is-active' : ''}"`);
        return `<button ${next} aria-selected="${active ? 'true' : 'false'}"${inCat ? '' : ' hidden'}>`;
      })
      .replace(/(<div id="settingsWorkspacePanel"[^>]*>)[\s\S]*?(<\/div>\s*<\/div>\s*<\/div>\s*<!--new Design End-->)/i, (_, openTag, closeTail) => {
        const updatedOpen = openTag
          .replace(/hx-get="[^"]*"/i, `hx-get="/settings/${encodeURIComponent(initKey)}/table"`)
          .replace(/\s+data-initial-tab="[^"]*"/i, '')
          .replace(/>$/, ` data-initial-tab="${esc(initKey)}">`);
        return `${updatedOpen}${panelHtml}${closeTail}`;
      });
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }
  if (STATIC_PAGES[pathname]) return finish(sendStaticPage(STATIC_PAGES[pathname], activeKey, doctorMeta));
  if (SETTINGS_ROUTES[pathname]) {
    const key = SETTINGS_ROUTES[pathname];
    const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendHtml(views.renderSettingsSubPage(key, readPage), 200, activeKey, doctorMeta));
  }
  if (PROFILE_SUB_ROUTES[pathname]) {
    const section = PROFILE_SUB_ROUTES[pathname];
    let state;
    if (section === 'usage') {
      state = await db.getUsageState(d1, tenantId, doctorMeta);
    } else if (section === 'expenses') {
      state = db.createBlankStateSkeleton(doctorMeta);
      const r = await d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.expensesList = (r.results || []).map(db.rowToExpense);
    } else if (section === 'inventory') {
      state = db.createBlankStateSkeleton(doctorMeta);
      const r = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.inventoryList = (r.results || []).map(db.rowToInventory);
    } else {
      state = db.createBlankStateSkeleton(doctorMeta);
      state.doctor = doctorMeta;
    }
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendHtml(views.renderProfileSubPage(section, readPage), 200, activeKey, doctorMeta));
  }
  if (pathname === '/home/getdoctor') {
    return finish(sendPartialHtml(`<select id="DoctorID" name="DoctorID" class="form-control form-control-sm"><option value="${esc(doctorMeta.userId)}" selected>${esc(doctorMeta.name)}</option></select>`));
  }
  if (PARTIAL_ROUTES[pathname]) return finish(sendStaticPartial(PARTIAL_ROUTES[pathname], activeKey, doctorMeta));

  if (pathname === '/patient/locationget') {
    return finish(sendJson((doctorMeta.locations || []).map((l) => ({ value: l.id, text: l.name }))));
  }
  if (pathname === '/patient/groupget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'groupsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((g) => ({ value: String(g.id), text: g.name }))));
  }
  if (pathname === '/patient/referredbyget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'referralsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((r) => ({ value: String(r.id), text: r.name }))));
  }
  if (pathname === '/patient/conditionsget') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'medicalConditionsMaster' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((m) => ({ value: String(m.id), text: m.name }))));
  }
  if (pathname === '/patient/getconsentlist') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'consentsList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list));
  }
  if (pathname === '/home/countrycitystate') return finish(sendRawJson(COUNTRY_CITY_STATE_JSON));
  if (pathname === '/home/getstates') return finish(sendRawJson(STATES_JSON));
  if (pathname === '/home/getcities') return finish(sendRawJson(CITIES_JSON));
  if (pathname === '/patient/getcountryid') return finish(sendRawJson('1'));

  // Settings table partial endpoint for unified tabbed /home/settings workspace
  const settingsTableMatch = pathname.match(/^\/settings\/([a-z]+)\/table$/);
  if (settingsTableMatch && method === 'GET') {
    const key = settingsTableMatch[1];
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendPartialHtml(views.buildSettingsTabPanelHtml ? views.buildSettingsTabPanelHtml(key) : views.buildSettingsTableFragment(key)));
  }
  const settingsRowEditMatch = parsedUrl.pathname.replace(/\/+$/, '').match(/^\/settings\/([a-z]+)\/row\/([^/]+)\/edit$/i);
  if (settingsRowEditMatch && method === 'GET') {
    const key = settingsRowEditMatch[1].toLowerCase();
    let rowId = settingsRowEditMatch[2];
    try { rowId = decodeURIComponent(rowId); } catch {}
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    const row = await d1.prepare(
      `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ? LIMIT 1`
    ).bind(tenantId, schema.stateKey, String(rowId)).first();
    if (!row) return finish(sendJson({ error: 'Settings entry not found' }, 404));
    const parsed = db.safeJsonParse(row.data_json, { id: String(row.id) });
    if (parsed && parsed.id === undefined) parsed.id = String(row.id);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[schema.stateKey] = [parsed];
    const views = createViews(state, TOKENS_CSS, env);
    if (typeof views.buildSettingsInlineEditRowHtml !== 'function') {
      return finish(sendJson({ error: 'Inline editor unavailable' }, 404));
    }
    return finish(sendPartialHtml(views.buildSettingsInlineEditRowHtml(key, String(row.id))));
  }
  const settingsRowMatch = parsedUrl.pathname.replace(/\/+$/, '').match(/^\/settings\/([a-z]+)\/row\/([^/]+)$/i);
  if (settingsRowMatch && method === 'GET') {
    const key = settingsRowMatch[1].toLowerCase();
    let rowId = settingsRowMatch[2];
    try { rowId = decodeURIComponent(rowId); } catch {}
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    const row = await d1.prepare(
      `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ? LIMIT 1`
    ).bind(tenantId, schema.stateKey, String(rowId)).first();
    if (!row) return finish(sendJson({ error: 'Settings entry not found' }, 404));
    const parsed = db.safeJsonParse(row.data_json, { id: String(row.id) });
    if (parsed && parsed.id === undefined) parsed.id = String(row.id);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[schema.stateKey] = [parsed];
    const views = createViews(state, TOKENS_CSS, env);
    if (typeof views.buildSettingsReadOnlyRowHtml === 'function') {
      return finish(sendPartialHtml(views.buildSettingsReadOnlyRowHtml(key, String(row.id))));
    }
    const tableHtml = views.buildSettingsTableFragment(key);
    const tbodyMatch = tableHtml.match(/<tbody>\s*(<tr[\s\S]*?<\/tr>)\s*<\/tbody>/i);
    if (!tbodyMatch) return finish(sendJson({ error: 'Row renderer unavailable' }, 500));
    return finish(sendPartialHtml(tbodyMatch[1]));
  }

  // Settings CRUD endpoints (strictly tenant-scoped)
  const settingsMatch = pathname.match(/^\/settings\/([a-z]+)\/(add|update|delete)$/);
  if (settingsMatch && method === 'POST') {
    const [, key, action] = settingsMatch;
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    const body = await parseBody(request);
    const catalog = schema.stateKey;
    const wantsJson = (request.headers.get('accept') || '').includes('application/json') && !request.headers.get('hx-request');
    let list = [];

    const SETTINGS_REQUIRED = {
      users: ['name', 'role'],
      locations: ['name'],
      fees: ['code', 'name', 'amount'],
      timings: ['day', 'slot1'],
      consents: ['code', 'title'],
      groups: ['name'],
      procedures: ['code', 'name', 'cost'],
      medical: ['name'],
      suppliers: ['name'],
      remedies: ['name'],
      packageremedies: ['name'],
      referral: ['name']
    };
    const requiredFields = SETTINGS_REQUIRED[key] || [schema.cols[0][1]];
    const fieldLabel = (f) => {
      const col = schema.cols.find(([, field]) => field === f);
      return col ? col[0] : f;
    };
    const sendSettingsErr = async (msg) => {
      if (wantsJson) return finish(sendJson({ ok: false, error: msg }, 400));
      const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, catalog).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state[catalog] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
      const views = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error mb-2" role="alert">${esc(msg)}</div>${views.buildSettingsTableFragment(key)}`, 400));
    };

    if (action === 'add') {
      const entry = { id: db.newId() };
      for (const [, field] of schema.cols) {
        entry[field] = sec.clampString(body[field] ?? '', 240);
      }
      for (const reqField of requiredFields) {
        if (!entry[reqField]) return sendSettingsErr(`${fieldLabel(reqField)} is required.`);
      }
      if (key === 'fees' || key === 'procedures') {
        const moneyField = key === 'fees' ? 'amount' : 'cost';
        const rawMoney = String(entry[moneyField] || '').replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
        const num = Number(rawMoney);
        if (!rawMoney || !Number.isFinite(num) || num < 0) {
          return sendSettingsErr(`${fieldLabel(moneyField)} must be a valid non-negative amount.`);
        }
        if (key === 'fees') entry[moneyField] = store.formatMoney(store.roundForCurrency(num, doctorMeta.currencyCode), doctorMeta.currencyCode);
      }
      if (!entry.status && schema.cols.some(([, f]) => f === 'status')) entry.status = 'Active';
      list = await mut.saveSettingsEntry(d1, tenantId, catalog, entry, true);
    } else if (action === 'update') {
      const targetId = sec.clampString(body.id ?? '', 80);
      for (const reqField of requiredFields) {
        if (body[reqField] !== undefined && !String(body[reqField]).trim()) {
          return sendSettingsErr(`${fieldLabel(reqField)} cannot be blank.`);
        }
      }
      if (key === 'fees' || key === 'procedures') {
        const moneyField = key === 'fees' ? 'amount' : 'cost';
        if (body[moneyField] !== undefined) {
          const rawMoney = String(body[moneyField] || '').replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
          const num = Number(rawMoney);
          if (!rawMoney || !Number.isFinite(num) || num < 0) {
            return sendSettingsErr(`${fieldLabel(moneyField)} must be a valid non-negative amount.`);
          }
          if (key === 'fees') body[moneyField] = store.formatMoney(store.roundForCurrency(num, doctorMeta.currencyCode), doctorMeta.currencyCode);
        }
      }
      const res = await mut.updateSettingsEntry(d1, tenantId, catalog, targetId, schema.cols, body, true);
      list = res.list;
    } else if (action === 'delete') {
      const targetId = sec.clampString(body.id ?? '', 80);
      const res = await mut.deleteSettingsEntry(d1, tenantId, catalog, targetId, { protectLastAdmin: key === 'users', returnList: true });
      if (res.blocked) {
        if (wantsJson) return finish(sendJson({ error: 'Cannot delete the last clinic administrator.' }, 400));
        const state = db.createBlankStateSkeleton(doctorMeta);
        state[catalog] = res.list;
        const views = createViews(state, TOKENS_CSS, env);
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error mb-2" role="alert">Cannot delete the last clinic administrator.</div>${views.buildSettingsTableFragment(key)}`));
      }
      list = res.list;
    }

    // Sync locationsList changes back to doctor_accounts.branches_json
    if (catalog === 'locationsList') {
      await db.updateDoctorProfile(d1, tenantId, { branches: list });
    }

    if (wantsJson) return finish(sendJson({ ok: true, count: list.length, items: list }));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[catalog] = list;
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendPartialHtml(views.buildSettingsTableFragment(key)));
  }

  // Expenses & Inventory CRUD
  if (pathname === '/expense/add' && method === 'POST') {
    const body = await parseBody(request);
    const amtCheck = parseStrictMoney(body.amount, 'Expense amount', { allowZero: false });
    if (!amtCheck.ok) {
      if (isJsonRequest(request, query)) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(amtCheck.error)}</div>`, 400));
    }
    const list = await mut.saveExpense(d1, tenantId, {
      id: db.newId(),
      date: store.normalizeDateDDMMYYYY(body.date || store.getClinicTodayDDMMYYYY(env), env),
      category: sec.clampString(body.category || 'Clinic Operations', 100),
      vendor: sec.clampString(body.vendor || 'Local Vendor', 120),
      amount: amtCheck.value,
      mode: sec.clampString(body.mode || 'UPI', 40),
      notes: sec.clampString(body.notes || '', 300)
    }, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/expense/update' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    let validatedAmount = undefined;
    if (body.amount !== undefined) {
      const amtCheck = parseStrictMoney(body.amount, 'Expense amount', { allowZero: false });
      if (!amtCheck.ok) {
        return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      }
      validatedAmount = amtCheck.value;
    }
    const nextDate = body.date !== undefined
      ? (String(body.date).trim() ? store.normalizeDateDDMMYYYY(body.date, env) : '')
      : undefined;
    const list = await mut.updateExpense(d1, tenantId, id, {
      date: nextDate,
      category: body.category,
      vendor: body.vendor,
      amount: validatedAmount,
      mode: body.mode,
      notes: body.notes
    }, true);
    if (!list) return finish(sendJson({ ok: false, error: 'Expense not found' }, 404));
    if (list.error) return finish(sendJson({ ok: false, error: list.error }, 400));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/expense/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || query.id || '', 80);
    const list = await mut.deleteExpense(d1, tenantId, id, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/inventory/add' && method === 'POST') {
    const body = await parseBody(request);
    const itemName = sec.clampString(body.name || '', 120);
    if (!itemName) return finish(sendJson({ ok: false, error: 'Inventory item name is required.' }, 400));
    let stock = 0;
    if (body.stock !== undefined && String(body.stock).trim() !== '') {
      const parsedStock = Number(String(body.stock).trim());
      if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000000) {
        return finish(sendJson({ ok: false, error: 'Stock quantity must be a valid non-negative number.' }, 400));
      }
      stock = Math.floor(parsedStock);
    }
    let reorderLevel = 5;
    if (body.reorderLevel !== undefined && String(body.reorderLevel).trim() !== '') {
      const parsedReorder = Number(String(body.reorderLevel).trim());
      if (Number.isFinite(parsedReorder) && parsedReorder >= 0 && parsedReorder <= 1000000) {
        reorderLevel = Math.floor(parsedReorder);
      }
    }
    const list = await mut.saveInventory(d1, tenantId, {
      id: db.newId(),
      sku: sec.clampString(body.sku || '', 40),
      name: itemName,
      category: sec.clampString(body.category || 'Consumables', 80),
      stock,
      unit: sec.clampString(body.unit || 'Units', 40),
      reorderLevel,
      status: stock <= 0 ? 'Out of Stock' : (stock <= reorderLevel ? 'Low Stock' : 'In Stock')
    }, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }
  if (pathname === '/inventory/update' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (body.name !== undefined && String(body.name).trim() === '') {
      return finish(sendJson({ ok: false, error: 'Item name is required.' }, 400));
    }
    if (body.sku !== undefined && String(body.sku).trim() !== '') {
      await d1.prepare(`UPDATE inventory SET sku = ? WHERE tenant_id = ? AND id = ?`).bind(sec.clampString(body.sku, 40), tenantId, id).run();
    }
    const list = await mut.updateInventory(d1, tenantId, id, {
      name: body.name,
      category: body.category,
      stock: body.stock,
      delta: body.delta,
      unit: body.unit,
      reorderLevel: body.reorderLevel
    }, true);
    if (!list) return finish(sendJson({ ok: false, error: 'Inventory item not found' }, 404));
    if (list.error) return finish(sendJson({ ok: false, error: list.error }, 400));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }
  if (pathname === '/inventory/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || query.id || '', 80);
    const list = await mut.deleteInventory(d1, tenantId, id, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }

  // Patient Detail & Scoped Partials
  if (pathname === '/patient/detail' || pathname === '/patient/patientdetail') {
    const requestedPid = getRawPatientId(query);
    const [{ state, pid }, fileUsageBytes] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, requestedPid, {
        meta: true,
        doctorMeta,
        catalogs: ['medicalConditionsMaster', 'consentsList'],
        tables: ['appointments', 'checkins', 'dental_conditions', 'dental_procedures', 'prescriptions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments', 'patient_conditions', 'communications', 'patient_files']
      }),
      db.getTenantFileUsageBytes(d1, tenantId)
    ]);
    if (requestedPid && (!pid || !(state.patients || []).some((pt) => pt.id === pid))) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
    }
    state.fileUsageBytes = fileUsageBytes;
    state.fileQuotaBytes = TENANT_FILE_QUOTA_BYTES;
    const views = createViews(state, TOKENS_CSS, env);
    let html = readPage('patient_detail.html')
      .replace(/<div id="divid"[^>]*><\/div>/, `<div id="divid">${views.buildPatientTimelineHtml(pid, 'all')}</div>`)
      .replace('<div id="billingDetail"></div>', `<div id="billingDetail">${views.buildPatientBillingHtml(pid)}</div>`)
      .replace('<div id="PatientDetailsAccordions"></div>', `<div id="PatientDetailsAccordions">${views.buildPatientAccordionsHtml(pid, 'all')}</div>`);
    return finish(sendHtml(views.customizePatientPage(html, pid), 200, activeKey, doctorMeta));
  }
  if (pathname === '/patient/gettimelineview') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      meta: true,
      doctorMeta,
      tables: ['appointments', 'checkins', 'dental_conditions', 'dental_procedures', 'prescriptions', 'notes', 'patient_bills', 'bill_payments', 'communications', 'patient_files']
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
      tables: ['appointments', 'checkins', 'dental_procedures', 'prescriptions', 'patient_bills', 'notes', 'patient_files']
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

  // Dental Consultation & Scoped Tabs
  if (pathname === '/dental/consultation') {
    const requestedPid = getRawPatientId(query);
    const [{ state, pid }, fileUsageBytes] = await Promise.all([
      db.loadPatientWithTables(d1, tenantId, requestedPid, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'packageRemediesList', 'proceduresMasterList'],
        tables: ['dental_conditions', 'dental_procedures', 'prescriptions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments', 'patient_estimates', 'patient_conditions', 'patient_files']
      }),
      db.getTenantFileUsageBytes(d1, tenantId)
    ]);
    if (requestedPid && (!pid || !(state.patients || []).some((pt) => pt.id === pid))) {
      return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
    }
    state.fileUsageBytes = fileUsageBytes;
    state.fileQuotaBytes = TENANT_FILE_QUOTA_BYTES;
    const views = createViews(state, TOKENS_CSS, env);
    const tabs = [
      views.customizePatientPage(readPartial('dc_section1.html'), pid),
      views.buildProceduresHtml(pid),
      views.buildPrescriptionsHtml(pid),
      views.buildBillingHtml(pid),
      views.buildPreviewAndPrintHtml(pid),
      views.buildConsultationHistoryHtml(pid)
    ];
    let html = readPage('dental_consultation.html');
    tabs.forEach((content, i) => {
      html = html.replace(
        new RegExp(`(<div id="section${i + 1}"[^>]*>)\\s*<\\/div>`),
        (_, openTag) => `${openTag}${content}</div>`
      );
    });
    return finish(sendHtml(views.customizePatientPage(html, pid), 200, activeKey, doctorMeta));
  }
  if (pathname === '/dental/consultationhistory') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['dental_procedures', 'notes']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildConsultationHistoryHtml(pid)));
  }

  if (pathname === '/home/appointmentlist' || pathname === '/appointmentlist') {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [apptRes, checkinRes] = await d1.batch([
      d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND c.checkin_date = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    const views = createViews(state, TOKENS_CSS, env);
    const isAjax = request.headers.get('x-requested-with') === 'XMLHttpRequest' || request.headers.get('hx-request') === 'true' || query.partial === 'true';
    const html = views.buildAppointmentListPage(isAjax, readPage);
    return finish(isAjax ? sendPartialHtml(html) : sendHtml(html, 200, activeKey, doctorMeta));
  }

  // Dashboard, Search & Check-in APIs
  if (pathname === '/report/homeweekly2') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const activity = await db.loadDashboardActivityOnly(d1, tenantId, locFilter, env);
    return finish(sendJson(activity));
  }
  if (pathname === '/home/getappointmentdays') {
    const startOff = parseInt(query.start || '0', 10) || 0;
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const dayStats = await loadDayStripStats(d1, tenantId, startOff, locFilter, env);
    return finish(sendPartialHtml(buildDayScrollHtml(startOff, env, dayStats)));
  }
  if (pathname === '/home/getappointmenttimings' || pathname === '/calendar/getappointmenttimingscalendar') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [rows, timingsList, allBlocked] = await Promise.all([
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normDate).all()
        : d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate).all(),
      loadTenantTimings(d1, tenantId),
      db.loadBlockedSlotsWithMeta(d1, tenantId)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (rows.results || []).map(db.rowToAppointment);
    state.appointmentTimingsList = timingsList;
    state.blockedSlots = getBlockedSlotsForDate(allBlocked, normDate, locFilter);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildAppointmentTimingsHtml(normDate, readPartial)));
  }
  if (pathname === '/home/getappointmentdetailspopover') {
    const normDate = store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [apptRes, checkinRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normDate)
        : d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, normDate),
      d1.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND c.checkin_date = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tenantId, normDate)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPopoverHtml(normDate, query.time)));
  }
  if (pathname === '/home/todayappointments') {
    const scopeAll = String(query.scope || '').toLowerCase() === 'all';
    const normFilter = scopeAll ? '' : store.normalizeDateDDMMYYYY(query.date || store.getClinicAnchorDateDDMMYYYY(env), env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    let apptStmt;
    if (normFilter && locFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, normFilter);
    } else if (normFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, normFilter);
    } else if (locFilter) {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter);
    } else {
      apptStmt = d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId);
    }
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [apptRes, checkinRes, checkedInApptRes] = await d1.batch([
      apptStmt,
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND c.checkin_date = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.appointments = (apptRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological);
    state.checkins = db.mergeCheckedInAppointmentsIntoCheckins(
      (checkinRes.results || []).map(db.rowToCheckin),
      (checkedInApptRes.results || []).map(db.rowToAppointment)
    );
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildTodayAppointmentsHtml(readPartial, normFilter || undefined)));
  }
  if (pathname === '/home/todaycheckins') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [chkRes, apptRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c WHERE c.tenant_id = ? AND c.checkin_date = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = c.tenant_id AND p.id = c.patient_id AND p.active = 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.checkins = db.mergeCheckedInAppointmentsIntoCheckins(
      (chkRes.results || []).map(db.rowToCheckin),
      (apptRes.results || []).map(db.rowToAppointment)
    );
    await db.loadSchedulePatientsAndConditions(d1, tenantId, state);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildTodayCheckinsHtml()));
  }
  if (pathname === '/home/getrecentactivity') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const [cntRes, rowsRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId),
      locFilter
        ? d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ? ORDER BY rowid DESC LIMIT 12`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC LIMIT 12`).bind(tenantId)
    ]);
    const totalActive = Number((cntRes.results && cntRes.results[0] && cntRes.results[0].cnt) || 0);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.patients = (rowsRes.results || []).map(db.rowToPatient);
    const resp = sendPartialHtml(createViews(state, TOKENS_CSS, env).buildRecentActivityHtml(totalActive));
    resp.headers.set('X-Active-Patients-Count', String(totalActive));
    return finish(resp);
  }
  if (pathname === '/home/getdeativatepatients') {
    const rows = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 0 ORDER BY rowid DESC`).bind(tenantId).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.patients = (rows.results || []).map(db.rowToPatient);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDeactivatedPatientsHtml()));
  }
  if (pathname === '/home/getnotificationcount') {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const row = locFilter
      ? await d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) NOT LIKE '%cancel%' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, locFilter, todayStr).first()
      : await d1.prepare(`SELECT COUNT(*) AS cnt FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) NOT LIKE '%cancel%' AND (p.id IS NULL OR p.active != 0)`).bind(tenantId, todayStr).first();
    return finish(sendJson(Number(row ? row.cnt : 0)));
  }
  if (pathname === '/home/getpatientcheckincount') {
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const [chkRes, apptRes] = await d1.batch([
      locFilter
        ? d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN appointments a ON a.tenant_id = c.tenant_id AND a.id = c.appointment_id JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND p.active = 1 AND c.checkin_date = ? AND COALESCE(NULLIF(a.location_id, ''), p.location_id) = ? ORDER BY c.rowid ASC`).bind(tenantId, todayStr, locFilter)
        : d1.prepare(`SELECT c.* FROM checkins c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND c.checkin_date = ? AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid ASC`).bind(tenantId, todayStr),
      locFilter
        ? d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.location_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter, todayStr)
        : d1.prepare(`SELECT a.* FROM appointments a LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id WHERE a.tenant_id = ? AND a.date = ? AND lower(a.status) = 'checked in' AND (p.id IS NULL OR p.active != 0) ORDER BY a.rowid ASC`).bind(tenantId, todayStr)
    ]);
    const unified = db.mergeCheckedInAppointmentsIntoCheckins(
      (chkRes.results || []).map(db.rowToCheckin),
      (apptRes.results || []).map(db.rowToAppointment)
    );
    return finish(sendJson(unified.length));
  }
  if (pathname === '/home/getappointmentnotification') {
    const rows = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND lower(status) NOT LIKE '%cancel%' ORDER BY rowid ASC LIMIT 6`).bind(tenantId).all();
    const appts = (rows.results || []).map(db.rowToAppointment);
    const items = appts.map((a) => `<div class="p-2 border-bottom" style="font-size:13px;"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" style="font-weight:600;">${esc(a.title)}</a> — <span style="font-variant-numeric:tabular-nums;">${esc(formatDateAndTime(a))}</span> (${esc(a.status)})</div>`).join('')
      || '<div class="p-2 text-muted small">No upcoming appointment alerts.</div>';
    return finish(sendPartialHtml(items));
  }
  if (pathname === '/home/getnextfilenumber') {
    const seq = await d1.prepare(`SELECT next_val FROM id_sequences WHERE tenant_id = ? AND name = 'file_number'`).bind(tenantId).first();
    return finish(sendJson(String((seq ? Number(seq.next_val) : 1000) + 1)));
  }
  if (pathname === '/home/checkduplicatefilenumber') {
    const fn = sec.clampString(query.FileNumber || query.fileNumber || query.filenumber || '', 60);
    if (!fn) return finish(sendJson(''));
    const cleanedPid = db.cleanRawPid(query.patientid || query.patientID);
    const dup = cleanedPid
      ? await d1.prepare(`SELECT file_number FROM patients WHERE tenant_id = ? AND file_number = ? COLLATE NOCASE AND id != ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, fn, tenantId, cleanedPid, cleanedPid).first()
      : await d1.prepare(`SELECT file_number FROM patients WHERE tenant_id = ? AND file_number = ? COLLATE NOCASE LIMIT 1`).bind(tenantId, fn).first();
    return finish(sendJson(dup ? String(dup.file_number) : ''));
  }
  if (pathname === '/home/getinstafees') return finish(sendRawJson(INSTAFEES_JSON));
  if (pathname === '/home/enablepayment') return finish(sendRawJson(ENABLE_PAYMENT_JSON));
  if (pathname === '/home/getpatientpendingbill') {
    const body = method === 'POST' ? await parseBody(request) : {};
    const term = String(query.name || (typeof body === 'string' ? body : body.name) || '').trim().toLowerCase();
    if (!term) return finish(sendJson('0--patient@clinic.local-0.00'));
    const row = await d1.prepare(
      `SELECT p.id, p.mobile, p.email,
              COALESCE((SELECT SUM(MAX(0, b.balance)) FROM patient_bills b WHERE b.tenant_id = p.tenant_id AND b.patient_id = p.id AND lower(b.status) != 'voided'), 0) AS pending
       FROM patients p
       WHERE p.tenant_id = ? AND (p.id = ? OR lower(p.full_name) LIKE ? OR p.mobile = ?)
       LIMIT 1`
    ).bind(tenantId, term, `%${term}%`, term).first();
    if (!row) return finish(sendJson('0--patient@clinic.local-0.00'));
    const pending = Number(row.pending || 0);
    return finish(sendJson(`${row.id}-${row.mobile}-${row.email || 'patient@clinic.local'}-${pending.toFixed(2)}`));
  }

  async function buildDashboardCheckinOobHtml(locFilter, scopeAll) {
    const anchorDate = store.getClinicTodayDDMMYYYY(env);
    const homeData = await db.loadDashboardHomeState(d1, tenantId, doctorMeta, anchorDate, locFilter);
    const views = createViews(homeData.state, TOKENS_CSS, env);
    let scheduleHtml;
    if (scopeAll) {
      const allApptsRes = locFilter
        ? await d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter).all()
        : await d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId).all();
      const allState = { ...homeData.state, appointments: (allApptsRes.results || []).map(db.rowToAppointment).sort(store.compareAppointmentsChronological) };
      await db.loadSchedulePatientsAndConditions(d1, tenantId, allState);
      scheduleHtml = createViews(allState, TOKENS_CSS, env).buildTodayAppointmentsHtml(readPartial, undefined);
    } else {
      scheduleHtml = views.buildTodayAppointmentsHtml(readPartial, anchorDate);
    }
    const checkinsHtml = views.buildTodayCheckinsHtml();
    const kpiHtml = buildDashboardKpiStripHtml(homeData.kpis, doctorMeta).replace(
      'id="dentagramDashboardKpis"',
      'id="dentagramDashboardKpis" hx-swap-oob="outerHTML"'
    );
    const oob = [
      `<div id="todayAppointment" hx-swap-oob="innerHTML">${scheduleHtml}</div>`,
      `<div id="todayCheckin" hx-swap-oob="innerHTML">${checkinsHtml}</div>`,
      kpiHtml
    ].join('\n');
    return { oob, kpis: homeData.kpis, count: homeData.state.checkins.length };
  }

  if (pathname === '/home/patientcheckin') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const cleanedPid = db.cleanRawPid(getRawPatientId(query, body));
    const apptId = sec.clampString(body.appointmentID || body.appointmentId || body.appointmentid || query.appointmentID || query.appointmentId || query.appointmentid || '', 80);
    const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
    const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    if (!cleanedPid) {
      const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND checkin_date = ?`).bind(tenantId, todayStr).first();
      const count = Number(cntRow ? cntRow.cnt : 0);
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, patientId: '', alreadyCheckedIn: false, count }) : sendPlain('False'));
    }
    const pRow = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleanedPid, cleanedPid).first();
    const p = pRow ? db.rowToPatient(pRow) : null;
    if (!p) {
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, patientId: '', alreadyCheckedIn: false, count: 0 }) : sendPlain('False'));
    }
    if (p.active === false) {
      const errMsg = 'Cannot check in a deactivated patient.';
      return finish(isJsonRequest(request, query) ? sendJson({ ok: false, error: errMsg }, 400) : sendPlain(errMsg, 400));
    }
    if (apptId) {
      const targetAppt = await d1.prepare(`SELECT id, status FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, apptId).first();
      if (targetAppt) {
        const stLower = String(targetAppt.status || '').trim().toLowerCase();
        if (stLower === 'completed' || stLower === 'cancelled' || stLower === 'no-show' || stLower === 'no show') {
          const errMsg = `Cannot check in an appointment with status "${targetAppt.status}".`;
          return finish(isJsonRequest(request, query) ? sendJson({ ok: false, error: errMsg }, 400) : sendPlain(errMsg, 400));
        }
      }
    }
    const existing = apptId
      ? await d1.prepare(`SELECT check_in_id FROM checkins WHERE tenant_id = ? AND appointment_id = ? AND checkin_date = ? LIMIT 1`).bind(tenantId, apptId, todayStr).first()
      : await d1.prepare(`SELECT check_in_id FROM checkins WHERE tenant_id = ? AND patient_id = ? AND checkin_date = ? LIMIT 1`).bind(tenantId, p.id, todayStr).first();
    let count;
    if (!existing) {
      count = await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(),
        appointmentId: apptId,
        patientId: p.id,
        patientName: p.fullName,
        mobile: p.mobile,
        doctorId: doctorMeta.userId,
        doctorName: doctorMeta.name,
        time: store.getClinicTime12h(),
        checkinDate: todayStr,
        consultationCode: 'dental'
      }, 'count', todayStr);
    } else {
      const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM checkins WHERE tenant_id = ? AND checkin_date = ?`).bind(tenantId, todayStr).first();
      count = Number(cntRow ? cntRow.cnt : 0);
    }
    if (isHtmx) {
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), locFilter || 'all');
    const resp = isJsonRequest(request, query)
      ? sendJson({ ok: true, patientId: p.id, appointmentId: apptId, alreadyCheckedIn: Boolean(existing), count, kpis })
      : sendPlain('True');
    return finish(attachKpiHeader(resp, kpis));
  }
  if (pathname === '/home/patientcheckout' || pathname === '/home/patientremovecheckin' || pathname === '/home/deletepatientqueue') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const cid = sec.clampString(body.patientCheckInID || body.patientCheckinID || query.patientCheckInID || query.patientCheckinID || '', 80);
    const rawPid = body.patientID || body.patientId || query.patientID || query.patientid || '';
    const apptId = sec.clampString(body.appointmentID || body.appointmentId || query.appointmentID || query.appointmentId || '', 80);
    const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
    const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    const count = await db.deleteCheckin(d1, tenantId, { cid, rawPid, appointmentId: apptId, todayIST: todayStr }, true);
    if (isHtmx) {
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), locFilter || 'all');
    const resp = isJsonRequest(request, query) ? sendJson({ ok: true, count, kpis }) : sendPlain('True');
    return finish(attachKpiHeader(resp, kpis));
  }
  if (pathname === '/home/appointmentstatus' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.EventID || body.appointmentId || body.appointmentID || '', 80);
    const rawStatus = sec.clampString(body.status || '', 40);
    const allowed = ['Confirmed', 'Scheduled', 'Checked In', 'In Chair', 'Completed', 'No-Show', 'Cancelled'];
    const status = allowed.find((s) => s.toLowerCase() === rawStatus.toLowerCase());
    if (!id || !status) return finish(sendJson({ ok: false, error: 'Valid appointment ID and status required.' }, 400));
    let appt = null;
    if (status === 'Checked In') {
      const apptRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
      if (!apptRow) return finish(sendJson({ ok: false, error: 'Appointment not found.' }, 404));
      const curSt = String(apptRow.status || '').trim().toLowerCase();
      if (curSt === 'completed' || curSt === 'cancelled' || curSt === 'no-show' || curSt === 'no show') {
        return finish(sendJson({ ok: false, error: `Cannot check in an appointment with status "${apptRow.status}".` }, 400));
      }
      await db.insertCheckin(d1, tenantId, {
        checkInId: db.newId(),
        appointmentId: String(apptRow.id),
        patientId: String(apptRow.patient_id),
        patientName: String(apptRow.title),
        mobile: String(apptRow.mobile || ''),
        doctorId: doctorMeta.userId,
        doctorName: doctorMeta.name,
        time: store.getClinicTime12h(),
        consultationCode: 'dental'
      }, null, store.getClinicTodayDDMMYYYY(env));
      appt = db.rowToAppointment({ ...apptRow, status: 'Checked In' });
    } else {
      appt = await db.updateAppointmentStatus(d1, tenantId, id, status);
      if (appt && (status === 'Completed' || status === 'Cancelled' || status === 'No-Show')) {
        await db.deleteCheckin(d1, tenantId, { appointmentId: id, todayIST: store.getClinicTodayDDMMYYYY(env) }, false);
      }
    }
    if (!appt) return finish(sendJson({ ok: false, error: 'Appointment not found.' }, 404));
    const isHtmx = request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query);
    if (isHtmx) {
      const locFilter = db.normalizeBranchFilter(body.locationId || query.locationId || '');
      const scopeAll = String(body.scope || query.scope || '').toLowerCase() === 'all';
      const { oob, kpis } = await buildDashboardCheckinOobHtml(locFilter, scopeAll);
      return finish(attachKpiHeader(sendPartialHtml(oob), kpis));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, appointment: appt, kpis }), kpis));
  }

  if (pathname === '/home/quickaddpatient') {
    if (method !== 'POST') {
      const firstP = await d1.prepare(`SELECT id FROM patients WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1`).bind(tenantId).first();
      return finish(sendJson(firstP ? String(firstP.id) : ''));
    }
    const body = await parseBody(request);
    const fn = sec.clampString(body.FirstName || body.firstName2 || query.FirstName || '', 80);
    const ln = sec.clampString(body.LastName || body.lastName2 || query.LastName || '', 80);
    const gender = normalizeGenderCode(body.Gender ?? body.Gender2, '1');
    const title = sec.clampString(body.Title || defaultTitleForGender(gender), 20);
    const mobile = store.normalizePhone(body.CellPhone || body.cellPhone2 || query.CellPhone || '');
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
    const locRaw = sec.clampString(body.Location || body.LocationID || body.Lname2 || query.Location || '', 120);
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
      note: '', referredBy: ''
    });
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
    const mob = store.normalizePhone(query.cellPhone || query.mobile || '');
    if (mob.length !== 10) return finish(sendJson({ duplicate: false, count: 0, matches: [] }));
    const rows = await d1.prepare(`SELECT id, full_name, file_number, active FROM patients WHERE tenant_id = ? AND mobile = ? ORDER BY rowid DESC LIMIT 5`).bind(tenantId, mob).all();
    const matches = (rows.results || []).map((r) => ({ id: String(r.id), fullName: String(r.full_name || ''), fileNumber: String(r.file_number || ''), active: r.active !== 0 }));
    return finish(sendJson({ duplicate: matches.length > 0, count: matches.length, matches }));
  }

  if (pathname === '/home/checkduplicatepatient') {
    const fn = sec.clampString(query.firstname || '', 80).toLowerCase();
    const mob = store.normalizePhone(query.cellPhone || '');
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

  // Calendar APIs
  if (pathname === '/calendar/procedureautocomplete') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }).name).filter(Boolean);
    return finish(sendJson({ data: list }));
  }
  if (pathname === '/calendar/getmobilenumber') {
    const cleaned = db.cleanRawPid(query.name || query.patientId);
    const row = cleaned ? await d1.prepare(`SELECT mobile FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleaned, cleaned).first() : null;
    return finish(sendJson(row ? String(row.mobile || '') : ''));
  }
  if (pathname === '/calendar/getlocation') {
    const cleaned = db.cleanRawPid(query.name || query.patientId);
    const defaultLoc = (doctorMeta.locations && doctorMeta.locations[0] && doctorMeta.locations[0].id) || 'loc-1';
    const row = cleaned ? await d1.prepare(`SELECT location_id FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleaned, cleaned).first() : null;
    return finish(sendJson(row ? String(row.location_id || defaultLoc) : defaultLoc));
  }
  if (pathname === '/calendar/blockevent' && method === 'POST') {
    const body = await parseBody(request);
    const startDate = store.normalizeDateDDMMYYYY(body.startDate || body.StartDate || store.getClinicAnchorDateDDMMYYYY(env), env);
    const endDate = store.normalizeDateDDMMYYYY(body.endDate || body.EndDate || startDate, env);
    if (!store.isValidCalendarDateDDMMYYYY(startDate, { minYear: 2020, maxYear: 2035 }) || !store.isValidCalendarDateDDMMYYYY(endDate, { minYear: 2020, maxYear: 2035 })) {
      return finish(sendJson({ ok: false, error: 'Please enter valid start and end dates.' }, 400));
    }
    const sd = store.parseDDMMYYYY(startDate);
    const ed = store.parseDDMMYYYY(endDate);
    if (ed < sd) {
      return finish(sendJson({ ok: false, error: 'End date cannot be earlier than start date.' }, 400));
    }
    const startTime = normalizeTime12h(body.startTime || body.StartTime || '09:00 AM');
    const endTime = normalizeTime12h(body.endTime || body.EndTime || '10:00 AM');
    if (startDate === endDate && store.parseTimeMinutes(endTime) <= store.parseTimeMinutes(startTime)) {
      return finish(sendJson({ ok: false, error: 'End time must be after start time.' }, 400));
    }
    const rawLoc = sec.clampString(body.locationId || body.Location || body.location || '', 120);
    const locationId = (rawLoc && rawLoc.toLowerCase() !== 'all' && rawLoc !== '0')
      ? store.resolveLocationId(rawLoc, doctorMeta.locations)
      : '';
    const slot = {
      id: `blk-${db.newId()}`,
      startDate,
      endDate,
      startTime,
      endTime,
      userId: sec.clampString(body.userID || body.userId || doctorMeta.userId, 64) || doctorMeta.userId,
      locationId,
      title: sec.clampString(body.title || body.reason || 'Blocked Time', 120) || 'Blocked Time'
    };
    await db.insertBlockedSlot(d1, tenantId, slot);
    return finish(sendJson({ ok: true, blockedSlot: slot }));
  }
  if (
    pathname === '/calendar/deleteblockevent' ||
    pathname === '/calendar/unblockevent' ||
    (pathname === '/calendar/blockevent' && method === 'DELETE')
  ) {
    const body = (method === 'POST' || method === 'DELETE') ? await parseBody(request).catch(() => ({})) : {};
    const id = sec.clampString(body.id || body.blockId || body.EventID || query.id || query.blockId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Blocked slot ID is required.' }, 400));
    const deleted = await db.deleteBlockedSlot(d1, tenantId, id);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Blocked slot not found.' }, 404));
    return finish(sendJson({ ok: true, deletedId: id }));
  }

  if (pathname === '/calendar/saveevent') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const eventId = sec.clampString(body.EventID || '', 64);
    const normDate = store.normalizeDateDDMMYYYY(body.NewEventDate || body.NewAppointmentDate || store.getClinicAnchorDateDDMMYYYY(env), env);
    if (!store.isValidCalendarDateDDMMYYYY(normDate, { minYear: 2020, maxYear: 2035 })) {
      return finish(sendPartialHtml('Please enter a valid appointment date.', 400));
    }
    const todayIst = store.getClinicTodayDDMMYYYY(env);
    const [ad, am, ay] = normDate.split('/').map((n) => parseInt(n, 10));
    const [td, tm, ty] = todayIst.split('/').map((n) => parseInt(n, 10));
    const apptDateUtc = Date.UTC(ay, am - 1, ad);
    const todayDateUtc = Date.UTC(ty, tm - 1, td);
    const maxFutureUtc = Date.UTC(ty + 2, tm - 1, td);
    if (apptDateUtc < todayDateUtc) {
      return finish(sendPartialHtml('Cannot schedule an appointment in the past. Please choose today or a future date.', 400));
    }
    if (apptDateUtc > maxFutureUtc) {
      return finish(sendPartialHtml('Appointment date cannot be more than 2 years in the future.', 400));
    }
    const eventTime = normalizeTime12h(body.NewEventTime || body.NewAppointmentTime || '09:00 AM');
    const startMins = store.parseTimeMinutes(eventTime);
    if (!Number.isFinite(startMins) || startMins < 540 || startMins > 1230) {
      return finish(sendPartialHtml('Appointments must be scheduled within clinic working hours (09:00 AM – 08:30 PM).', 400));
    }
    if (apptDateUtc === todayDateUtc && !(env && env.CLINIC_DEMO_DATE) && startMins < getClinicNowMinutesIST(env)) {
      return finish(sendPartialHtml('Cannot schedule an appointment for a past time today. Please choose an upcoming time slot.', 400));
    }
    const duration = Math.floor(sec.safeNumber(body.NewEventDuration || body.AppointmentDuration, { min: 5, max: 240, fallback: 15 }));
    const newEndMins = startMins + duration;
    const locRaw = sec.clampString(body.Location || body.LocationID || '', 120);
    const locId = store.resolveLocationId(locRaw, doctorMeta.locations);
    const locName = store.resolveLocationName(locId, doctorMeta.locations);
    const normMobile = store.normalizePhone(body.Mobile || body.MobileNumber || '');
    const doctorId = doctorMeta.userId;
    const doctorName = doctorMeta.name;

    const forceDoubleBook = body.ForceDoubleBook === true || String(body.ForceDoubleBook || '') === '1' || String(body.ForceDoubleBook || '').toLowerCase() === 'true';
    const [allBlocked, timingsList] = await Promise.all([
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId)
    ]);
    if (!forceDoubleBook && Array.isArray(timingsList) && timingsList.length) {
      const dayPlan = buildClinicSlotsForDate(timingsList, normDate);
      if (dayPlan && dayPlan.closed) {
        return finish(sendJson({
          ok: false,
          closed: true,
          error: `Clinic is closed on ${store.formatDisplayDate(normDate)}. Choose an open day or update Appointment Timings in Settings.`
        }, 409));
      }
    }
    const blockedConflict = findBlockedSlotConflict(allBlocked, normDate, locId, startMins, newEndMins);
    if (blockedConflict) {
      return finish(sendJson({
        ok: false,
        conflict: true,
        blocked: true,
        error: `Cannot book ${eventTime} on ${store.formatDisplayDate(normDate)}: time slot is blocked (${blockedConflict.startTime} – ${blockedConflict.endTime}, ${blockedConflict.reason}).`,
        blockedSlot: {
          id: blockedConflict.id,
          startTime: blockedConflict.startTime,
          endTime: blockedConflict.endTime,
          reason: blockedConflict.reason,
          locationId: blockedConflict.locationId
        }
      }, 409));
    }

    if (!forceDoubleBook) {
      const sameDayRes = await d1.prepare(
        `SELECT id, title, time, duration, treatment FROM appointments WHERE tenant_id = ? AND date = ? AND location_id = ? AND lower(status) NOT IN ('cancelled', 'no-show', 'no show') AND id != ?`
      ).bind(tenantId, normDate, locId, (eventId && eventId !== '0') ? eventId : '').all();
      const conflictRow = (sameDayRes.results || []).find((r) => {
        if (String(r.time || '') === eventTime) return true;
        const exStart = store.parseTimeMinutes(r.time);
        const exDur = Number(r.duration || 15) || 15;
        const exEnd = exStart + exDur;
        return exStart < newEndMins && startMins < exEnd;
      });
      if (conflictRow) {
        const exDur = Number(conflictRow.duration || 15) || 15;
        return finish(sendJson({
          ok: false,
          conflict: true,
          error: `${eventTime} (${duration}m) overlaps with ${conflictRow.time} (${exDur}m) on ${store.formatDisplayDate(normDate)}, already booked for ${conflictRow.title}.`,
          existing: { id: String(conflictRow.id), title: String(conflictRow.title), time: String(conflictRow.time), duration: exDur, treatment: String(conflictRow.treatment || 'Consultation') }
        }, 409));
      }
    }

    const headerLoc = db.normalizeBranchFilter(body.DashboardLocationId || query.locationId || '');
    if (eventId && eventId !== '0') {
      const exRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ?`).bind(tenantId, eventId).first();
      if (exRow) {
        const ex = db.rowToAppointment(exRow);
        Object.assign(ex, {
          date: normDate, time: eventTime, duration, doctorId, locationId: locId, locationName: locName,
          treatment: sec.clampString(body.Treatment || ex.treatment, 120)
        });
        if (normMobile.length === 10) ex.mobile = normMobile;
        await db.updateAppointment(d1, tenantId, ex);
        const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
        return finish(attachKpiHeader(sendPartialHtml('True'), kpis));
      }
    }

    const isNewPatient = body.IsNewPatient === true || String(body.IsNewPatient || '').toLowerCase() === 'true' || String(body.IsNewPatient || '') === '1';
    const rawTitle = sec.clampString(body.Title || body.NewEventTitle || '', 120);
    let p = null;

    if (!isNewPatient && body.PatientID) {
      p = await db.getPatientRowByRawId(d1, tenantId, body.PatientID);
    }
    const fn = sec.clampString(body.FirstName || '', 80) || (isNewPatient ? rawTitle : '');
    const ln = sec.clampString(body.LastName || '', 80);

    if (!p && (isNewPatient || fn)) {
      const firstName = fn || rawTitle;
      if (!firstName) return finish(sendPartialHtml('Please enter the patient name.', 400));
      if (normMobile.length !== 10) return finish(sendPartialHtml('Please enter a valid 10-digit mobile number for a new patient.', 400));
      const dupRow = await d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND mobile = ? AND lower(first_name) = ? LIMIT 1`).bind(tenantId, normMobile, firstName.toLowerCase()).first();
      if (dupRow) {
        p = db.rowToPatient(dupRow);
      } else {
        const gender = normalizeGenderCode(body.Gender, '1');
        const title = defaultTitleForGender(gender);
        p = await db.insertPatient(d1, tenantId, {
          title, firstName, lastName: ln,
          fullName: `${title} ${firstName} ${ln}`.replace(/\s+/g, ' ').trim(), gender,
          mobile: normMobile, email: '', fileNumber: sec.clampString(body.FileNumber || '', 40) || undefined,
          locationId: locId, locationName: locName, addedDate: store.getClinicTodayDDMMYYYY(env),
          avatar: firstName[0].toUpperCase(), color: 'var(--ui-teal)', active: true,
          dob: '', maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
          country: 'India', state: doctorMeta.state || '', city: doctorMeta.city || '', region: '', zip: '',
          group: 'Regular Patients', patientGroup: 'Regular Patients', note: '', referredBy: ''
        });
      }
    }

    if (!p && rawTitle) {
      const tok = db.cleanRawPid(rawTitle.split(' - ')[0]);
      const lowerTitle = rawTitle.toLowerCase();
      const cleanNameLower = lowerTitle.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').trim();
      const candRows = await d1.prepare(
        `SELECT * FROM patients
         WHERE tenant_id = ? AND active = 1 AND (
           id = ${db.RESOLVED_PID_SQL}
            OR lower(full_name) = ?
            OR lower(first_name) = ?
            OR lower(full_name) LIKE ?
            OR (? != '' AND mobile = ?)
         )
         ORDER BY rowid DESC
         LIMIT 10`
      ).bind(tenantId, tenantId, tok, tok, lowerTitle, cleanNameLower || lowerTitle, `%${cleanNameLower || lowerTitle}%`, normMobile.length === 10 ? normMobile : '', normMobile).all();
      const cands = (candRows.results || []).map(db.rowToPatient);
      if (cands.length === 1) {
        p = cands[0];
      } else if (cands.length > 1) {
        p = cands.find((c) => c.fullName.toLowerCase() === lowerTitle || (normMobile.length === 10 && c.mobile === normMobile && c.fullName.toLowerCase().includes(cleanNameLower))) || cands[0];
      }
      // Never silently create a duplicate patient in Existing Patient mode!
    }

    if (!p) {
      return finish(sendPartialHtml('Select an existing patient from the list, or switch to the New Patient tab.', 400));
    }
    if (p.active === false) {
      return finish(sendPartialHtml('Cannot book an appointment for a deactivated patient. Reactivate the patient first.', 400));
    }

    const inserted = await db.insertAppointment(d1, tenantId, {
      patientId: p.id, title: p.fullName, mobile: normMobile.length === 10 ? normMobile : p.mobile,
      doctorId, doctorName,
      locationId: locId, locationName: locName, date: normDate, time: eventTime, duration,
      status: 'Confirmed', treatment: sec.clampString(body.Treatment || 'Consultation', 120), consultationCode: 'dental'
    }, { checkConflict: !forceDoubleBook });
    if (inserted && inserted.conflict) {
      return finish(sendJson({
        ok: false,
        conflict: true,
        error: `${eventTime} on ${store.formatDisplayDate(normDate)} is already booked at ${locName}.`
      }, 409));
    }
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
    return finish(attachKpiHeader(sendPartialHtml('True'), kpis));
  }

  if (pathname === '/calendar/deleteevent') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const id = body.EventID || query.EventID || body.eventID || query.eventID || body.id || query.id;
    const headerLoc = db.normalizeBranchFilter(body.DashboardLocationId || query.locationId || '');
    if (id) await db.deleteAppointment(d1, tenantId, id);
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env), headerLoc || 'all');
    return finish(attachKpiHeader(sendPartialHtml('True'), kpis));
  }

  if (pathname === '/calendar/getdiaryevents' || pathname === '/calendar/getdiarysummary') {
    const locFilter = String(query.locationId || query.LocationID || '').trim();
    const filterByLoc = Boolean(locFilter && locFilter !== '0' && locFilter.toLowerCase() !== 'all');
    const [apptRes, blkRes, blkMetaRes] = await d1.batch([
      filterByLoc
        ? d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND a.location_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId, locFilter)
        : d1.prepare(`SELECT a.* FROM appointments a WHERE a.tenant_id = ? AND lower(a.status) != 'cancelled' AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = a.tenant_id AND p.id = a.patient_id AND p.active = 0) ORDER BY a.rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT * FROM blocked_slots WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'blockedSlotMeta'`).bind(tenantId)
    ]);
    const appointments = (apptRes.results || []).map(db.rowToAppointment);
    const blkLocMap = new Map();
    for (const mRow of blkMetaRes.results || []) {
      const meta = db.safeJsonParse(mRow.data_json, {});
      if (meta && meta.locationId) blkLocMap.set(String(mRow.id), String(meta.locationId));
    }
    const blockedSlots = (blkRes.results || []).map((r) => {
      const s = db.rowToBlockedSlot(r);
      s.locationId = blkLocMap.get(s.id) || '';
      return s;
    });
    const events = appointments.map((a) => {
      const d = store.parseDDMMYYYY(a.date);
      const m = String(a.time || '10:30 AM').match(/(\d+):(\d+)\s*(AM|PM)/i);
      let h = m ? parseInt(m[1], 10) : 10;
      const min = m ? parseInt(m[2], 10) : 30;
      if (m && m[3].toUpperCase() === 'PM' && h < 12) h += 12;
      if (m && m[3].toUpperCase() === 'AM' && h === 12) h = 0;
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min, 0);
      const end = new Date(start.getTime() + (Number(a.duration) || 15) * 60000);
      return {
        id: a.id,
        title: `${a.title} (${a.treatment || 'Consultation'})`,
        start: store.formatLocalISO(start),
        end: store.formatLocalISO(end),
        allDay: false,
        color: '#0B6466',
        patientId: a.patientId,
        mobile: a.mobile,
        locationId: a.locationId,
        status: a.status
      };
    });

    for (const blk of blockedSlots) {
      if (filterByLoc && blk.locationId && blk.locationId !== 'all' && blk.locationId !== locFilter) continue;
      const sd = store.parseDDMMYYYY(blk.startDate);
      const ed = store.parseDDMMYYYY(blk.endDate || blk.startDate);
      const sMin = store.parseTimeMinutes(blk.startTime || '09:00 AM');
      const eMin = store.parseTimeMinutes(blk.endTime || '10:00 AM');
      const start = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate(), Math.floor(sMin / 60), sMin % 60, 0);
      const end = new Date(ed.getFullYear(), ed.getMonth(), ed.getDate(), Math.floor(eMin / 60), eMin % 60, 0);
      events.push({
        id: blk.id,
        title: `Blocked: ${blk.title}`,
        start: store.formatLocalISO(start),
        end: store.formatLocalISO(end),
        allDay: false,
        color: '#B42318',
        blocked: true,
        locationId: blk.locationId || '',
        userId: blk.userId || '',
        startTime: blk.startTime || '09:00 AM',
        endTime: blk.endTime || '10:00 AM'
      });
    }
    return finish(sendJson(events));
  }

  if (pathname === '/calendar/bookpatientappointment' || pathname === '/calendar/bookappointment') {
    const cleanedPid = db.cleanRawPid(query.patientid || query.patientID);
    const eid = String(query.eventID || query.eventId || '0').trim();
    const initialDate = query.date ? store.normalizeDateDDMMYYYY(query.date, env) : store.getClinicAnchorDateDDMMYYYY(env);

    const stmts = [
      d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId)
    ];
    let exIdx = -1;
    let pIdx = -1;
    let apptIdx = -1;
    if (eid !== '0') { exIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, eid)); }
    if (cleanedPid) { pIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ${db.RESOLVED_PID_SQL} LIMIT 1`).bind(tenantId, tenantId, cleanedPid, cleanedPid)); }
    if (eid === '0') { apptIdx = stmts.length; stmts.push(d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND date = ? AND lower(status) != 'cancelled' ORDER BY rowid ASC`).bind(tenantId, initialDate)); }

    const res = await d1.batch(stmts);
    const proceduresMasterList = (res[0].results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const exRow = exIdx >= 0 && res[exIdx].results ? res[exIdx].results[0] : null;
    const ex = exRow ? db.rowToAppointment(exRow) : null;
    const pRow = pIdx >= 0 && res[pIdx].results ? res[pIdx].results[0] : null;
    let p = pRow ? db.rowToPatient(pRow) : null;

    let preDate = ex ? ex.date : initialDate;
    let dayAppts;
    if (ex) {
      const followStmts = [d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND date = ? AND lower(status) != 'cancelled' ORDER BY rowid ASC`).bind(tenantId, preDate)];
      if (!p) followStmts.push(d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, ex.patientId));
      const fRes = await d1.batch(followStmts);
      dayAppts = (fRes[0].results || []).map(db.rowToAppointment);
      if (!p && fRes[1] && fRes[1].results && fRes[1].results[0]) p = db.rowToPatient(fRes[1].results[0]);
    } else {
      dayAppts = (res[apptIdx].results || []).map(db.rowToAppointment);
    }

    const defaultLoc = (doctorMeta.locations && doctorMeta.locations[0] && doctorMeta.locations[0].id) || 'loc-1';
    const loc = (ex && ex.locationId) || (p && p.locationId) || defaultLoc;
    const locOpts = (doctorMeta.locations || [{ id: 'loc-1', name: 'Main Clinic' }])
      .map((l) => `<option value="${esc(l.id)}" ${String(loc) === String(l.id) ? 'selected' : ''}>${esc(l.name)}</option>`)
      .join('');
    const [allBlocked, timingsList] = await Promise.all([
      db.loadBlockedSlotsWithMeta(d1, tenantId),
      loadTenantTimings(d1, tenantId)
    ]);
    let dateInfo = getBookedTimesForDate(dayAppts, preDate, env, getBlockedSlotsForDate(allBlocked, preDate, loc), timingsList);
    const shouldRolloverNext = !ex && !query.time && !dateInfo.nextOpenSlot &&
      (String(query.autoNext || '') === '1' || !query.date || preDate === store.getClinicTodayDDMMYYYY(env));
    if (shouldRolloverNext) {
      const nextAvail = await findNextAvailableDateAndSlot(d1, tenantId, preDate, loc, env, allBlocked, timingsList);
      preDate = nextAvail.date;
      dayAppts = nextAvail.appts;
      dateInfo = getBookedTimesForDate(dayAppts, preDate, env, getBlockedSlotsForDate(allBlocked, preDate, loc), timingsList);
    }
    const slotPlan = buildClinicSlotsForDate(timingsList, preDate);
    const preTime = ex ? formatTime12h(ex.time) : (query.time ? formatTime12h(query.time) : (dateInfo.nextOpenSlot || slotPlan.slots[0] || '09:00 AM'));
    const preDur = String(ex ? (ex.duration || slotPlan.slotDuration || 15) : (slotPlan.slotDuration || 15));
    const treatmentOpts = ['Consultation', ...proceduresMasterList.map((pr) => pr.name)]
      .filter((v, i, arr) => v && arr.indexOf(v) === i)
      .map((name) => `<option value="${esc(name)}"></option>`).join('');
    const durOptions = [15, 30, 45, 60].map((m) => `<option value="${m}" ${String(m) === preDur ? 'selected' : ''}>${m} mins</option>`).join('');
    const bookedSet = new Set(dateInfo.bookedTimes || []);
    const blockedSet = new Set(dateInfo.blockedTimes || []);
    const buildOptGroup = (label, arr) => {
      if (!arr || !arr.length) return '';
      const opts = arr.map((t) => {
        const tag = bookedSet.has(t) ? ' (Booked)' : (blockedSet.has(t) ? ' (Blocked)' : '');
        return `<option value="${esc(t)}"${t === preTime ? ' selected' : ''}>${esc(t)}${tag}</option>`;
      }).join('');
      return `<optgroup label="${esc(label)}">${opts}</optgroup>`;
    };
    const hasPreTimeInPlan = slotPlan.slots.includes(preTime);
    const timeSlotOptionsHtml = (hasPreTimeInPlan ? '' : `<option value="${esc(preTime)}" selected>${esc(preTime)} (Custom)</option>`) +
      buildOptGroup('Morning', slotPlan.morning) +
      buildOptGroup('Afternoon', slotPlan.afternoon) +
      buildOptGroup('Evening', slotPlan.evening);

    const bookedDetails = dayAppts
      .filter((a) => String(a.status || '').toLowerCase() !== 'cancelled' && String(a.status || '').toLowerCase() !== 'no-show')
      .map((a) => ({ id: String(a.id), time: normalizeTime12h(a.time), locationId: String(a.locationId || 'loc-1'), title: String(a.title || 'Patient') }));

    const modeToggleHtml = !p ? `<div class="ui-qb-mode-toggle btn-group btn-group-sm w-100 mb-2" role="tablist" aria-label="Patient type">
        <button type="button" role="tab" aria-selected="true" class="btn btn-outline-primary active flex-fill" id="uiQbModeExisting" data-qb-inline-mode="existing" data-ui-action="qb-mode-existing">Existing Patient</button>
        <button type="button" role="tab" aria-selected="false" class="btn btn-outline-primary flex-fill" id="uiQbModeNew" data-qb-inline-mode="new" data-ui-action="qb-mode-new">Walk-in / New</button>
      </div>` : '';

    const demoNowMins = (env && env.CLINIC_DEMO_DATE) ? -1 : getClinicNowMinutesIST(env);
    return finish(sendPartialHtml(`<div class="ui-quick-book-body" data-booked-times="${esc(JSON.stringify(dateInfo.bookedTimes))}" data-booked-details="${esc(JSON.stringify(bookedDetails))}" data-blocked-times="${esc(JSON.stringify(dateInfo.blockedTimes || []))}" data-blocked-slots="${esc(JSON.stringify(dateInfo.blockedSlots || []))}" data-locked-patient="${p ? '1' : '0'}" data-is-today="${dateInfo.isToday ? '1' : '0'}" data-now-mins="${dateInfo.nowMinutesIST}" data-today-now-mins="${demoNowMins}" data-past-times="${esc(JSON.stringify(dateInfo.pastTimes || []))}" data-today-ist="${esc(store.getClinicTodayDDMMYYYY(env))}">
      <input type="hidden" id="bookEventId" value="${esc(ex ? ex.id : eid)}">
      <input type="hidden" id="bookPatientId" value="${esc(p ? p.id : '')}">
      <input type="hidden" id="bookIsNewPatient" value="0">
      <div id="uiQuickBookError" class="ui-alert ui-alert-error" role="alert" style="display:none;"></div>
      <div id="uiQuickBookConflict" class="ui-alert ui-alert-warning" role="status" style="display:none;"></div>
      <div id="uiQuickBookSafety" class="ui-alert ui-alert-info" style="${p ? '' : 'display:none;'}">Loading patient safety summary...</div>
      ${modeToggleHtml}
      <div id="uiQbExistingFields" class="ui-qb-grid-2">
        <div class="ui-qb-field" style="position:relative;">
          <div class="d-flex align-items-center justify-content-between mb-1">
            <label class="ui-qb-label mb-0" for="eventTitle">Patient *</label>
          </div>
          <input class="form-control" id="eventTitle" autocomplete="off" placeholder="Search existing patient by name or mobile" value="${esc(p ? p.fullName : '')}" ${p ? 'readonly' : ''}>
          <div id="uiQbPatientSuggestions" class="ui-qb-suggestions" role="listbox" aria-label="Matching patients" style="display:none;"></div>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="mobile">Mobile *</label>
          <input class="form-control tabular-nums" id="mobile" type="tel" placeholder="10-digit mobile (+91 ok)" value="${esc(p ? p.mobile : '')}" ${p ? 'readonly' : ''}>
        </div>
      </div>
      <div class="ui-qb-grid-3">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDate">Date *</label>
          <div class="input-group">
            <input class="form-control tabular-nums" id="eventDate" placeholder="10 Dec 2026" data-ui-date-format="display" value="${esc(store.formatDisplayDate(preDate))}">
            <div class="input-group-append"><button type="button" class="btn btn-outline-secondary" data-ui-date-for="eventDate" aria-label="Pick appointment date"><i class="far fa-calendar-alt" aria-hidden="true"></i></button></div>
          </div>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventTime">Time Slot *</label>
          <select class="form-control tabular-nums" id="eventTime">${timeSlotOptionsHtml}</select>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDuration">Duration</label>
          <select class="form-control" id="eventDuration">${durOptions}</select>
        </div>
      </div>
      <div class="ui-qb-grid-2">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Dname">Doctor</label>
          <select class="form-control" id="Dname"><option value="${esc(doctorMeta.userId)}" selected>${esc(doctorMeta.name)}</option></select>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Lname">Location</label>
          <select class="form-control" id="Lname">${locOpts}</select>
        </div>
      </div>
      <div class="ui-qb-field">
        <label class="ui-qb-label" for="treatment">Treatment</label>
        <input class="form-control" id="treatment" list="uiQbTreatmentList" placeholder="Consultation, RCT, Scaling..." value="${esc(ex ? (ex.treatment || 'Consultation') : 'Consultation')}">
        <datalist id="uiQbTreatmentList">${treatmentOpts}</datalist>
      </div>
    </div>`));
  }

  // Patient, Clinical, Dental, Billing & Communication APIs (all strictly tenant-scoped!)
  if (pathname === '/patient/patientcommunication') {
    const requestedPid = getRawPatientId(query);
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
  if (pathname === '/patient/savebill') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const rawProcIds = body.sourceProcIds ?? body.procIds ?? [];
    const reqProcIds = (Array.isArray(rawProcIds) ? rawProcIds : String(rawProcIds || '').split(','))
      .map((s) => sec.clampString(String(s || '').trim(), 80))
      .filter(Boolean)
      .slice(0, 50);
    let amt;
    if (reqProcIds.length) {
      const ph = reqProcIds.map(() => '?').join(', ');
      const procRows = (await d1.prepare(
        `SELECT id, total FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
      ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
      if (procRows.length !== new Set(reqProcIds).size) {
        const errMsg = 'One or more selected procedures could not be found for this patient.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(errMsg)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: errMsg }, 400));
      }
      const serverSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true, allowEmptyZero: true });
      if (!discCheck.ok) {
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(discCheck.error)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      }
      const disc = Math.min(serverSubtotal, discCheck.value);
      amt = store.roundCurrency(Math.max(0, serverSubtotal - disc));
      if (amt <= 0) {
        const zeroErr = 'Invoice total must be greater than zero.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(zeroErr)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: zeroErr }, 400));
      }
    } else {
      const amtCheck = parseStrictMoney(body.amount ?? body.total, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) {
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(amtCheck.error)}</div>`, 400));
        }
        return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      }
      amt = amtCheck.value;
    }
    const paidCheck = parseStrictMoney(body.paid, 'Paid amount', { allowZero: true, allowEmptyZero: true });
    if (!paidCheck.ok) {
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(paidCheck.error)}</div>`, 400));
      }
      return finish(sendJson({ ok: false, error: paidCheck.error }, 400));
    }
    const paid = paidCheck.value;
    if (paid > amt) {
      const overErr = 'Paid amount cannot exceed invoice total.';
      if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(overErr)}</div>`, 400));
      }
      return finish(sendJson({ ok: false, error: overErr }, 400));
    }
    const bal = store.roundCurrency(Math.max(0, amt - paid));
    const status = bal <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
    const rawMode = sec.clampString(body.mode || '', 60);
    const mode = paid > 0 ? (rawMode && !/pending|unpaid/i.test(rawMode) ? rawMode : 'UPI / GPay') : 'Pending';
    if (reqProcIds.length) {
      const alreadyBilled = await mut.getBilledProcIdsForPatient(d1, tenantId, patient.id);
      const dupes = reqProcIds.filter((id) => alreadyBilled.has(id));
      if (dupes.length) {
        const dupErr = 'Selected procedure(s) have already been invoiced.';
        if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
          return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(dupErr)}</div>`, 409));
        }
        return finish(sendJson({ ok: false, error: dupErr, duplicateProcIds: dupes }, 409));
      }
    }
    const baseNotes = sec.clampString(body.notes || '', 300);
    const taggedNotes = reqProcIds.length
      ? `${baseNotes}${baseNotes ? ' ' : ''}[procs:${reqProcIds.join(',')}]`
      : baseNotes;
    const title = sec.clampString(body.title || 'Dental Procedure', 200);
    const invSeq = await db.nextSeq(d1, tenantId, 'invoice_no', 1000);
    const billNo = `INV-${invSeq}`;
    const bill = {
      id: db.newId(),
      billNo,
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
      title,
      description: title,
      amount: amt,
      paid,
      balance: bal,
      mode,
      notes: taggedNotes,
      invoiceType: 'op',
      status
    };
    await mut.saveBill(d1, tenantId, patient.id, bill, false, env);
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const hxTarget = String(request.headers.get('hx-target') || '').replace(/^#/, '');
      if (hxTarget === 'section4' || String(body.returnLedger || '') === '1') {
        const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
          doctorMeta,
          tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
        });
        return finish(attachKpiHeader(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillingHtml(pid, { createdBillId: bill.id })), kpis));
      }
      const curCode = doctorMeta.currencyCode || store.DEFAULT_CURRENCY_CODE;
      const msgHtml = `<div class="ui-alert ui-alert-success mt-2" role="status">Invoice <strong>${esc(billNo)}</strong> created — Total: <strong>${esc(store.formatMoney(amt, curCode))}</strong> · Paid: <strong>${esc(store.formatMoney(paid, curCode))}</strong> · Due: <strong>${esc(store.formatMoney(bal, curCode))}</strong> (${esc(status)}). <a href="/patient/detail?patientid=${encodeURIComponent(patient.id)}" class="ml-2">Open Patient Billing &rarr;</a></div>`;
      return finish(attachKpiHeader(sendPartialHtml(msgHtml), kpis));
    }
    return finish(attachKpiHeader(sendJson({ ok: true, bill, billingSource: reqProcIds.length ? 'procedures' : 'manual', kpis }), kpis));
  }
  if (pathname === '/patient/getpendingamount') {
    const cleaned = db.cleanRawPid(query.patientID || query.patientid);
    if (!cleaned) return finish(sendJson(0));
    const row = await d1.prepare(
      `SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} AND lower(status) != 'voided'`
    ).bind(tenantId, tenantId, cleaned, cleaned).first();
    return finish(sendJson(store.roundCurrency(row ? row.pending : 0)));
  }
  if (pathname === '/patient/payment') {
    const body = await parseBody(request);
    const amt = store.roundCurrency(sec.safeNumber(body.amount, { min: 0, max: 100000000, fallback: 0 }));
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    if (amt > 0) await mut.payPatientBills(d1, tenantId, getRawPatientId({}, body), amt, mode, env);
    return finish(sendJson(true));
  }
  if (pathname === '/patient/addpayment' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const payCheck = parseStrictMoney(body.amount, 'Payment amount', { allowZero: false });
    if (!payCheck.ok) return finish(sendJson({ ok: false, error: payCheck.error }, 400));
    const amount = payCheck.value;
    const mode = sec.clampString(body.mode || 'UPI / GPay', 60);
    const notes = sec.clampString(body.notes || '', 300);
    const res = await mut.addBillPayment(d1, tenantId, billId, { amount, mode, notes, date: body.date || '' }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment recorded.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editpayment' && method === 'POST') {
    const body = await parseBody(request);
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    let amount = undefined;
    if (body.amount !== undefined) {
      const payCheck = parseStrictMoney(body.amount, 'Payment amount', { allowZero: false });
      if (!payCheck.ok) return finish(sendJson({ ok: false, error: payCheck.error }, 400));
      amount = payCheck.value;
    }
    const mode = body.mode !== undefined ? sec.clampString(body.mode, 60) : undefined;
    const notes = body.notes !== undefined ? sec.clampString(body.notes, 300) : undefined;
    const date = body.date !== undefined ? sec.clampString(body.date, 30) : undefined;
    const res = await mut.editBillPayment(d1, tenantId, paymentId, { amount, mode, notes, date }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/editbill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const title = body.title !== undefined ? sec.clampString(body.title, 200) : undefined;
    let amount = undefined;
    if (body.amount !== undefined) {
      const amtCheck = parseStrictMoney(body.amount, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      amount = amtCheck.value;
    }
    const notes = body.notes !== undefined ? sec.clampString(body.notes, 300) : undefined;
    const res = await mut.editBill(d1, tenantId, billId, { title, amount, notes });
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice updated.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/voidbill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const reason = sec.clampString(body.reason || body.voidReason || 'Voided by clinic', 240);
    const res = await mut.voidBill(d1, tenantId, billId, reason);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice voided.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletepayment' && (method === 'POST' || method === 'DELETE')) {
    const body = await parseBody(request).catch(() => ({}));
    const paymentId = sec.clampString(body.paymentId || body.id || '', 80);
    const res = await mut.deleteBillPayment(d1, tenantId, paymentId);
    if (!res) return finish(sendJson({ ok: false, error: 'Payment not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Payment deleted.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/deletebill' && method === 'POST') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billId || body.billID || body.id || '', 80);
    const res = await mut.deleteBill(d1, tenantId, billId);
    if (!res) return finish(sendJson({ ok: false, error: 'Invoice not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Invoice deleted.', ...res, kpis }), kpis));
  }
  if (pathname === '/patient/delete' && method === 'POST') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    await db.deletePatient(d1, tenantId, patient.id, env && env.CLINIC_FILES);
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(sendJson({ ok: true, message: 'Patient deleted.', deletedId: patient.id, kpis }));
  }
  if (pathname === '/patient/getestimate') {
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_estimates'] });
    const items = patient ? (state.patientEstimates[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Estimate', 'Total', 'Status'],
      items.map((e) => [esc(e.createdAt || '—'), `<strong>${esc(e.name)}</strong>`, esc(store.formatMoney(e.total, doctorMeta.currencyCode)), apptStatusChip(e.active === false ? 'Cancelled' : 'Confirmed')]),
      'No estimates recorded',
      'Create a treatment cost estimate from Dental Consultation or Patient Chart.'
    )));
  }
  if (pathname === '/patient/saveestimate') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const est = {
      id: db.newId(),
      patientId: patient.id,
      name: sec.clampString(body.name || body.Name || 'Treatment Estimate', 160),
      total: store.roundCurrency(sec.safeNumber(body.total || body.amount, { min: 0, max: 100000000, fallback: 0 })),
      active: true,
      items: Array.isArray(body.items) ? body.items.slice(0, 50) : [],
      createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))
    };
    const items = await mut.saveEstimate(d1, tenantId, est, true);
    return finish(sendJson({ ok: true, message: 'Estimate saved.', estimate: est, items }));
  }
  if (pathname === '/patient/activateestimate') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    const active = store.parseBool(body.active, true);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    const found = await mut.activateEstimate(d1, tenantId, eid, active, patient, env);
    return finish(sendJson({ ok: true, estimateId: eid, active, estimate: found }));
  }
  if (pathname === '/patient/estimate/convert' && method === 'POST') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateId || body.estimateID || body.id || '', 80);
    if (!eid) return finish(sendJson({ ok: false, error: 'Estimate ID is required.' }, 400));
    const res = await mut.convertEstimateToBill(d1, tenantId, eid, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Estimate not found.' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, message: 'Estimate converted to invoice.', ...res, kpis }), kpis));
  }
  if (pathname === '/dental/deleteestimate') {
    const body = await parseBody(request);
    const eid = sec.clampString(body.estimateID || body.estimateId || body.id || '', 80);
    await mut.deleteEstimate(d1, tenantId, eid);
    return finish(sendJson({ ok: true, deletedId: eid }));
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
  if (pathname === '/patient/getaddprocedure') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const procName = sec.clampString(body.name || 'Consultation', 160);
      const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
      const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === procName.toLowerCase());
      const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
      const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
      let cost = matchedCatalogCost !== null ? matchedCatalogCost : 1000;
      const hasClientCost = body.cost !== undefined && String(body.cost).trim() !== '';
      if (hasClientCost) {
        const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
        if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
        if (matchedCatalogCost !== null && costCheck.value !== matchedCatalogCost && !isPriceOverrideAuthorized(doctorAccount.role)) {
          return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
        }
        cost = costCheck.value;
      }
      let discount = 0;
      if (body.discount !== undefined && String(body.discount).trim() !== '') {
        const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
        if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
        discount = Math.min(cost, discCheck.value);
      }
      const isOverride = matchedCatalogCost !== null && cost !== matchedCatalogCost;
      const procedure = {
        id: db.newId(),
        patientId: patient.id,
        teeth: sec.clampString(body.teeth || '16', 40) || '16',
        name: procName,
        cost,
        discount,
        total: store.roundCurrency(Math.max(0, cost - discount)),
        notes: sec.clampString(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))}`, 500),
        catalogCost: matchedCatalogCost,
        priceOverrideReason: isOverride ? sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240) : '',
        priceOverrideBy: isOverride ? sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80) : ''
      };
      const items = await mut.saveProcedure(d1, tenantId, procedure, 'list');
      return finish(sendJson({ ok: true, message: 'Procedure saved.', procedure, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['proceduresMasterList'],
      tables: ['dental_procedures']
    });
    const items = patient ? (state.dentalProcedures || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', catalog: state.proceduresMasterList, items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProcedurePanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/getaddprescription') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const medicine = sec.clampString(body.medicine || body.drugName || '', 160);
      if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required' }, 400));
      const prescription = {
        id: db.newId(),
        patientId: patient.id,
        medicine,
        dosage: sec.clampString(body.dosage || '1-0-1', 80),
        duration: sec.clampString(body.duration || '5 Days', 60),
        instruction: sec.clampString(body.instruction || body.instructions || 'After Food', 160),
        date: store.getClinicTodayDDMMYYYY(env)
      };
      const items = await mut.savePrescription(d1, tenantId, prescription, 'list');
      return finish(sendJson({ ok: true, message: 'Prescription saved.', prescription, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['remediesMasterList', 'packageRemediesList'],
      tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
    });
    const items = patient ? (state.prescriptions || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', catalog: state.medicinesMasterList, items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionPanelHtml(patient ? patient.id : '')));
  }
  if (pathname === '/patient/deleteprescription' || pathname === '/dental/deleteprescription') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.prescriptionId || body.rxId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Prescription ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deletePrescription(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Prescription not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'packageRemediesList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/deleteprescription' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Prescription deleted.' }));
  }
  if (pathname === '/patient/editprescription' || pathname === '/dental/editprescription') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.prescriptionId || body.rxId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Prescription ID is required.' }, 400));
    const medicine = sec.clampString(body.medicine || body.drugName || '', 160);
    if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required.' }, 400));
    const updated = await mut.updatePrescription(d1, tenantId, id, {
      medicine,
      dosage: body.dosage !== undefined ? sec.clampString(body.dosage, 80) : undefined,
      duration: body.duration !== undefined ? sec.clampString(body.duration, 60) : undefined,
      instruction: (body.instruction !== undefined || body.instructions !== undefined)
        ? sec.clampString(body.instruction ?? body.instructions ?? '', 160)
        : undefined
    });
    if (!updated) return finish(sendJson({ ok: false, error: 'Prescription not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, updated.patientId, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'packageRemediesList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/editprescription' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: 'Prescription updated.', prescription: updated }));
  }
  if ((pathname === '/patient/applypackage' || pathname === '/dental/applypackage') && method === 'POST') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 400));
    const pkgId = sec.clampString(body.packageId || body.pkgId || body.id || '', 80);
    if (!pkgId) return finish(sendJson({ ok: false, error: 'Package kit ID is required.' }, 400));
    const pkgRow = await d1.prepare(
      `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'packageRemediesList' AND id = ? LIMIT 1`
    ).bind(tenantId, pkgId).first();
    if (!pkgRow) return finish(sendJson({ ok: false, error: 'Package kit not found.' }, 404));
    const pkg = db.safeJsonParse(pkgRow.data_json, { id: pkgRow.id });
    const rawItems = Array.isArray(pkg.items)
      ? pkg.items
      : String(pkg.items || '').split(/[,;\n]+/).map((s) => s.trim()).filter(Boolean);
    const today = store.getClinicTodayDDMMYYYY(env);
    let addedCount = 0;
    for (const rawEntry of rawItems.slice(0, 20)) {
      const entryStr = typeof rawEntry === 'string' ? rawEntry.trim() : String((rawEntry && (rawEntry.medicine || rawEntry.name)) || '').trim();
      if (!entryStr) continue;
      let medicine = entryStr;
      let dosage = '1-0-1';
      let duration = '5 Days';
      let instruction = 'After Food';
      const parenMatch = entryStr.match(/^(.+?)\s*\(([^)]+)\)\s*$/);
      if (parenMatch) {
        medicine = parenMatch[1].trim();
        const meta = parenMatch[2].trim();
        const parts = meta.split(/\s*[x×]\s*|\s*,\s*/i).map((x) => x.trim()).filter(Boolean);
        if (parts[0]) dosage = parts[0];
        if (parts[1]) duration = parts[1];
        if (parts[2]) instruction = parts[2];
      }
      await mut.savePrescription(d1, tenantId, {
        id: db.newId(),
        patientId: patient.id,
        medicine: sec.clampString(medicine, 160),
        dosage: sec.clampString(dosage, 80),
        duration: sec.clampString(duration, 60),
        instruction: sec.clampString(instruction, 160),
        date: today
      });
      addedCount++;
    }
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'packageRemediesList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/applypackage' ? v.buildPrescriptionsHtml(pid) : v.buildPrescriptionPanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: `Applied ${pkg.name || 'package'} (${addedCount} medicines).`, addedCount }));
  }
  if (pathname === '/patient/getaddbill' || pathname === '/patient/getaddindoorbill' || pathname === '/dermatology/getaddbill') {
    const invType = pathname.includes('indoor') ? 'indoor' : 'op';
    if (method === 'POST') {
      const body = await parseBody(request);
      const params = body;
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const amtCheck = parseStrictMoney(params.total ?? params.amount, 'Invoice total', { allowZero: false });
      if (!amtCheck.ok) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      const paidCheck = parseStrictMoney(params.paid, 'Initial paid amount', { allowZero: true, allowEmptyZero: true });
      if (!paidCheck.ok) return finish(sendJson({ ok: false, error: paidCheck.error }, 400));
      const amount = amtCheck.value;
      const paid = paidCheck.value;
      if (paid > amount) return finish(sendJson({ ok: false, error: 'Paid amount cannot exceed invoice total.' }, 400));
      const balance = store.roundCurrency(Math.max(0, amount - paid));
      const rawDesc = params.description !== undefined ? params.description : params.title;
      if (rawDesc !== undefined && !String(rawDesc).trim()) {
        return finish(sendJson({ ok: false, error: 'Invoice description is required.' }, 400));
      }
      const title = sec.clampString(String(rawDesc || '').trim() || (invType === 'indoor' ? 'Indoor Care' : 'Dental Procedure'), 200);
      const rawMode = sec.clampString(params.mode || '', 60);
      const mode = paid > 0 ? (rawMode && !/pending|unpaid/i.test(rawMode) ? rawMode : 'UPI / GPay') : 'Pending';
      const rawProcIds = params.sourceProcIds ?? params.procIds ?? [];
      const reqProcIds = (Array.isArray(rawProcIds) ? rawProcIds : String(rawProcIds || '').split(','))
        .map((s) => sec.clampString(String(s || '').trim(), 80))
        .filter(Boolean)
        .slice(0, 50);
      let serverAmount = amount;
      if (reqProcIds.length) {
        const ph = reqProcIds.map(() => '?').join(', ');
        const procRows = (await d1.prepare(
          `SELECT id, total FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? AND id IN (${ph})`
        ).bind(tenantId, patient.id, ...reqProcIds).all()).results || [];
        if (procRows.length !== new Set(reqProcIds).size) {
          return finish(sendJson({ ok: false, error: 'One or more selected procedures could not be found for this patient.' }, 400));
        }
        const serverSubtotal = store.roundCurrency(procRows.reduce((s, r) => s + Math.max(0, Number(r.total || 0)), 0));
        const discCheck = parseStrictMoney(params.discount, 'Discount', { allowZero: true, allowEmptyZero: true });
        if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
        serverAmount = store.roundCurrency(Math.max(0, serverSubtotal - Math.min(serverSubtotal, discCheck.value)));
        if (serverAmount <= 0) return finish(sendJson({ ok: false, error: 'Invoice total must be greater than zero.' }, 400));
        if (paid > serverAmount) return finish(sendJson({ ok: false, error: 'Paid amount cannot exceed invoice total.' }, 400));
      }
      const serverBalance = store.roundCurrency(Math.max(0, serverAmount - paid));
      if (reqProcIds.length) {
        const alreadyBilled = await mut.getBilledProcIdsForPatient(d1, tenantId, patient.id);
        const dupes = reqProcIds.filter((id) => alreadyBilled.has(id));
        if (dupes.length) {
          return finish(sendJson({ ok: false, error: 'Selected procedure(s) have already been invoiced.', duplicateProcIds: dupes }, 409));
        }
      }
      const baseNotes = sec.clampString(params.notes || '', 300);
      const taggedNotes = reqProcIds.length
        ? `${baseNotes}${baseNotes ? ' ' : ''}[procs:${reqProcIds.join(',')}]`
        : baseNotes;
      const invSeq = await db.nextSeq(d1, tenantId, 'invoice_no', 1000);
      const bill = {
        id: db.newId(),
        billNo: `INV-${invSeq}`,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        title,
        description: title,
        amount: serverAmount,
        paid,
        balance: serverBalance,
        mode,
        notes: taggedNotes,
        invoiceType: invType,
        status: serverBalance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending')
      };
      const bills = await mut.saveBill(d1, tenantId, patient.id, bill, true, env);
      const pending = store.roundCurrency(bills.reduce((sum, b) => sum + (String(b.status || '').toLowerCase() === 'voided' ? 0 : Math.max(0, Number(b.balance || 0))), 0));
      const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
      return finish(attachKpiHeader(sendJson({ ok: true, message: 'Bill saved.', bill, billingSource: reqProcIds.length ? 'procedures' : 'manual', pending, bills, kpis }), kpis));
    }
    const rawBillPid = getRawPatientId(query, body);
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, rawBillPid, {
      doctorMeta,
      tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
    });
    if (rawBillPid && !patient) {
      return finish(isJsonRequest(request, query)
        ? sendJson({ ok: false, error: 'Patient not found' }, 404)
        : sendPartialHtml('<div class="alert alert-warning mb-0">Patient not found.</div>', 404));
    }
    const bills = patient ? (state.patientBills[patient.id] || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', pending: patient ? store.getPatientPendingAmount(state, patient.id) : 0, bills }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillPanelHtml(patient ? patient.id : '', invType)));
  }
  if (pathname === '/home/updatebill') {
    const body = await parseBody(request);
    const billId = sec.clampString(body.billID || body.billId || body.id || '', 80);
    const res = await mut.updateBillRecord(d1, tenantId, billId, getRawPatientId({}, body), body, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Bill not found' }, 404));
    if (res.error) return finish(sendJson({ ok: false, error: res.error }, 400));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(sendJson({ ok: true, message: 'Bill updated.', patientId: res.patientId, bill: res.bill, pending: res.pending, kpis }));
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
  if (pathname === '/patient/addpatientlaborder' || pathname === '/patient/savepatientlaborder') {
    if (pathname === '/patient/savepatientlaborder' && method !== 'POST') return finish(methodNotAllowed('POST'));
    if (method === 'POST') {
      const body = await parseBody(request);
      const params = body;
      const rawPid = getRawPatientId({}, body);
      const cleanedPid = db.cleanRawPid(rawPid);
      const patient = cleanedPid ? await db.getPatientRowByRawId(d1, tenantId, cleanedPid) : null;
      if (cleanedPid && !patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
      const patientName = patient ? patient.fullName : sec.clampString(params.patientName || params.PatientName || '', 120);
      if (!patient && !patientName) return finish(sendJson({ ok: false, error: 'Patient is required for lab order' }, 400));
      const costCheck = parseStrictMoney(params.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      const rawFileIds = params.fileIds !== undefined ? params.fileIds : (params.allottedFileIds !== undefined ? params.allottedFileIds : body['fileIds[]']);
      const fileCheck = await mut.validatePatientFileIds(d1, tenantId, patient ? patient.id : '', rawFileIds);
      if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));

      const wantsHtml = pathname === '/patient/savepatientlaborder' && !isJsonRequest(request, query);
      const saved = await mut.saveLabOrder(d1, tenantId, {
        id: db.newId(),
        labId: sec.clampString(params.labId || params.LabID || '1', 40),
        labName: sec.clampString(params.labName || params.LabName || 'Dentcare Lab', 120),
        date: store.normalizeDateDDMMYYYY(params.orderDate || params.dueDate || store.getClinicTodayDDMMYYYY(env), env),
        patientId: patient ? patient.id : '',
        patientName,
        title: sec.clampString(params.title || params.workType || params.Title || 'Dental Prosthesis', 160),
        tooth: sec.clampString(params.tooth || '', 40),
        cost: costCheck.value,
        status: sec.clampString(params.status || params.OrderStatus || 'Ordered', 40),
        message: sec.clampString(params.notes || params.message || params.Message || '', 500)
      }, wantsHtml ? null : (patient ? 'patient' : 'all'));
      if (fileCheck.fileIds.length && patient) {
        const allotRes = await mut.syncLabOrderFiles(d1, tenantId, saved.order.id, patient.id, fileCheck.fileIds, sec.clampString(params.fileNotes || '', 500));
        if (allotRes.ok) saved.order.allottedFiles = allotRes.allottedFiles;
      }
      if (wantsHtml) return finish(sendPartialHtml('<div class="alert alert-success">Lab order saved.</div>'));
      const hydratedItems = await db.listLabOrdersWithFiles(d1, tenantId, { patientId: patient ? patient.id : '' });
      const hydratedOrder = hydratedItems.find((o) => o.id === saved.order.id) || saved.order;
      return finish(sendJson({ ok: true, message: 'Lab order saved.', order: hydratedOrder, items: hydratedItems }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['suppliersList'],
      tables: ['lab_orders', 'patient_files']
    });
    let items = state.labOrders;
    if (!patient) {
      items = await db.listLabOrdersWithFiles(d1, tenantId);
      state.labOrders = items;
    }
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildLabOrderPanelHtml(patient ? patient.id : '')));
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
  if (pathname === '/patient/deletepatientfile' && method === 'POST') {
    const body = await parseBody(request);
    const fileId = sec.clampString(body.fileId || body.id || query.fileId || query.id || '', 100);
    const delRes = await mut.deletePatientFile(d1, tenantId, fileId, env && env.CLINIC_FILES);
    if (!delRes.ok) return finish(sendJson({ ok: false, error: delRes.error }, delRes.status || 404));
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
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['patient_consents'] });
    const consent = patient ? (state.patientConsents[patient.id] || {}) : {};
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', consent }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildConsentListPanelHtml(patient ? patient.id : '')));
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
  if (pathname === '/patient/getpaymentrequests') {
    if (method === 'POST') {
      const body = await parseBody(request);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const reqRec = {
        id: db.newId(),
        patientId: patient.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
        amount: sec.safeNumber(body.amount, { min: 0, max: 100000000, fallback: 0 }),
        status: sec.clampString(body.status || 'Requested', 40),
        notes: sec.clampString(body.notes || '', 300)
      };
      const items = await mut.savePaymentRequest(d1, tenantId, reqRec, true);
      return finish(sendJson({ ok: true, request: reqRec, items }));
    }
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['payment_requests'] });
    const items = patient ? (state.paymentRequests || []) : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, patientId: patient ? patient.id : '', items }));
    return finish(sendPartialHtml(renderClinicalTableHtml(
      ['Date', 'Amount', 'Status', 'Notes'],
      items.map((r) => [esc(r.date), esc(store.formatMoney(r.amount, doctorMeta.currencyCode)), apptStatusChip(r.status), esc(r.notes || '—')]),
      'No payment requests',
      'Payment links or reminders will appear here when created.'
    )));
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
    return finish(sendPartialHtml(`<div class="card p-3" style="border:1px solid var(--ui-line);background:var(--ui-surface);">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <strong style="color:var(--ui-ink);">${esc(patient.fullName)}</strong>
        <span class="ui-chip ui-chip-mint">#${esc(patient.fileNumber)}</span>
      </div>
      <div class="small" style="color:var(--ui-muted);">${esc(patient.mobile)} · ${esc(patient.locationName)}</div>
      <div class="small mt-1" style="color:var(--ui-ink-secondary);">Allergies: ${esc(patient.allergies || 'None reported')}</div>
    </div>`));
  }
  if (pathname === '/patient/getheaingcentreclinicalexamination' || pathname === '/patient/gethomeopathyclinicalexamination') {
    return finish(sendPartialHtml(`<div class="ui-empty-state"><p class="ui-empty-state-title">Dental clinic workspace</p><p class="ui-empty-state-desc">Use Clinical Examination or Dental Consultation to record findings.</p></div>`));
  }

  // Dental Chairside Endpoints
  if (pathname === '/dental/completeconsultation') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    const consultationId = sec.clampString(body.consultationID || body.consultationId || db.newId(), 80);
    const rawFollowup = sec.clampString(body.followupDate || body.followDate || '', 30);
    const followupDate = rawFollowup ? store.normalizeDateDDMMYYYY(rawFollowup, env) : '';
    const rec = {
      id: consultationId,
      patientId: patient ? patient.id : '',
      patientName: patient ? patient.fullName : '',
      date: store.normalizeDateDDMMYYYY(body.consultationDate || store.getClinicTodayDDMMYYYY(env), env),
      followupDate,
      selectChart: sec.clampString(body.selectChart || 'adult', 20),
      status: 'Completed',
      completedAt: new Date().toISOString()
    };
    const targetApptId = sec.clampString(body.appointmentId || body.appointmentID || '', 80);
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    await mut.completeConsultation(d1, tenantId, rec, targetApptId, patient ? patient.id : '', env);
    const curPid = rec.patientId || '';
    const [kpis, nextCheckin, nextApptsRes] = await Promise.all([
      db.loadDashboardKpisOnly(d1, tenantId, todayStr),
      d1.prepare(
        `SELECT c.patient_id AS id, COALESCE(NULLIF(p.full_name, ''), c.patient_name) AS name, COALESCE(NULLIF(p.mobile, ''), c.mobile) AS mobile
         FROM checkins c
         LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
         WHERE c.tenant_id = ? AND c.checkin_date = ? AND c.patient_id != ? AND (p.id IS NULL OR p.active != 0)
         ORDER BY c.rowid ASC LIMIT 1`
      ).bind(tenantId, todayStr, curPid).first(),
      d1.prepare(
        `SELECT a.patient_id AS id, COALESCE(NULLIF(p.full_name, ''), a.title) AS name, COALESCE(NULLIF(p.mobile, ''), a.mobile) AS mobile, a.date, a.time
         FROM appointments a
         LEFT JOIN patients p ON p.tenant_id = a.tenant_id AND p.id = a.patient_id
         WHERE a.tenant_id = ? AND a.date = ? AND a.patient_id != ?
           AND lower(a.status) NOT IN ('completed', 'cancelled', 'no-show', 'no show')
           AND (p.id IS NULL OR p.active != 0)
         ORDER BY a.rowid ASC`
      ).bind(tenantId, todayStr, curPid).all()
    ]);
    let nextPatient = null;
    if (nextCheckin && nextCheckin.id) {
      nextPatient = {
        id: String(nextCheckin.id),
        name: String(nextCheckin.name || 'Patient'),
        mobile: String(nextCheckin.mobile || '')
      };
    } else {
      const upcoming = (nextApptsRes.results || []).filter((r) => r && r.id).sort(store.compareAppointmentsChronological);
      if (upcoming[0]) {
        nextPatient = {
          id: String(upcoming[0].id),
          name: String(upcoming[0].name || 'Patient'),
          mobile: String(upcoming[0].mobile || '')
        };
      }
    }
    return finish(attachKpiHeader(sendJson({ ok: true, consultationId, patientId: rec.patientId, date: rec.date, status: 'Completed', followupDate, nextPatient, kpis }), kpis));
  }
  if (pathname === '/dental/reopenconsultation') {
    const body = await parseBody(request);
    const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
    const appointmentId = sec.clampString(body.appointmentID || body.appointmentId || '', 80);
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    if (!consultationId && !appointmentId && !patient) {
      return finish(sendJson({ ok: false, error: 'consultationId, appointmentId, or patientId is required.' }, 400));
    }
    const res = await mut.reopenConsultation(d1, tenantId, {
      consultationId,
      patientId: patient ? patient.id : '',
      appointmentId
    }, env);
    if (!res) return finish(sendJson({ ok: false, error: 'Completed consultation not found.' }, 404));
    const kpis = await db.loadDashboardKpisOnly(d1, tenantId, store.getClinicTodayDDMMYYYY(env));
    return finish(attachKpiHeader(sendJson({ ok: true, ...res, kpis }), kpis));
  }
  if (pathname === '/dental/patientdentalnotesupper' || pathname === '/dental/patientdentalnoteslower') {
    const arch = pathname.endsWith('upper') ? 'Upper' : 'Lower';
    if (method === 'POST') {
      const body = await parseBody(request);
      const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
      const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
      if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
      const noteText = sec.clampString(body.note || body.notes || body.text || '', 2000);
      const teeth = sec.clampString(body.teeth || '', 80);
      if (!noteText && !teeth) return finish(sendJson({ ok: false, error: `${arch} arch note is required` }, 400));
      const today = store.getClinicTodayDDMMYYYY(env);
      const rec = {
        id: db.newId(),
        patientId: patient.id,
        consultationId,
        arch,
        teeth,
        note: noteText,
        date: today,
        createdAt: new Date().toISOString()
      };
      const condRec = (teeth || body.conditionName) ? {
        id: `archnote_${rec.id}`,
        patientId: patient.id,
        consultationId,
        arch,
        teeth: teeth || arch,
        conditionName: sec.clampString(body.conditionName || `${arch} Arch Note`, 120),
        note: noteText,
        date: today
      } : null;
      const notes = await mut.saveArchNoteAndCondition(d1, tenantId, rec, condRec);
      return finish(sendJson({ ok: true, message: `${arch} arch note saved.`, arch, consultationId, patientId: patient.id, note: rec, notes }));
    }
    const consultationId = sec.clampString(query.consultationID || query.consultationId || '', 80);
    const { state, patient } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['notes'], notesArch: arch });
    const items = patient ? state.notes : [];
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, arch, consultationId, patientId: patient ? patient.id : '', notes: items }));
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalArchNotesPanelHtml(patient ? patient.id : '', consultationId, arch)));
  }
  if (pathname === '/dental/deletearchnote') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.noteId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Arch note ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteArchNote(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Arch note not found.' }, 404));
    const rawArch = String(body.arch || '').trim().toLowerCase();
    const normArch = rawArch === 'lower' ? 'Lower' : 'Upper';
    const consultationId = sec.clampString(body.consultationID || body.consultationId || '', 80);
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, tables: ['notes'], notesArch: normArch });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalArchNotesPanelHtml(patient.id, consultationId, normArch)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Arch note deleted.' }));
  }
  if (pathname === '/dental/conditions') {
    if (method === 'POST') { await parseBody(request); return finish(sendJson(true)); }
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['patient_bills', 'patient_conditions']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).customizePatientPage(readPartial('dc_section1.html'), pid)));
  }
  if (pathname === '/dental/getdentalconditions') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), { doctorMeta, tables: ['dental_conditions'] });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalConditionsHtml(pid)));
  }
  if (pathname === '/dental/patientdentaldetailconditions') {
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, body.patientID || body.patientId || body.patientid);
    if (!patient) return finish(sendJson(false, 404));
    const cid = sec.clampString(body.dentalConditionID || '1', 20);
    const teeth = sec.clampString(String(body.teethNumbers || '').replace(/,+$/, ''), 120);
    if (cid === '0') {
      await mut.clearDentalConditions(d1, tenantId, patient.id);
    } else if (teeth) {
      await mut.saveDentalCondition(d1, tenantId, {
        id: db.newId(),
        patientId: patient.id,
        consultationId: sec.clampString(body.consultationID || body.consultationId || '', 80),
        teeth,
        conditionId: cid,
        conditionName: DENTAL_CONDITION_MAP[cid] || 'Caries',
        date: store.normalizeDateDDMMYYYY(body.CreateDateTime || store.getClinicTodayDDMMYYYY(env), env)
      });
    }
    return finish(sendJson(true));
  }
  if (pathname === '/dental/deletecondition' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.conditionId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Condition ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteDentalCondition(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Condition not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, tables: ['dental_conditions'] });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildDentalConditionsHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Condition removed.' }));
  }
  if (pathname === '/dental/getteethimage') {
    const cleaned = db.cleanRawPid(query.patientID || query.patientid);
    const t = String(query.teethNumber || '18').replace(/[^0-9]/g, '') || '18';
    const cls = ['1', '2', '5', '6'].includes(t[0]) ? 'upper' : 'lower';
    const sub = ['5', '6', '7', '8'].includes(t[0]) ? 'normal/pediatric' : 'normal';
    let hasCond = false;
    if (cleaned) {
      const rows = await d1.prepare(
        `SELECT teeth FROM dental_conditions WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL}`
      ).bind(tenantId, tenantId, cleaned, cleaned).all();
      hasCond = (rows.results || []).some((c) => String(c.teeth || '').split(',').map((x) => x.trim()).includes(t));
    }
    return finish(sendPartialHtml(`<img src="/Content/images/dental/${sub}/${esc(t)}.svg" class="${cls}" style="${hasCond ? 'filter:drop-shadow(0 0 4px var(--ui-danger)) sepia(0.6);' : ''}" alt="Tooth ${esc(t)}">`));
  }
  if (pathname === '/dental/addprocedure') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId({}, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    if (body.name !== undefined && !String(body.name).trim()) {
      return finish(sendJson({ ok: false, error: 'Procedure name is required.' }, 400));
    }
    const procName = sec.clampString(String(body.name || '').trim() || 'Consultation', 160);
    const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
    const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === procName.toLowerCase());
    const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
    const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
    let cost = matchedCatalogCost !== null ? matchedCatalogCost : 1000;
    const hasClientCost = body.cost !== undefined && String(body.cost).trim() !== '';
    if (hasClientCost) {
      const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      if (matchedCatalogCost !== null && costCheck.value !== matchedCatalogCost && !isPriceOverrideAuthorized(doctorAccount.role)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
      }
      cost = costCheck.value;
    }
    let discount = 0;
    if (body.discount !== undefined && String(body.discount).trim() !== '') {
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
      if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      discount = Math.min(cost, discCheck.value);
    }
    const total = store.roundCurrency(Math.max(0, cost - discount));
    const notes = sec.clampString(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))}`, 500);
    const isOverride = hasClientCost && matchedCatalogCost !== null && cost !== matchedCatalogCost;
    const count = await mut.saveProcedure(d1, tenantId, {
      id: db.newId(),
      patientId: patient.id,
      teeth: sec.clampString(body.teeth || '16', 40) || '16',
      name: procName,
      cost,
      discount,
      total,
      notes,
      catalogCost: matchedCatalogCost,
      priceOverrideReason: isOverride ? sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240) : '',
      priceOverrideBy: isOverride ? sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80) : ''
    }, 'count');
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, { doctorMeta, catalogs: ['proceduresMasterList'], tables: ['dental_procedures'] });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProceduresHtml(pid)));
    }
    return finish(sendJson({ ok: true, patientId: patient.id, count }));
  }
  if ((pathname === '/dental/updateprocedure' || pathname === '/patient/updateprocedure') && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.procedureId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Procedure ID is required.' }, 400));
    const name = sec.clampString(body.name || '', 160);
    if (!name) return finish(sendJson({ ok: false, error: 'Procedure name is required.' }, 400));
    const catRows = (await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'proceduresMasterList' ORDER BY sort_order ASC`).bind(tenantId).all()).results || [];
    const match = catRows.map((r) => db.safeJsonParse(r.data_json, {})).find((p) => String(p.name || '').trim().toLowerCase() === name.toLowerCase());
    const rawCatCost = match ? Number(String(match.cost || '').replace(/[^\d.]/g, '')) : Number.NaN;
    const matchedCatalogCost = (Number.isFinite(rawCatCost) && rawCatCost >= 0) ? store.roundCurrency(rawCatCost) : null;
    let cost;
    if (body.cost !== undefined && String(body.cost).trim() !== '') {
      const costCheck = parseStrictMoney(body.cost, 'Procedure cost', { allowZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      if (matchedCatalogCost !== null && costCheck.value !== matchedCatalogCost && !isPriceOverrideAuthorized(doctorAccount.role)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized doctor or clinic admin may override catalog procedure pricing.' }, 403));
      }
      cost = costCheck.value;
    }
    let discount;
    if (body.discount !== undefined && String(body.discount).trim() !== '') {
      const discCheck = parseStrictMoney(body.discount, 'Discount', { allowZero: true });
      if (!discCheck.ok) return finish(sendJson({ ok: false, error: discCheck.error }, 400));
      discount = discCheck.value;
    }
    const isOverride = cost !== undefined && matchedCatalogCost !== null && cost !== matchedCatalogCost;
    const updated = await mut.updateProcedure(d1, tenantId, id, {
      teeth: body.teeth !== undefined ? sec.clampString(body.teeth, 40) : undefined,
      name,
      cost,
      discount,
      notes: body.notes !== undefined ? sec.clampString(body.notes, 500) : undefined,
      catalogCost: matchedCatalogCost !== null ? matchedCatalogCost : undefined,
      ...(isOverride ? {
        priceOverrideReason: sec.clampString(body.overrideReason || body.priceOverrideReason || 'Authorized override', 240),
        priceOverrideBy: sec.clampString(doctorAccount.loginId || doctorAccount.id || '', 80)
      } : {})
    });
    if (!updated) return finish(sendJson({ ok: false, error: 'Procedure not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, updated.patientId, {
        doctorMeta,
        catalogs: ['proceduresMasterList'],
        tables: ['dental_procedures']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/updateprocedure' ? v.buildProceduresHtml(pid) : v.buildProcedurePanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, message: 'Procedure updated.', procedure: updated }));
  }
  if ((pathname === '/dental/deleteprocedure' || pathname === '/patient/deleteprocedure') && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || body.procedureId || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Procedure ID is required.' }, 400));
    const rawPid = getRawPatientId({}, body);
    const patient = rawPid ? await db.getPatientRowByRawId(d1, tenantId, rawPid) : null;
    const deleted = await mut.deleteProcedure(d1, tenantId, id, patient ? patient.id : '');
    if (!deleted) return finish(sendJson({ ok: false, error: 'Procedure not found.' }, 404));
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query) && patient) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['proceduresMasterList'],
        tables: ['dental_procedures']
      });
      const v = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(pathname === '/dental/deleteprocedure' ? v.buildProceduresHtml(pid) : v.buildProcedurePanelHtml(pid)));
    }
    return finish(sendJson({ ok: true, deletedId: id, message: 'Procedure deleted.' }));
  }
  if (pathname === '/dental/addprescription') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const patient = await db.getPatientRowByRawId(d1, tenantId, getRawPatientId(query, body));
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found' }, 400));
    const medicine = sec.clampString(body.medicine || '', 160);
    if (!medicine) return finish(sendJson({ ok: false, error: 'Medicine name is required.' }, 400));
    const count = await mut.savePrescription(d1, tenantId, {
      id: db.newId(),
      patientId: patient.id,
      medicine,
      dosage: sec.clampString(body.dosage || '1-0-1', 80),
      duration: sec.clampString(body.duration || '5 Days', 60),
      instruction: sec.clampString(body.instruction || 'After Food', 160),
      date: store.getClinicTodayDDMMYYYY(env)
    }, 'count');
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const { state, pid } = await db.loadPatientWithTables(d1, tenantId, patient.id, {
        doctorMeta,
        catalogs: ['remediesMasterList', 'packageRemediesList'],
        tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
      });
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionsHtml(pid)));
    }
    return finish(sendJson({ ok: true, patientId: patient.id, count }));
  }
  if (pathname === '/dental/procedures') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['proceduresMasterList'],
      tables: ['dental_procedures']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildProceduresHtml(pid)));
  }
  if (pathname === '/dental/prescriptionremedies') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      catalogs: ['remediesMasterList', 'packageRemediesList'],
      tables: ['prescriptions', 'patient_conditions', 'clinical_exams', 'notes']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPrescriptionsHtml(pid)));
  }
  if (pathname === '/dental/billing') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      doctorMeta,
      tables: ['dental_procedures', 'patient_bills', 'bill_payments', 'patient_estimates']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildBillingHtml(pid)));
  }
  if (pathname === '/dental/previewandprint') {
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, getRawPatientId(query), {
      meta: true,
      doctorMeta,
      tables: ['dental_conditions', 'dental_procedures', 'prescriptions', 'patient_conditions', 'clinical_exams', 'notes', 'patient_bills', 'bill_payments']
    });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPreviewAndPrintHtml(pid)));
  }

  // Lab Endpoints
  if (pathname === '/lab/getlabs') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    const trs = list.map((l) => `<tr><td data-label="Lab Name"><strong>${esc(l.name)}</strong></td><td data-label="Contact">${esc(l.contactPerson || '—')}</td><td data-label="Phone" style="font-variant-numeric:tabular-nums;">${esc(l.phone || '—')}</td><td data-label="Email">${esc(l.email || '—')}</td><td data-label="Category">${esc(l.category || 'Dental Lab')}</td></tr>`).join('');
    return finish(sendPartialHtml(`<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Lab Name</th><th>Contact</th><th>Phone</th><th>Email</th><th>Category</th></tr></thead><tbody>${trs}</tbody></table></div>`));
  }
  if (pathname === '/lab/checkduplicatelab') {
    const name = String(query.LabName || query.labName || '').trim().toLowerCase();
    if (!name) return finish(sendJson(''));
    const rows = await d1.prepare(`SELECT data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const dup = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, {})).find((l) => String(l.name || '').toLowerCase() === name);
    return finish(sendJson(dup ? dup.name : ''));
  }
  if (pathname === '/lab/laborders') {
    let html = readPartial('lab_divlaborder.html');
    const orders = await db.listLabOrdersWithFiles(d1, tenantId);
    const labRows = orders.length
      ? orders.map((o) => `<tr><td style="display:none">${esc(o.labId)}</td><td style="display:none">${esc(o.id)}</td><td data-label="Date" class="tabular-nums">${esc(store.formatDisplayDate(o.date))}</td><td data-label="Patient"><strong>${esc(o.patientName)}</strong></td><td data-label="Lab Partner">${esc(o.labName)}</td><td data-label="Order Title">${esc(o.title)}</td><td data-label="Status">${apptStatusChip(o.status)}</td><td style="display:none">${esc(o.message)}</td></tr>`).join('')
      : `<tr><td colspan="5" data-label="Lab Orders" class="text-center text-muted py-3">No lab orders recorded yet.</td></tr>`;
    html = html.replace(/<tbody>[\s\S]*?<\/tbody>/i, `<tbody>${labRows}</tbody>`);
    return finish(sendPartialHtml(html));
  }
  if (pathname === '/lab/labnameautocomplete') {
    const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all();
    const list = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    return finish(sendJson(list.map((l) => `${l.id}-${l.name}-${l.phone || ''}`)));
  }
  if (pathname === '/lab/quickaddpatient' && method === 'POST') {
    const body = await parseBody(request);
    let fn = sec.clampString(body.FirstName || body.firstName || '', 80);
    let ln = sec.clampString(body.LastName || body.lastName || '', 80);
    const rawFull = sec.clampString(body.fullName || body.FullName || body.name || '', 160);
    if (!fn && rawFull) {
      const parts = rawFull.split(/\s+/).filter(Boolean);
      fn = sec.clampString(parts[0] || '', 80);
      ln = sec.clampString(parts.slice(1).join(' '), 80);
    }
    const gender = normalizeGenderCode(body.gender !== undefined ? body.gender : body.Gender, '1');
    const title = sec.clampString(body.title || body.Title || defaultTitleForGender(gender), 20);
    const mobile = store.normalizePhone(body.phone || body.mobile || body.CellPhone || body.cellPhone || '');
    if (!fn || mobile.length !== 10) {
      return finish(sendJson({ ok: false, error: 'Enter patient name and a valid 10-digit mobile number.' }, 400));
    }
    const rawAge = body.age !== undefined ? body.age : body.Age;
    let ageVal = undefined;
    if (rawAge !== undefined && String(rawAge).trim() !== '') {
      const parsedAge = Number(String(rawAge).trim());
      if (!Number.isFinite(parsedAge) || parsedAge < 0 || parsedAge > 120) {
        return finish(sendJson({ ok: false, error: 'Patient age must be a valid number between 0 and 120.' }, 400));
      }
      ageVal = Math.floor(parsedAge);
    }
    const rawDob = sec.clampString(body.dob || body.DOB || '', 30);
    const normDob = rawDob ? store.normalizeDateDDMMYYYY(rawDob) : '';
    const forceDuplicate = store.parseBool(body.forceDuplicate, false);
    if (!forceDuplicate) {
      const dup = await d1.prepare(`SELECT id, full_name FROM patients WHERE tenant_id = ? AND mobile = ? LIMIT 1`).bind(tenantId, mobile).first();
      if (dup) {
        return finish(sendJson({
          ok: false,
          duplicate: true,
          error: `A patient (${dup.full_name}) with mobile ${mobile} already exists. Confirm to create anyway.`
        }, 409));
      }
    }
    const locRaw = sec.clampString(body.locationId || body.Location || '', 120);
    const locId = store.resolveLocationId(locRaw, doctorMeta.locations);
    const locName = store.resolveLocationName(locId, doctorMeta.locations);
    const allergies = sec.clampString(body.allergies || body.Allergies || '', 500);
    const fullName = rawFull || `${title} ${fn} ${ln}`.replace(/\s+/g, ' ').trim();
    const created = await db.insertPatient(d1, tenantId, {
      title,
      firstName: fn,
      lastName: ln,
      fullName,
      gender,
      mobile,
      email: sec.clampString(body.email || body.Email || '', 120),
      locationId: locId,
      locationName: locName,
      addedDate: store.getClinicTodayDDMMYYYY(env),
      avatar: fn[0].toUpperCase(),
      color: 'var(--ui-teal)',
      active: true,
      dob: normDob,
      age: ageVal,
      maritalStatus: '',
      children: 0,
      phone: '',
      fax: '',
      address1: '',
      address2: '',
      country: 'India',
      state: doctorMeta.state || '',
      city: doctorMeta.city || '',
      region: '',
      zip: '',
      group: 'Regular Patients',
      patientGroup: 'Regular Patients',
      allergies,
      medicalHistory: '',
      emergencyContact: '',
      note: '',
      referredBy: ''
    });
    return finish(sendJson({ ok: true, patient: { ...created, phone: created.mobile } }));
  }
  if (pathname === '/lab/addlab') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const labName = sec.clampString(body.LabName || body.name || '', 120);
    if (!labName) return finish(sendJson({ ok: false, error: 'Lab partner name is required.' }, 400));
    const labPhone = sec.clampString(body.LabContact || body.phone || '', 20);
    if (labPhone && labPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid lab phone number with at least 10 digits.' }, 400));
    }
    const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const dupLab = (supRows.results || []).some((r) => {
      const obj = db.safeJsonParse(r.data_json, {});
      return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
    });
    if (dupLab) return finish(sendJson({ ok: false, error: `Lab partner "${labName}" already exists.` }, 409));
    const partner = {
      id: db.newId(),
      name: labName,
      contactPerson: sec.clampString(body.ContactPerson || 'Lab Desk', 80),
      phone: labPhone,
      email: sec.clampString(body.LabEmail || body.email || '', 120),
      city: sec.clampString(body.City || doctorMeta.city || '', 60),
      category: sec.clampString(body.Category ?? body.category ?? '', 80) || 'Dental Lab'
    };
    await mut.saveSettingsEntry(d1, tenantId, 'suppliersList', partner);
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, partner }));
    return finish(sendPartialHtml(`<div class="alert alert-success">Dental lab ${esc(labName)} saved</div>`));
  }
  if (pathname === '/lab/updatepartner' && method === 'POST') {
    const body = await parseBody(request);
    const partnerId = sec.clampString(body.id || body.partnerId || body.labId || body.LabID || '', 80);
    if (!partnerId) return finish(sendJson({ ok: false, error: 'Lab partner ID is required.' }, 400));
    const labName = sec.clampString(body.LabName || body.name || '', 120);
    if (!labName) return finish(sendJson({ ok: false, error: 'Lab partner name is required.' }, 400));
    const labPhone = sec.clampString(body.LabContact || body.phone || '', 20);
    if (labPhone && labPhone.replace(/\D/g, '').length < 10) {
      return finish(sendJson({ ok: false, error: 'Please enter a valid lab phone number with at least 10 digits.' }, 400));
    }
    const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
    const existingRow = (supRows.results || []).find((r) => String(r.id) === partnerId);
    if (!existingRow) return finish(sendJson({ ok: false, error: 'Lab partner not found.' }, 404));
    const dupLab = (supRows.results || []).some((r) => {
      if (String(r.id) === partnerId) return false;
      const obj = db.safeJsonParse(r.data_json, {});
      return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
    });
    if (dupLab) return finish(sendJson({ ok: false, error: `Lab partner "${labName}" already exists.` }, 409));
    const existingObj = db.safeJsonParse(existingRow.data_json, { id: partnerId });
    const nextEntry = {
      ...existingObj,
      id: partnerId,
      name: labName,
      contactPerson: sec.clampString(body.ContactPerson ?? body.contactPerson ?? existingObj.contactPerson ?? 'Lab Desk', 80),
      phone: (body.LabContact !== undefined || body.phone !== undefined) ? labPhone : String(existingObj.phone || ''),
      email: sec.clampString(body.LabEmail ?? body.email ?? existingObj.email ?? '', 120),
      city: sec.clampString(body.City ?? body.city ?? existingObj.city ?? doctorMeta.city ?? '', 60),
      category: sec.clampString(body.Category ?? body.category ?? (existingObj.category || 'Dental Lab'), 80)
    };
    await d1.batch([
      d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = 'suppliersList' AND id = ?`).bind(JSON.stringify(nextEntry), tenantId, partnerId),
      d1.prepare(`UPDATE lab_orders SET lab_name = ? WHERE tenant_id = ? AND lab_id = ?`).bind(labName, tenantId, partnerId),
      db.touchSavedAtStmt(d1, tenantId)
    ]);
    return finish(sendJson({ ok: true, partner: nextEntry }));
  }
  if (pathname === '/lab/deletepartner' && method === 'POST') {
    const body = await parseBody(request);
    const partnerId = sec.clampString(body.id || body.partnerId || body.labId || body.LabID || '', 80);
    if (!partnerId) return finish(sendJson({ ok: false, error: 'Lab partner ID is required.' }, 400));
    const deleted = await mut.deleteSettingsEntry(d1, tenantId, 'suppliersList', partnerId, false);
    if (!deleted) return finish(sendJson({ ok: false, error: 'Lab partner not found.' }, 404));
    return finish(sendJson({ ok: true, deletedId: partnerId }));
  }
  if (pathname === '/lab/addlaborder') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const rawPatient = sec.clampString(body.PatientName || body.patientName || '', 160);
    const explicitPid = body.PatientID ?? body.patientId ?? body.patientid;
    const cleanedExplicit = db.cleanRawPid(explicitPid);
    let pRow = null;
    if (cleanedExplicit) {
      pRow = await db.getPatientRowByRawId(d1, tenantId, cleanedExplicit);
      if (!pRow) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    } else if (rawPatient.includes(' - ')) {
      const prefixPid = db.cleanRawPid(rawPatient.split(' - ')[0].trim());
      if (prefixPid) pRow = await db.getPatientRowByRawId(d1, tenantId, prefixPid);
    }
    const pName = pRow ? String(pRow.fullName) : (rawPatient.includes(' - ') ? rawPatient.split(' - ').slice(1).join(' - ').trim() : rawPatient);
    if (!pName) return finish(sendJson({ ok: false, error: 'Patient is required for lab order' }, 400));
    const costCheck = parseStrictMoney(body.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
    if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    const fileCheck = await mut.validatePatientFileIds(d1, tenantId, pRow ? String(pRow.id) : '', rawFileIds);
    if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));

    const labName = sec.clampString(body.LabName || body.labName || 'Dentcare Lab', 120);
    let labId = sec.clampString(body.LabID || body.labId || '', 40);
    if (!labId) {
      const supRows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'suppliersList'`).bind(tenantId).all();
      const matchedLab = (supRows.results || []).find((r) => {
        const obj = db.safeJsonParse(r.data_json, {});
        return String(obj.name || '').trim().toLowerCase() === labName.toLowerCase();
      });
      labId = matchedLab ? String(matchedLab.id) : '1';
    }
    const savedOrder = await mut.saveLabOrder(d1, tenantId, {
      labId,
      labName,
      date: store.normalizeDateDDMMYYYY(body.OrderDate || body.orderDate || store.getClinicTodayDDMMYYYY(env), env),
      patientId: pRow ? String(pRow.id) : '',
      patientName: pName,
      title: sec.clampString(body.Title || body.title || 'Dental Crown', 160),
      tooth: sec.clampString(body.tooth || body.Tooth || '', 40),
      cost: costCheck.value,
      status: sec.clampString(body.OrderStatus || body.status || 'New', 40),
      message: sec.clampString(body.Message || body.message || body.notes || '', 500)
    });
    const rawDue = sec.clampString(body.dueDate || body.due_date || body.DueDate || body.expectedDeliveryDate || '', 40);
    const normDue = rawDue ? store.normalizeDateDDMMYYYY(rawDue, env) : '';
    savedOrder.dueDate = normDue;
    if (normDue) {
      try {
        await d1.prepare(`UPDATE lab_orders SET due_date = ? WHERE tenant_id = ? AND id = ?`).bind(normDue, tenantId, String(savedOrder.id)).run();
      } catch (_) {}
    }
    if (fileCheck.fileIds.length && pRow) {
      const allotRes = await mut.syncLabOrderFiles(d1, tenantId, savedOrder.id, pRow.id, fileCheck.fileIds, sec.clampString(body.fileNotes || '', 500));
      if (allotRes.ok) savedOrder.allottedFiles = allotRes.allottedFiles;
    }
    if (isJsonRequest(request, query)) return finish(sendJson({ ok: true, order: savedOrder }));
    return finish(sendPartialHtml('<div class="alert alert-success">Lab order saved successfully</div>'));
  }
  if (pathname === '/lab/updatelaborder' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID required' }, 400));
    const existingOrder = await d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, orderId).first();
    if (!existingOrder) return finish(sendJson({ ok: false, error: 'Lab order not found' }, 404));

    const hasTitle = body.Title !== undefined || body.title !== undefined;
    const rawTitle = body.Title !== undefined ? body.Title : body.title;
    const nextTitle = hasTitle ? sec.clampString(rawTitle ?? '', 160) : undefined;
    if (hasTitle && !nextTitle) {
      return finish(sendJson({ ok: false, error: 'Lab order title is required.' }, 400));
    }
    let nextCost = undefined;
    if (body.cost !== undefined) {
      const costCheck = parseStrictMoney(body.cost, 'Lab order cost', { allowZero: true, allowEmptyZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      nextCost = costCheck.value;
    }

    const rawPatient = sec.clampString(body.PatientName || body.patientName || '', 160);
    const explicitPid = body.PatientID ?? body.patientId ?? body.patientid;
    const cleanedExplicit = db.cleanRawPid(explicitPid);
    let pRow = null;
    if (cleanedExplicit) {
      pRow = await db.getPatientRowByRawId(d1, tenantId, cleanedExplicit);
      if (!pRow) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    } else if (rawPatient.includes(' - ')) {
      const prefixPid = db.cleanRawPid(rawPatient.split(' - ')[0].trim());
      if (prefixPid) pRow = await db.getPatientRowByRawId(d1, tenantId, prefixPid);
    }
    const pName = pRow ? String(pRow.fullName) : (rawPatient.includes(' - ') ? rawPatient.split(' - ').slice(1).join(' - ').trim() : rawPatient);
    const targetPatientId = pRow ? String(pRow.id) : String(existingOrder.patient_id || '');
    const hasFileIds = body.fileIds !== undefined || body.allottedFileIds !== undefined || body['fileIds[]'] !== undefined;
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    let fileCheck = { ok: true, fileIds: [] };
    if (hasFileIds) {
      fileCheck = await mut.validatePatientFileIds(d1, tenantId, targetPatientId, rawFileIds);
      if (!fileCheck.ok) return finish(sendJson({ ok: false, error: fileCheck.error }, fileCheck.status || 400));
    }

    const order = await mut.updateLabOrder(d1, tenantId, orderId, {
      labId: body.LabID !== undefined || body.labId !== undefined ? sec.clampString(body.LabID ?? body.labId ?? '', 40) : undefined,
      labName: body.LabName !== undefined || body.labName !== undefined ? sec.clampString(body.LabName ?? body.labName ?? '', 120) : undefined,
      patientId: pRow ? String(pRow.id) : undefined,
      patientName: (body.PatientName !== undefined || body.patientName !== undefined) ? pName : undefined,
      title: nextTitle,
      tooth: (body.tooth !== undefined || body.Tooth !== undefined) ? sec.clampString(body.tooth ?? body.Tooth ?? '', 40) : undefined,
      status: body.OrderStatus !== undefined || body.status !== undefined ? sec.clampString(body.OrderStatus ?? body.status ?? '', 40) : undefined,
      message: (body.Message !== undefined || body.message !== undefined || body.notes !== undefined) ? sec.clampString(body.Message ?? body.message ?? body.notes ?? '', 500) : undefined,
      cost: nextCost
    });
    if (!order) return finish(sendJson({ ok: false, error: 'Lab order not found' }, 404));
    if (order.error) return finish(sendJson({ ok: false, error: order.error }, 400));
    const hasDueDate = body.dueDate !== undefined || body.due_date !== undefined || body.DueDate !== undefined || body.expectedDeliveryDate !== undefined;
    if (hasDueDate) {
      const rawDue = sec.clampString(body.dueDate ?? body.due_date ?? body.DueDate ?? body.expectedDeliveryDate ?? '', 40);
      const normDue = rawDue ? store.normalizeDateDDMMYYYY(rawDue, env) : '';
      order.dueDate = normDue;
      try {
        await d1.prepare(`UPDATE lab_orders SET due_date = ? WHERE tenant_id = ? AND id = ?`).bind(normDue, tenantId, String(orderId)).run();
      } catch (_) {}
    } else {
      order.dueDate = String(existingOrder.due_date || '');
    }
    if (hasFileIds) {
      const allotRes = await mut.syncLabOrderFiles(d1, tenantId, orderId, targetPatientId, fileCheck.fileIds, sec.clampString(body.fileNotes || '', 500));
      if (!allotRes.ok) return finish(sendJson({ ok: false, error: allotRes.error }, allotRes.status || 400));
      order.allottedFiles = allotRes.allottedFiles;
    }
    return finish(sendJson({ ok: true, order }));
  }
  if (pathname === '/lab/allotfiles' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.orderId || body.id || body.labOrderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID is required.' }, 400));
    const rawFileIds = body.fileIds !== undefined ? body.fileIds : (body.allottedFileIds !== undefined ? body.allottedFileIds : body['fileIds[]']);
    const notes = sec.clampString(body.notes || '', 500);
    const res = await mut.syncLabOrderFiles(d1, tenantId, orderId, '', rawFileIds, notes);
    if (!res.ok) return finish(sendJson({ ok: false, error: res.error }, res.status || 400));
    return finish(sendJson({ ok: true, orderId: res.orderId, allottedFiles: res.allottedFiles }));
  }
  if (pathname === '/lab/unallotfile' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.orderId || body.id || body.labOrderId || body.OrderID || '', 80);
    const fileId = sec.clampString(body.fileId || '', 100);
    const res = await mut.unallotLabOrderFile(d1, tenantId, orderId, fileId);
    if (!res.ok) return finish(sendJson({ ok: false, error: res.error }, res.status || 404));
    return finish(sendJson({ ok: true, orderId: res.orderId, allottedFiles: res.allottedFiles }));
  }
  if (pathname === '/lab/updatelaborderstatus' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    const newStatus = sec.clampString(body.status || body.OrderStatus || 'Pending', 40);
    const order = await mut.updateLabOrderStatus(d1, tenantId, orderId, newStatus);
    if (!order) return finish(sendJson({ error: 'Lab order not found' }, 404));
    return finish(sendJson({ ok: true, order }));
  }
  if (pathname === '/lab/deletelaborder' && method === 'POST') {
    const body = await parseBody(request);
    const orderId = sec.clampString(body.id || body.orderId || body.OrderID || '', 80);
    if (!orderId) return finish(sendJson({ ok: false, error: 'Order ID required' }, 400));
    await mut.deleteLabOrder(d1, tenantId, orderId);
    return finish(sendJson({ ok: true, deletedId: orderId }));
  }

  // Patient Connect (SMS & WhatsApp SMS Coming Soon), Social, Support & Videos
  if (pathname === '/api/patientconnect/audience' || pathname === '/patientconnect/templates') {
    const lang = String(query.lang || 'all').trim().toLowerCase();
    const rawPresets = lang === 'en' || lang === 'ta'
      ? PATIENT_CONNECT_PRESETS.filter((p) => p.lang === lang)
      : PATIENT_CONNECT_PRESETS;
    const presets = rawPresets.map((pr) => ({
      ...pr,
      text: pr.text.replace(/\{Clinic Name\}/g, doctorMeta.clinicName)
    }));
    if (pathname === '/patientconnect/templates' && !isJsonRequest(request, query)) {
      const chips = presets.map((pr) => `<button type="button" class="btn btn-sm btn-outline-secondary" data-preset-id="${esc(pr.id)}" data-preset-lang="${esc(pr.lang)}" lang="${esc(pr.lang)}" style="font-family:${esc(pr.fontFamily)};" data-template-text="${esc(pr.text)}">${esc(pr.title)}</button>`).join('');
      return finish(sendPartialHtml(`<div class="d-flex flex-wrap" style="gap:8px;">${chips}</div>`));
    }
    const dateRaw = String(query.dateWindow ?? query.dateRange ?? query.pcDateRange ?? 'all').trim().toLowerCase();
    const needAppointments = !['', 'all', 'n/a'].includes(dateRaw);
    const state = await db.loadAudienceState(d1, tenantId, { needAppointments, needConditions: true, doctorMeta });
    const views = createViews(state, TOKENS_CSS, env);
    const filtered = views.filterAudiencePatients(query);
    return finish(sendJson({
      ok: true,
      dialCode: doctorMeta.dialCode,
      r2Enabled: hasFileStorage,
      count: filtered.patients.length,
      skippedNoPhone: Number(filtered.skippedNoPhone || 0),
      messaging: messaging.getMessagingCapabilities(env),
      patients: filtered.patients.map((p) => ({
        id: p.id,
        fileNumber: p.fileNumber,
        fullName: p.fullName,
        mobile: p.mobile,
        gender: p.gender,
        age: views.computePatientAgeYears(p),
        locationId: p.locationId,
        locationName: p.locationName,
        patientGroup: p.patientGroup || 'General',
        addedDate: p.addedDate,
        conditions: (state.patientConditions[p.id] || []).map((c) => c.name)
      })),
      filters: { ...filtered.filters, lang: lang || 'all' },
      presets
    }));
  }
  if (pathname === '/patientconnect/getbulkpatientcount') {
    const params = method === 'POST' ? await parseBody(request) : query;
    const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
    const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim().toLowerCase();
    const state = await db.loadAudienceState(d1, tenantId, {
      doctorMeta,
      needAppointments: !['', 'all', 'n/a'].includes(dateRaw),
      needConditions: !['', 'all', 'n/a'].includes(condRaw)
    });
    const filtered = createViews(state, TOKENS_CSS, env).filterAudiencePatients(params);
    return finish(sendJson(filtered.patients.length));
  }
  if (pathname === '/patientconnect/addcredit') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const amt = sec.safeNumber(body.amount, { min: 0, max: 1000000, fallback: 0 });
    if (amt > 0) {
      return finish(sendJson({
        ok: false,
        comingSoon: true,
        error: 'Wallet top-ups require a payment gateway webhook (coming soon).'
      }, 501));
    }
    const [metaRes, txRes] = await d1.batch([
      d1.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'walletBalance'`).bind(tenantId),
      d1.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId)
    ]);
    const walletBalance = metaRes.results[0] ? Number(db.safeJsonParse(metaRes.results[0].value_json, 0)) || 0 : 0;
    return finish(sendJson({ ok: true, comingSoon: true, walletBalance, transactions: (txRes.results || []).map(db.rowToWalletTx) }));
  }
  if (pathname === '/patientconnect/sendbulkpatientmessage') {
    if (method !== 'POST') return finish(methodNotAllowed('POST'));
    const body = await parseBody(request);
    const params = body;
    const lang = String(params.lang || 'en').trim().toLowerCase() === 'ta' ? 'ta' : 'en';
    const channel = sec.clampString(params.channel || 'SMS', 30);
    const dateRaw = String(params.dateWindow ?? params.dateRange ?? params.pcDateRange ?? 'all').trim().toLowerCase();
    const condRaw = String(params.medicalCondition ?? params.conditionId ?? params.condition ?? 'all').trim().toLowerCase();
    const state = await db.loadAudienceState(d1, tenantId, {
      doctorMeta,
      needAppointments: !['', 'all', 'n/a'].includes(dateRaw),
      needConditions: !['', 'all', 'n/a'].includes(condRaw)
    });
    const views = createViews(state, TOKENS_CSS, env);
    const rawTemplate = sec.clampString(params.Message || params.message || '', 1000);
    const preset = params.templateId ? PATIENT_CONNECT_PRESETS.find((t) => t.id === params.templateId) : null;
    const msgTemplate = (rawTemplate || (preset && preset.text) || `Clinic update from ${doctorMeta.clinicName}`).replace(/\{Clinic Name\}/g, doctorMeta.clinicName);
    const filtered = views.filterAudiencePatients(params);
    const recipients = filtered.patients;
    const deliveryStatus = messaging.getLocalDeliveryStatus(channel);
    if (recipients.length > 0) {
      const hasUnicode = /[^\x00-\x7F]/.test(msgTemplate);
      await mut.saveCommunication(d1, tenantId, {
        id: db.newId(),
        patientId: '',
        date: store.getClinicDateTimeDisplay(),
        type: channel.toLowerCase().includes('whatsapp')
          ? (hasUnicode ? 'WhatsApp SMS (Unicode)' : 'WhatsApp SMS')
          : (hasUnicode ? 'Bulk SMS (Unicode)' : 'Bulk SMS'),
        lang,
        recipient: `${recipients.length} Filtered Patient${recipients.length === 1 ? '' : 's'}`,
        recipientIds: recipients.map((p) => p.id),
        message: msgTemplate,
        status: deliveryStatus
      });
    }
    return finish(sendJson({
      ok: true,
      comingSoon: true,
      status: deliveryStatus,
      sent: recipients.length,
      audienceCount: recipients.length,
      audienceIds: recipients.map((p) => p.id),
      lang,
      channel,
      filters: filtered.filters,
      message: msgTemplate
    }));
  }
  if (pathname === '/patientconnect/smshistorydetail') {
    const rawPid = query.patientid || query.patientID || 'all';
    const isAll = !rawPid || String(rawPid).toLowerCase() === 'all';
    if (isAll) {
      const rows = await d1.prepare(`SELECT * FROM communications WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.communicationsList = (rows.results || []).map(db.rowToCommunication);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientCommunicationFragment('all')));
    }
    const { state, pid } = await db.loadPatientWithTables(d1, tenantId, rawPid, { doctorMeta, tables: ['communications'] });
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildPatientCommunicationFragment(pid)));
  }
  if (pathname === '/social/showimages') {
    const filter = String(query.name || query.category || '').trim();
    if (query.format === 'json') {
      const q = filter.toLowerCase();
      const list = !q || q === 'all' ? SOCIAL_POSTERS : SOCIAL_POSTERS.filter((p) => p.category.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
      return finish(sendJson({ ok: true, posters: list }));
    }
    return finish(sendPartialHtml(buildSocialCardsHtml(filter)));
  }
  if (pathname === '/home/submitsupport' && method === 'POST') {
    const body = await parseBody(request);
    const subject = sec.clampString(body.subject || '', 200);
    const message = sec.clampString(body.message || body.description || '', 2000);
    if (!subject) {
      return finish(sendJson({ ok: false, error: 'Support subject is required.' }, 400));
    }
    if (!message) {
      return finish(sendJson({ ok: false, error: 'Support message is required.' }, 400));
    }
    const ticket = {
      id: `SUP-${db.newId()}`,
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
      name: sec.clampString(body.name || doctorMeta.name, 100),
      email: sec.clampString(body.email || doctorMeta.email || '', 120),
      subject,
      message,
      status: 'Logged'
    };
    await mut.saveSupportTicket(d1, tenantId, ticket);
    return finish(sendJson({ ok: true, ticket }));
  }

  // Videos CRUD (sanitized embedUrl + tenant-scoped)
  if (pathname === '/home/getvideos') {
    const q = String(query.name || query.q || '').trim().toLowerCase();
    const rows = q
      ? await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? AND (lower(title) LIKE ? OR lower(category) LIKE ? OR lower(summary) LIKE ?) ORDER BY rowid ASC`).bind(tenantId, `%${q}%`, `%${q}%`, `%${q}%`).all()
      : await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.videos = (rows.results || []).map(db.rowToVideo);
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildVideosListHtml(query.name || query.q || '')));
  }
  if (pathname === '/home/videonameautocomplete') {
    const rows = await d1.prepare(`SELECT title FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
    return finish(sendJson((rows.results || []).map((v) => String(v.title))));
  }
  if (pathname === '/home/videos/save' && method === 'POST') {
    const body = await parseBody(request);
    const title = sec.clampString(body.title || '', 160);
    if (!title) return finish(sendJson({ error: 'Video title is required' }, 400));
    const id = sec.clampString(body.id || '', 80);
    const rawEmbed = String(body.embedUrl || '').trim();
    const safeEmbed = sec.sanitizeEmbedUrl(rawEmbed);
    if (rawEmbed && !safeEmbed) {
      return finish(sendJson({ error: 'Only HTTPS YouTube or Vimeo embed URLs are permitted.' }, 400));
    }
    const item = {
      id: id || `vid-${db.newId()}`,
      title,
      category: sec.clampString(body.category || 'Dental Care', 80),
      summary: sec.clampString(body.summary || '', 500),
      duration: sec.clampString(body.duration || '3:00', 20),
      embedUrl: safeEmbed
    };
    const count = await mut.upsertVideo(d1, tenantId, item);
    return finish(sendJson({ ok: true, video: item, count }));
  }
  if (pathname === '/home/videos/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || query.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Video ID is required.' }, 400));
    const count = await mut.deleteVideo(d1, tenantId, id, true);
    if (request.headers.get('hx-request') === 'true' && !isJsonRequest(request, query)) {
      const rows = await d1.prepare(`SELECT * FROM videos WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.videos = (rows.results || []).map(db.rowToVideo);
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildVideosListHtml('')));
    }
    return finish(sendJson({ ok: true, count }));
  }

  // Reports Engine (strictly tenant-scoped + CSV formula-injection safe!)
  if (pathname === '/report/patientreportresult' || pathname === '/report/patientreportresult1') {
    const params = method === 'POST' ? await parseBody(request) : query;
    const draw = parseInt(params.draw || '1', 10) || 1;
    const start = Math.max(0, parseInt(params.start || '0', 10) || 0);
    const length = parseInt(params.length || '50', 10);
    const gender = String(params.Gender || '0').trim();
    const fileLoc = String(params.fileLocation || params.FileLocation || 'N/A').trim().toLowerCase();
    const statusFilter = String(params.patient ?? '1').trim();
    const searchVal = String(params['search[value]'] || params.search || '').trim().toLowerCase();
    const range = parseReportDateFilter(params);
    if (range.invalid) {
      return finish(sendJson({ ok: false, error: 'Start date cannot be after end date.' }, 400));
    }
    const fromDt = range.fromDt;
    const toDt = range.toDt;

    const where = ['tenant_id = ?'];
    const binds = [tenantId];
    if (statusFilter === '1') where.push('active = 1');
    else if (statusFilter === '0') where.push('active = 0');
    if (gender === '1' || gender === '2' || gender === '3') { where.push('gender = ?'); binds.push(gender); }
    if (fileLoc && fileLoc !== 'n/a' && fileLoc !== 'all') {
      where.push('(lower(location_name) LIKE ? OR location_id = ?)');
      binds.push(`%${fileLoc}%`, fileLoc);
    }
    if (searchVal) {
      const like = `%${searchVal}%`;
      where.push('(lower(file_number) LIKE ? OR lower(full_name) LIKE ? OR mobile LIKE ? OR lower(email) LIKE ? OR lower(location_name) LIKE ?)');
      binds.push(like, like, like, like, like);
    }

    const selectSql = `SELECT * FROM patients WHERE ${where.join(' AND ')} ORDER BY rowid DESC`;
    const [totalRes, rowsRes] = await d1.batch([
      d1.prepare(`SELECT COUNT(*) AS cnt FROM patients WHERE tenant_id = ?`).bind(tenantId),
      d1.prepare(selectSql).bind(...binds)
    ]);
    const recordsTotal = Number((totalRes.results && totalRes.results[0] && totalRes.results[0].cnt) || 0);
    let filtered = (rowsRes.results || []).map(db.rowToPatient);
    if (fromDt || toDt) {
      filtered = filtered.filter((p) => {
        const added = store.parseDDMMYYYY(p.addedDate);
        if (fromDt && added < fromDt) return false;
        if (toDt && added > toDt) return false;
        return true;
      });
    }

    const sliced = length > 0 ? filtered.slice(start, start + length) : filtered;
    const data = sliced.map((p) => ({
      PatientID: p.id,
      FileNumber: p.fileNumber,
      FirstName: `${p.title ? p.title + ' ' : ''}${p.firstName}`.trim(),
      LastName: p.lastName || '',
      Gender: formatGenderLabel(p.gender),
      DOB: p.dob || '',
      FileLocation: p.locationName,
      Mobile: p.mobile,
      Email: p.email || '',
      CreatedDate: store.formatDisplayDate(p.addedDate),
      Active: p.active !== false
    }));

    return finish(sendJson({
      draw,
      recordsTotal,
      recordsFiltered: filtered.length,
      data
    }));
  }

  if (pathname === '/report/export.csv') {
    const rawMod = String(query.module || 'patients').toLowerCase().replace(/[^a-z]/g, '') || 'patients';
    const modAlias = {
      patient: 'patients',
      patients: 'patients',
      appointment: 'appointments',
      appointments: 'appointments',
      billing: 'billing',
      financial: 'billing',
      payment: 'billing',
      lab: 'lab',
      followup: 'followups',
      followups: 'followups',
      expense: 'expense',
      expenses: 'expense',
      inventory: 'inventory',
      consultation: 'consultation',
      consultations: 'consultation'
    };
    const mod = modAlias[rawMod];
    if (!mod) return finish(sendPlain(`Unsupported report module: ${rawMod}.`, 400));
    const range = parseReportDateFilter(query);
    if (range.invalid) return finish(sendPlain('Start date cannot be after end date.', 400));
    let lines = [];
    if (mod === 'appointments') {
      const rows = await d1.prepare(`SELECT id, date, time, title, mobile, location_name, treatment, status FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      const list = (rows.results || []).filter((a) => inDateRange(a.date, range)).sort(store.compareAppointmentsChronological);
      lines = [
        ['ID', 'Date', 'Time', 'Patient', 'Mobile', 'Branch', 'Treatment', 'Status'].join(','),
        ...list.map((a) => [a.id, store.formatDisplayDate(a.date), a.time, a.title, a.mobile, a.location_name, a.treatment, a.status].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'billing') {
      const rows = await d1.prepare(
        `SELECT b.date, COALESCE(p.full_name, b.patient_id) AS patient_name, b.title, b.amount, b.paid, b.balance, b.mode, b.status
         FROM patient_bills b LEFT JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id
         WHERE b.tenant_id = ? AND (p.id IS NULL OR p.active = 1)
         ORDER BY b.rowid DESC`
      ).bind(tenantId).all();
      const list = (rows.results || []).filter((b) => inDateRange(b.date, range));
      lines = [
        ['Date', 'Patient', 'Title', 'Amount', 'Paid', 'Balance', 'Mode', 'Status'].join(','),
        ...list.map((b) => {
          const isVoided = String(b.status || '').toLowerCase() === 'voided';
          const amt = isVoided ? 0 : b.amount;
          const paid = isVoided ? 0 : b.paid;
          const bal = isVoided ? 0 : b.balance;
          const mode = isVoided ? 'Voided' : (b.mode || 'Pending');
          return [store.formatDisplayDate(b.date), b.patient_name, b.title, amt, paid, bal, mode, b.status || ''].map(sec.safeCsvCell).join(',');
        })
      ];
    } else if (mod === 'lab') {
      const orders = await db.listLabOrdersWithFiles(d1, tenantId);
      const list = orders.filter((o) => inDateRange(o.date, range));
      lines = [
        ['ID', 'Date', 'Patient', 'Lab', 'Title', 'Tooth', 'Allotted X-Rays', 'Cost', 'Status', 'Notes'].join(','),
        ...list.map((o) => [o.id, store.formatDisplayDate(o.date), o.patientName, o.labName, o.title, o.tooth || '', (o.allottedFiles || []).length, o.cost || 0, o.status, o.message].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'followups') {
      const rows = await d1.prepare(
        `SELECT c.*, COALESCE(p.mobile, '') AS patient_mobile, COALESCE(p.location_name, '') AS location_name
         FROM consultations c
         LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id
         WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND (p.id IS NULL OR p.active != 0)
         ORDER BY c.rowid DESC`
      ).bind(tenantId).all();
      const list = (rows.results || [])
        .map((c) => ({ ...db.rowToConsultation(c), followupDate: store.normalizeDateDDMMYYYY(c.followup_date, env), mobile: c.patient_mobile || '', locationName: c.location_name || '' }))
        .filter((c) => inDateRange(c.followupDate, range))
        .sort((a, b) => store.compareAppointmentsChronological({ date: a.followupDate, time: '' }, { date: b.followupDate, time: '' }));
      lines = [
        ['ID', 'FollowUpDate', 'ConsultationDate', 'Patient', 'Mobile', 'Branch', 'Chart', 'Status'].join(','),
        ...list.map((c) => [c.id, store.formatDisplayDate(c.followupDate), store.formatDisplayDate(c.date), c.patientName, c.mobile, c.locationName, c.selectChart, c.status].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'expense') {
      const rows = await d1.prepare(`SELECT date, category, vendor, amount, mode, notes FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const list = (rows.results || []).filter((e) => inDateRange(e.date, range));
      lines = [
        ['Date', 'Category', 'Vendor', 'Amount', 'Mode', 'Notes'].join(','),
        ...list.map((e) => [store.formatDisplayDate(e.date), e.category, e.vendor, e.amount, e.mode, e.notes].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'inventory') {
      const rows = await d1.prepare(`SELECT sku, name, category, stock, unit, reorder_level, status FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      lines = [
        ['SKU', 'Item', 'Category', 'Stock', 'Unit', 'ReorderLevel', 'Status'].join(','),
        ...(rows.results || []).map((it) => [it.sku || '', it.name || '', it.category || '', Number(it.stock || 0), it.unit || '', Number(it.reorder_level || 5), it.status || ''].map(sec.safeCsvCell).join(','))
      ];
    } else if (mod === 'consultation') {
      const rows = await d1.prepare(
        `SELECT COALESCE(p.full_name, dp.patient_id) AS patient_name, dp.teeth, dp.name, dp.cost, dp.discount, dp.total, dp.notes
         FROM dental_procedures dp LEFT JOIN patients p ON p.tenant_id = dp.tenant_id AND p.id = dp.patient_id
         WHERE dp.tenant_id = ?
         ORDER BY dp.rowid DESC`
      ).bind(tenantId).all();
      lines = [
        ['Patient', 'Tooth', 'Procedure', 'Cost', 'Discount', 'Net', 'Notes'].join(','),
        ...(rows.results || []).map((r) => [r.patient_name, r.teeth || '', r.name || '', Number(r.cost || 0), Number(r.discount || 0), Number(r.total || 0), r.notes || ''].map(sec.safeCsvCell).join(','))
      ];
    } else {
      const rows = await d1.prepare(`SELECT file_number, full_name, gender, mobile, email, location_name, added_date, active FROM patients WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      const list = (rows.results || []).filter((p) => inDateRange(p.added_date, range));
      lines = [
        ['FileNumber', 'FullName', 'Gender', 'Mobile', 'Email', 'Location', 'AddedDate', 'Active'].join(','),
        ...list.map((p) => [p.file_number, p.full_name, formatGenderLabel(p.gender), p.mobile, p.email, p.location_name, store.formatDisplayDate(p.added_date), p.active !== 0 ? 'Active' : 'Deactive'].map(sec.safeCsvCell).join(','))
      ];
    }
    return finish(new Response('\uFEFF' + lines.join('\r\n'), {
      status: 200,
      headers: {
        'Content-Type': 'text/csv; charset=utf-8',
        'Content-Disposition': `attachment; filename="${mod}-report.csv"`,
        'Cache-Control': 'no-store'
      }
    }), { isHtml: false });
  }

  if (REPORT_MODULE_ROUTES[pathname]) {
    const mod = REPORT_MODULE_ROUTES[pathname];
    const locFilter = db.normalizeBranchFilter(query.locationId || query.location || '');
    const range = parseReportDateFilter(query);
    if (range.invalid) {
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error m-3" role="alert">Start date cannot be after end date. Please choose a valid date range.</div>`, 400));
    }
    const state = db.createBlankStateSkeleton(doctorMeta);
    if (mod === 'patient') {
      return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildReportModuleHtml(mod, readPartial, range)));
    }
    if (mod === 'appointment') {
      const [apptRes, checkinRes] = await d1.batch([
        locFilter
          ? d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND location_id = ? ORDER BY rowid ASC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
        d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId)
      ]);
      state.appointments = (apptRes.results || []).map(db.rowToAppointment)
        .filter((a) => inDateRange(a.date, range))
        .sort(store.compareAppointmentsChronological);
      state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    } else if (mod === 'followups') {
      const [consRes, pRes, apptRes, checkinRes] = await d1.batch([
        locFilter
          ? d1.prepare(`SELECT c.* FROM consultations c JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND p.active = 1 AND p.location_id = ? ORDER BY c.rowid DESC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT c.* FROM consultations c LEFT JOIN patients p ON p.tenant_id = c.tenant_id AND p.id = c.patient_id WHERE c.tenant_id = ? AND trim(c.followup_date) != '' AND (p.id IS NULL OR p.active != 0) ORDER BY c.rowid DESC`).bind(tenantId),
        locFilter
          ? d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ? ORDER BY rowid DESC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM patients WHERE tenant_id = ? AND active = 1 ORDER BY rowid DESC`).bind(tenantId),
        locFilter
          ? d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND location_id = ? ORDER BY rowid ASC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId),
        d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId)
      ]);
      state.patients = (pRes.results || []).map(db.rowToPatient);
      const pMap = new Map(state.patients.map((p) => [String(p.id), p]));
      state.consultations = (consRes.results || [])
        .map(db.rowToConsultation)
        .map((co) => {
          const pat = pMap.get(String(co.patientId));
          const normFollow = store.normalizeDateDDMMYYYY(co.followupDate, env);
          return {
            ...co,
            followupDate: normFollow,
            mobile: pat ? pat.mobile : '',
            locationName: pat ? pat.locationName : ''
          };
        })
        .filter((co) => Boolean(co.followupDate) && inDateRange(co.followupDate, range))
        .sort((a, b) => store.compareAppointmentsChronological({ date: a.followupDate, time: '' }, { date: b.followupDate, time: '' }));
      state.appointments = (apptRes.results || []).map(db.rowToAppointment)
        .filter((a) => inDateRange(a.date, range))
        .sort(store.compareAppointmentsChronological);
      state.checkins = (checkinRes.results || []).map(db.rowToCheckin);
    } else if (mod === 'billing' || mod === 'financial' || mod === 'payment') {
      const [billsRes, pRes] = await d1.batch([
        locFilter
          ? d1.prepare(`SELECT b.* FROM patient_bills b JOIN patients p ON p.tenant_id = b.tenant_id AND p.id = b.patient_id WHERE b.tenant_id = ? AND p.active = 1 AND p.location_id = ? ORDER BY b.rowid DESC`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT b.* FROM patient_bills b WHERE b.tenant_id = ? AND NOT EXISTS (SELECT 1 FROM patients p WHERE p.tenant_id = b.tenant_id AND p.id = b.patient_id AND p.active != 1) ORDER BY b.rowid DESC`).bind(tenantId),
        locFilter
          ? d1.prepare(`SELECT id, full_name, mobile, location_name, active FROM patients WHERE tenant_id = ? AND active = 1 AND location_id = ?`).bind(tenantId, locFilter)
          : d1.prepare(`SELECT id, full_name, mobile, location_name, active FROM patients WHERE tenant_id = ? AND active = 1`).bind(tenantId)
      ]);
      state.patients = (pRes.results || []).map((r) => ({ id: String(r.id), fullName: String(r.full_name || ''), mobile: String(r.mobile || ''), locationName: String(r.location_name || ''), active: r.active !== 0 }));
      for (const r of billsRes.results || []) {
        const bill = db.rowToBill(r);
        if (!inDateRange(bill.date, range)) continue;
        const pid = String(r.patient_id || '');
        if (!pid) continue;
        (state.patientBills[pid] = state.patientBills[pid] || []).push(bill);
      }
    } else if (mod === 'lab') {
      const orders = await db.listLabOrdersWithFiles(d1, tenantId);
      await hydrateLabDueDates(d1, tenantId, orders);
      state.labOrders = orders.filter((o) => inDateRange(o.date, range));
    } else if (mod === 'expense') {
      const r = await d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.expensesList = (r.results || []).map(db.rowToExpense).filter((e) => inDateRange(e.date, range));
    } else if (mod === 'inventory') {
      const r = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all();
      state.inventoryList = (r.results || []).map(db.rowToInventory);
    } else if (mod === 'checkin') {
      const r = await d1.prepare(`SELECT * FROM checkins WHERE tenant_id = ? ORDER BY rowid ASC`).bind(tenantId).all();
      state.checkins = (r.results || []).map(db.rowToCheckin);
    } else {
      const [procRes, pRes] = await d1.batch([
        d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId),
        d1.prepare(`SELECT id, full_name FROM patients WHERE tenant_id = ?`).bind(tenantId)
      ]);
      state.dentalProcedures = (procRes.results || []).map(db.rowToDentalProcedure);
      state.patients = (pRes.results || []).map((r) => ({ id: String(r.id), fullName: String(r.full_name || '') }));
    }
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildReportModuleHtml(mod, readPartial, range)));
  }

  // HTTP 404 Handling
  if (pathname.startsWith('/api/')) {
    return finish(sendJson({ error: 'Not found', path: parsedUrl.pathname }, 404));
  }
  return finish(sendHtml(shell.renderNotFoundHtml(parsedUrl.pathname, doctorMeta), 404, activeKey, doctorMeta));
}

export default {
  async fetch(request, env, ctx) {
    const parsedUrl = new URL(request.url);
    const host = String(parsedUrl.hostname || '').toLowerCase();
    const isLocalHost = host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]' || host === '0.0.0.0' || host.endsWith('.local');
    if (parsedUrl.protocol === 'http:' && !isLocalHost) {
      const httpsUrl = `https://${parsedUrl.host}${parsedUrl.pathname}${parsedUrl.search}`;
      return new Response(null, {
        status: 301,
        headers: {
          Location: httpsUrl,
          'Cache-Control': 'no-store'
        }
      });
    }
    const isHttps = parsedUrl.protocol === 'https:';
    try {
      return await routeRequest(request, env, ctx, parsedUrl);
    } catch (err) {
      const status = err && typeof err.status === 'number' ? err.status : 500;
      const msg = err instanceof Error ? err.message : String(err);
      console.error(JSON.stringify({ message: 'worker request failed', method: request.method, path: parsedUrl.pathname, status, error: msg }));
      if (parsedUrl.pathname.startsWith('/api/')) {
        return sec.applySecurityHeaders(sendJson({ ok: false, error: status === 413 ? 'Payload too large' : 'Internal server error' }, status), isHttps);
      }
      return sec.applySecurityHeaders(sendPlain(status === 413 ? 'Payload too large' : 'Internal server error', status), isHttps);
    }
  }
};
