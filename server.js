const http = require('http');
const fs = require('fs');
const path = require('path');
const url = require('url');
const querystring = require('querystring');

const store = require('./lib/store');
const views = require('./lib/views');
const { state, saveState } = store;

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
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf', '.eot': 'application/vnd.ms-fontobject', '.otf': 'font/otf'
};

const UI_HEAD = [
  '<link rel="stylesheet" href="/ui/tokens.css">',
  '<link rel="stylesheet" href="/ui/ui.css">',
  '<script src="/ui/htmx.min.js" defer></script>',
  '<script src="/ui/pulse-wasm.js" defer></script>',
  '<script src="/ui/ui-a11y.js" defer></script>',
  '<script src="/ui/ui-flows.js" defer></script>'
].join('');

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
  let out = String(html || '');
  if (out.includes('</head>') && !out.includes('/ui/ui.css')) {
    out = out.replace('</head>', `${UI_HEAD}\n</head>`);
  }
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
  const clean = decodeURIComponent(pathname).replace(/^\/+/, '');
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

const STATIC_PAGES = {
  '/': 'home_index.html', '/home': 'home_index.html', '/home/index': 'home_index.html',
  '/calendar': 'calendar.html', '/calendar/index': 'calendar.html',
  '/videos': 'videos.html', '/home/videos': 'videos.html',
  '/lab': 'lab.html', '/lab/laboratory': 'lab.html',
  '/patientconnect': 'patientconnect.html', '/patientconnect/index': 'patientconnect.html',
  '/reports': 'reports.html', '/report/reports': 'reports.html',
  '/social': 'social.html', '/social/index': 'social.html',
  '/settings': 'settings.html', '/home/settings': 'settings.html',
  '/search': 'search.html', '/home/search': 'search.html',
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

const PARTIAL_ROUTES = {
  '/home/getdoctor': 'getdoctor.html',
  '/home/getpatientqueue': 'patientqueue.html',
  '/home/getalertdetails': 'alertdetails.html',
  '/home/getrecentactivity': 'home_recentactivity.html',
  '/patient/gettimelineview': 'pd_divid.html',
  '/patient/gettimelinesmsview': 'pd_divid.html',
  '/patient/gettableview': 'pd_divid.html',
  '/patient/getpatientinformation': 'pd_PatientDetailsAccordions.html',
  '/patient/getbillinginformation': 'pd_billingDetail.html',
  '/patient/getindoorbillinginformation': 'pd_billingDetail.html',
  '/patient/getpersonalinformation': 'pd_PatientDetailsAccordions.html',
  '/patient/getcontactdetail': 'pd_PatientDetailsAccordions.html',
  '/patient/getotherinformation': 'pd_PatientDetailsAccordions.html',
  '/dental/consultationhistory': 'dc_section6.html',
  '/lab/labs': 'lab_menulab.html',
  '/lab/getlabs': 'lab_divlab.html',
  '/home/getvideos': 'videos_list.html'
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

const server = http.createServer(async (req, res) => {
  const parsed = url.parse(req.url, true);
  const pathname = parsed.pathname.toLowerCase().replace(/\/+$/, '') || '/';
  const query = parsed.query;

  // 1. Static files & assets
  if (pathname.startsWith('/social/image') || pathname.includes('/content/images/social/')) {
    res.writeHead(200, { 'Content-Type': 'image/svg+xml' });
    return res.end(views.generateSocialImageSvg(query.title || path.basename(pathname), query.category));
  }
  const staticFile = resolveStaticFile(parsed.pathname);
  if (staticFile) {
    const ext = path.extname(staticFile).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' });
    return fs.createReadStream(staticFile).pipe(res);
  }
  if (/\.(png|jpg|jpeg|gif|ico|svg|css|js)$/i.test(pathname)) {
    const ext = path.extname(pathname).toLowerCase();
    if (ext === '.svg') { res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); return res.end('<svg xmlns="http://www.w3.org/2000/svg" width="24" height="24"><circle cx="12" cy="12" r="10" fill="#0B6466"/></svg>'); }
    if (ext === '.js' || ext === '.css') { res.writeHead(200, { 'Content-Type': MIME[ext] }); return res.end(''); }
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=', 'base64'));
  }

  // 2. Local Storage Persistence APIs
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

  // 3. Auth & Primary Pages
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
  if (STATIC_PAGES[pathname]) return sendHtml(res, readPage(STATIC_PAGES[pathname]));
  if (SETTINGS_ROUTES[pathname]) return sendHtml(res, views.renderSettingsSubPage(SETTINGS_ROUTES[pathname], readPage));
  if (PARTIAL_ROUTES[pathname]) return sendHtml(res, readPartial(PARTIAL_ROUTES[pathname]));
  if (JSON_LIST_ROUTES[pathname]) return sendJson(res, JSON_LIST_ROUTES[pathname]());

  if (pathname === '/patient/detail' || pathname === '/patient/patientdetail') {
    const pid = query.patientid || query.patientID || query.PatientID || '2223997';
    let html = readPage('patient_detail.html')
      .replace('<div id="divid" style="margin-top:15px;"></div>', `<div id="divid" style="margin-top:15px;">${readPartial('pd_divid.html')}</div>`)
      .replace('<div id="billingDetail"></div>', `<div id="billingDetail">${readPartial('pd_billingDetail.html')}</div>`)
      .replace('<div id="PatientDetailsAccordions"></div>', `<div id="PatientDetailsAccordions">${readPartial('pd_PatientDetailsAccordions.html')}</div>`);
    return sendHtml(res, views.customizePatientPage(html, pid));
  }

  if (pathname === '/dental/consultation') {
    const pid = query.patientid || query.patientID || query.PatientID || '2223997';
    const tabs = [readPartial('dc_section1.html'), views.buildProceduresHtml(), views.buildPrescriptionsHtml(), views.buildBillingHtml(pid), views.buildPreviewAndPrintHtml(pid), readPartial('dc_section6.html')];
    let html = readPage('dental_consultation.html');
    tabs.forEach((content, i) => {
      html = html.replace(new RegExp(`<div id="section${i + 1}"[^>]*>\\s*<\\/div>`), `<div id="section${i + 1}" class="tab-pane${i === 0 ? ' active' : ''}" style="padding:12px!important;">${content}</div>`);
    });
    html = html.replace('</body>', `<script>$(function(){$('#tab1,#tab2,#tab3,#tab4,#tab5,#tab6').click(function(e){e.preventDefault();$('.tsTabs').removeClass('active');$(this).addClass('active');$('.tab-pane').removeClass('active show').hide();$($(this).attr('href')).addClass('active show').show();});});</script></body>`);
    return sendHtml(res, views.customizePatientPage(html, pid));
  }

  if (pathname === '/home/appointmentlist' || pathname === '/appointmentlist') {
    const isAjax = req.headers['x-requested-with'] === 'XMLHttpRequest' || req.headers['hx-request'] === 'true' || query.partial === 'true';
    return sendHtml(res, views.buildAppointmentListPage(isAjax, readPage));
  }

  // 4. Dashboard & Check-in APIs
  if (pathname === '/report/homeweekly2') return sendJson(res, readPartial('homeweekly2.json'));
  if (pathname === '/home/getappointmentdays') return sendHtml(res, views.buildDayScrollHtml(parseInt(query.start || '0', 10) || 0));
  if (pathname === '/home/getappointmenttimings') return sendHtml(res, views.buildAppointmentTimingsHtml(query.date, readPartial));
  if (pathname === '/home/getappointmentdetailspopover') return sendHtml(res, views.buildPopoverHtml(query.date, query.time));
  if (pathname === '/home/todayappointments') return sendHtml(res, views.buildTodayAppointmentsHtml(readPartial));
  if (pathname === '/home/todaycheckins') {
    const rows = state.checkins.map((c) => `<tr><td><a href="/patient/detail?patientid=${c.patientId}">${c.patientName}</a></td><td>${c.time}</td><td><a href="/dental/consultation?patientid=${c.patientId}" class="btn btn-xs btn-primary">Consult</a> <button class="btn btn-xs btn-outline-danger" hx-get="/home/patientcheckout?patientCheckInID=${c.checkInId}" hx-swap="none" hx-on::after-request="location.reload()">Out</button></td></tr>`).join('') || '<tr><td colspan="3" class="text-muted">No active check-ins</td></tr>';
    return sendHtml(res, `<table class="table table-sm mb-0"><tbody>${rows}</tbody></table>`);
  }
  if (pathname === '/home/getnotificationcount') return sendJson(res, 2);
  if (pathname === '/home/getpatientcheckincount') return sendJson(res, state.checkins.length);

  if (pathname === '/home/patientcheckin') {
    const pid = String(query.patientID || query.patientid || '2223997');
    if (state.checkins.some((c) => c.patientId === pid)) return sendHtml(res, 'False');
    const p = state.patients.find((x) => x.id === pid) || state.patients[0];
    state.checkins.push({ checkInId: String(Date.now()), patientId: p.id, patientName: p.fullName, mobile: p.mobile, doctorId: '17472', doctorName: 'Dr. Naveena Ramnath', time: new Date().toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' }), consultationCode: 'dental' });
    saveState();
    return sendHtml(res, 'True');
  }
  if (pathname === '/home/patientcheckout' || pathname === '/home/patientremovecheckin') {
    const cid = query.patientCheckInID || query.patientCheckinID;
    if (cid) { state.checkins = state.checkins.filter((c) => c.checkInId !== String(cid)); saveState(); }
    return sendHtml(res, 'True');
  }

  if (pathname === '/home/quickaddpatient') {
    if (req.method !== 'POST') return sendJson(res, state.patients[0]?.id || '2223997');
    const body = await parseBody(req);
    const fn = String(body.FirstName || body.firstName2 || query.FirstName || '').trim();
    const ln = String(body.LastName || body.lastName2 || query.LastName || '').trim();
    const gender = body.Gender || body.Gender2 || '1';
    const title = body.Title || (gender === '2' ? 'Ms.' : 'Mr.');
    const mobile = store.normalizePhone(body.CellPhone || body.cellPhone2 || query.CellPhone || '');
    if (!fn || mobile.length !== 10) return sendJson(res, { error: 'Enter first name and a 10-digit mobile number' }, 400);
    const locRaw = String(body.Location || body.LocationID || body.Lname2 || query.Location || '1395');
    const locId = locRaw.toLowerCase().includes('ooty') || locRaw === '1396' ? '1396' : '1395';
    const newId = String(2224000 + state.patients.length);
    state.patients.unshift({
      id: newId, title, firstName: fn, lastName: ln, fullName: `${title} ${fn} ${ln}`.replace(/\s+/g, ' ').trim(),
      gender, mobile, email: body.Email || '', fileNumber: String(body.FileNumber || body.fileNumber2 || '').trim() || String(7242 + state.patients.length),
      locationId: locId, locationName: store.resolveLocationName(locId), addedDate: '24/10/2026', avatar: fn[0].toUpperCase(), color: 'rgb(165, 118, 224)'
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

  if (pathname === '/home/patientsearch' || pathname === '/calendar/patientautocomplete') {
    const term = String(query.term || query.prefix || '').trim().toLowerCase();
    const list = state.patients
      .filter((p) => !term || p.fullName.toLowerCase().includes(term) || p.mobile.includes(term) || p.fileNumber.includes(term) || p.id.includes(term))
      .map((p) => `${p.id} - ${p.fullName} - ${p.mobile} - ${p.fileNumber}`);
    return sendJson(res, list);
  }

  // 5. Calendar APIs
  if (pathname === '/calendar/procedureautocomplete') return sendJson(res, { data: state.proceduresMasterList.map((p) => p.name) });
  if (pathname === '/calendar/getmobilenumber') return sendJson(res, (state.patients.find((x) => x.id === String(query.name || '').trim()) || state.patients[0]).mobile);
  if (pathname === '/calendar/getlocation') return sendJson(res, (state.patients.find((x) => x.id === String(query.name || '').trim()) || state.patients[0]).locationId || '1395');

  if (pathname === '/calendar/saveevent') {
    const body = await parseBody(req);
    const eventId = String(body.EventID || '').trim();
    const normDate = store.normalizeDateDDMMYYYY(body.NewEventDate || body.NewAppointmentDate || '24/10/2026');
    const eventTime = body.NewEventTime || body.NewAppointmentTime || '11:00 AM';
    const duration = parseInt(body.NewEventDuration || body.AppointmentDuration || '15', 10) || 15;
    const locId = String(body.Location || body.LocationID || '1395') === '1396' ? '1396' : '1395';
    const locName = store.resolveLocationName(locId);
    const normMobile = store.normalizePhone(body.Mobile || body.MobileNumber || '');

    if (eventId && eventId !== '0') {
      const ex = state.appointments.find((a) => a.id === eventId);
      if (ex) {
        Object.assign(ex, { date: normDate, time: eventTime, duration, locationId: locId, locationName: locName, treatment: body.Treatment || ex.treatment });
        if (normMobile.length === 10) ex.mobile = normMobile;
        saveState();
        return sendHtml(res, 'True');
      }
    }

    let p = body.PatientID ? state.patients.find((x) => x.id === String(body.PatientID).trim()) : null;
    const fn = String(body.FirstName || '').trim();
    if (!p && fn) {
      if (normMobile.length !== 10) return sendHtml(res, 'Invalid mobile number');
      p = state.patients.find((x) => store.normalizePhone(x.mobile) === normMobile && x.firstName.toLowerCase() === fn.toLowerCase());
      if (!p) {
        const title = body.Gender === '2' ? 'Ms.' : 'Mr.';
        p = { id: String(2224000 + state.patients.length), title, firstName: fn, lastName: String(body.LastName || '').trim(), fullName: `${title} ${fn} ${body.LastName || ''}`.replace(/\s+/g, ' ').trim(), gender: body.Gender || '1', mobile: normMobile, email: '', fileNumber: String(body.FileNumber || '').trim() || String(7242 + state.patients.length), locationId: locId, locationName: locName, addedDate: '24/10/2026', avatar: fn[0].toUpperCase(), color: 'rgb(165, 118, 224)' };
        state.patients.unshift(p);
      }
    }
    if (!p) {
      const rawTitle = String(body.Title || '').trim();
      const tok = rawTitle.split(' - ')[0].trim();
      p = state.patients.find((x) => x.id === tok || rawTitle.toLowerCase().includes(x.fullName.toLowerCase()) || rawTitle.toLowerCase().includes(x.firstName.toLowerCase()) || (normMobile.length === 10 && store.normalizePhone(x.mobile) === normMobile));
    }
    if (!p) return sendHtml(res, 'Select an existing patient or use New Patient');
    state.appointments.push({ id: String(900100 + state.appointments.length + 1), patientId: p.id, title: p.fullName, mobile: normMobile.length === 10 ? normMobile : p.mobile, doctorId: body.UserID || '17472', doctorName: 'Dr. Naveena Ramnath', locationId: locId, locationName: locName, date: normDate, time: eventTime, duration, status: 'Confirmed', treatment: body.Treatment || 'Consultation', consultationCode: 'dental' });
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
    return sendJson(res, state.appointments.map((a) => {
      const d = store.parseDDMMYYYY(a.date);
      const m = (a.time || '10:30 AM').match(/(\d+):(\d+)\s*(AM|PM)/i);
      let h = m ? parseInt(m[1], 10) : 10, min = m ? parseInt(m[2], 10) : 30;
      if (m && m[3].toUpperCase() === 'PM' && h < 12) h += 12;
      if (m && m[3].toUpperCase() === 'AM' && h === 12) h = 0;
      const start = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, min);
      const end = new Date(start.getTime() + (a.duration || 15) * 60000);
      return { id: a.id, title: `${a.title} (${a.treatment || 'Consultation'})`, start: start.toISOString(), end: end.toISOString(), allDay: false, color: '#0B6466', patientId: a.patientId, mobile: a.mobile };
    }));
  }

  if (pathname === '/calendar/bookpatientappointment' || pathname === '/calendar/bookappointment') {
    const rawPid = String(query.patientid || query.patientID || '').trim();
    const pid = (rawPid && state.legacyPatientIdMap[rawPid]) || rawPid;
    const eid = query.eventID || query.eventId || '0';
    const ex = eid !== '0' ? state.appointments.find((a) => a.id === String(eid)) : null;
    const p = ex ? (state.patients.find((x) => x.id === ex.patientId) || state.patients[0]) : (pid && pid !== '0' ? state.patients.find((x) => x.id === pid) : null);
    const loc = ex?.locationId || p?.locationId || '1395';
    return sendHtml(res, `<div class="p-3 ui-quick-book-body">
      <input type="hidden" id="bookEventId" value="${ex ? ex.id : eid}"><input type="hidden" id="bookPatientId" value="${p ? p.id : ''}">
      <div id="uiQuickBookError" class="alert alert-danger mb-3" role="alert" style="display:none;"></div>
      <div id="uiQuickBookSafety" class="alert alert-info mb-3" style="${p ? '' : 'display:none;'}">Loading patient safety summary...</div>
      <div class="row"><div class="col-md-6"><label for="eventTitle">Patient Name</label><input class="form-control" id="eventTitle" value="${p ? p.fullName.replace(/\s+/g, ' ').trim() : ''}" ${p ? 'readonly' : ''}></div><div class="col-md-6"><label for="mobile">Mobile</label><input class="form-control" id="mobile" value="${p ? p.mobile : ''}" ${p ? 'readonly' : ''}></div></div>
      <div class="row mt-2"><div class="col-md-6"><label for="Dname">Doctor</label><select class="form-control" id="Dname"><option value="17472" selected>Dr. Naveena Ramnath</option></select></div><div class="col-md-6"><label for="Lname">Location</label><select class="form-control" id="Lname"><option value="1395" ${loc === '1395' ? 'selected' : ''}>Vaiyapuri Nagar, Kurumbpalayam</option><option value="1396" ${loc === '1396' ? 'selected' : ''}>Band lane, ooty</option></select></div></div>
      <div class="row mt-2"><div class="col-md-4"><label for="eventDate">Date</label><input class="form-control" id="eventDate" value="${ex ? ex.date : '24/10/2026'}"></div><div class="col-md-4"><label for="eventTime">Time</label><input class="form-control" id="eventTime" value="${ex ? ex.time : '09:00 AM'}"></div><div class="col-md-4"><label for="eventDuration">Duration</label><input class="form-control" type="number" id="eventDuration" value="${ex ? ex.duration : 15}"></div></div>
      <div class="mt-2"><label for="treatment">Treatment</label><input class="form-control" id="treatment" value="${ex ? (ex.treatment || 'Consultation') : 'Consultation'}"></div>
    </div>`);
  }

  // 6. Patient, Dental, Lab, Communication & Report APIs
  if (pathname === '/patient/patientcommunication') {
    const pid = query.patientid || query.PatientID || '2223997';
    return sendHtml(res, readPage('settings.html').replace(/<!--new design start-->[\s\S]*?<!--new Design End-->/, `<div class="container-fluid pt-3 pb-5"><div class="card p-4">${views.buildPatientCommunicationHtml(pid)}</div></div>`));
  }
  if (pathname === '/patient/sendcommunication') {
    const body = await parseBody(req);
    state.communicationsList.unshift({ id: state.communicationsList.length + 1, date: new Date().toLocaleString(), type: 'SMS', recipient: `${body.name || 'Patient'} (${body.mobile || '7548801024'})`, message: body.message || 'Clinic reminder', status: 'Delivered' });
    saveState();
    return sendJson(res, { success: true });
  }
  if (pathname === '/patient/savepatientnote') {
    const body = await parseBody(req);
    const note = String(body.note || '').trim();
    if (note) { state.notes.unshift({ id: state.notes.length + 1, date: '24/10/2026', note }); saveState(); }
    return sendJson(res, true);
  }
  if (pathname === '/patient/savebill') {
    const body = await parseBody(req);
    const pid = String(body.patientId || '2223997');
    const amt = Math.max(0, Number(body.amount || 0));
    const mode = String(body.mode || 'UPI / GPay');
    const unpaid = /unpaid|due/i.test(mode);
    (state.patientBills[pid] = state.patientBills[pid] || []).unshift({ id: Date.now(), date: '24 Oct 2026', title: String(body.title || 'Dental Procedure'), amount: amt, paid: unpaid ? 0 : amt, balance: unpaid ? amt : 0, mode });
    saveState();
    return sendJson(res, true);
  }
  if (pathname === '/patient/getpendingamount') return sendJson(res, store.getPatientPendingAmount(query.patientID || query.patientid || '2223997'));
  if (pathname === '/patient/payment' || pathname === '/patient/saveestimate') {
    const pid = String(query.patientID || query.patientid || ''), amt = Number(query.amount || 0);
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
    const pid = String(query.patientID || query.patientid || '2223997');
    return sendJson(res, state.patientConditions[pid] || []);
  }

  if (pathname === '/dental/conditions') { if (req.method === 'POST') { await parseBody(req); return sendJson(res, true); } return sendHtml(res, readPartial('dc_section1.html')); }
  if (pathname === '/dental/getdentalconditions') {
    if (!state.dentalConditions.length) return sendHtml(res, '');
    const rows = state.dentalConditions.map((c) => `<tr><td>Tooth #${c.teeth}</td><td><span class="badge badge-info">${c.conditionName}</span></td><td>${store.formatDisplayDate(c.date)}</td></tr>`).join('');
    return sendHtml(res, `<table class="table table-sm table-bordered mt-2"><thead><tr><th>Tooth Number</th><th>Dental Condition</th><th>Date</th></tr></thead><tbody>${rows}</tbody></table>`);
  }
  if (pathname === '/dental/patientdentaldetailconditions') {
    const body = await parseBody(req);
    const map = { '1': 'Caries', '2': 'Fracture', '3': 'Mobility', '4': 'Root Stump', '5': 'Missing Tooth', '6': 'Abrasion', '7': 'Attrition', '8': 'Impacted', '9': 'Supra Erupted', '10': 'Periapical Abscess' };
    const cid = String(body.dentalConditionID || '1'), teeth = String(body.teethNumbers || '').replace(/,+$/, '');
    if (cid === '0') { state.dentalConditions = []; saveState(); }
    else if (teeth) { state.dentalConditions.push({ id: state.dentalConditions.length + 1, teeth, conditionId: cid, conditionName: map[cid] || 'Caries', date: body.CreateDateTime || '24/10/2026' }); saveState(); }
    return sendJson(res, true);
  }
  if (pathname === '/dental/getteethimage') {
    const t = String(query.teethNumber || '18').trim();
    const cls = ['1', '2', '5', '6'].includes(t[0]) ? 'upper' : 'lower';
    const hasCond = state.dentalConditions.some((c) => c.teeth.split(',').map((x) => x.trim()).includes(t));
    return sendHtml(res, `<img src="/Content/images/dental/normal/${t}.svg" class="${cls}" style="${hasCond ? 'filter:drop-shadow(0 0 4px #B42318) sepia(0.6);' : ''}" alt="Tooth ${t}">`);
  }
  if (pathname === '/dental/addprocedure') {
    const body = await parseBody(req);
    const cost = Math.max(0, Number(body.cost || 1000));
    state.dentalProcedures.push({ id: state.dentalProcedures.length + 1, teeth: String(body.teeth || '16').trim() || '16', name: String(body.name || 'Consultation').trim(), cost, discount: 0, total: cost, notes: 'Added 24 Oct 2026' });
    saveState();
    return sendJson(res, { ok: true, count: state.dentalProcedures.length });
  }
  if (pathname === '/dental/addprescription') {
    const body = await parseBody(req);
    const medicine = String(body.medicine || '').trim();
    if (medicine) { state.prescriptions.push({ id: state.prescriptions.length + 1, medicine, dosage: String(body.dosage || '1-0-1'), duration: String(body.duration || '5 Days'), instruction: String(body.instruction || 'After Food') }); saveState(); }
    return sendJson(res, { ok: true, count: state.prescriptions.length });
  }
  if (pathname === '/dental/procedures') return sendHtml(res, views.buildProceduresHtml());
  if (pathname === '/dental/prescriptionremedies') return sendHtml(res, views.buildPrescriptionsHtml());
  if (pathname === '/dental/billing') return sendHtml(res, views.buildBillingHtml(query.patientid || query.patientID));
  if (pathname === '/dental/previewandprint') return sendHtml(res, views.buildPreviewAndPrintHtml(query.patientid || query.patientID));

  if (pathname === '/lab/laborders') {
    let html = readPartial('lab_divlaborder.html');
    const extra = state.labOrders.slice(4).map((o) => `<tr><td style="display:none">${o.labId}</td><td style="display:none">${o.id}</td><td>${store.formatDisplayDate(o.date)}</td><td><strong>${o.patientName}</strong></td><td>${o.labName}</td><td>${o.title}</td><td><span class="badge badge-info">${o.status}</span></td><td style="display:none">${o.message}</td></tr>`).join('');
    return sendHtml(res, extra ? html.replace('<tbody>', `<tbody>${extra}`) : html);
  }
  if (pathname === '/lab/labnameautocomplete') return sendJson(res, ['3422-Dentcare-8965231245']);
  if (pathname === '/lab/addlab' || pathname === '/lab/addlaborder') {
    const body = await parseBody(req);
    if (pathname === '/lab/addlaborder') {
      const pName = String(body.PatientName || 'Ms. Yalini').split(' - ')[1] || String(body.PatientName || 'Ms. Yalini');
      state.labOrders.push({ id: String(100 + state.labOrders.length + 1), labId: String(body.LabID || '3422'), labName: String(body.LabName || 'Dentcare'), date: store.normalizeDateDDMMYYYY(body.OrderDate || '24/10/2026'), patientName: pName.trim(), title: String(body.Title || 'Dental Crown'), status: String(body.OrderStatus || 'New'), message: String(body.Message || '') });
      saveState();
    }
    return sendHtml(res, '<div class="alert alert-success">Lab order saved successfully</div>');
  }

  if (pathname === '/patientconnect/getbulkpatientcount') { await parseBody(req); return sendJson(res, state.patients.length); }
  if (pathname === '/patientconnect/sendbulkpatientmessage') { await parseBody(req); return sendJson(res, true); }
  if (pathname === '/patientconnect/smshistorydetail') return sendHtml(res, views.buildPatientCommunicationHtml('2223997'));
  if (pathname === '/home/videonameautocomplete') return sendJson(res, ['Dental Implants', 'Root Canal Procedure', 'Oral Hygiene & Brushing', 'Orthodontic Braces']);
  if (pathname.startsWith('/report/')) return sendHtml(res, readPartial('report_patient.html'));
  if (pathname.startsWith('/home/') || pathname.startsWith('/inventory/') || pathname.startsWith('/expense/')) return sendHtml(res, readPage('settings.html'));

  return sendJson(res, { ok: true });
});

process.on('uncaughtException', (err) => console.error('Server Uncaught Exception:', err));
process.on('unhandledRejection', (err) => console.error('Server Unhandled Rejection:', err));

if (require.main === module) {
  server.listen(PORT, () => console.log(`Pulse Digital Clinic Server listening on http://localhost:${PORT}`));
}

module.exports = server;
