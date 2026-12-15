const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const querystring = require('querystring');

const store = require('./lib/store');
const views = require('./lib/views');
const shell = require('./lib/shell');
const { state, saveState, escapeHtml: esc } = store;

const PORT = process.env.PORT || 3000;
const findDir = (d) => [path.join(__dirname, d), path.join(__dirname, '..', d), path.join(process.cwd(), d)].find((c) => fs.existsSync(c)) || path.join(__dirname, d);

const ASSETS_DIR = findDir('captured-public-assets');
const PAGES_DIR = findDir('cleaned-pages');
const PARTIALS_DIR = findDir('cleaned-partials');
const UI_DIR = path.join(__dirname, 'ui');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'application/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.wasm': 'application/wasm', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject', '.otf': 'font/otf',
  '.csv': 'text/csv; charset=utf-8'
};

const fileCache = new Map();
const staticPathCache = new Map();

const readCached = (dir, name) => {
  const key = `${dir}:${name}`;
  if (fileCache.has(key)) return fileCache.get(key);
  const p = path.join(dir, name);
  const content = fs.existsSync(p) ? fs.readFileSync(p, 'utf8') : '';
  fileCache.set(key, content);
  return content;
};

const readPartial = (name) => readCached(PARTIALS_DIR, name);
const readPage = (name) => readCached(PAGES_DIR, name);

const parseBody = (req) => new Promise((resolve) => {
  let body = '';
  req.on('data', (c) => { body += c.toString(); });
  req.on('end', () => {
    const ct = (req.headers['content-type'] || '').toLowerCase();
    if (ct.includes('application/json')) {
      try { resolve(JSON.parse(body || '{}')); } catch { resolve({}); }
    } else {
      resolve(querystring.parse(body));
    }
  });
});

function sendHtml(res, html, status = 200, activeKey = res._shellActiveKey || '') {
  const out = shell.normalizeHtml(html, activeKey);
  res.writeHead(status, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin'
  });
  res.end(out);
}

function sendJson(res, data, status = 200) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-cache',
    'X-Content-Type-Options': 'nosniff'
  });
  if (typeof data === 'string') {
    const t = data.trim();
    if ((t.startsWith('{') && t.endsWith('}')) || (t.startsWith('[') && t.endsWith(']'))) return res.end(t);
  }
  res.end(JSON.stringify(data));
}

function isJsonRequest(req, query = {}) {
  if (String(query.format || '').toLowerCase() === 'json') return true;
  const accept = String(req.headers['accept'] || '').toLowerCase();
  const ct = String(req.headers['content-type'] || '').toLowerCase();
  return accept.includes('application/json') || ct.includes('application/json');
}

function getReqPatient(query = {}, body = {}) {
  const raw = body.patientId ?? body.patientID ?? body.patientid ?? body.PatientID ?? body.pk
    ?? query.patientId ?? query.patientID ?? query.patientid ?? query.PatientID ?? query.pk ?? '';
  const pid = store.resolvePatientId(raw, '');
  return pid ? store.findPatient(pid) : null;
}

function sendPlain(res, text, status = 200) {
  res.writeHead(status, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' });
  res.end(String(text || ''));
}

function resolveStaticFile(pathname) {
  if (staticPathCache.has(pathname)) return staticPathCache.get(pathname);
  let clean;
  try { clean = decodeURIComponent(pathname).replace(/^\/+/, ''); } catch { return null; }
  if (!clean || clean.includes('..') || !path.extname(clean)) return null;
  let found = null;
  if (clean.startsWith('ui/')) {
    const p = path.join(UI_DIR, clean.slice(3));
    if (fs.existsSync(p) && fs.statSync(p).isFile()) found = p;
  } else {
    const direct = path.join(ASSETS_DIR, clean);
    if (fs.existsSync(direct) && fs.statSync(direct).isFile()) found = direct;
    else {
      const base = path.basename(clean);
      for (const sub of ['', 'Content/images', 'Content/css', 'Content', 'Scripts', 'Images', 'fonts', 'css', 'js']) {
        const p = path.join(ASSETS_DIR, sub, base);
        if (fs.existsSync(p) && fs.statSync(p).isFile()) { found = p; break; }
      }
    }
  }
  staticPathCache.set(pathname, found);
  return found;
}

function csvCell(v) {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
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
    let h = parseInt(m24[1], 10);
    const min = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    const mer = h >= 12 ? 'PM' : 'AM';
    let h12 = h % 12;
    if (h12 === 0) h12 = 12;
    return `${String(h12).padStart(2, '0')}:${String(min).padStart(2, '0')} ${mer}`;
  }
  return s || '09:00 AM';
}

function getBookedTimesForDate(dateStr) {
  const norm = store.normalizeDateDDMMYYYY(dateStr || store.getClinicAnchorDateDDMMYYYY());
  const appts = state.appointments.filter(
    (a) => a.date === norm && String(a.status || '').toLowerCase() !== 'cancelled'
  );
  const bookedSet = new Set(appts.map((a) => normalizeTime12h(a.time)));
  const candidates = [];
  for (let h = 9; h <= 20; h++) {
    for (let m = 0; m < 60; m += 15) {
      candidates.push(normalizeTime12h(`${h}:${String(m).padStart(2, '0')}`));
    }
  }
  const nextOpenSlot = candidates.find((t) => !bookedSet.has(t)) || '09:00 AM';
  return {
    date: norm,
    nextOpenSlot,
    bookedTimes: Array.from(bookedSet),
    appointments: appts.map((a) => ({
      id: a.id,
      patientId: a.patientId,
      title: a.title,
      time: normalizeTime12h(a.time),
      duration: a.duration || 15,
      treatment: a.treatment || 'Consultation',
      status: a.status || 'Confirmed'
    }))
  };
}

