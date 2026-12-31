const store = require('../../lib/store');
const shell = require('../../lib/shell');
const { createViews: rawCreateViews, SETTINGS_SCHEMAS, getTokenColor } = require('../../lib/views');
const templates = require('../generated/templates');
const auth = require('../auth');
const sec = require('../security');
const db = require('../db');

const { PAGES, PARTIALS, TOKENS_CSS, STATIC_BASENAME_MAP, UI_ASSET_HASH } = templates;
const { escapeHtml: esc } = store;

const D1_BOOKMARK_COOKIE = 'PulseD1Bookmark';
const MAX_BODY_BYTES = 512 * 1024;
const MAX_IMPORT_BYTES = 25 * 1024 * 1024;
const MAX_MULTIPART_BYTES = 21 * 1024 * 1024;
const MAX_UPLOAD_FILE_BYTES = 20 * 1024 * 1024;
const MAX_THUMB_BYTES = 512 * 1024;
const D1_MAX_UPLOAD_FILE_BYTES = 1 * 1024 * 1024;
const D1_MAX_THUMB_BYTES = 200 * 1024;
const TENANT_FILE_QUOTA_BYTES = 250 * 1024 * 1024;

function createViews(state, tokensCss, env) {
  if (state && typeof state === 'object') {
    state.r2Enabled = true;
    state.hasFileStorage = true;
    state.fileStorageBackend = (env && env.CLINIC_FILES) ? 'r2' : 'd1';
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

function methodNotAllowed(allow = 'POST') {
  return new Response(JSON.stringify({ ok: false, error: `Method Not Allowed. Use ${allow}.` }), {
    status: 405,
    headers: { 'Content-Type': 'application/json; charset=utf-8', Allow: allow, 'Cache-Control': 'no-store' }
  });
}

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

function buildDashboardKpiStripHtml(kpis, doctorMeta) {
  const k = kpis || {};
  const curCode = (doctorMeta && doctorMeta.currencyCode) || store.DEFAULT_CURRENCY_CODE;
  const pendingVal = store.roundForCurrency(k.totalPending || 0, curCode);
  const collectedVal = store.roundForCurrency(k.totalCollected || 0, curCode);
  const todayCollectedVal = store.roundForCurrency(k.todayCollected || 0, curCode);
  const locAttr = esc(k.locationId || 'all');
  const hasDue = pendingVal > 0;
  return `<section class="ui-kpi-strip" id="dentagramDashboardKpis" data-location-id="${locAttr}" data-currency="${esc(curCode)}" aria-label="Clinic summary metrics">
    <a class="ui-kpi-cell" href="/home/search">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Active patients</span>
        <span class="ui-kpi-ico" aria-hidden="true"><i class="fas fa-users"></i></span>
      </div>
      <span class="ui-kpi-value" data-kpi="activePatients">${esc(k.activePatients || 0)}</span>
      <span class="ui-kpi-sub"><span>Patient directory</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell" href="/calendar/index">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Today&rsquo;s appointments</span>
        <span class="ui-kpi-ico" aria-hidden="true"><i class="fas fa-calendar-check"></i></span>
      </div>
      <span class="ui-kpi-value" data-kpi="todayAppointments">${esc(k.todayAppointments || 0)}</span>
      <span class="ui-kpi-sub"><span>Open calendar</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell" href="/report/reports?module=billing">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Total collected</span>
        <span class="ui-kpi-ico ui-kpi-ico-ok" aria-hidden="true"><i class="fas fa-money-bill-alt"></i></span>
      </div>
      <span class="ui-kpi-value ui-kpi-value-ok" data-kpi="totalCollected">${esc(store.formatMoney(collectedVal, curCode))}</span>
      <span class="ui-kpi-sub"><span data-kpi="todayCollected">Today: ${esc(store.formatMoney(todayCollectedVal, curCode))}</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
    <a class="ui-kpi-cell${hasDue ? ' ui-kpi-cell-action' : ''}" href="/report/reports?module=billing&amp;pendingOnly=1">
      <div class="ui-kpi-head">
        <span class="ui-kpi-label">Pending balance</span>
        <span class="ui-kpi-ico${hasDue ? ' ui-kpi-ico-warn' : ''}" aria-hidden="true"><i class="fas fa-${hasDue ? 'exclamation-circle' : 'check-circle'}"></i></span>
      </div>
      <span class="ui-kpi-value${hasDue ? ' ui-kpi-value-warn' : ''}" data-kpi="totalPending">${esc(store.formatMoney(pendingVal, curCode))}</span>
      <span class="ui-kpi-sub"><span>${hasDue ? 'Collect overdue dues' : 'All settled'}</span><span class="ui-kpi-arrow" aria-hidden="true">&rarr;</span></span>
    </a>
  </section>`;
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

const KNOWN_PROTECTED_PATHS = new Set([
  '/', '/home', '/home/index', '/onboarding/profile',
  '/api/doctor/me', '/api/profile/update', '/api/profile/password', '/api/currency', '/api/currency/convert',
  '/api/local-store', '/api/local-store/import', '/api/local-store/reset', '/api/local-store/clear-patients',
  '/api/patients', '/api/appointments', '/api/videos', '/api/dashboard/activity', '/api/dashboard/kpis', '/api/dashboard/summary', '/api/settings/counts', '/api/recalls', '/api/events', '/api/support/tickets', '/home/kpis', '/api/booked-times',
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
  '/dental/patientdentaldetailconditions', '/dental/updatecondition', '/dental/deletecondition', '/dental/clinicalexam', '/dental/getteethimage', '/dental/addprocedure', '/dental/updateprocedure', '/dental/deleteprocedure', '/dental/addprescription', '/dental/editprescription', '/dental/deleteprescription', '/dental/applypackage', '/dental/rxkits', '/dental/rxkits/save', '/dental/rxkits/delete',
  '/dental/procedures', '/dental/prescriptionremedies', '/dental/billing', '/dental/previewandprint',
  '/lab/getlabs', '/lab/checkduplicatelab', '/lab/laborders', '/lab/labnameautocomplete', '/lab/addlab', '/lab/updatepartner', '/lab/deletepartner',
  '/lab/quickaddpatient', '/lab/addlaborder', '/lab/updatelaborder', '/lab/updatelaborderstatus', '/lab/deletelaborder',
  '/lab/allotfiles', '/lab/unallotfile',
  '/api/patientconnect/audience', '/patientconnect/templates', '/patientconnect/getbulkpatientcount',
  '/patientconnect/addcredit', '/patientconnect/sendbulkpatientmessage', '/patientconnect/smshistorydetail',
  '/social/showimages', '/home/submitsupport', '/home/getvideos', '/home/videonameautocomplete',
  '/home/videos/save', '/home/videos/delete', '/report/patientreportresult', '/report/patientreportresult1', '/report/export.csv',
  '/api/billing/settings', '/settings/billing/save',
  '/patient/refundpayment', '/patient/updateestimate',
  '/patient/getannotations', '/patient/saveannotations', '/patient/saveconsent',
  '/api/waitlist', '/waitlist/add', '/waitlist/update', '/waitlist/delete',
  '/api/inventory', '/inventory/meta', '/api/lab/orders',
  '/api/audit-logs', '/api/audit-logs/export.csv', '/api/import/csv',
  '/patient/wallet', '/patient/wallet/add', '/patient/wallet/apply',
  '/patient/schedules', '/patient/schedule/save', '/patient/schedule/pay',
  '/patient/creditnote', '/patient/estimate/approve-to-procedures',
  '/billing/eod', '/billing/eod/close', '/billing/payouts'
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

const TINY_TRANSPARENT_PNG = Uint8Array.from(
  atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII='),
  (c) => c.charCodeAt(0)
);

const PLACEHOLDER_SVG_CACHE = `<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="${getTokenColor('--ui-teal', 'rgb(11, 100, 102)', TOKENS_CSS)}"/></svg>`;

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

const COUNTRY_CITY_STATE_JSON = JSON.stringify([{ CountryID: 1, CountryName: 'India', StateID: 1, StateName: 'Tamil Nadu', CityID: 1, CityName: 'Chennai' }]);
const STATES_JSON = JSON.stringify([{ StateID: 1, StateName: 'Tamil Nadu' }]);
const CITIES_JSON = JSON.stringify([{ CityID: 1, CityName: 'Chennai' }, { CityID: 2, CityName: 'Coimbatore' }]);
const INSTAFEES_JSON = JSON.stringify('0-0');
const ENABLE_PAYMENT_JSON = JSON.stringify('false');

const PERMISSION_CATALOG = [
  { key: 'clinical_edit', group: 'Clinical', label: 'Edit Clinical Records', description: 'Chart conditions, procedures, perio charts, exams, notes, and lock/addendum.' },
  { key: 'clinical_delete', group: 'Clinical', label: 'Delete Clinical Records', description: 'Delete charted conditions, procedures, prescriptions, arch notes, and estimates.' },
  { key: 'rx_manage', group: 'Clinical', label: 'Manage Prescriptions', description: 'Add, edit, apply kits, and save personal Quick Apply Kits.' },
  { key: 'files_upload', group: 'Files & Media', label: 'Upload Patient Files', description: 'Upload X-rays, clinical photos, reports, and PDFs.' },
  { key: 'files_delete', group: 'Files & Media', label: 'Delete Patient Files', description: 'Delete patient radiographs, images, and uploaded records.' },
  { key: 'own_signature', group: 'Identity', label: 'Manage Own Signature', description: 'Upload or remove own doctor signature / seal only.' },
  { key: 'price_override', group: 'Billing', label: 'Override Procedure Prices', description: 'Charge a custom fee differing from the clinic procedure catalog.' },
  { key: 'billing_collect', group: 'Billing', label: 'Create Bills & Collect Payments', description: 'Generate invoices, record payments, wallet credits, and EMI schedules.' },
  { key: 'billing_void_delete', group: 'Billing', label: 'Void / Refund / Delete Bills', description: 'Edit/void/delete invoices, refund/edit/delete payments, credit notes, close EOD.' },
  { key: 'billing_settings', group: 'Billing', label: 'Invoice & Tax Settings', description: 'Modify GST, HSN/SAC, UPI ID, invoice prefix, and payment terms.' },
  { key: 'finance_reports', group: 'Finance & Admin', label: 'Finance & Audit Reports', description: 'View revenue, EOD drawer, payouts, owner insights, and audit logs.' },
  { key: 'catalog_edit', group: 'Finance & Admin', label: 'Edit Clinic Catalogs', description: 'Add, edit, or delete procedures, fees, timings, consents, and templates.' },
  { key: 'clinic_logo', group: 'Finance & Admin', label: 'Manage Clinic Logo', description: 'Upload or remove the clinic letterhead logo.' },
  { key: 'inventory_manage', group: 'Operations', label: 'Manage Inventory', description: 'Add, update, delete, link, and deduct clinic stock items.' },
  { key: 'expenses_manage', group: 'Operations', label: 'Manage Expenses', description: 'Log, edit, and delete clinic expense entries.' },
  { key: 'patients_delete', group: 'Patients & Data', label: 'Delete Patients', description: 'Permanently delete patient records from the clinic database.' },
  { key: 'bulk_export', group: 'Patients & Data', label: 'Bulk Export & Backup', description: 'Download full clinic backups, bulk CSV exports, and run reset/import.' },
  { key: 'staff_manage', group: 'Finance & Admin', label: 'Manage Staff Logins', description: 'Create, toggle, delete staff accounts and configure permissions.' }
];

const PERMISSION_KEYS = new Set(PERMISSION_CATALOG.map((p) => p.key));

const BASE_ALL_TRUE = PERMISSION_CATALOG.reduce((acc, p) => { acc[p.key] = true; return acc; }, {});
const BASE_ALL_FALSE = PERMISSION_CATALOG.reduce((acc, p) => { acc[p.key] = false; return acc; }, {});

const ASSOCIATE_DEFAULTS = {
  ...BASE_ALL_FALSE,
  clinical_edit: true,
  clinical_delete: true,
  rx_manage: true,
  files_upload: true,
  own_signature: true,
  price_override: true,
  billing_collect: true,
  finance_reports: true,
  inventory_manage: true
};

const RECEPTIONIST_DEFAULTS = {
  ...BASE_ALL_FALSE,
  files_upload: true,
  billing_collect: true
};

const ADMIN_DEFAULTS = {
  ...BASE_ALL_TRUE
};

const ROLE_DEFAULT_PERMISSIONS = {
  owner: { ...BASE_ALL_TRUE },
  admin: { ...ADMIN_DEFAULTS },
  clinic_admin: { ...ADMIN_DEFAULTS },
  doctor: { ...ASSOCIATE_DEFAULTS },
  associate: { ...ASSOCIATE_DEFAULTS },
  specialist: { ...ASSOCIATE_DEFAULTS },
  receptionist: { ...RECEPTIONIST_DEFAULTS }
};

function normalizeRoleKey(role) {
  return String(role || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function canonicalPermissionRole(roleKey) {
  if (roleKey === 'owner' || roleKey === 'doctor / clinic admin') return 'owner';
  if (roleKey === 'admin' || roleKey === 'clinic_admin') return 'admin';
  if (roleKey === 'associate') return 'associate';
  if (roleKey === 'specialist') return 'specialist';
  if (roleKey === 'doctor') return 'doctor';
  if (roleKey === 'receptionist' || roleKey === 'front_desk' || roleKey === 'frontdesk' || roleKey === 'staff' || roleKey === 'assistant') return 'receptionist';
  return 'receptionist';
}

function sanitizePermissionsJson(input) {
  let obj = input;
  if (typeof obj === 'string') {
    const raw = obj.trim();
    if (!raw) return {};
    try { obj = JSON.parse(raw); } catch { return {}; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!PERMISSION_KEYS.has(k)) continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (v === 1 || v === '1' || v === 'true') out[k] = true;
    else if (v === 0 || v === '0' || v === 'false') out[k] = false;
  }
  return out;
}

const OWNER_ROLES = new Set(['owner', 'admin', 'clinic_admin', 'doctor / clinic admin']);
const DOCTOR_ROLES = new Set(['doctor', 'owner', 'admin', 'clinic_admin', 'associate', 'specialist', 'doctor / clinic admin']);
const RECEPTIONIST_ROLES = new Set(['receptionist', 'front_desk', 'frontdesk', 'staff', 'assistant']);

function getActorMeta(doctorAccount, doctorMeta = null) {
  const acct = doctorAccount && typeof doctorAccount === 'object' ? doctorAccount : {};
  const meta = doctorMeta && typeof doctorMeta === 'object' ? doctorMeta : {};
  const staffId = String(acct.staffId || meta.staffId || '').trim();
  const isStaff = Boolean(staffId || acct.isStaff || meta.isStaff);
  const rawRole = String(acct.staffRole || acct.role || meta.staffRole || meta.role || (isStaff ? 'receptionist' : 'owner')).trim();
  const roleKey = normalizeRoleKey(rawRole);
  const canonRole = canonicalPermissionRole(roleKey);
  const isReceptionist = RECEPTIONIST_ROLES.has(roleKey);
  const isOwner = !isStaff && (!roleKey || OWNER_ROLES.has(roleKey) || roleKey === 'doctor');
  const isAdmin = isOwner || roleKey === 'admin' || roleKey === 'clinic_admin';
  const isDoctor = isOwner || (!isReceptionist && DOCTOR_ROLES.has(roleKey));
  const staffPermissions = sanitizePermissionsJson(
    acct.staffPermissions !== undefined ? acct.staffPermissions : (acct.permissions !== undefined ? acct.permissions : (meta.staffPermissions || meta.permissionsJson || {}))
  );
  const name = String(acct.staffName || meta.staffName || meta.name || acct.doctorName || acct.loginId || 'Doctor').trim();
  const id = staffId || String(meta.userId || acct.id || '').trim();
  const actor = {
    id,
    name,
    role: rawRole || (isOwner ? 'owner' : 'receptionist'),
    roleKey,
    canonRole,
    staffId,
    isStaff,
    isOwner,
    isAdmin,
    isDoctor,
    isReceptionist,
    staffPermissions
  };
  actor.permissions = resolveStaffPermissions(actor);
  return actor;
}

function resolveStaffPermissions(actor) {
  const a = actor && typeof actor === 'object' ? actor : {};
  if (!a.isStaff && a.isOwner) return { ...BASE_ALL_TRUE };
  const roleKey = a.canonRole || canonicalPermissionRole(normalizeRoleKey(a.role || ''));
  const base = { ...(ROLE_DEFAULT_PERMISSIONS[roleKey] || RECEPTIONIST_DEFAULTS) };
  const overrides = sanitizePermissionsJson(a.staffPermissions !== undefined ? a.staffPermissions : (a.permissions || {}));
  for (const [k, v] of Object.entries(overrides)) {
    base[k] = v;
  }
  return base;
}

function hasPermission(actor, key) {
  if (!PERMISSION_KEYS.has(key)) return false;
  const a = actor && typeof actor === 'object' && 'isOwner' in actor && 'canonRole' in actor ? actor : getActorMeta(actor);
  if (!a.isStaff && a.isOwner) return true;
  const perms = resolveStaffPermissions(a);
  return perms[key] === true;
}

function canAccessFinanceReports(actor) {
  return hasPermission(actor, 'finance_reports');
}

function canModifyCatalogOrLogo(actor) {
  return hasPermission(actor, 'catalog_edit');
}

function canManageClinicLogo(actor) {
  return hasPermission(actor, 'clinic_logo');
}

function canDeleteFiles(actor) {
  return hasPermission(actor, 'files_delete');
}

function canDeleteClinical(actor) {
  return hasPermission(actor, 'clinical_delete');
}

function canManageRx(actor) {
  return hasPermission(actor, 'rx_manage');
}

function canOverridePrice(actor) {
  return hasPermission(actor, 'price_override');
}

function canDeletePatients(actor) {
  return hasPermission(actor, 'patients_delete');
}

function canManageStaff(actor) {
  return hasPermission(actor, 'staff_manage');
}

function canManageBillingSettings(actor) {
  return hasPermission(actor, 'billing_settings');
}

function canManageInventory(actor) {
  return hasPermission(actor, 'inventory_manage');
}

function canManageExpenses(actor) {
  return hasPermission(actor, 'expenses_manage');
}

function canVoidOrDeleteBill(actor) {
  return hasPermission(actor, 'billing_void_delete');
}

function canBulkExport(actor) {
  return hasPermission(actor, 'bulk_export');
}

function canEditClinicalNotes(actor) {
  return hasPermission(actor, 'clinical_edit');
}

async function getOwnerAlertCount(d1, tenantId, days = 7) {
  const tid = String(tenantId || '').trim();
  if (!d1 || !tid) return 0;
  const cutoffIso = new Date(Date.now() - Math.max(1, Number(days || 7)) * 86400000).toISOString();
  try {
    const [audRes, ovrRes] = await d1.batch([
      d1.prepare(
        `SELECT COUNT(*) AS cnt FROM audit_logs
         WHERE tenant_id = ? AND created_at >= ?
           AND action IN ('BILL_VOID', 'PAYMENT_REFUND', 'CREDIT_NOTE_CREATE', 'PRICE_OVERRIDE', 'BILL_DELETE', 'PAYMENT_DELETE')`
      ).bind(tid, cutoffIso),
      d1.prepare(
        `SELECT COUNT(*) AS cnt FROM dental_procedures
         WHERE tenant_id = ? AND trim(COALESCE(price_override_reason, '')) != ''`
      ).bind(tid)
    ]);
    const aCnt = Number((audRes.results && audRes.results[0] && audRes.results[0].cnt) || 0);
    const oCnt = Number((ovrRes.results && ovrRes.results[0] && ovrRes.results[0].cnt) || 0);
    return aCnt + oCnt;
  } catch {
    return 0;
  }
}

module.exports = {
  TOKENS_CSS,
  UI_ASSET_HASH,
  SETTINGS_SCHEMAS,
  esc,
  D1_BOOKMARK_COOKIE,
  MAX_BODY_BYTES,
  MAX_IMPORT_BYTES,
  MAX_MULTIPART_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_THUMB_BYTES,
  D1_MAX_UPLOAD_FILE_BYTES,
  D1_MAX_THUMB_BYTES,
  TENANT_FILE_QUOTA_BYTES,
  COUNTRY_CITY_STATE_JSON,
  STATES_JSON,
  CITIES_JSON,
  INSTAFEES_JSON,
  ENABLE_PAYMENT_JSON,
  TITLE_MAP,
  MARITAL_MAP,
  STATIC_PAGES,
  SETTINGS_ROUTES,
  PROFILE_SUB_ROUTES,
  PARTIAL_ROUTES,
  REPORT_MODULE_ROUTES,
  createViews,
  readPage,
  readPartial,
  resolveShellOpts,
  sendStaticPage,
  sendStaticPartial,
  sendHtml,
  sendPartialHtml,
  sendRawJson,
  sendJson,
  sendPlain,
  redirectResponse,
  methodNotAllowed,
  parseBody,
  isJsonRequest,
  isApiOrAjaxRequest,
  getRawPatientId,
  toIsoDate,
  normalizeTime12h,
  parseStrictMoney,
  validateVitalsInput,
  attachKpiHeader,
  getClinicNowMinutesIST,
  parseReportDateFilter,
  inDateRange,
  dateDDMMYYYYToUtcMs,
  normalizeGenderCode,
  defaultTitleForGender,
  formatGenderLabel,
  formatDateAndTime,
  attachBookmarkCookie,
  buildDashboardKpiStripHtml,
  isKnownProtectedRoute,
  handleStaticAssets,
  PERMISSION_CATALOG,
  ROLE_DEFAULT_PERMISSIONS,
  sanitizePermissionsJson,
  resolveStaffPermissions,
  hasPermission,
  getActorMeta,
  canAccessFinanceReports,
  canModifyCatalogOrLogo,
  canManageClinicLogo,
  canDeleteFiles,
  canDeleteClinical,
  canManageRx,
  canOverridePrice,
  canDeletePatients,
  canManageStaff,
  canManageBillingSettings,
  canManageInventory,
  canManageExpenses,
  canVoidOrDeleteBill,
  canBulkExport,
  canEditClinicalNotes,
  getOwnerAlertCount
};
