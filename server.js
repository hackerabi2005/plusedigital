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

function sendHtml(res, html, status = 200) {
  const out = shell.normalizeHtml(html);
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
      for (const sub of ['Content/images', 'Content/css', 'Content', 'Scripts', 'Images', 'fonts', 'css', 'js']) {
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
  } else if (key === 'group') {
    const grp = state.groupsList.find((g) => String(g.id) === val);
    patient.group = grp ? grp.name : val;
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
    return res.end(views.generateSocialImageSvg(query.title || derivedTitle || derivedCat, query.category || derivedCat || 'Dental Care'));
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
    if (ext === '.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#0B6466"/></svg>'); }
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
  if (STATIC_PAGES[pathname]) return sendHtml(res, readPage(STATIC_PAGES[pathname]));
  if (SETTINGS_ROUTES[pathname]) return sendHtml(res, views.renderSettingsSubPage(SETTINGS_ROUTES[pathname], readPage));
  if (PROFILE_SUB_ROUTES[pathname]) return sendHtml(res, views.renderProfileSubPage(PROFILE_SUB_ROUTES[pathname], readPage));
  if (PARTIAL_ROUTES[pathname]) return sendHtml(res, readPartial(PARTIAL_ROUTES[pathname]));
  if (JSON_LIST_ROUTES[pathname]) return sendJson(res, JSON_LIST_ROUTES[pathname]());

  // Settings CRUD endpoints: POST /settings/:key/add and POST /settings/:key/delete
  const settingsMatch = pathname.match(/^\/settings\/([a-z]+)\/(add|delete)$/);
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
    } else if (action === 'delete') {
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
    const rows = state.expensesList.map((e) => `<tr><td style="font-variant-numeric:tabular-nums;">${esc(store.formatDisplayDate(e.date))}</td><td>${esc(e.category)}</td><td>${esc(e.vendor)}</td><td style="font-variant-numeric:tabular-nums;"><strong>${esc(store.formatINR(e.amount))}</strong></td><td>${esc(e.mode)}</td><td>${esc(e.notes || '')}</td></tr>`).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>`);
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
      return `<tr><td style="font-variant-numeric:tabular-nums;">${esc(it.sku)}</td><td><strong>${esc(it.name)}</strong></td><td>${esc(it.category)}</td><td style="font-variant-numeric:tabular-nums;">${esc(it.stock)} ${esc(it.unit || 'Units')}</td><td><span class="ui-status ${low ? 'ui-status-waiting' : 'ui-status-confirmed'}">${low ? 'Low Stock' : 'In Stock'}</span></td></tr>`;
    }).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Available</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }

  // Patient Detail & Scoped Partials (UX-01)
  if (pathname === '/patient/detail' || pathname === '/patient/patientdetail') {
    const pid = store.resolvePatientId(query.patientid || query.patientID || query.PatientID);
    let html = readPage('patient_detail.html')
      .replace('<div id="divid" style="margin-top:15px;"></div>', `<div id="divid" style="margin-top:15px;">${views.buildPatientTimelineHtml(pid, 'all')}</div>`)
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
      html = html.replace(new RegExp(`<div id="section${i + 1}"[^>]*>\\s*<\\/div>`), `<div id="section${i + 1}" class="tab-pane${i === 0 ? ' active' : ''}" style="padding:12px!important;">${content}</div>`);
    });
    html = html.replace('</body>', `<script>$(function(){$('#tab1,#tab2,#tab3,#tab4,#tab5,#tab6').click(function(e){e.preventDefault();$('.tsTabs').removeClass('active').attr('aria-selected','false');$(this).addClass('active').attr('aria-selected','true');$('.tab-pane').removeClass('active show').hide();$($(this).attr('href')).addClass('active show').show();});});</script></body>`);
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
  if (pathname === '/home/getnotificationcount') return sendJson(res, state.appointments.length);
  if (pathname === '/home/getpatientcheckincount') return sendJson(res, state.checkins.length);

  if (pathname === '/home/getappointmentnotification') {
    const items = state.appointments.slice(0, 6).map((a) => `<div class="p-2 border-bottom" style="font-size:13px;"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}" style="font-weight:600;">${esc(a.title)}</a> — <span style="font-variant-numeric:tabular-nums;">${esc(formatDateAndTime(a))}</span> (${esc(a.status)})</div>`).join('')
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
    const pid = store.resolvePatientId(query.patientID || query.patientid);
    const p = store.findPatient(pid);
    if (!p || state.checkins.some((c) => c.patientId === p.id)) return sendHtml(res, 'False');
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
    return sendHtml(res, 'True');
  }
  if (pathname === '/home/patientcheckout' || pathname === '/home/patientremovecheckin') {
    const cid = query.patientCheckInID || query.patientCheckinID;
    if (cid) { state.checkins = state.checkins.filter((c) => c.checkInId !== String(cid)); saveState(); }
    return sendHtml(res, 'True');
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
      group: String(body.group || body.Group || 'Regular Patients').trim() || 'Regular Patients', note: '', referredBy: ''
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
          color: '#0B6466',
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
        color: '#B42318',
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
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID);
    const note = String(body.note || '').trim();
    if (note) {
      state.notes.unshift({ id: Date.now(), patientId: pid, date: store.getClinicTodayDDMMYYYY(), note });
      saveState();
    }
    return sendJson(res, true);
  }
  if (pathname === '/patient/savebill') {
    const body = await parseBody(req);
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID);
    const amt = Math.max(0, Number(body.amount || 0));
    const mode = String(body.mode || 'UPI / GPay').trim();
    const unpaid = /unpaid|due/i.test(mode);
    (state.patientBills[pid] = state.patientBills[pid] || []).unshift({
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
  if (pathname === '/patient/payment' || pathname === '/patient/saveestimate') {
    const pid = store.resolvePatientId(query.patientID || query.patientid, '');
    const amt = Number(query.amount || 0);
    if (pathname === '/patient/payment' && pid && amt > 0) {
      let rem = amt;
      for (const b of state.patientBills[pid] || []) {
        if (b.balance > 0 && rem > 0) { const take = Math.min(b.balance, rem); b.balance -= take; b.paid += take; rem -= take; }
      }
      saveState();
    }
    return sendJson(res, true);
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
    const hasCond = state.dentalConditions.some((c) => c.patientId === pid && String(c.teeth || '').split(',').map((x) => x.trim()).includes(t));
    return sendHtml(res, `<img src="/Content/images/dental/normal/${esc(t)}.svg" class="${cls}" style="${hasCond ? 'filter:drop-shadow(0 0 4px #B42318) sepia(0.6);' : ''}" alt="Tooth ${esc(t)}">`);
  }
  if (pathname === '/dental/addprocedure') {
    const body = await parseBody(req);
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID);
    const cost = Math.max(0, Number(body.cost || 1000));
    const discount = Math.max(0, Number(body.discount || 0));
    const total = Math.max(0, cost - discount);
    state.dentalProcedures.push({
      id: Date.now(),
      patientId: pid,
      teeth: String(body.teeth || '16').trim() || '16',
      name: String(body.name || 'Consultation').trim(),
      cost,
      discount,
      total,
      notes: String(body.notes || `Added ${store.formatDisplayDate(store.getClinicTodayDDMMYYYY())}`).trim()
    });
    saveState();
    return sendJson(res, { ok: true, patientId: pid, count: state.dentalProcedures.filter((x) => x.patientId === pid).length });
  }
  if (pathname === '/dental/addprescription') {
    const body = await parseBody(req);
    const pid = store.resolvePatientId(body.patientId || body.patientID || query.patientid || query.patientID);
    const medicine = String(body.medicine || '').trim();
    if (medicine) {
      state.prescriptions.push({
        id: Date.now(),
        patientId: pid,
        medicine,
        dosage: String(body.dosage || '1-0-1').trim(),
        duration: String(body.duration || '5 Days').trim(),
        instruction: String(body.instruction || 'After Food').trim()
      });
      saveState();
    }
    return sendJson(res, { ok: true, patientId: pid, count: state.prescriptions.filter((x) => x.patientId === pid).length });
  }
  if (pathname === '/dental/procedures') return sendHtml(res, views.buildProceduresHtml(query.patientid || query.patientID));
  if (pathname === '/dental/prescriptionremedies') return sendHtml(res, views.buildPrescriptionsHtml(query.patientid || query.patientID));
  if (pathname === '/dental/billing') return sendHtml(res, views.buildBillingHtml(query.patientid || query.patientID));
  if (pathname === '/dental/previewandprint') return sendHtml(res, views.buildPreviewAndPrintHtml(query.patientid || query.patientID));

  // Lab Endpoints (UX-11 & XSS Fix)
  if (pathname === '/lab/getlabs') {
    const rows = state.suppliersList.map((l) => `<tr><td><strong>${esc(l.name)}</strong></td><td>${esc(l.contactPerson || '—')}</td><td style="font-variant-numeric:tabular-nums;">${esc(l.phone || '—')}</td><td>${esc(l.email || '—')}</td><td>${esc(l.category || 'Dental Lab')}</td></tr>`).join('');
    return sendHtml(res, `<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0"><thead><tr><th>Lab Name</th><th>Contact</th><th>Phone</th><th>Email</th><th>Category</th></tr></thead><tbody>${rows}</tbody></table></div>`);
  }
  if (pathname === '/lab/checkduplicatelab') {
    const name = String(query.LabName || query.labName || '').trim().toLowerCase();
    const dup = name && state.suppliersList.find((l) => l.name.toLowerCase() === name);
    return sendJson(res, dup ? dup.name : '');
  }
  if (pathname === '/lab/laborders') {
    let html = readPartial('lab_divlaborder.html');
    const extra = state.labOrders.slice(4).map((o) => `<tr><td style="display:none">${esc(o.labId)}</td><td style="display:none">${esc(o.id)}</td><td style="font-variant-numeric:tabular-nums;">${esc(store.formatDisplayDate(o.date))}</td><td><strong>${esc(o.patientName)}</strong></td><td>${esc(o.labName)}</td><td>${esc(o.title)}</td><td>${views.apptStatusChip(o.status)}</td><td style="display:none">${esc(o.message)}</td></tr>`).join('');
    return sendHtml(res, extra ? html.replace('<tbody>', `<tbody>${extra}`) : html);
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
  if (pathname === '/patientconnect/getbulkpatientcount') {
    const body = await parseBody(req);
    const gender = String(body.Gender || '').trim();
    const loc = String(body.ClinicLocation || '').trim().toLowerCase();
    const count = state.patients.filter((p) => {
      if (p.active === false) return false;
      if (gender === '1' && p.gender !== '1') return false;
      if (gender === '2' && p.gender !== '2') return false;
      if (loc && loc !== 'all' && loc !== 'n/a' && !p.locationName.toLowerCase().includes(loc) && p.locationId !== loc) return false;
      return true;
    }).length;
    return sendJson(res, count);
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
    const body = await parseBody(req);
    const msg = String(body.Message || body.message || 'Clinic update').trim();
    const cnt = Number(body.PatientCount || state.patients.length) || state.patients.length;
    state.communicationsList.unshift({
      id: Date.now(),
      date: new Date().toLocaleString(),
      type: 'Bulk SMS',
      recipient: `${cnt} Clinic Patients`,
      message: msg,
      status: 'Delivered'
    });
    saveState();
    return sendJson(res, { ok: true, sent: cnt });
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