function applyPatientFieldEdit(patient, fieldName, rawVal) {
  const key = String(fieldName || '').toLowerCase();
  const val = String(rawVal ?? '').trim();
  const titleMap = { '1': 'Mr.', '2': 'Mrs.', '3': 'Ms.', '4': 'Dr.', '5': 'Prof.', '6': 'Others.' };
  const maritalMap = { '1': 'Married', '2': 'Single', '3': 'Widowed', '4': 'Separated', '5': 'Divorced' };

  if (key === 'title') patient.title = titleMap[val] || val || patient.title;
  else if (key === 'firstname') patient.firstName = val || patient.firstName;
  else if (key === 'lastname') patient.lastName = val;
  else if (key === 'gender') patient.gender = (val === '2' || val.toLowerCase() === 'female') ? '2' : '1';
  else if (key === 'dob' || key === 'dob1' || key === 'birthdate') patient.dob = val;
  else if (key === 'maritalstatus') patient.maritalStatus = maritalMap[val] || val;
  else if (key === 'nochildren' || key === 'children') patient.children = Math.max(0, parseInt(val || '0', 10) || 0);
  else if (key === 'patientadded' || key === 'addeddate') patient.addedDate = store.normalizeDateDDMMYYYY(val);
  else if (key === 'cellphone' || key === 'calling' || key === 'mobile') {
    const mob = store.normalizePhone(val);
    if (mob.length === 10) patient.mobile = mob;
  } else if (key === 'email') patient.email = val;
  else if (key === 'ph1' || key === 'phone') patient.phone = val;
  else if (key === 'fx1' || key === 'fax') patient.fax = val;
  else if (key === 'address1') patient.address1 = val;
  else if (key === 'address2') patient.address2 = val;
  else if (key === 'country') patient.country = val || 'India';
  else if (key === 'state') patient.state = val;
  else if (key === 'city') patient.city = val;
  else if (key === 'region') patient.region = val;
  else if (key === 'zip') patient.zip = val;
  else if (key === 'fname' || key === 'filenumber') { if (val) patient.fileNumber = val; }
  else if (key === 'location' || key === 'locationid') {
    const locId = val === '1396' || val.toLowerCase().includes('ooty') ? '1396' : '1395';
    patient.locationId = locId;
    patient.locationName = store.resolveLocationName(locId);
  } else if (key === 'group' || key === 'patientgroup') {
    const grp = state.groupsList.find((g) => String(g.id) === val);
    const gVal = grp ? grp.name : val;
    patient.group = gVal;
    patient.patientGroup = gVal;
  } else if (key === 'patientnote' || key === 'note') patient.note = val;
  else if (key === 'referredby') {
    const ref = state.referralsList.find((r) => String(r.id) === val);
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
  '/inventory/index': 'inventory', '/inventory/inventory': 'inventory'
};

const PARTIAL_ROUTES = {
  '/home/getdoctor': 'getdoctor.html',
  '/home/getpatientqueue': 'patientqueue.html',
  '/home/getalertdetails': 'alertdetails.html',
  '/lab/labs': 'lab_menulab.html'
};

const JSON_LIST_ROUTES = {
  '/patient/locationget': () => state.doctor.locations.map((l) => ({ value: l.id, text: l.name })),
  '/patient/groupget': () => state.groupsList.map((g) => ({ value: String(g.id), text: g.name })),
  '/patient/referredbyget': () => state.referralsList.map((r) => ({ value: String(r.id), text: r.name })),
  '/patient/conditionsget': () => state.medicalConditionsMaster.map((m) => ({ value: String(m.id), text: m.name })),
  '/patient/getconsentlist': () => state.consentsList,
  '/home/countrycitystate': () => [{ CountryID: 1, CountryName: 'India', StateID: 1, StateName: 'Tamil Nadu', CityID: 1, CityName: 'Coimbatore' }],
  '/home/getstates': () => [{ StateID: 1, StateName: 'Tamil Nadu' }],
  '/home/getcities': () => [{ CityID: 1, CityName: 'Coimbatore' }, { CityID: 2, CityName: 'Ooty' }],
  '/patient/getcountryid': () => 1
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

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const query = parsed.query;
  res._shellActiveKey = shell.resolveActiveKeyFromPath(pathname);

  // 1. Local Social Posters SVG Interception & Static Assets
  if (
    pathname.startsWith('/social/image') ||
    pathname.includes('/content/images/social/') ||
    pathname.includes('/uploads/imagecategories/')
  ) {
    let rawDecoded = parsed.pathname;
    try { rawDecoded = decodeURIComponent(parsed.pathname); } catch {}
    const parts = rawDecoded.split('/').filter(Boolean);
    const catIdx = parts.findIndex((seg) => seg.toLowerCase() === 'imagecategories');
    const derivedCat = catIdx >= 0 && parts[catIdx + 1] ? parts[catIdx + 1] : '';
    const stem = path.basename(rawDecoded).replace(/\.(png|jpe?g|gif|svg)$/i, '').trim();
    const isUglyStem = !stem || /^\d+$/.test(stem) || /^(janma|uttaryan|health day|eid mubark|diwali-\d+|happy new year \d+)$/i.test(stem);
    const niceMap = {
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
    const derivedTitle = isUglyStem
      ? (niceMap[derivedCat.toLowerCase()] || derivedCat || stem)
      : (niceMap[stem.toLowerCase()] || stem);
    res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-cache' });
    return res.end(views.generateSocialImageSvg(query.title || derivedTitle || derivedCat, query.category || derivedCat || 'Dental Care', query.kind || ''));
  }

  const staticFile = resolveStaticFile(parsed.pathname);
  if (staticFile) {
    const ext = path.extname(staticFile).toLowerCase();
    const isUiAsset = pathname.startsWith('/ui/') && !pathname.startsWith('/ui/fonts/');
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': isUiAsset ? 'no-cache' : 'public, max-age=3600' });
    return fs.createReadStream(staticFile).pipe(res);
  }
  if (/\.(png|jpg|jpeg|gif|ico|svg|css|js)$/i.test(pathname)) {
    const ext = path.extname(pathname).toLowerCase();
    if (ext === '.svg') { const teal = views.getTokenColor('--ui-teal', 'rgb(11, 100, 102)'); res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="${teal}"/></svg>`); }
    if (ext === '.js' || ext === '.css') { res.writeHead(200, { 'Content-Type': MIME[ext] }); return res.end(''); }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
  }

  // 2. Local Storage Persistence & Data JSON APIs
  if (pathname === '/api/local-store') {
    return sendJson(res, { ok: true, version: 1, savedAt: store.getLastSavedAt(), storePath: store.getStoreFilename(), counts: store.getStateCounts(), state });
  }
  if (pathname === '/api/local-store/import' && req.method === 'POST') {
    const body = await parseBody(req);
    store.replaceStateFromObject(body && typeof body.state === 'object' ? body.state : body);
    return sendJson(res, { ok: true, savedAt: store.getLastSavedAt(), counts: store.getStateCounts() });
  }
  if (pathname === '/api/local-store/reset' && req.method === 'POST') {
    store.resetState();
    return sendJson(res, { ok: true, savedAt: store.getLastSavedAt(), counts: store.getStateCounts() });
  }
  if (pathname === '/api/local-store/clear-patients' && req.method === 'POST') {
    store.clearPatientsState();
    return sendJson(res, { ok: true, savedAt: store.getLastSavedAt(), counts: store.getStateCounts() });
  }
  if (pathname === '/api/patients') {
    const q = String(query.q || query.term || '').trim().toLowerCase();
    const activeParam = query.active;
    const list = state.patients.filter((p) => {
      if (activeParam === 'true' && p.active === false) return false;
      if (activeParam === 'false' && p.active !== false) return false;
      if (!q) return true;
      return p.fullName.toLowerCase().includes(q) || p.mobile.includes(q) || p.fileNumber.toLowerCase().includes(q) || p.id.includes(q);
    });
    return sendJson(res, { ok: true, count: list.length, patients: list });
  }
  if (pathname === '/api/videos') {
    const q = String(query.q || query.category || '').trim().toLowerCase();
    const list = (state.videos || []).filter((v) => !q || v.title.toLowerCase().includes(q) || v.category.toLowerCase().includes(q) || (v.summary || '').toLowerCase().includes(q));
    return sendJson(res, { ok: true, count: list.length, videos: list });
  }
  if (pathname === '/api/booked-times') {
    return sendJson(res, { ok: true, ...getBookedTimesForDate(query.date) });
  }

  // 3. Auth, Primary Pages, Settings & Profile Sub-Pages
  if (pathname === '/account/login') {
    if (req.method === 'POST') {
      await parseBody(req);
      res.writeHead(302, { Location: '/home/index', 'Set-Cookie': 'PulseAuth=drnaveenaramnath; Path=/; HttpOnly' });
      return res.end();
    }
    return sendHtml(res, readPage('account_login.html'));
  }
  if (pathname === '/account/logoff') {
    res.writeHead(302, { Location: '/account/login', 'Set-Cookie': 'PulseAuth=; Path=/; Max-Age=0' });
    return res.end();
  }
  if (pathname === '/home/search' || pathname === '/search') {
    return sendHtml(res, views.buildSearchPageHtml(readPage));
  }
  if (pathname === '/' || pathname === '/home/index') {
    const anchorDate = store.getClinicAnchorDateDDMMYYYY();
    const activeCount = state.patients.filter((pt) => pt.active !== false).length;
    let html = readPage('home_index.html');
    html = html
      .replace(/<div class="d-flex flex-nowrap text-center DayScrollContainer"[^>]*>[\s\S]*?<\/div>/i, `<div class="d-flex flex-nowrap text-center DayScrollContainer" style="flex:1 1 auto;min-width:0;overflow-x:auto;">${views.buildDayScrollHtml(0)}</div>`)
      .replace('<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv"></div>', `<div class="row pt-3 pb-3 pr-2 pl-2" id="AppointmentTimingsdiv">${views.buildAppointmentTimingsHtml(anchorDate)}</div>`)
      .replace('<div class="p-3"><div class="ui-loading-skeleton mb-2" style="height:44px;"></div><div class="ui-loading-skeleton" style="height:44px;"></div></div>', views.buildTodayAppointmentsHtml(readPartial))
      .replace('<div class="p-3"><div class="ui-loading-skeleton" style="height:44px;"></div></div>', views.buildTodayCheckinsHtml())
      .replace(/<span id="recentActivityCount"[^>]*>[^<]*<\/span>/i, `<span id="recentActivityCount" class="badge badge-pill badge-secondary no-dot tabular-nums">${activeCount}</span>`)
      .replace('<div class="p-3"><div class="ui-loading-skeleton mb-2" style="height:40px;"></div><div class="ui-loading-skeleton" style="height:40px;"></div></div>', views.buildRecentActivityHtml());
    return sendHtml(res, html);
  }
  if (STATIC_PAGES[pathname]) return sendHtml(res, readPage(STATIC_PAGES[pathname]));
  if (SETTINGS_ROUTES[pathname]) return sendHtml(res, views.renderSettingsSubPage(SETTINGS_ROUTES[pathname], readPage));
  if (PROFILE_SUB_ROUTES[pathname]) return sendHtml(res, views.renderProfileSubPage(PROFILE_SUB_ROUTES[pathname], readPage));
  if (PARTIAL_ROUTES[pathname]) return sendHtml(res, readPartial(PARTIAL_ROUTES[pathname]));
  if (JSON_LIST_ROUTES[pathname]) return sendJson(res, JSON_LIST_ROUTES[pathname]());

  // Settings CRUD endpoints: POST /settings/:key/add, /update, /delete
  const settingsMatch = pathname.match(/^\/settings\/([a-z]+)\/(add|update|delete)$/);
  if (settingsMatch && req.method === 'POST') {
    const [, key, action] = settingsMatch;
    const schema = views.SETTINGS_SCHEMAS[key];
    if (!schema) return sendJson(res, { error: 'Unknown settings catalog' }, 404);
    const body = await parseBody(req);
    const list = schema.list();
    if (action === 'add') {
      const entry = { id: String(Date.now()) };
      for (const [, field] of schema.cols) {
        entry[field] = String(body[field] ?? '').trim();
      }
      if (!entry.status && schema.cols.some(([, f]) => f === 'status')) entry.status = 'Active';
      list.push(entry);
      saveState();
    } else if (action === 'update') {
      const targetId = String(body.id ?? '').trim();
      const idx = list.findIndex((row, i) => (row.id !== undefined ? String(row.id) : String(i)) === targetId);
      if (idx >= 0) {
        for (const [, field] of schema.cols) {
          if (body[field] !== undefined) list[idx][field] = String(body[field]).trim();
        }
        saveState();
      }
    } else if (action === 'delete') {
      if (key === 'users' && list.length <= 1) {
        if ((req.headers.accept || '').includes('application/json') && !req.headers['hx-request']) {
          return sendJson(res, { error: 'Cannot delete the last clinic administrator.' }, 400);
        }
        return sendHtml(res, `<div class="ui-alert ui-alert-error mb-2" role="alert">Cannot delete the last clinic administrator.</div>${views.buildSettingsTableFragment(key)}`);
      }
      const targetId = String(body.id ?? '').trim();
      const idx = list.findIndex((row, i) => (row.id !== undefined ? String(row.id) : String(i)) === targetId);
      if (idx >= 0) {
        list.splice(idx, 1);
        saveState();
      }
    }
    if ((req.headers.accept || '').includes('application/json') && !req.headers['hx-request']) {
      return sendJson(res, { ok: true, count: list.length, items: list });
    }
    return sendHtml(res, views.buildSettingsTableFragment(key));
  }

  // Expenses & Inventory inline add endpoints
  if (pathname === '/expense/add' && req.method === 'POST') {
    const body = await parseBody(req);
    state.expensesList.unshift({
      id: Date.now(),
      date: store.normalizeDateDDMMYYYY(body.date || store.getClinicTodayDDMMYYYY()),
      category: String(body.category || 'Clinic Operations').trim(),
      vendor: String(body.vendor || 'Local Vendor').trim(),
      amount: Math.max(0, Number(body.amount || 0)),
      mode: String(body.mode || 'UPI').trim(),
      notes: String(body.notes || '').trim()
    });
    saveState();
    const rows = state.expensesList.map((e) => `<tr><td data-label="Date" style="font-variant-numeric:tabular-nums;">${esc(store.formatDisplayDate(e.date))}</td><td data-label="Category">${esc(e.category)}</td><td data-label="Vendor">${esc(e.vendor)}</td><td data-label="Amount" style="font-variant-numeric:tabular-nums;"><strong>${esc(store.formatINR(e.amount))}</strong></td><td data-label="Mode">${esc(e.mode)}</td><td data-label="Notes">${esc(e.notes || '')}</td></tr>`).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  if (pathname === '/inventory/add' && req.method === 'POST') {
    const body = await parseBody(req);
    const stock = Math.max(0, parseInt(body.stock || '0', 10) || 0);
    state.inventoryList.unshift({
      id: Date.now(),
      sku: String(body.sku || `INV-${String(state.inventoryList.length + 1).padStart(3, '0')}`).trim(),
      name: String(body.name || 'Dental Supply').trim(),
      category: String(body.category || 'Consumables').trim(),
      stock,
      unit: String(body.unit || 'Units').trim(),
      reorderLevel: 5,
      status: stock <= 5 ? 'Low Stock' : 'In Stock'
    });
    saveState();
    const rows = state.inventoryList.map((it) => {
      const low = Number(it.stock) <= Number(it.reorderLevel || 5);
      return `<tr><td data-label="SKU" style="font-variant-numeric:tabular-nums;">${esc(it.sku)}</td><td data-label="Item"><strong>${esc(it.name)}</strong></td><td data-label="Category">${esc(it.category)}</td><td data-label="Available" style="font-variant-numeric:tabular-nums;">${esc(it.stock)} ${esc(it.unit || 'Units')}</td><td data-label="Status"><span class="ui-status ${low ? 'ui-status-waiting' : 'ui-status-confirmed'}">${low ? 'Low Stock' : 'In Stock'}</span></td></tr>`;
    }).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Available</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }

  // Patient Detail & Scoped Partials (UX-01)
  if (pathname === '/patient/detail' || pathname === '/patient/patientdetail') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    let html = readPage('patient_detail.html')
      .replace(/<div id="divid"[^>]*><\/div>/, `<div id="divid">${views.buildPatientTimelineHtml(pid, 'all')}</div>`)
      .replace('<div id="billingDetail"></div>', `<div id="billingDetail">${views.buildPatientBillingHtml(pid)}</div>`)
      .replace('<div id="PatientDetailsAccordions"></div>', `<div id="PatientDetailsAccordions">${views.buildPatientAccordionsHtml(pid, 'all')}</div>`);
    return sendHtml(res, views.customizePatientPage(html, pid));
  }
  if (pathname === '/patient/gettimelineview') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientTimelineHtml(pid, 'all'));
  }
  if (pathname === '/patient/gettimelinesmsview') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientTimelineHtml(pid, 'sms'));
  }
  if (pathname === '/patient/gettableview') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientTableViewHtml(pid));
  }
  if (pathname === '/patient/getbillinginformation' || pathname === '/patient/getindoorbillinginformation') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientBillingHtml(pid));
  }
  if (pathname === '/patient/getpatientinformation') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientAccordionsHtml(pid, 'all'));
  }
  if (pathname === '/patient/getpersonalinformation') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientAccordionsHtml(pid, 'personal'));
  }
  if (pathname === '/patient/getcontactdetail') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientAccordionsHtml(pid, 'contact'));
  }
  if (pathname === '/patient/getotherinformation') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildPatientAccordionsHtml(pid, 'other'));
  }

  // Dental Consultation & Scoped Tabs (UX-01)
  if (pathname === '/dental/consultation') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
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
        new RegExp(`<div id="section${i + 1}"[^>]*>\\s*<\\/div>`),
        `<div id="section${i + 1}" role="tabpanel" aria-labelledby="tab${i + 1}" class="tab-pane p-3${i === 0 ? ' active show' : ' d-none'}">${content}</div>`
      );
    });
    return sendHtml(res, views.customizePatientPage(html, pid));
  }
  if (pathname === '/dental/consultationhistory') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildConsultationHistoryHtml(pid));
  }

  if (pathname === '/home/appointmentlist' || pathname === '/appointmentlist') {
    const isAjax = req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers['hx-request'] === 'true' || query.partial === 'true';
    return sendHtml(res, views.buildAppointmentListPage(isAjax, readPage));
  }

  // 4. Dashboard, Search & Check-in APIs
  if (pathname === '/report/homeweekly2') return sendJson(res, readPartial('homeweekly2.json'));
  if (pathname === '/home/getappointmentdays') return sendHtml(res, views.buildDayScrollHtml(parseInt(query.start || '0', 10) || 0));
  if (pathname === '/home/getappointmenttimings') return sendHtml(res, views.buildAppointmentTimingsHtml(query.date, readPartial));
  if (pathname === '/home/getappointmentdetailspopover') return sendHtml(res, views.buildPopoverHtml(query.date, query.time));
  if (pathname === '/home/todayappointments') return sendHtml(res, views.buildTodayAppointmentsHtml(readPartial, query.date));
  if (pathname === '/home/todaycheckins') return sendHtml(res, views.buildTodayCheckinsHtml());
  if (pathname === '/home/getrecentactivity') return sendHtml(res, views.buildRecentActivityHtml());
  if (pathname === '/home/getdeativatepatients') return sendHtml(res, views.buildDeactivatedPatientsHtml());
  if (pathname === '/home/getnotificationcount') {
    const activeCount = state.appointments.filter((a) => !/cancel/i.test(String(a.status || ''))).length;
    return sendJson(res, activeCount);
  }
  if (pathname === '/home/getpatientcheckincount') return sendJson(res, state.checkins.length);

  if (pathname === '/home/getappointmentnotification') {
    const items = state.appointments
      .filter((a) => !/cancel/i.test(String(a.status || '')))
      .slice(0, 6)
      .map((a) => `<div class="p-2 border-bottom" style="font-size:13px;"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" style="font-weight:600;">${esc(a.title)}</a> — <span style="font-variant-numeric:tabular-nums;">${esc(formatDateAndTime(a))}</span> (${esc(a.status)})</div>`)
      .join('')
      || '<div class="p-2 text-muted small">No upcoming appointment alerts.</div>';
    return sendHtml(res, items);
  }
  if (pathname === '/home/getnextfilenumber') {
    return sendJson(res, store.getNextFileNumber());
  }
  if (pathname === '/home/checkduplicatefilenumber') {
    const fn = String(query.FileNumber || query.fileNumber || query.filenumber || '').trim().toLowerCase();
    const currentPid = store.resolvePatientId(query.patientid || query.patientID, '');
    const dup = fn && state.patients.find((p) => p.fileNumber.toLowerCase() === fn && String(p.id) !== currentPid);
    return sendJson(res, dup ? dup.fileNumber : '');
  }
  if (pathname === '/home/getinstafees') return sendJson(res, '0-0');
  if (pathname === '/home/enablepayment') return sendJson(res, 'false');
  if (pathname === '/home/getusernameandpassword') return sendJson(res, 'drnaveenaramnath@gmail.com-local-only');
  if (pathname === '/home/getpatientpendingbill') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const term = String(query.name || (typeof body === 'string' ? body : body.name) || '').trim().toLowerCase();
    const p = term
      ? state.patients.find((x) => x.id === term || x.fullName.toLowerCase().includes(term) || x.mobile === term)
      : null;
    if (!p) return sendJson(res, '0--patient@clinic.local-0.00');
    const pending = store.getPatientPendingAmount(p.id);
    return sendJson(res, `${p.id}-${p.mobile}-${p.email || 'patient@clinic.local'}-${pending.toFixed(2)}`);
  }

  if (pathname === '/home/patientcheckin') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const p = getReqPatient(query, body);
    if (!p || state.checkins.some((c) => String(c.patientId) === String(p.id))) {
      return isJsonRequest(req, query) ? sendJson(res, { ok: Boolean(p), patientId: p ? p.id : '', alreadyCheckedIn: Boolean(p), count: state.checkins.length }) : sendPlain(res, p ? 'True' : 'False');
    }
    state.checkins.push({
      checkInId: String(Date.now()),
      patientId: p.id,
      patientName: p.fullName,
      mobile: p.mobile,
      doctorId: '17472',
      doctorName: state.doctor.name,
      time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
      consultationCode: 'dental'
    });
    saveState();
    return isJsonRequest(req, query) ? sendJson(res, { ok: true, patientId: p.id, count: state.checkins.length }) : sendPlain(res, 'True');
  }
  if (pathname === '/home/patientcheckout' || pathname === '/home/patientremovecheckin' || pathname === '/home/deletepatientqueue') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const cid = String(body.patientCheckInID || body.patientCheckinID || query.patientCheckInID || query.patientCheckinID || '').trim();
    const pid = store.resolvePatientId(body.patientID || body.patientId || query.patientID || query.patientid || '', '');
    if (cid || pid) {
      state.checkins = state.checkins.filter((c) => {
        if (cid && String(c.checkInId) === cid) return false;
        if (pid && String(c.patientId) === String(pid)) return false;
        return true;
      });
      saveState();
    }
    return isJsonRequest(req, query) ? sendJson(res, { ok: true, count: state.checkins.length }) : sendPlain(res, 'True');
  }

  if (pathname === '/home/quickaddpatient') {
    if (req.method !== 'POST') return sendJson(res, state.patients[0]?.id || '');
    const body = await parseBody(req);
    const fn = String(body.FirstName || body.firstName2 || query.FirstName || '').trim();
    const ln = String(body.LastName || body.lastName2 || query.LastName || '').trim();
    const gender = String(body.Gender || body.Gender2 || '1');
    const title = String(body.Title || (gender === '2' ? 'Ms.' : 'Mr.')).trim();
    const mobile = store.normalizePhone(body.CellPhone || body.cellPhone2 || query.CellPhone || '');
    if (!fn || mobile.length !== 10) return sendJson(res, { error: 'Enter first name and a 10-digit mobile number' }, 400);
    const locRaw = String(body.Location || body.LocationID || body.Lname2 || query.Location || '1395');
    const locId = locRaw.toLowerCase().includes('ooty') || locRaw === '1396' ? '1396' : '1395';
    const newId = store.getNextPatientId();
    state.patients.unshift({
      id: newId, title, firstName: fn, lastName: ln, fullName: `${title} ${fn} ${ln}`.replace(/\s+/g, ' ').trim(),
      gender, mobile, email: String(body.Email || '').trim(),
      fileNumber: String(body.FileNumber || body.fileNumber2 || '').trim() || store.getNextFileNumber(),
      locationId: locId, locationName: store.resolveLocationName(locId),
      addedDate: store.getClinicTodayDDMMYYYY(), avatar: fn[0].toUpperCase(), color: 'var(--ui-teal)',
      active: true, dob: String(body.dob || body.DOB || body.DateOfBirth2 || '').trim(), age: body.age ? Number(body.age) : undefined,
      maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
      country: 'India', state: 'Tamil Nadu', city: locId === '1396' ? 'Ooty' : 'Coimbatore', region: '', zip: '',
      group: String(body.group || body.Group || body.patientGroup || 'Regular Patients').trim() || 'Regular Patients',
      patientGroup: String(body.patientGroup || body.group || body.Group || 'Regular Patients').trim() || 'Regular Patients',
      note: '', referredBy: ''
    });
    saveState();
    return sendJson(res, newId);
  }

  if (pathname === '/home/checkduplicatepatient') {
    const fn = String(query.firstname || '').trim().toLowerCase();
    const mob = store.normalizePhone(query.cellPhone || '');
    const dup = fn && mob && state.patients.some((p) => store.normalizePhone(p.mobile) === mob && p.firstName.toLowerCase() === fn);
    return sendJson(res, dup ? 'True' : '');
  }

  if (pathname === '/home/patientsearch' || pathname === '/calendar/patientautocomplete' || pathname === '/calendar/patientnameautocomplete') {
    const term = String(query.term || query.prefix || '').trim().toLowerCase();
    const list = state.patients
      .filter((p) => p.active !== false)
      .filter((p) => !term || p.fullName.toLowerCase().includes(term) || p.mobile.includes(term) || p.fileNumber.toLowerCase().includes(term) || p.id.includes(term))
      .map((p) => `${p.id} - ${p.fullName} - ${p.mobile} - ${p.fileNumber}`);
    return sendJson(res, list);
  }

  // 5. Calendar APIs (UX-02 & UX-11)
  if (pathname === '/calendar/procedureautocomplete') return sendJson(res, { data: state.proceduresMasterList.map((p) => p.name) });
  if (pathname === '/calendar/getmobilenumber') {
    const p = store.findPatient(query.name || query.patientId);
    return sendJson(res, p ? p.mobile : '');
  }
  if (pathname === '/calendar/getlocation') {
    const p = store.findPatient(query.name || query.patientId);
    return sendJson(res, p ? (p.locationId || '1395') : '1395');
  }
  if (pathname === '/calendar/getappointmenttimingscalendar') {
    return sendHtml(res, views.buildAppointmentTimingsHtml(query.date, readPartial));
  }
  if (pathname === '/calendar/blockevent' && req.method === 'POST') {
    const body = await parseBody(req);
    const startDate = store.normalizeDateDDMMYYYY(body.startDate || body.StartDate || store.getClinicAnchorDateDDMMYYYY());
    const endDate = store.normalizeDateDDMMYYYY(body.endDate || body.EndDate || startDate);
    const slot = {
      id: `blk-${Date.now()}`,
      startDate,
      endDate,
      startTime: String(body.startTime || '09:00 AM').trim(),
      endTime: String(body.endTime || '10:00 AM').trim(),
      userId: String(body.userID || body.UserID || '17472'),
      title: String(body.title || body.reason || 'Blocked Time').trim() || 'Blocked Time'
    };
    state.blockedSlots.push(slot);
    saveState();
    return sendJson(res, { ok: true, blockedSlot: slot });
  }

  if (pathname === '/calendar/saveevent') {
    const body = await parseBody(req);
    const eventId = String(body.EventID || '').trim();
    const normDate = store.normalizeDateDDMMYYYY(body.NewEventDate || body.NewAppointmentDate || store.getClinicAnchorDateDDMMYYYY());
    const eventTime = normalizeTime12h(body.NewEventTime || body.NewAppointmentTime || '09:00 AM');
    const duration = parseInt(body.NewEventDuration || body.AppointmentDuration || '15', 10) || 15;
    const locRaw = String(body.Location || body.LocationID || '1395');
    const locId = locRaw === '1396' || locRaw.toLowerCase().includes('ooty') ? '1396' : '1395';
    const locName = store.resolveLocationName(locId);
    const normMobile = store.normalizePhone(body.Mobile || body.MobileNumber || '');
    const doctorId = String(body.UserID || body.DoctorID || '17472');

    if (eventId && eventId !== '0') {
      const ex = state.appointments.find((a) => a.id === eventId);
      if (ex) {
        Object.assign(ex, { date: normDate, time: eventTime, duration, doctorId, locationId: locId, locationName: locName, treatment: String(body.Treatment || ex.treatment).trim() });
        if (normMobile.length === 10) ex.mobile = normMobile;
        saveState();
        return sendHtml(res, 'True');
      }
    }

    const isNewPatient = body.IsNewPatient === true || String(body.IsNewPatient || '').toLowerCase() === 'true' || String(body.IsNewPatient || '') === '1';
    const rawTitle = String(body.Title || body.NewEventTitle || '').trim();
    let p = !isNewPatient && body.PatientID ? store.findPatient(body.PatientID) : null;
    const fn = String(body.FirstName || '').trim() || (isNewPatient ? rawTitle : '');
    const ln = String(body.LastName || '').trim();

    if (!p && (isNewPatient || fn)) {
      const firstName = fn || rawTitle;
      if (!firstName) return sendHtml(res, 'Please enter the patient name.', 400);
      if (normMobile.length !== 10) return sendHtml(res, 'Please enter a valid 10-digit mobile number for a new patient.', 400);
      p = state.patients.find((x) => store.normalizePhone(x.mobile) === normMobile && x.firstName.toLowerCase() === firstName.toLowerCase());
      if (!p) {
        const title = String(body.Gender || '1') === '2' ? 'Ms.' : 'Mr.';
        p = {
          id: store.getNextPatientId(), title, firstName, lastName: ln,
          fullName: `${title} ${firstName} ${ln}`.replace(/\s+/g, ' ').trim(), gender: String(body.Gender || '1'),
          mobile: normMobile, email: '', fileNumber: String(body.FileNumber || '').trim() || store.getNextFileNumber(),
          locationId: locId, locationName: locName, addedDate: store.getClinicTodayDDMMYYYY(),
          avatar: firstName[0].toUpperCase(), color: 'var(--ui-teal)', active: true,
          dob: '', maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
          country: 'India', state: 'Tamil Nadu', city: locId === '1396' ? 'Ooty' : 'Coimbatore', region: '', zip: '',
          group: 'Regular Patients', note: '', referredBy: ''
        };
        state.patients.unshift(p);
      }
    }

    if (!p && rawTitle) {
      const tok = rawTitle.split(' - ')[0].trim();
      const lowerTitle = rawTitle.toLowerCase();
      p = store.findPatient(tok) || state.patients.find((x) =>
        x.fullName.toLowerCase() === lowerTitle ||
        x.firstName.toLowerCase() === lowerTitle ||
        lowerTitle.includes(x.fullName.toLowerCase()) ||
        x.fullName.toLowerCase().includes(lowerTitle) ||
        (normMobile.length === 10 && store.normalizePhone(x.mobile) === normMobile)
      );
      if (!p && normMobile.length === 10) {
        const cleanName = rawTitle.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').trim() || rawTitle;
        const parts = cleanName.split(/\s+/);
        const firstName = parts[0];
        const lastName = parts.slice(1).join(' ');
        const title = /^ms\.?|^mrs\.?/i.test(rawTitle) ? 'Ms.' : (String(body.Gender || '1') === '2' ? 'Ms.' : 'Mr.');
        p = {
          id: store.getNextPatientId(), title, firstName, lastName,
          fullName: `${title} ${firstName} ${lastName}`.replace(/\s+/g, ' ').trim(), gender: String(body.Gender || '1'),
          mobile: normMobile, email: '', fileNumber: store.getNextFileNumber(),
          locationId: locId, locationName: locName, addedDate: store.getClinicTodayDDMMYYYY(),
          avatar: firstName[0].toUpperCase(), color: 'var(--ui-teal)', active: true,
          dob: '', maritalStatus: '', children: 0, phone: '', fax: '', address1: '', address2: '',
          country: 'India', state: 'Tamil Nadu', city: locId === '1396' ? 'Ooty' : 'Coimbatore', region: '', zip: '',
          group: 'Regular Patients', note: '', referredBy: ''
        };
        state.patients.unshift(p);
      }
    }

    if (!p) {
      return sendHtml(res, 'Select an existing patient from the list, or switch to New Patient and enter a 10-digit mobile number.', 400);
    }

    const nextApptId = state.appointments.reduce((mx, a) => {
      const n = parseInt(String(a.id || '').replace(/\D/g, ''), 10);
      return Number.isFinite(n) && n > mx ? n : mx;
    }, 900100) + 1;
    state.appointments.push({
      id: String(nextApptId),
      patientId: p.id, title: p.fullName, mobile: normMobile.length === 10 ? normMobile : p.mobile,
      doctorId, doctorName: state.doctor.name,
      locationId: locId, locationName: locName, date: normDate, time: eventTime, duration,
      status: 'Confirmed', treatment: String(body.Treatment || 'Consultation').trim(), consultationCode: 'dental'
    });
    saveState();
    return sendHtml(res, 'True');
  }

  if (pathname === '/calendar/deleteevent') {
    const body = await parseBody(req);
    const id = body.EventID || query.EventID || body.eventID || query.eventID || body.id || query.id;
    if (id) { state.appointments = state.appointments.filter((a) => a.id !== String(id)); saveState(); }
    return sendHtml(res, 'True');
  }

  if (pathname === '/calendar/getdiaryevents' || pathname === '/calendar/getdiarysummary') {
    const locFilter = String(query.locationId || query.LocationID || '').trim();
    const events = state.appointments
      .filter((a) => !locFilter || locFilter === '0' || locFilter.toLowerCase() === 'all' || a.locationId === locFilter)
      .map((a) => {
        const d = store.parseDDMMYYYY(a.date);
        const m = String(a.time || '10:30 AM').match(/(\d+):(\d+)\s*(AM|PM)/i);
        let h = m ? parseInt(m[1], 10) : 10, min = m ? parseInt(m[2], 10) : 30;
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
          color: 'var(--ui-teal)',
          patientId: a.patientId,
          mobile: a.mobile,
          locationId: a.locationId,
          status: a.status
        };
      });

    for (const blk of state.blockedSlots || []) {
      const sd = store.parseDDMMYYYY(blk.startDate);
      const ed = store.parseDDMMYYYY(blk.endDate || blk.startDate);
      const start = new Date(sd.getFullYear(), sd.getMonth(), sd.getDate(), 9, 0, 0);
      const end = new Date(ed.getFullYear(), ed.getMonth(), ed.getDate(), 10, 0, 0);
      events.push({
        id: blk.id,
        title: `Blocked: ${blk.title}`,
        start: store.formatLocalISO(start),
        end: store.formatLocalISO(end),
        allDay: false,
        color: 'var(--ui-danger)',
        blocked: true
      });
    }
    return sendJson(res, events);
  }

  if (pathname === '/calendar/bookpatientappointment' || pathname === '/calendar/bookappointment') {
    const rawPid = String(query.patientid || query.patientID || '').trim();
    const pid = rawPid ? store.resolvePatientId(rawPid, '') : '';
    const eid = String(query.eventID || query.eventId || '0').trim();
    const ex = eid !== '0' ? state.appointments.find((a) => a.id === eid) : null;
    const p = ex ? store.findPatient(ex.patientId) : (pid ? store.findPatient(pid) : null);
    const loc = ex?.locationId || p?.locationId || '1395';
    const preDate = ex ? ex.date : (query.date ? store.normalizeDateDDMMYYYY(query.date) : store.getClinicAnchorDateDDMMYYYY());
    const dateInfo = getBookedTimesForDate(preDate);
    const preTime = ex ? normalizeTime12h(ex.time) : (query.time ? normalizeTime12h(query.time) : dateInfo.nextOpenSlot);
    const preDur = String(ex ? (ex.duration || 15) : 15);
    const treatmentOpts = ['Consultation', ...state.proceduresMasterList.map((pr) => pr.name)]
      .filter((v, i, arr) => v && arr.indexOf(v) === i)
      .map((name) => `<option value="${esc(name)}"></option>`).join('');
    const durOptions = [15, 30, 45, 60].map((m) => `<option value="${m}" ${String(m) === preDur ? 'selected' : ''}>${m} mins</option>`).join('');
    const modeTabsHtml = !p ? `
      <div class="ui-qb-mode-tabs" role="tablist" aria-label="Patient type">
        <button type="button" class="ui-qb-mode-tab is-active" data-qb-mode="existing" role="tab" aria-selected="true">Existing Patient</button>
        <button type="button" class="ui-qb-mode-tab" data-qb-mode="new" role="tab" aria-selected="false">New Patient</button>
      </div>` : '';

    return sendHtml(res, `<div class="ui-quick-book-body" data-booked-times="${esc(JSON.stringify(dateInfo.bookedTimes))}" data-locked-patient="${p ? '1' : '0'}">
      <input type="hidden" id="bookEventId" value="${esc(ex ? ex.id : eid)}">
      <input type="hidden" id="bookPatientId" value="${esc(p ? p.id : '')}">
      <input type="hidden" id="bookIsNewPatient" value="0">
      <div id="uiQuickBookError" class="ui-alert ui-alert-error" role="alert" style="display:none;"></div>
      <div id="uiQuickBookSafety" class="ui-alert ui-alert-info" style="${p ? '' : 'display:none;'}">Loading patient safety summary...</div>
      ${modeTabsHtml}
      <div id="uiQbExistingFields" class="ui-qb-grid-2">
        <div class="ui-qb-field" style="position:relative;">
          <label class="ui-qb-label" for="eventTitle">Patient Name *</label>
          <input class="form-control" id="eventTitle" autocomplete="off" placeholder="Search existing patient or type name" value="${esc(p ? p.fullName : '')}" ${p ? 'readonly' : ''}>
          <div id="uiQbPatientSuggestions" class="ui-qb-suggestions" role="listbox" aria-label="Matching patients" style="display:none;"></div>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="mobile">Mobile *</label>
          <input class="form-control tabular-nums" id="mobile" type="tel" placeholder="10-digit mobile" value="${esc(p ? p.mobile : '')}" ${p ? 'readonly' : ''}>
        </div>
      </div>
      <div id="uiQbNewFields" class="ui-qb-grid-2" style="display:none;">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="qbFirstName">First Name *</label>
          <input class="form-control" id="qbFirstName" placeholder="Patient first name">
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="qbLastName">Last Name</label>
          <input class="form-control" id="qbLastName" placeholder="Optional">
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="qbNewMobile">Mobile *</label>
          <input class="form-control tabular-nums" id="qbNewMobile" type="tel" placeholder="10-digit mobile">
        </div>
        <div class="ui-qb-field">
          <span class="ui-qb-label">Gender</span>
          <div class="ui-qb-gender-group">
            <label class="ui-qb-radio"><input type="radio" name="qbGender" value="1" checked> Male</label>
            <label class="ui-qb-radio"><input type="radio" name="qbGender" value="2"> Female</label>
          </div>
        </div>
      </div>
      <div class="ui-qb-grid-2">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Dname">Doctor</label>
          <select class="form-control" id="Dname"><option value="17472" selected>${esc(state.doctor.name)}</option></select>
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="Lname">Location</label>
          <select class="form-control" id="Lname">
            <option value="1395" ${loc === '1395' ? 'selected' : ''}>Vaiyapuri Nagar, Kurumbpalayam</option>
            <option value="1396" ${loc === '1396' ? 'selected' : ''}>Band Lane, Ooty</option>
          </select>
        </div>
      </div>
      <div class="ui-qb-grid-3">
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDate">Date *</label>
          <input class="form-control tabular-nums" id="eventDate" placeholder="DD/MM/YYYY" value="${esc(preDate)}">
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventTime">Time *</label>
          <input class="form-control tabular-nums" id="eventTime" placeholder="HH:MM AM/PM" value="${esc(preTime)}">
        </div>
        <div class="ui-qb-field">
          <label class="ui-qb-label" for="eventDuration">Duration</label>
          <select class="form-control" id="eventDuration">${durOptions}</select>
        </div>
      </div>
      <div id="uiQbTimePickerHost" class="ui-time-picker-host" aria-label="Custom scrollable time selector"></div>
      <div class="ui-qb-field">
        <label class="ui-qb-label" for="treatment">Treatment</label>
        <input class="form-control" id="treatment" list="uiQbTreatmentList" placeholder="Consultation, RCT, Scaling..." value="${esc(ex ? (ex.treatment || 'Consultation') : 'Consultation')}">
        <datalist id="uiQbTreatmentList">${treatmentOpts}</datalist>
      </div>
    </div>`);
  }

  // 6. Patient, Dental, Lab, Communication, Social, Videos & Reports APIs
  if (pathname === '/patient/patientcommunication') {
    const pid = store.resolvePatientId(query.patientid || query.PatientID);
    const bodyHtml = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">${views.buildPatientCommunicationHtml(pid)}</div></div>`;
    return sendHtml(res, views.injectIntoSettingsShell(readPage, bodyHtml, 'Patient Communication'));
  }
  if (pathname === '/patient/sendcommunication') {
    const body = await parseBody(req);
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID, '');
    const p = pid ? store.findPatient(pid) : null;
    const recName = String(body.name || (p && p.fullName) || 'Patient').trim();
    const recMob = String(body.mobile || (p && p.mobile) || '').trim();
    state.communicationsList.unshift({
      id: Date.now(),
      patientId: pid || undefined,
      date: new Date().toLocaleString(),
      type: String(body.type || 'SMS').trim(),
      recipient: recMob ? `${recName} (${recMob})` : recName,
      message: String(body.message || 'Clinic reminder').trim(),
      status: 'Delivered'
    });
    saveState();
    return sendJson(res, { success: true });
  }
  if (pathname === '/patient/savepatientnote') {
    const body = await parseBody(req);
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 400);
    const note = String(body.note || '').trim();
    if (note) {
      state.notes.unshift({ id: Date.now(), patientId: p.id, date: store.getClinicTodayDDMMYYYY(), note });
      saveState();
    }
    return sendJson(res, true);
  }
  if (pathname === '/patient/savebill') {
    const body = await parseBody(req);
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 400);
    const amt = Math.max(0, Number(body.amount || 0));
    const mode = String(body.mode || 'UPI / GPay').trim();
    const unpaid = /unpaid|due/i.test(mode);
    (state.patientBills[p.id] = state.patientBills[p.id] || []).unshift({
      id: Date.now(),
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
      title: String(body.title || 'Dental Procedure').trim(),
      amount: amt,
      paid: unpaid ? 0 : amt,
      balance: unpaid ? amt : 0,
      mode
    });
    saveState();
    return sendJson(res, true);
  }
  if (pathname === '/patient/getpendingamount') {
    return sendJson(res, store.getPatientPendingAmount(query.patientID || query.patientid));
  }
  if (pathname === '/patient/payment') {
    const pid = store.resolvePatientId(query.patientID || query.patientid, '');
    const amt = Number(query.amount || 0);
    if (pid && amt > 0) {
      let rem = amt;
      for (const b of state.patientBills[pid] || []) {
        if (b.balance > 0 && rem > 0) { const take = Math.min(b.balance, rem); b.balance -= take; b.paid += take; b.status = b.balance <= 0 ? 'Paid' : 'Pending'; rem -= take; }
      }
      saveState();
    }
    return sendJson(res, true);
  }
  if (pathname === '/patient/getestimate') {
    const p = getReqPatient(query);
    const items = p ? (state.patientEstimates[p.id] || []) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.renderClinicalTableHtml(
      ['Date', 'Estimate', 'Total', 'Status'],
      items.map((e) => [esc(e.createdAt || '—'), `<strong>${esc(e.name)}</strong>`, esc(store.formatINR(e.total)), views.apptStatusChip(e.active === false ? 'Cancelled' : 'Confirmed')]),
      'No estimates recorded',
      'Create a treatment cost estimate from Dental Consultation or Patient Chart.'
    ));
  }
  if (pathname === '/patient/saveestimate') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
    const est = {
      id: String(Date.now()),
      patientId: p.id,
      name: String(params.name || params.Name || 'Treatment Estimate').trim(),
      total: Math.max(0, Number(params.total || params.amount || 0) || 0),
      active: true,
      items: Array.isArray(params.items) ? params.items : [],
      createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY())
    };
    (state.patientEstimates[p.id] = state.patientEstimates[p.id] || []).unshift(est);
    saveState();
    return sendJson(res, { ok: true, message: 'Estimate saved locally.', estimate: est, items: state.patientEstimates[p.id] });
  }
  if (pathname === '/patient/activateestimate') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const eid = String(params.estimateID || params.estimateId || params.id || '').trim();
    const active = store.parseBool(params.active, true);
    let found = null;
    for (const list of Object.values(state.patientEstimates || {})) {
      const m = (list || []).find((e) => String(e.id) === eid);
      if (m) { m.active = active; found = m; break; }
    }
    if (!found && eid) {
      const p = getReqPatient(query, body);
      if (p) {
        found = { id: eid, patientId: p.id, name: 'Treatment Estimate', total: 0, active, createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()) };
        (state.patientEstimates[p.id] = state.patientEstimates[p.id] || []).push(found);
      }
    }
    saveState();
    return sendJson(res, { ok: true, estimateId: eid, active, estimate: found });
  }
  if (pathname === '/dental/deleteestimate') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const eid = String(params.estimateID || params.estimateId || params.id || '').trim();
    if (eid) {
      for (const [pidKey, list] of Object.entries(state.patientEstimates || {})) {
        state.patientEstimates[pidKey] = (list || []).filter((e) => String(e.id) !== eid);
      }
      saveState();
    }
    return sendJson(res, { ok: true, deletedId: eid });
  }
  if (pathname === '/patient/getmedicalconditionlist') {
    const pid = store.resolvePatientId(query.patientID || query.patientid);
    return sendJson(res, state.patientConditions[pid] || []);
  }
  if (pathname === '/patient/addpatientmedicalconditionspk') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const pid = store.resolvePatientId(query.PatientID || query.patientID || query.patientid || body.PatientID || body.patientId || body.pk);
    const rawList = String(query.medicalConditionList || body.medicalConditionList || body.value || '').trim();
    const tokens = rawList.split(',').map((s) => s.trim()).filter(Boolean);
    const existing = state.patientConditions[pid] || [];
    for (const tok of tokens) {
      const master = state.medicalConditionsMaster.find((m) => String(m.id) === tok || m.name.toLowerCase() === tok.toLowerCase());
      const item = master
        ? { id: master.id, name: master.name, alertLevel: master.alertLevel, flag: master.flag }
        : { id: Date.now(), name: tok, alertLevel: 'Medium', flag: '' };
      if (!existing.some((e) => e.name.toLowerCase() === item.name.toLowerCase())) existing.push(item);
    }
    state.patientConditions[pid] = existing;
    saveState();
    return sendJson(res, { ok: true, patientId: pid, conditions: existing });
  }
  if (
    pathname === '/patient/editpersonalinformationpk' ||
    pathname === '/patient/editcontactdetailpk' ||
    pathname === '/patient/editotherinformationpk'
  ) {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const pid = store.resolvePatientId(body.pk || body.patientId || body.patientID || query.pk || query.patientId || query.patientID);
    const p = store.findPatient(pid);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 404);
    if (body.name !== undefined && body.value !== undefined) {
      applyPatientFieldEdit(p, body.name, body.value);
    } else {
      for (const [k, v] of Object.entries(body)) {
        if (!['pk', 'patientid', 'patientId', 'patientID'].includes(k)) applyPatientFieldEdit(p, k, v);
      }
    }
    saveState();
    return sendJson(res, { ok: true, patient: p });
  }
  if (pathname === '/patient/deactivate' || pathname === '/patient/deactivatepatient' || pathname === '/patient/activate') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID, '');
    const p = store.findPatient(pid);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 404);
    p.active = pathname === '/patient/activate';
    saveState();
    return sendJson(res, { ok: true, patientId: p.id, active: p.active });
  }

  if (pathname === '/patient/getclinicalexamination') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const exam = {
        id: String(Date.now()),
        patientId: p.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        chiefComplaint: String(params.chiefComplaint || params.complaint || '').trim(),
        oralExam: String(params.oralExam || params.findings || '').trim(),
        diagnosis: String(params.diagnosis || '').trim(),
        treatmentPlan: String(params.treatmentPlan || params.plan || '').trim(),
        notes: String(params.notes || '').trim(),
        bp: String(params.bp || '').trim(),
        pulse: String(params.pulse || '').trim(),
        temp: String(params.temp || '').trim()
      };
      (state.clinicalExams = state.clinicalExams || []).unshift(exam);
      saveState();
      return sendJson(res, { ok: true, message: 'Clinical examination saved locally.', exam, items: state.clinicalExams.filter((x) => x.patientId === p.id) });
    }
    const items = p ? (state.clinicalExams || []).filter((x) => x.patientId === p.id) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildClinicalExamPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/getaddprocedure') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const cost = Math.max(0, Number(params.cost || 1000) || 0);
      const discount = Math.max(0, Number(params.discount || 0) || 0);
      const procedure = {
        id: Date.now(),
        patientId: p.id,
        teeth: String(params.teeth || '16').trim() || '16',
        name: String(params.name || 'Consultation').trim(),
        cost,
        discount,
        total: Math.max(0, cost - discount),
        notes: String(params.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY())}`).trim()
      };
      state.dentalProcedures.unshift(procedure);
      saveState();
      return sendJson(res, { ok: true, message: 'Procedure saved locally.', procedure, items: state.dentalProcedures.filter((x) => x.patientId === p.id) });
    }
    const items = p ? state.dentalProcedures.filter((x) => x.patientId === p.id) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', catalog: state.proceduresMasterList, items });
    return sendHtml(res, views.buildProcedurePanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/getaddprescription') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const medicine = String(params.medicine || params.drugName || '').trim();
      if (!medicine) return sendJson(res, { ok: false, error: 'Medicine name is required' }, 400);
      const prescription = {
        id: Date.now(),
        patientId: p.id,
        medicine,
        dosage: String(params.dosage || '1-0-1').trim(),
        duration: String(params.duration || '5 Days').trim(),
        instruction: String(params.instruction || params.instructions || 'After Food').trim(),
        date: store.getClinicTodayDDMMYYYY()
      };
      state.prescriptions.unshift(prescription);
      saveState();
      return sendJson(res, { ok: true, message: 'Prescription saved locally.', prescription, items: state.prescriptions.filter((x) => x.patientId === p.id) });
    }
    const items = p ? state.prescriptions.filter((x) => x.patientId === p.id) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', catalog: state.medicinesMasterList, items });
    return sendHtml(res, views.buildPrescriptionPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/getaddbill' || pathname === '/patient/getaddindoorbill' || pathname === '/dermatology/getaddbill') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    const invType = pathname.includes('indoor') ? 'indoor' : 'op';
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const amount = Math.max(0, Number(params.total ?? params.amount ?? 0) || 0);
      const paid = Math.max(0, Number(params.paid ?? 0) || 0);
      const balance = Math.max(0, amount - paid);
      const title = String(params.description || params.title || (invType === 'indoor' ? 'Indoor Care' : 'Dental Procedure')).trim();
      const bill = {
        id: String(Date.now()),
        billNo: `INV-${String(Date.now()).slice(-6)}`,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        title,
        description: title,
        amount,
        paid,
        balance,
        mode: String(params.mode || (balance > 0 ? 'Pending' : 'UPI / GPay')).trim(),
        notes: String(params.notes || '').trim(),
        invoiceType: invType,
        status: balance <= 0 ? 'Paid' : 'Pending'
      };
      (state.patientBills[p.id] = state.patientBills[p.id] || []).unshift(bill);
      saveState();
      return sendJson(res, { ok: true, message: 'Bill saved locally.', bill, pending: store.getPatientPendingAmount(p.id), bills: state.patientBills[p.id] });
    }
    const bills = p ? (state.patientBills[p.id] || []) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', pending: p ? store.getPatientPendingAmount(p.id) : 0, bills });
    return sendHtml(res, views.buildBillPanelHtml(p ? p.id : '', invType));
  }

  if (pathname === '/home/updatebill') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const billId = String(params.billID || params.billId || params.id || '').trim();
    const p = getReqPatient(query, body);
    let ownerPid = p ? p.id : '';
    let bill = null;
    const candidates = ownerPid ? [[ownerPid, state.patientBills[ownerPid] || []]] : Object.entries(state.patientBills || {});
    for (const [pidKey, list] of candidates) {
      const m = (list || []).find((b) => (billId ? (String(b.id) === billId || String(b.billNo || '') === billId) : true));
      if (m) { ownerPid = pidKey; bill = m; break; }
    }
    if (!bill) return sendJson(res, { ok: false, error: 'Bill not found' }, 404);
    const other = Number(params.otherAmount ?? 0) || 0;
    const deduct = Number(params.deduct ?? 0) || 0;
    if (params.amount !== undefined || params.total !== undefined) {
      bill.amount = Math.max(0, Number(params.amount ?? params.total) || 0);
    } else if (other !== 0) {
      bill.amount = Math.max(0, Number(bill.amount || 0) + other);
    }
    if (params.paid !== undefined) {
      bill.paid = Math.max(0, Number(params.paid) || 0);
    } else if (deduct !== 0) {
      bill.paid = Math.max(0, Number(bill.paid || 0) + deduct);
    }
    bill.balance = Math.max(0, Number(bill.amount || 0) - Number(bill.paid || 0));
    bill.status = params.status ? String(params.status) : (bill.balance <= 0 ? 'Paid' : 'Pending');
    saveState();
    return sendJson(res, { ok: true, message: 'Bill updated locally.', patientId: ownerPid, bill, pending: store.getPatientPendingAmount(ownerPid) });
  }

  if (pathname === '/patient/getpatientnotes') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const noteText = String(params.note || params.text || '').trim();
      if (!noteText) return sendJson(res, { ok: false, error: 'Note text is required' }, 400);
      const noteRec = {
        id: Date.now(),
        patientId: p.id,
        arch: String(params.arch || 'General').trim(),
        title: String(params.title || '').trim(),
        note: noteText,
        date: store.getClinicTodayDDMMYYYY(),
        createdAt: new Date().toISOString()
      };
      state.notes.unshift(noteRec);
      saveState();
      return sendJson(res, { ok: true, message: 'Note saved locally.', note: noteRec, items: state.notes.filter((n) => n.patientId === p.id) });
    }
    const items = p ? state.notes.filter((n) => n.patientId === p.id) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildPatientNotesPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/addpatientlaborder' || pathname === '/patient/savepatientlaborder') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      const patientName = p ? p.fullName : String(params.patientName || params.PatientName || '').trim();
      if (!p && !patientName) return sendJson(res, { ok: false, error: 'Patient is required for lab order' }, 400);
      const order = {
        id: String(Date.now()),
        labId: String(params.labId || params.LabID || '3422'),
        labName: String(params.labName || params.LabName || 'Dentcare Dental Lab').trim(),
        date: store.normalizeDateDDMMYYYY(params.orderDate || params.dueDate || store.getClinicTodayDDMMYYYY()),
        patientId: p ? p.id : undefined,
        patientName,
        title: String(params.title || params.workType || params.Title || 'Dental Prosthesis').trim(),
        tooth: String(params.tooth || '').trim(),
        cost: Math.max(0, Number(params.cost || 0) || 0),
        status: String(params.status || params.OrderStatus || 'Ordered').trim(),
        message: String(params.notes || params.message || params.Message || '').trim()
      };
      state.labOrders.unshift(order);
      if (p) (state.patientLabs[p.id] = state.patientLabs[p.id] || []).unshift(order);
      saveState();
      if (pathname === '/patient/savepatientlaborder' && !isJsonRequest(req, query)) {
        return sendHtml(res, '<div class="alert alert-success">Lab order saved locally.</div>');
      }
      return sendJson(res, { ok: true, message: 'Lab order saved locally.', order, items: p ? (state.patientLabs[p.id] || []) : state.labOrders });
    }
    const items = p ? (state.patientLabs[p.id] || state.labOrders.filter((o) => String(o.patientId) === String(p.id))) : state.labOrders;
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildLabOrderPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/addpatientvitals1') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const entry = {
        id: String(Date.now()),
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        bp: String(params.bp || '').trim(),
        pulse: String(params.pulse || '').trim(),
        temp: String(params.temp || '').trim(),
        spo2: String(params.spo2 || '').trim(),
        weight: String(params.weight || '').trim(),
        height: String(params.height || '').trim(),
        recordedAt: new Date().toISOString()
      };
      (state.patientVitals[p.id] = state.patientVitals[p.id] || []).unshift(entry);
      saveState();
      return sendJson(res, { ok: true, message: 'Vitals saved locally.', vitals: entry, items: state.patientVitals[p.id] });
    }
    const items = p ? (state.patientVitals[p.id] || []) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildVitalsPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/addpatientfile' || pathname === '/patient/addpatientreport') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    const kind = pathname.includes('report') ? 'report' : 'file';
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const entry = {
        id: String(Date.now()),
        kind,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        title: String(params.title || params.fileName || 'Clinical Record').trim(),
        fileName: String(params.fileName || '').trim(),
        notes: String(params.notes || '').trim(),
        mimeType: String(params.mimeType || 'application/octet-stream').trim(),
        uploadedAt: new Date().toISOString()
      };
      (state.patientFiles[p.id] = state.patientFiles[p.id] || []).unshift(entry);
      saveState();
      return sendJson(res, { ok: true, message: 'File metadata saved locally.', file: entry, items: (state.patientFiles[p.id] || []).filter((f) => f.kind === kind || kind === 'file') });
    }
    const items = p ? (state.patientFiles[p.id] || []).filter((f) => (kind === 'report' ? f.kind === 'report' : f.kind !== 'report')) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildFileReportPanelHtml(p ? p.id : '', kind));
  }

  if (pathname === '/patient/addpatienttoqueue') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const p = getReqPatient(query, body);
    if (!p) return req.method === 'POST' ? sendJson(res, { ok: false, error: 'Patient not found' }, 400) : sendHtml(res, views.buildNoPatientSelectedHtml('waiting queue'));
    if (!state.checkins.some((c) => String(c.patientId) === String(p.id))) {
      state.checkins.push({
        checkInId: String(Date.now()),
        patientId: p.id,
        patientName: p.fullName,
        mobile: p.mobile,
        doctorId: '17472',
        doctorName: state.doctor.name,
        time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }),
        consultationCode: 'dental'
      });
      saveState();
    }
    return isJsonRequest(req, query) || req.method === 'POST'
      ? sendJson(res, { ok: true, message: 'Patient added to waiting queue.', patientId: p.id, count: state.checkins.length, checkins: state.checkins })
      : sendPlain(res, 'True');
  }

  if (pathname === '/patient/sendmessage') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const entry = {
        id: Date.now(),
        patientId: p.id,
        date: new Date().toLocaleString(),
        type: String(params.type || 'SMS').trim(),
        recipient: p.mobile ? `${p.fullName} (${p.mobile})` : p.fullName,
        message: String(params.message || 'Clinic message').trim(),
        status: 'Sent (Local)'
      };
      state.communicationsList.unshift(entry);
      saveState();
      return sendJson(res, { ok: true, message: 'Message logged locally.', entry });
    }
    const items = p ? state.communicationsList.filter((c) => String(c.patientId) === String(p.id)) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.buildSendMessagePanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/emailconsent') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
    state.patientConsents[p.id] = {
      ...(state.patientConsents[p.id] || {}),
      emailConsent: true,
      emailSentAt: new Date().toISOString(),
      email: p.email || ''
    };
    state.communicationsList.unshift({
      id: Date.now(),
      patientId: p.id,
      date: new Date().toLocaleString(),
      type: 'Email Consent',
      recipient: p.email ? `${p.fullName} (${p.email})` : p.fullName,
      message: 'Digital consent summary logged locally.',
      status: 'Sent (Local)'
    });
    saveState();
    return isJsonRequest(req, query)
      ? sendJson(res, { ok: true, patientId: p.id, consent: state.patientConsents[p.id] })
      : sendPlain(res, 'true');
  }

  if (pathname === '/patient/editconsentlist') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const cur = state.patientConsents[p.id] || {};
      const next = {
        ...cur,
        treatmentConsent: params.treatmentConsent !== undefined ? store.parseBool(params.treatmentConsent, true) : cur.treatmentConsent,
        photoConsent: params.photoConsent !== undefined ? store.parseBool(params.photoConsent, true) : cur.photoConsent,
        smsConsent: params.smsConsent !== undefined ? store.parseBool(params.smsConsent, true) : cur.smsConsent,
        emailConsent: params.emailConsent !== undefined ? store.parseBool(params.emailConsent, true) : cur.emailConsent,
        notes: params.notes !== undefined ? String(params.notes).trim() : (cur.notes || ''),
        updatedAt: new Date().toISOString()
      };
      state.patientConsents[p.id] = next;
      saveState();
      return sendJson(res, { ok: true, message: 'Consents updated locally.', patientId: p.id, consent: next });
    }
    const consent = p ? (state.patientConsents[p.id] || {}) : {};
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', consent });
    return sendHtml(res, views.buildConsentListPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/editotherinformation') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      for (const k of ['allergies', 'medicalHistory', 'bloodGroup', 'patientGroup', 'occupation', 'emergencyContact', 'notes']) {
        if (params[k] !== undefined) p[k] = String(params[k]).trim();
      }
      saveState();
      return sendJson(res, { ok: true, message: 'Patient clinical profile saved.', patient: p });
    }
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', patient: p });
    return sendHtml(res, views.buildOtherInfoPanelHtml(p ? p.id : ''));
  }

  if (pathname === '/patient/updatepatientactive') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
    p.active = store.parseBool(params.active, true);
    saveState();
    return sendJson(res, { ok: true, patientId: p.id, active: p.active });
  }

  if (pathname === '/patient/getpaymentrequests') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const reqRec = {
        id: String(Date.now()),
        patientId: p.id,
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        amount: Math.max(0, Number(params.amount || 0) || 0),
        status: String(params.status || 'Requested (Local)').trim(),
        notes: String(params.notes || '').trim()
      };
      (state.paymentRequests = state.paymentRequests || []).unshift(reqRec);
      saveState();
      return sendJson(res, { ok: true, request: reqRec, items: state.paymentRequests.filter((r) => r.patientId === p.id) });
    }
    const items = p ? (state.paymentRequests || []).filter((r) => r.patientId === p.id) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', items });
    return sendHtml(res, views.renderClinicalTableHtml(
      ['Date', 'Amount', 'Status', 'Notes'],
      items.map((r) => [esc(r.date), esc(store.formatINR(r.amount)), views.apptStatusChip(r.status), esc(r.notes || '—')]),
      'No payment requests',
      'Local payment links or reminders will appear here when created.'
    ));
  }

  if (pathname === '/home/getappointmentdetail') {
    const p = getReqPatient(query);
    const items = p ? state.appointments.filter((a) => String(a.patientId) === String(p.id)) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patientId: p ? p.id : '', appointments: items });
    return sendHtml(res, views.renderClinicalTableHtml(
      ['Date', 'Time', 'Treatment', 'Status'],
      items.map((a) => [esc(store.formatDisplayDate(a.date)), esc(a.time), esc(a.treatment || 'Consultation'), views.apptStatusChip(a.status)]),
      'No appointments scheduled',
      'Schedule a follow-up visit from the Calendar or Quick Book dialog.'
    ));
  }

  if (pathname === '/home/quickconsultationpatientdetails') {
    const p = getReqPatient(query);
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, patient: p });
    if (!p) return sendHtml(res, views.buildNoPatientSelectedHtml('quick consultation'));
    return sendHtml(res, `<div class="card p-3" style="border:1px solid var(--ui-line);background:var(--ui-surface);">
      <div class="d-flex justify-content-between align-items-center mb-1">
        <strong style="color:var(--ui-ink);">${esc(p.fullName)}</strong>
        <span class="ui-chip ui-chip-mint">#${esc(p.fileNumber)}</span>
      </div>
      <div class="small" style="color:var(--ui-muted);">${esc(p.mobile)} · ${esc(p.locationName)}</div>
      <div class="small mt-1" style="color:var(--ui-ink-secondary);">Allergies: ${esc(p.allergies || 'None reported')}</div>
    </div>`);
  }

  if (pathname === '/patient/getheaingcentreclinicalexamination' || pathname === '/patient/gethomeopathyclinicalexamination') {
    return sendHtml(res, `<div class="ui-empty-state"><p class="ui-empty-state-title">Dental clinic workspace</p><p class="ui-empty-state-desc">Use Clinical Examination or Dental Consultation to record findings.</p></div>`);
  }

  if (pathname === '/dental/completeconsultation') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    const consultationId = String(params.consultationID || params.consultationId || Date.now()).trim();
    const followupDate = String(params.followupDate || params.followDate || '').trim();
    const existing = (state.consultations = state.consultations || []).find((c) => String(c.id) === consultationId);
    const rec = existing || { id: consultationId };
    rec.patientId = p ? p.id : (rec.patientId || '');
    rec.patientName = p ? p.fullName : (rec.patientName || '');
    rec.date = String(params.consultationDate || rec.date || store.getClinicTodayDDMMYYYY()).trim();
    rec.followupDate = followupDate;
    rec.selectChart = String(params.selectChart || rec.selectChart || 'adult').trim();
    rec.status = 'Completed';
    rec.completedAt = new Date().toISOString();
    if (!existing) state.consultations.unshift(rec);
    if (p) {
      const apptId = String(params.appointmentId || params.appointmentID || '').trim();
      const targetAppt = apptId
        ? state.appointments.find((a) => String(a.id) === apptId)
        : state.appointments.find((a) => String(a.patientId) === String(p.id) && !/complete|cancel/i.test(String(a.status || '')));
      if (targetAppt) targetAppt.status = 'Completed';
      state.checkins = state.checkins.filter((c) => String(c.patientId) !== String(p.id));
    }
    saveState();
    return sendJson(res, { ok: true, consultationId, patientId: rec.patientId, status: 'Completed', followupDate });
  }

  if (pathname === '/dental/patientdentalnotesupper' || pathname === '/dental/patientdentalnoteslower') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const p = getReqPatient(query, body);
    const arch = pathname.endsWith('upper') ? 'Upper' : 'Lower';
    const consultationId = String(params.consultationID || params.consultationId || '').trim();
    if (req.method === 'POST') {
      if (!p) return sendJson(res, { ok: false, error: 'Patient not found' }, 400);
      const noteText = String(params.note || params.notes || params.text || '').trim();
      const teeth = String(params.teeth || '').trim();
      if (!noteText && !teeth) return sendJson(res, { ok: false, error: `${arch} arch note is required` }, 400);
      const rec = {
        id: Date.now(),
        patientId: p.id,
        consultationId,
        arch,
        teeth,
        note: noteText,
        date: store.getClinicTodayDDMMYYYY(),
        createdAt: new Date().toISOString()
      };
      state.notes.unshift(rec);
      if (teeth || params.conditionName) {
        state.dentalConditions.unshift({
          id: Date.now() + 1,
          patientId: p.id,
          consultationId,
          arch,
          teeth: teeth || arch,
          conditionName: String(params.conditionName || `${arch} Arch Note`).trim(),
          note: noteText,
          date: store.getClinicTodayDDMMYYYY()
        });
      }
      saveState();
      const archNotes = state.notes.filter((n) => n.patientId === p.id && String(n.arch || '').toLowerCase() === arch.toLowerCase());
      return sendJson(res, { ok: true, message: `${arch} arch note saved locally.`, arch, consultationId, patientId: p.id, note: rec, notes: archNotes });
    }
    const items = p ? state.notes.filter((n) => n.patientId === p.id && String(n.arch || '').toLowerCase() === arch.toLowerCase()) : [];
    if (isJsonRequest(req, query)) return sendJson(res, { ok: true, arch, consultationId, patientId: p ? p.id : '', notes: items });
    return sendHtml(res, views.buildDentalArchNotesPanelHtml(p ? p.id : '', consultationId, arch));
  }

  // Dental Chairside Endpoints (Patient-Scoped UX-01)
  if (pathname === '/dental/conditions') {
    if (req.method === 'POST') { await parseBody(req); return sendJson(res, true); }
    const pid = store.resolvePatientId(query.patientid || query.patientID);
    return sendHtml(res, views.customizePatientPage(readPartial('dc_section1.html'), pid));
  }
  if (pathname === '/dental/getdentalconditions') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    return sendHtml(res, views.buildDentalConditionsHtml(pid));
  }
  if (pathname === '/dental/patientdentaldetailconditions') {
    const body = await parseBody(req);
    const pid = store.resolvePatientId(body.patientID || body.patientId || query.patientID || query.patientid);
    const map = { '1': 'Caries', '2': 'Fracture', '3': 'Mobility', '4': 'Root Stump', '5': 'Missing Tooth', '6': 'Abrasion', '7': 'Attrition', '8': 'Impacted', '9': 'Supra Erupted', '10': 'Periapical Abscess' };
    const cid = String(body.dentalConditionID || '1');
    const teeth = String(body.teethNumbers || '').replace(/,+$/, '').trim();
    if (cid === '0') {
      state.dentalConditions = state.dentalConditions.filter((c) => c.patientId !== pid);
      saveState();
    } else if (teeth) {
      state.dentalConditions.push({
        id: Date.now(),
        patientId: pid,
        teeth,
        conditionId: cid,
        conditionName: map[cid] || 'Caries',
        date: store.normalizeDateDDMMYYYY(body.CreateDateTime || store.getClinicTodayDDMMYYYY())
      });
      saveState();
    }
    return sendJson(res, true);
  }
  if (pathname === '/dental/getteethimage') {
    const pid = store.resolvePatientId(query.patientID || query.patientid);
    const t = String(query.teethNumber || '18').replace(/[^0-9]/g, '') || '18';
    const cls = ['1', '2', '5', '6'].includes(t[0]) ? 'upper' : 'lower';
    const sub = ['5', '6', '7', '8'].includes(t[0]) ? 'normal/pediatric' : 'normal';
    const hasCond = state.dentalConditions.some((c) => c.patientId === pid && String(c.teeth || '').split(',').map((x) => x.trim()).includes(t));
    return sendHtml(res, `<img src="/Content/images/dental/${sub}/${esc(t)}.svg" class="${cls}" style="${hasCond ? 'filter:drop-shadow(0 0 4px var(--ui-danger)) sepia(0.6);' : ''}" alt="Tooth ${esc(t)}">`);
  }
  if (pathname === '/dental/addprocedure') {
    const body = await parseBody(req);
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 400);
    const cost = Math.max(0, Number(body.cost || 1000));
    const discount = Math.max(0, Number(body.discount || 0));
    const total = Math.max(0, cost - discount);
    state.dentalProcedures.push({
      id: Date.now(),
      patientId: p.id,
      teeth: String(body.teeth || '16').trim() || '16',
      name: String(body.name || 'Consultation').trim(),
      cost,
      discount,
      total,
      notes: String(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY())}`).trim()
    });
    saveState();
    return sendJson(res, { ok: true, patientId: p.id, count: state.dentalProcedures.filter((x) => x.patientId === p.id).length });
  }
  if (pathname === '/dental/addprescription') {
    const body = await parseBody(req);
    const p = getReqPatient(query, body);
    if (!p) return sendJson(res, { error: 'Patient not found' }, 400);
    const medicine = String(body.medicine || '').trim();
    if (medicine) {
      state.prescriptions.push({
        id: Date.now(),
        patientId: p.id,
        medicine,
        dosage: String(body.dosage || '1-0-1').trim(),
        duration: String(body.duration || '5 Days').trim(),
        instruction: String(body.instruction || 'After Food').trim()
      });
      saveState();
    }
    return sendJson(res, { ok: true, patientId: p.id, count: state.prescriptions.filter((x) => x.patientId === p.id).length });
  }
  if (pathname === '/dental/procedures') return sendHtml(res, views.buildProceduresHtml(query.patientid || query.patientID));
  if (pathname === '/dental/prescriptionremedies') return sendHtml(res, views.buildPrescriptionsHtml(query.patientid || query.patientID));
  if (pathname === '/dental/billing') return sendHtml(res, views.buildBillingHtml(query.patientid || query.patientID));
  if (pathname === '/dental/previewandprint') return sendHtml(res, views.buildPreviewAndPrintHtml(query.patientid || query.patientID));

  // Lab Endpoints (UX-11 & XSS Fix)
  if (pathname === '/lab/getlabs') {
    const rows = state.suppliersList.map((l) => `<tr><td data-label="Lab Name"><strong>${esc(l.name)}</strong></td><td data-label="Contact">${esc(l.contactPerson || '—')}</td><td data-label="Phone" style="font-variant-numeric:tabular-nums;">${esc(l.phone || '—')}</td><td data-label="Email">${esc(l.email || '—')}</td><td data-label="Category">${esc(l.category || 'Dental Lab')}</td></tr>`).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Lab Name</th><th>Contact</th><th>Phone</th><th>Email</th><th>Category</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  if (pathname === '/lab/checkduplicatelab') {
    const name = String(query.LabName || query.labName || '').trim().toLowerCase();
    const dup = name && state.suppliersList.find((l) => l.name.toLowerCase() === name);
    return sendJson(res, dup ? dup.name : '');
  }
  if (pathname === '/lab/laborders') {
    let html = readPartial('lab_divlaborder.html');
    const labRows = state.labOrders.length
      ? state.labOrders.map((o) => `<tr><td style="display:none">${esc(o.labId)}</td><td style="display:none">${esc(o.id)}</td><td data-label="Date" class="tabular-nums">${esc(store.formatDisplayDate(o.date))}</td><td data-label="Patient"><strong>${esc(o.patientName)}</strong></td><td data-label="Lab Partner">${esc(o.labName)}</td><td data-label="Order Title">${esc(o.title)}</td><td data-label="Status">${views.apptStatusChip(o.status)}</td><td style="display:none">${esc(o.message)}</td></tr>`).join('')
      : `<tr><td colspan="5" data-label="Lab Orders" class="text-center text-muted py-3">No lab orders recorded yet.</td></tr>`;
    html = html.replace(/<tbody>[\s\S]*?<\/tbody>/i, `<tbody>${labRows}</tbody>`);
    return sendHtml(res, html);
  }
  if (pathname === '/lab/labnameautocomplete') {
    return sendJson(res, state.suppliersList.map((l) => `${l.id}-${l.name}-${l.phone || ''}`));
  }
  if (pathname === '/lab/addlab') {
    const body = await parseBody(req);
    const labName = String(body.LabName || body.name || '').trim();
    if (labName) {
      state.suppliersList.push({
        id: Date.now(),
        name: labName,
        contactPerson: String(body.ContactPerson || 'Lab Desk').trim(),
        phone: String(body.LabContact || body.phone || '').trim(),
        email: String(body.LabEmail || body.email || '').trim(),
        city: String(body.City || 'Coimbatore').trim(),
        category: 'Dental Lab'
      });
      saveState();
    }
    return sendHtml(res, `<div class="alert alert-success">Dental lab ${esc(labName || 'partner')} saved locally</div>`);
  }
  if (pathname === '/lab/addlaborder') {
    const body = await parseBody(req);
    const rawPatient = String(body.PatientName || body.patientName || '').trim();
    const rawPid = body.PatientID || body.patientId || (rawPatient.includes(' - ') ? rawPatient.split(' - ')[0].trim() : '');
    const pid = store.resolvePatientId(rawPid, '');
    const p = pid ? store.findPatient(pid) : null;
    const pName = p ? p.fullName : (rawPatient.includes(' - ') ? rawPatient.split(' - ').slice(1).join(' - ').trim() : rawPatient);
    if (!pName) return sendJson(res, { error: 'Patient is required for lab order' }, 400);
    const order = {
      id: String(100 + state.labOrders.length + 1),
      labId: String(body.LabID || '3422'),
      labName: String(body.LabName || 'Dentcare').trim(),
      date: store.normalizeDateDDMMYYYY(body.OrderDate || store.getClinicTodayDDMMYYYY()),
      patientId: p ? p.id : (pid || undefined),
      patientName: pName,
      title: String(body.Title || 'Dental Crown').trim(),
      status: String(body.OrderStatus || 'New').trim(),
      message: String(body.Message || '').trim()
    };
    state.labOrders.push(order);
    if (order.patientId) {
      (state.patientLabs[order.patientId] = state.patientLabs[order.patientId] || []).unshift(order);
    }
    saveState();
    return sendHtml(res, '<div class="alert alert-success">Lab order saved successfully</div>');
  }
  if (pathname === '/lab/updatelaborderstatus' && req.method === 'POST') {
    const body = await parseBody(req);
    const orderId = String(body.id || body.orderId || body.OrderID || '').trim();
    const newStatus = String(body.status || body.OrderStatus || 'Pending').trim();
    const order = state.labOrders.find((o) => String(o.id) === orderId);
    if (!order) return sendJson(res, { error: 'Lab order not found' }, 404);
    order.status = newStatus;
    saveState();
    return sendJson(res, { ok: true, order });
  }

  // Patient Connect, Social, Support & Videos (UX-07 & UX-11)
  if (pathname === '/api/patientconnect/audience' || pathname === '/patientconnect/templates') {
    const lang = String(query.lang || 'all').trim().toLowerCase();
    const presets = lang === 'en' || lang === 'ta'
      ? views.PATIENT_CONNECT_PRESETS.filter((p) => p.lang === lang)
      : views.PATIENT_CONNECT_PRESETS;
    if (pathname === '/patientconnect/templates' && !isJsonRequest(req, query)) {
      const chips = presets.map((pr) => `<button type="button" class="btn btn-sm btn-outline-secondary" data-preset-id="${esc(pr.id)}" data-preset-lang="${esc(pr.lang)}" lang="${esc(pr.lang)}" style="font-family:${esc(pr.fontFamily)};" data-template-text="${esc(pr.text)}">${esc(pr.title)}</button>`).join('');
      return sendHtml(res, `<div class="d-flex flex-wrap" style="gap:8px;">${chips}</div>`);
    }
    const filtered = views.filterAudiencePatients(query);
    return sendJson(res, {
      ok: true,
      count: filtered.patients.length,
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
    });
  }
  if (pathname === '/patientconnect/getbulkpatientcount') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const filtered = views.filterAudiencePatients({ ...query, ...body });
    return sendJson(res, filtered.patients.length);
  }
  if (pathname === '/patientconnect/addcredit') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const amt = Math.max(0, Number(query.amount || body.amount || 0));
    const product = String(query.product || body.product || 'Bulk SMS Credit').trim();
    if (amt > 0) {
      state.walletBalance = Number(state.walletBalance || 0) + amt;
      state.walletTransactions.unshift({
        id: Date.now(),
        date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
        product,
        amount: amt,
        type: 'Credit',
        status: 'Completed'
      });
      saveState();
    }
    return sendJson(res, { ok: true, walletBalance: state.walletBalance, transactions: state.walletTransactions });
  }
  if (pathname === '/patientconnect/sendbulkpatientmessage') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const lang = String(params.lang || 'en').trim().toLowerCase() === 'ta' ? 'ta' : 'en';
    const rawTemplate = String(params.Message || params.message || '').trim();
    const preset = params.templateId ? views.PATIENT_CONNECT_PRESETS.find((t) => t.id === params.templateId) : null;
    const msgTemplate = rawTemplate || (preset && preset.text) || (lang === 'ta'
      ? 'வணக்கம் {Patient Name}, டாக்டர் நவீனா ராம்நாத் பல் மருத்துவமனையிலிருந்து நினைவூட்டல்.'
      : 'Clinic update from Dr. Naveena Ramnath Dental Clinic');
    const filtered = views.filterAudiencePatients(params);
    const recipients = filtered.patients;
    const nowLabel = new Date().toLocaleString();
    if (recipients.length > 0) {
      state.communicationsList.unshift({
        id: Date.now(),
        date: nowLabel,
        type: lang === 'ta' ? 'Bulk SMS (Tamil)' : 'Bulk SMS',
        lang,
        recipient: `${recipients.length} Filtered Patient${recipients.length === 1 ? '' : 's'}`,
        recipientIds: recipients.map((p) => p.id),
        message: msgTemplate,
        status: 'Sent (Local)'
      });
      saveState();
    }
    return sendJson(res, {
      ok: true,
      sent: recipients.length,
      audienceCount: recipients.length,
      audienceIds: recipients.map((p) => p.id),
      lang,
      filters: filtered.filters,
      message: msgTemplate
    });
  }
  if (pathname === '/patientconnect/smshistorydetail') {
    return sendHtml(res, views.buildPatientCommunicationFragment(query.patientid || query.patientID || 'all'));
  }

  if (pathname === '/social/showimages') {
    const filter = String(query.name || query.category || '').trim();
    if (query.format === 'json') {
      const q = filter.toLowerCase();
      const list = !q || q === 'all' ? views.SOCIAL_POSTERS : views.SOCIAL_POSTERS.filter((p) => p.category.toLowerCase().includes(q) || p.title.toLowerCase().includes(q));
      return sendJson(res, { ok: true, posters: list });
    }
    return sendHtml(res, views.buildSocialCardsHtml(filter));
  }

  if (pathname === '/home/submitsupport' && req.method === 'POST') {
    const body = await parseBody(req);
    const ticket = {
      id: `SUP-${Date.now()}`,
      date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY()),
      name: String(body.name || state.doctor.name).trim(),
      email: String(body.email || state.doctor.email).trim(),
      subject: String(body.subject || 'Clinic Support Log').trim(),
      message: String(body.message || body.description || '').trim(),
      status: 'Logged Locally'
    };
    state.supportTickets.unshift(ticket);
    saveState();
    return sendJson(res, { ok: true, ticket });
  }

  // Videos Local Catalog CRUD (Owner Decision D3)
  if (pathname === '/home/getvideos') {
    return sendHtml(res, views.buildVideosListHtml(query.name || query.q || ''));
  }
  if (pathname === '/home/videonameautocomplete') {
    return sendJson(res, (state.videos || []).map((v) => v.title));
  }
  if (pathname === '/home/videos/save' && req.method === 'POST') {
    const body = await parseBody(req);
    const title = String(body.title || '').trim();
    if (!title) return sendJson(res, { error: 'Video title is required' }, 400);
    const id = String(body.id || '').trim();
    const existing = id ? state.videos.find((v) => v.id === id) : null;
    const item = existing || { id: `vid-${Date.now()}` };
    item.title = title;
    item.category = String(body.category || 'Dental Care').trim();
    item.summary = String(body.summary || '').trim();
    item.duration = String(body.duration || '3:00').trim();
    item.embedUrl = String(body.embedUrl || '').trim();
    if (!existing) state.videos.unshift(item);
    saveState();
    return sendJson(res, { ok: true, video: item, count: state.videos.length });
  }
  if (pathname === '/home/videos/delete' && req.method === 'POST') {
    const body = await parseBody(req);
    const id = String(body.id || query.id || '').trim();
    state.videos = (state.videos || []).filter((v) => v.id !== id);
    saveState();
    return sendJson(res, { ok: true, count: state.videos.length });
  }

  // Reports Engine (UX-07: MUST run before /report/* module dispatch)
  if (pathname === '/report/patientreportresult' || pathname === '/report/patientreportresult1') {
    const body = req.method === 'POST' ? await parseBody(req) : {};
    const params = { ...query, ...body };
    const draw = parseInt(params.draw || '1', 10) || 1;
    const start = Math.max(0, parseInt(params.start || '0', 10) || 0);
    const length = parseInt(params.length || '50', 10);
    const gender = String(params.Gender || '0').trim();
    const fileLoc = String(params.fileLocation || params.FileLocation || 'N/A').trim().toLowerCase();
    const statusFilter = String(params.patient ?? '1').trim();
    const searchVal = String(params['search[value]'] || params.search || '').trim().toLowerCase();
    const fromStr = String(params.DateOfBirthStart || params.fromDate || '').trim();
    const toStr = String(params.DateOfBirthEnd || params.toDate || '').trim();
    const fromDt = fromStr ? store.parseDDMMYYYY(fromStr) : null;
    const toDt = toStr ? store.parseDDMMYYYY(toStr) : null;

    const filtered = state.patients.filter((p) => {
      if (statusFilter === '1' && p.active === false) return false;
      if (statusFilter === '0' && p.active !== false) return false;
      if (gender === '1' && String(p.gender) !== '1') return false;
      if (gender === '2' && String(p.gender) !== '2') return false;
      if (fileLoc && fileLoc !== 'n/a' && fileLoc !== 'all' && !p.locationName.toLowerCase().includes(fileLoc) && String(p.locationId) !== fileLoc) return false;
      if (fromDt || toDt) {
        const added = store.parseDDMMYYYY(p.addedDate);
        if (fromDt && added < fromDt) return false;
        if (toDt && added > toDt) return false;
      }
      if (searchVal) {
        const hay = `${p.fileNumber} ${p.fullName} ${p.mobile} ${p.email} ${p.locationName}`.toLowerCase();
        if (!hay.includes(searchVal)) return false;
      }
      return true;
    });

    const sliced = length > 0 ? filtered.slice(start, start + length) : filtered;
    const data = sliced.map((p) => ({
      PatientID: p.id,
      FileNumber: p.fileNumber,
      FirstName: `${p.title ? p.title + ' ' : ''}${p.firstName}`.trim(),
      LastName: p.lastName || '',
      Gender: String(p.gender) === '2' ? 'Female' : 'Male',
      DOB: p.dob || '',
      FileLocation: p.locationName,
      Mobile: p.mobile,
      Email: p.email || '',
      CreatedDate: toIsoDate(p.addedDate),
      Active: p.active !== false
    }));

    return sendJson(res, {
      draw,
      recordsTotal: state.patients.length,
      recordsFiltered: filtered.length,
      data
    });
  }

  if (pathname === '/report/export.csv') {
    const mod = String(query.module || 'patients').toLowerCase();
    let lines = [];
    if (mod === 'appointments') {
      lines = [
        ['ID', 'Date', 'Time', 'Patient', 'Mobile', 'Branch', 'Treatment', 'Status'].join(','),
        ...state.appointments.map((a) => [a.id, a.date, a.time, a.title, a.mobile, a.locationName, a.treatment, a.status].map(csvCell).join(','))
      ];
    } else if (mod === 'billing') {
      lines = [['Date', 'Patient', 'Title', 'Amount', 'Paid', 'Balance', 'Mode'].join(',')];
      for (const [pid, bills] of Object.entries(state.patientBills || {})) {
        const p = store.findPatient(pid);
        for (const b of bills || []) {
          lines.push([b.date, p ? p.fullName : pid, b.title, b.amount, b.paid, b.balance, b.mode].map(csvCell).join(','));
        }
      }
    } else if (mod === 'lab') {
      lines = [
        ['ID', 'Date', 'Patient', 'Lab', 'Title', 'Status', 'Notes'].join(','),
        ...state.labOrders.map((o) => [o.id, o.date, o.patientName, o.labName, o.title, o.status, o.message].map(csvCell).join(','))
      ];
    } else {
      lines = [
        ['FileNumber', 'FullName', 'Gender', 'Mobile', 'Email', 'Location', 'AddedDate', 'Active'].join(','),
        ...state.patients.map((p) => [p.fileNumber, p.fullName, p.gender === '2' ? 'Female' : 'Male', p.mobile, p.email, p.locationName, p.addedDate, p.active !== false ? 'Active' : 'Deactive'].map(csvCell).join(','))
      ];
    }
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="${mod}-report.csv"`,
      'Cache-Control': 'no-cache'
    });
    return res.end(lines.join('\r\n'));
  }

  if (REPORT_MODULE_ROUTES[pathname]) {
    return sendHtml(res, views.buildReportModuleHtml(REPORT_MODULE_ROUTES[pathname], readPartial));
  }

  // 7. Real HTTP 404 Handling (UX-11)
  if (pathname.startsWith('/api/')) {
    return sendJson(res, { error: 'Not found', path: parsed.pathname }, 404);
  }
  return sendHtml(res, shell.renderNotFoundHtml(parsed.pathname), 404);
});

function formatDateAndTime(a) {
  return `${store.formatDisplayDate(a.date)} ${a.time}`;
}

process.on('uncaughtException', (err) => console.error('Server Uncaught Exception:', err));
process.on('unhandledRejection', (err) => console.error('Server Unhandled Rejection:', err));

if (require.main === module) {
  server.listen(PORT, () => console.log(`Pulse Digital Clinic Server listening on http://localhost:${PORT}`));
}

module.exports = server;
