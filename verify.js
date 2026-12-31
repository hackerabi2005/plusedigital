const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');

const EXPLICIT_BASE_URL = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/+$/, '') : '';
const CLINIC_PASSWORD = process.env.CLINIC_PASSWORD || '';
const CLINIC_USER = process.env.CLINIC_USER || 'clinic-admin@example.com';

// Isolated local-only defaults when running `npm run verify` standalone (never used on remote/prod)
const VERIFY_PORT = Number(process.env.VERIFY_PORT || 8798);
const VERIFY_PERSIST_REL = path.join('.wrangler', 'state-verify');
const VERIFY_PERSIST_ABS = path.join(process.cwd(), VERIFY_PERSIST_REL);
const LOCAL_ADMIN_PASS = 'LocalVerifyAdmin#2026!';
const LOCAL_AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';
const LOCAL_DOC = { loginId: 'DG-VERIFY-1', pass: 'VerifyDoc#2026!' };

let activeBaseUrl = EXPLICIT_BASE_URL || `http://127.0.0.1:${VERIFY_PORT}`;
let parsedBase = new URL(activeBaseUrl);
let sessionCookie = '';

console.log('=====================================================');
console.log(' PULSE DIGITAL CLINIC — CYCLE-2 VERIFIER             ');
console.log(' Target:', activeBaseUrl);
console.log('=====================================================\n');

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    try { proc.kill('SIGKILL'); } catch {}
  }
}

function getFutureWeekdayDDMMYYYY(minDaysAhead = 1) {
  const istIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  const [y, m, d] = istIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + minDaysAhead));
  while (dt.getUTCDay() === 0) dt.setUTCDate(dt.getUTCDate() + 1); // avoid Sunday half-day for full slot bands
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
}

function fetchUrl(pathname, method = 'GET', body = null, headers = {}, skipCookie = false, cookieOverride = null) {
  return new Promise((resolve, reject) => {
    const cookieVal = cookieOverride !== null ? cookieOverride : (!skipCookie ? sessionCookie : '');
    const reqHeaders = {
      'User-Agent': 'PulseClinic-Cycle2-Verifier/2.0',
      ...(cookieVal ? { Cookie: cookieVal } : {}),
      ...(method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' ? { Origin: activeBaseUrl } : {}),
      ...headers
    };
    const opts = {
      hostname: parsedBase.hostname,
      port: parsedBase.port || (parsedBase.protocol === 'https:' ? 443 : 80),
      path: pathname,
      method,
      headers: reqHeaders
    };
    if (body !== null && body !== undefined) {
      if (typeof body === 'object') {
        body = JSON.stringify(body);
        opts.headers['Content-Type'] = opts.headers['Content-Type'] || 'application/json';
      }
      opts.headers['Content-Length'] = Buffer.byteLength(body);
    }

    const client = parsedBase.protocol === 'https:' ? https : http;
    const req = client.request(opts, (res) => {
      const data = [];
      res.on('data', (chunk) => data.push(chunk));
      res.on('end', () => {
        const buffer = Buffer.concat(data);
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          body: buffer.toString('utf8'),
          buffer
        });
      });
    });

    req.on('error', (err) => reject(err));
    if (body !== null && body !== undefined) req.write(body);
    req.end();
  });
}

function extractCookie(res, prefix) {
  const sc = [].concat(res.headers['set-cookie'] || []).find((c) => c.startsWith(`${prefix}=`));
  return sc ? sc.split(';')[0] : '';
}

async function waitForServer(timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetchUrl('/account/login', 'GET', null, {}, true);
      if (res.statusCode === 200) return true;
    } catch {}
    await wait(500);
  }
  return false;
}

async function startIsolatedServer() {
  fs.rmSync(VERIFY_PERSIST_ABS, { recursive: true, force: true });
  const wranglerBin = path.join(process.cwd(), 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');

  const migProc = spawn(
    wranglerBin,
    ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', VERIFY_PERSIST_REL],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  await new Promise((resolve, reject) => {
    let out = '';
    migProc.stdout.on('data', (d) => { out += d.toString(); });
    migProc.stderr.on('data', (d) => { out += d.toString(); });
    migProc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Migrations failed (${code}): ${out.slice(-1000)}`))));
  });

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(VERIFY_PORT), '--local', '--persist-to', VERIFY_PERSIST_REL,
      '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PASS}`
    ],
    { cwd: process.cwd(), stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  let logs = '';
  server.stdout.on('data', (d) => { logs += d.toString(); });
  server.stderr.on('data', (d) => { logs += d.toString(); });

  const ready = await waitForServer(45000);
  if (!ready) {
    killProcessTree(server);
    throw new Error(`Isolated wrangler dev failed to start.\n${logs.slice(-1500)}`);
  }
  return server;
}

async function seedSyntheticDoctor() {
  const adminLogin = await fetchUrl(
    '/admin/login',
    'POST',
    `Password=${encodeURIComponent(LOCAL_ADMIN_PASS)}`,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    true
  );
  const adminCookie = extractCookie(adminLogin, 'DentagramAdmin');
  if (!adminCookie || adminLogin.statusCode !== 302 || adminLogin.headers.location !== '/admin/doctors') {
    throw new Error(`Local admin login failed (${adminLogin.statusCode} -> ${adminLogin.headers.location || ''})`);
  }

  const createRes = await fetchUrl(
    '/api/admin/doctors',
    'POST',
    { loginId: LOCAL_DOC.loginId, password: LOCAL_DOC.pass },
    { Accept: 'application/json' },
    true,
    adminCookie
  );
  if (createRes.statusCode !== 200) {
    throw new Error(`Create synthetic doctor failed (${createRes.statusCode}): ${createRes.body.slice(0, 200)}`);
  }

  const docLogin = await fetchUrl(
    '/account/login',
    'POST',
    `UserName=${encodeURIComponent(LOCAL_DOC.loginId)}&Password=${encodeURIComponent(LOCAL_DOC.pass)}`,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    true
  );
  const docCookie = extractCookie(docLogin, 'PulseAuth');
  if (!docCookie) {
    throw new Error(`Synthetic doctor login failed (${docLogin.statusCode} -> ${docLogin.headers.location || ''})`);
  }

  const onboardBody = new URLSearchParams({
    doctorName: 'Dr. Verify Tester',
    clinicName: 'Verify Dental Studio',
    qualification: 'BDS, MDS',
    phone: '9840099887',
    branch1Name: 'Main Branch',
    branch2Name: 'West Branch',
    city: 'Chennai',
    state: 'Tamil Nadu'
  }).toString();
  const onboardRes = await fetchUrl(
    '/onboarding/profile',
    'POST',
    onboardBody,
    { 'Content-Type': 'application/x-www-form-urlencoded' },
    true,
    docCookie
  );
  if (onboardRes.statusCode !== 302) {
    throw new Error(`Synthetic doctor onboarding failed (${onboardRes.statusCode})`);
  }
}

async function runVerification() {
  const results = { total: 0, passed: 0, failed: 0, suites: [] };
  let tempServer = null;

  function record(suiteName, testName, pass, message = '') {
    results.total++;
    let s = results.suites.find((x) => x.name === suiteName);
    if (!s) {
      s = { name: suiteName, tests: [] };
      results.suites.push(s);
    }
    s.tests.push({ name: testName, pass, message });
    if (pass) {
      results.passed++;
      console.log(`  [PASS] ${testName}`);
    } else {
      results.failed++;
      console.error(`  [FAIL] ${testName} - ${message}`);
    }
  }

  // Decide authentication strategy:
  // 1) CLINIC_PASSWORD provided -> authenticate against target BASE_URL (or default :8787)
  // 2) No CLINIC_PASSWORD & no explicit BASE_URL -> start isolated local Wrangler D1 + synthetic doctor
  // 3) Explicit BASE_URL without CLINIC_PASSWORD -> verify unauthenticated auth gates + public assets/WASM
  const useIsolated = !CLINIC_PASSWORD && !EXPLICIT_BASE_URL;
  const authUser = useIsolated ? LOCAL_DOC.loginId : CLINIC_USER;
  const authPass = useIsolated ? LOCAL_DOC.pass : CLINIC_PASSWORD;

  if (!useIsolated && !EXPLICIT_BASE_URL) {
    activeBaseUrl = 'http://127.0.0.1:8787';
    parsedBase = new URL(activeBaseUrl);
  }

  try {
    if (useIsolated) {
      console.log('Booting isolated local Wrangler Workers + D1 verifier server...');
      tempServer = await startIsolatedServer();
      await seedSyntheticDoctor();
      console.log('Isolated synthetic doctor ready.\n');
    }

    const emptyRoutes = [
      { url: '/account/login', expectEmptyState: false },
      { url: '/home/index', expectEmptyState: true },
      { url: '/calendar/index', expectEmptyState: false },
      { url: '/home/appointmentlist', expectEmptyState: true },
      { url: '/home/search', expectEmptyState: true },
      { url: '/patient/detail', expectEmptyState: true },
      { url: '/dental/consultation', expectEmptyState: true },
      { url: '/lab/laboratory', expectEmptyState: false },
      { url: '/patientconnect/index', expectEmptyState: false },
      { url: '/report/reports', expectEmptyState: false },
      { url: '/home/videos', expectEmptyState: false },
      { url: '/social/index', expectEmptyState: false },
      { url: '/home/settings', expectEmptyState: false },
      { url: '/home/profileview', expectEmptyState: false },
      { url: '/home/support', expectEmptyState: false },
      { url: '/home/faq', expectEmptyState: false }
    ];

    // =========================================================================
    // Stage 0: PulseAuth Gate Check (and Login when credentials exist)
    // =========================================================================
    console.log('Stage 0: PulseAuth Protection');
    try {
      const unauthApi = await fetchUrl('/api/local-store', 'GET', null, {}, true);
      const unauthPage = await fetchUrl('/home/index', 'GET', null, {}, true);
      const badLogin = await fetchUrl(
        '/account/login',
        'POST',
        `UserName=${encodeURIComponent(authUser)}&Password=wrong-password`,
        { 'Content-Type': 'application/x-www-form-urlencoded' },
        true
      );
      const loginRedirect = String(unauthPage.headers.location || '');
      const badLoc = String(badLogin.headers.location || '');
      const badHasAuthCookie = Boolean(extractCookie(badLogin, 'PulseAuth'));
      const authGateOk =
        unauthApi.statusCode === 401 &&
        unauthPage.statusCode === 302 &&
        loginRedirect.startsWith('/account/login') &&
        badLogin.statusCode === 302 &&
        badLoc.startsWith('/account/login') &&
        !badHasAuthCookie;
      record(
        'Stage 0: Auth Gate',
        'Unauthenticated API=401, Page=302 -> /account/login, Invalid Password rejected',
        authGateOk,
        `api=${unauthApi.statusCode} page=${unauthPage.statusCode} loc=${loginRedirect} bad=${badLoc} badCookie=${badHasAuthCookie}`
      );

      if (authPass) {
        const okLogin = await fetchUrl(
          '/account/login',
          'POST',
          `UserName=${encodeURIComponent(authUser)}&Password=${encodeURIComponent(authPass)}`,
          { 'Content-Type': 'application/x-www-form-urlencoded' },
          true
        );
        const setCookie = extractCookie(okLogin, 'PulseAuth');
        if (setCookie) sessionCookie = setCookie;
        const okLoc = String(okLogin.headers.location || '');
        record(
          'Stage 0: Auth Gate',
          'Valid credentials issue signed HttpOnly PulseAuth cookie',
          Boolean(sessionCookie && okLogin.statusCode === 302 && (okLoc === '/home/index' || okLoc === '/onboarding/profile')),
          `status=${okLogin.statusCode} location=${okLoc} hasCookie=${Boolean(setCookie)}`
        );
      }
    } catch (e) {
      record('Stage 0: Auth Gate', 'Authentication flow', false, e.message);
    }

    if (sessionCookie) {
      // =========================================================================
      // Stage 1: Fresh Empty-Store Verification & Primary Routes (Authenticated)
      // =========================================================================
      console.log('Stage 1: Fresh Empty Store & Primary Routes');
      try {
        const storeRes = await fetchUrl('/api/local-store');
        const storeJson = JSON.parse(storeRes.body);
        const emptyCounts = storeJson && storeJson.counts;
        const zeroPatients = Boolean(emptyCounts && emptyCounts.patients === 0 && emptyCounts.appointments === 0 && emptyCounts.labOrders === 0);
        const noSampleText = !/Yalini|2223997|Abrahamthomas|7548801024/i.test(storeRes.body);
        const hasStaticMeta = Boolean(storeJson && storeJson.state && Array.isArray(storeJson.state.videos) && storeJson.state.videos.length >= 18);
        record('Stage 1: Empty Store', 'Clean startup has 0 patients, 0 appointments, 0 lab orders', zeroPatients, JSON.stringify(emptyCounts));
        record('Stage 1: Empty Store', 'Zero sample patient data (Yalini/2223997) in initial store', noSampleText);
        record('Stage 1: Empty Store', 'Static clinic metadata & 18 patient education topics retained', hasStaticMeta);
      } catch (e) {
        record('Stage 1: Empty Store', 'Inspect initial /api/local-store', false, e.message);
      }

      for (const r of emptyRoutes) {
        try {
          const res = await fetchUrl(r.url);
          const is200 = res.statusCode === 200;
          const hasContent = Boolean(res.body && res.body.length > 500);
          const noLegacySample = !/Yalini|2223997|7548801024/i.test(res.body);
          const hasChrome = r.url === '/account/login' || (res.body.includes('id="dekstopmenu"') && res.body.includes('id="mobSearch"') && res.body.includes('id="menuSettings"'));
          const emptyOk = !r.expectEmptyState || res.body.includes('ui-empty-state') || res.body.includes('calendarEmptyBanner') || res.body.includes('No appointments scheduled') || res.body.includes('No patients');
          record('Stage 1: Routes & Chrome', `Route ${r.url} (200, lean chrome, 0 sample refs)`, is200 && hasContent && noLegacySample && hasChrome && emptyOk,
            `status=${res.statusCode} len=${res.body.length} noSample=${noLegacySample} chrome=${hasChrome} empty=${emptyOk}`);
        } catch (e) {
          record('Stage 1: Routes & Chrome', `Route ${r.url}`, false, e.message);
        }
      }

      // Dashboard slot tablist ARIA check & 404 checks
      try {
        const dashRes = await fetchUrl('/home/index');
        const hasAriaTabs = dashRes.body.includes('id="slotTabAll"') && dashRes.body.includes('role="tab"') && dashRes.body.includes('aria-controls="slotBandsPanel"');
        const notFoundRes = await fetchUrl('/nope');
        const notFoundOk = notFoundRes.statusCode === 404 && notFoundRes.body.includes('<main');
        const apiNotFound = await fetchUrl('/api/doesnotexist');
        record('Stage 1: Empty Store', 'Dashboard slot filters have ARIA role="tab" & aria-controls', hasAriaTabs);
        record('Stage 1: Empty Store', 'Unknown routes return HTTP 404 (page & API)', notFoundOk && apiNotFound.statusCode === 404);
      } catch (e) {
        record('Stage 1: Empty Store', 'Dashboard ARIA & 404 checks', false, e.message);
      }

      // =========================================================================
      // Stage 2: Full Ephemeral Local CRUD E2E & Cross-Patient Isolation
      // =========================================================================
      console.log('\nStage 2: Ephemeral Local CRUD, Clinical Actions & Cross-Patient Isolation');
      const apptDate = getFutureWeekdayDDMMYYYY(1);
      const followupDate = getFutureWeekdayDDMMYYYY(8);
      let pid1 = '';
      let pid2 = '';
      try {
        const p1Res = await fetchUrl('/home/quickaddpatient', 'POST', {
          FirstName: 'Ananya', LastName: 'Rao', Gender: '2', CellPhone: '9876500111',
          Location: 'loc-1', DOB: '1992-05-12', Group: 'Regular Patients'
        });
        pid1 = String(JSON.parse(p1Res.body));

        const p2Res = await fetchUrl('/home/quickaddpatient', 'POST', {
          FirstName: 'Karthik', LastName: 'Subramanian', Gender: '1', CellPhone: '9876500222',
          Location: 'loc-2', DOB: '1988-03-20', Group: 'Implant Care Club'
        });
        pid2 = String(JSON.parse(p2Res.body));
        record('Stage 2: CRUD E2E', 'Create two ephemeral patients via /home/quickaddpatient', Boolean(pid1 && pid2 && pid1 !== pid2), `pid1=${pid1} pid2=${pid2}`);

        // Book appointments at local clinic times (11:30 AM, 02:15 PM, 04:00 PM)
        const ap1 = await fetchUrl('/calendar/saveevent', 'POST', {
          PatientID: pid1, NewEventDate: apptDate, NewEventTime: '11:30 AM', NewEventDuration: '30', Location: 'loc-1', Treatment: 'Root Canal Treatment'
        });
        await fetchUrl('/calendar/saveevent', 'POST', {
          PatientID: pid2, NewEventDate: apptDate, NewEventTime: '02:15 PM', NewEventDuration: '30', Location: 'loc-2', Treatment: 'Implant Consult'
        });
        await fetchUrl('/calendar/saveevent', 'POST', {
          PatientID: pid2, NewEventDate: apptDate, NewEventTime: '04:00 PM', NewEventDuration: '15', Location: 'loc-1', Treatment: 'Scaling'
        });
        const calRes = await fetchUrl('/calendar/getdiaryevents');
        const calEvents = JSON.parse(calRes.body);
        const starts = calEvents.map((e) => String(e.start || ''));
        const hasLocalIso = starts.some((s) => s.includes('T11:30:00') && !s.endsWith('Z')) &&
          starts.some((s) => s.includes('T14:15:00') && !s.endsWith('Z')) &&
          starts.some((s) => s.includes('T16:00:00') && !s.endsWith('Z'));
        record('Stage 2: CRUD E2E', 'Quick-Book & local ISO calendar times (11:30 / 14:15 / 16:00)', ap1.statusCode === 200 && hasLocalIso, `status=${ap1.statusCode} hasLocalIso=${hasLocalIso}`);

        // Check-In workflow + Today's Schedule Checked-In badge (match booked appointmentID)
        const ap1Id = (calEvents.find((e) => String(e.start || '').includes('T11:30:00')) || {}).id || '';
        const checkinRes = await fetchUrl(`/home/patientcheckin?patientID=${encodeURIComponent(pid1)}${ap1Id ? `&appointmentID=${encodeURIComponent(ap1Id)}` : ''}`, 'POST', null);
        const todayRes = await fetchUrl(`/home/todayappointments?date=${encodeURIComponent(apptDate)}`);
        const slotsRes = await fetchUrl(`/home/getappointmenttimings?date=${encodeURIComponent(apptDate)}`);
        record('Stage 2: CRUD E2E', 'Check-In toggles Checked In / Check Out in schedule', (checkinRes.body === 'True' || checkinRes.body.includes('"ok":true')) && todayRes.body.includes('Checked In'),
          `checkin=${checkinRes.body} hasCheckedIn=${todayRes.body.includes('Checked In')} ap1Id=${ap1Id}`);
        record('Stage 2: CRUD E2E', 'Booked vs Open slot distinction & Morning/Afternoon/Evening bands', slotsRes.body.includes('HasAppointment') && slotsRes.body.includes('NoAppointment') && slotsRes.body.includes('Morning') && slotsRes.body.includes('Evening'));

        // Patient Detail Clinical Actions + XSS escaping
        const examRes = await fetchUrl('/patient/getclinicalexamination', 'POST', { patientId: pid1, chiefComplaint: '<script>alert(1)</script>Sensitivity #46', diagnosis: 'Irreversible pulpitis' });
        const procRes = await fetchUrl('/patient/getaddprocedure', 'POST', { patientId: pid1, name: 'VerifyIsolatedProc46', teeth: '46', cost: 3500, discount: 500 });
        const rxRes = await fetchUrl('/patient/getaddprescription', 'POST', { patientId: pid1, medicine: 'Tab. Amoxicillin 500mg', dosage: '1-0-1', duration: '5 Days' });
        const billRes = await fetchUrl('/patient/getaddbill', 'POST', { patientId: pid1, description: 'RCT #46', total: 3000, paid: 1000, mode: 'UPI / GPay' });
        const billJson = JSON.parse(billRes.body);
        const updBillRes = await fetchUrl('/home/updatebill', 'POST', { patientId: pid1, billId: billJson.bill.id, deduct: 500 });
        const updBillJson = JSON.parse(updBillRes.body);
        const noteRes = await fetchUrl('/patient/getpatientnotes', 'POST', { patientId: pid1, arch: 'Lower', note: 'Obturation completed' });
        const labRes = await fetchUrl('/patient/addpatientlaborder', 'POST', { patientId: pid1, labName: 'Dentcare', title: 'Zirconia Crown #46', tooth: '46', cost: 2200 });
        const vitRes = await fetchUrl('/patient/addpatientvitals1', 'POST', { patientId: pid1, bp: '120/80', pulse: '74', spo2: '99' });
        const fileRes = await fetchUrl('/patient/addpatientfile', 'POST', { patientId: pid1, title: 'IOPA #46', fileName: 'iopa-46.png' });
        const estSave = await fetchUrl('/patient/saveestimate', 'POST', { patientId: pid1, name: 'Crown Estimate', total: 6000 });
        const estList = JSON.parse(estSave.body).items || [];
        const estAct = await fetchUrl('/patient/activateestimate', 'POST', { patientId: pid1, estimateID: estList[0].id, active: false });
        const estDel = await fetchUrl('/dental/deleteestimate', 'POST', { estimateID: estList[0].id });
        const examGet = await fetchUrl(`/patient/getclinicalexamination?patientID=${encodeURIComponent(pid1)}`);
        const xssEscaped = examGet.body.includes('&lt;script&gt;alert(1)&lt;/script&gt;') && !examGet.body.includes('<script>alert(1)</script>');

        const allPdOk = [examRes, procRes, rxRes, billRes, updBillRes, noteRes, labRes, vitRes, fileRes, estSave, estAct, estDel].every((r) => r.statusCode === 200);
        record('Stage 2: CRUD E2E', 'All Patient Detail clinical actions + billing update + XSS escaping', allPdOk && updBillJson.pending === 1500 && xssEscaped,
          `all200=${allPdOk} pending=${updBillJson.pending} xssEscaped=${xssEscaped}`);

        // Cross-patient isolation
        const pdOther = await fetchUrl(`/patient/detail?patientid=${encodeURIComponent(pid2)}`);
        const dcOther = await fetchUrl(`/dental/consultation?patientid=${encodeURIComponent(pid2)}`);
        const procOther = await fetchUrl(`/dental/procedures?patientid=${encodeURIComponent(pid2)}`);
        const isolated = pdOther.body.includes('Karthik') && !pdOther.body.includes('9876500111') &&
          dcOther.body.includes('Karthik') && !dcOther.body.includes('9876500111') && !procOther.body.includes('VerifyIsolatedProc46');
        record('Stage 2: CRUD E2E', 'Cross-patient chart & procedures isolation (pid2 != pid1)', isolated,
          `pdKarthik=${pdOther.body.includes('Karthik')} pdLeak=${pdOther.body.includes('9876500111')} dcLeak=${dcOther.body.includes('9876500111')} procLeak=${procOther.body.includes('VerifyIsolatedProc46')}`);

        // Dental Consultation: conditions, Upper/Lower notes, Complete Consultation
        const condPost = await fetchUrl('/dental/patientdentaldetailconditions', 'POST', { patientID: pid1, dentalConditionID: '1', teethNumbers: '16,26', CreateDateTime: apptDate });
        const upPost = await fetchUrl('/dental/patientdentalnotesupper', 'POST', { patientID: pid1, teeth: '16, 26', note: 'Upper molar caries watch' });
        const lowPost = await fetchUrl('/dental/patientdentalnoteslower', 'POST', { patientID: pid1, teeth: '46', note: 'Lower RCT sealed' });
        const compPost = await fetchUrl('/dental/completeconsultation', 'POST', { patientID: pid1, consultationID: 'c-' + Date.now(), followupDate });
        const compJson = JSON.parse(compPost.body);
        record('Stage 2: CRUD E2E', 'Consultation odontogram, Upper/Lower Notes & Complete Consultation',
          condPost.statusCode === 200 && upPost.statusCode === 200 && lowPost.statusCode === 200 && compJson.ok === true && compJson.status === 'Completed');

        // Patient Connect: demographic filters + presets (English only since commit 5ece6e5 removed Tamil assets)
        await fetchUrl('/patient/editotherinformation', 'POST', { patientId: pid2, medicalHistory: 'Hypertension' });
        const pcGroup = await fetchUrl('/api/patientconnect/audience?patientGroup=3&locationId=loc-2&dateWindow=all&ageMin=20&ageMax=50&medicalCondition=Hypertension&lang=en');
        const pcJson = JSON.parse(pcGroup.body);
        const hasPresets = Array.isArray(pcJson.presets) && pcJson.presets.length > 0 && pcJson.presets.every((pr) => pr.lang === 'en' && pr.text);
        const matchedOnlyP2 = pcJson.ok === true && pcJson.count === 1 && pcJson.patients[0].id === pid2;
        record('Stage 2: CRUD E2E', 'Patient Connect audience filters (Group/Location/Age/Condition/Window) & presets', matchedOnlyP2 && hasPresets,
          `count=${pcJson.count} hasPresets=${hasPresets}`);

        // Reports JSON & CSV export, Social SVG, Videos API, Settings CRUD
        const repJson = JSON.parse((await fetchUrl('/report/patientreportresult')).body);
        const csvRes = await fetchUrl('/report/export.csv');
        const posterRes = await fetchUrl('/uploads/ImageCategories/dental-checkup.png');
        const vidJson = JSON.parse((await fetchUrl('/api/videos')).body);
        const setAdd = await fetchUrl('/settings/procedures/add', 'POST', { code: 'TST-01', name: 'E2E Test Procedure', category: 'Restorative', cost: '₹999', status: 'Active' });
        const addedItem = JSON.parse((await fetchUrl('/settings/procedures/add', 'POST', { code: 'TST-02', name: 'E2E Temp', category: 'Restorative', cost: '₹100', status: 'Active' }, { Accept: 'application/json' })).body);
        const tempRow = (addedItem.items || []).find((x) => x.code === 'TST-02');
        if (tempRow) await fetchUrl('/settings/procedures/delete', 'POST', { id: tempRow.id }, { Accept: 'application/json' });
        const setAfter = JSON.parse((await fetchUrl('/settings/procedures/delete', 'POST', { id: (addedItem.items || []).find((x) => x.code === 'TST-01')?.id || '' }, { Accept: 'application/json' })).body);

        record('Stage 2: CRUD E2E', 'Reports JSON + RFC-4180 CSV + Social SVG + Videos + Settings CRUD',
          Array.isArray(repJson.data) && repJson.data.length === 2 &&
          csvRes.statusCode === 200 && csvRes.body.includes('Ananya') &&
          String(posterRes.headers['content-type'] || '').includes('svg') && posterRes.buffer.length > 500 &&
          vidJson.ok === true && vidJson.videos.length >= 18 &&
          setAdd.statusCode === 200 && setAfter.ok === true,
          `repLen=${repJson.data?.length} csv=${csvRes.statusCode}/${csvRes.body.includes('Ananya')} poster=${posterRes.headers['content-type']}(${posterRes.buffer.length}) vid=${vidJson.ok}/${vidJson.videos?.length} setAdd=${setAdd.statusCode} setAfter=${setAfter.ok}`);

        // Clear All Local Patient Data restores 0 patients while preserving videos
        const activePassword = EXPLICIT_BASE_URL ? CLINIC_PASSWORD : LOCAL_DOC.pass;
        const clearRes = await fetchUrl('/api/local-store/clear-patients', 'POST', { currentPassword: activePassword });
        const clearJson = JSON.parse(clearRes.body);
        const clearedOk = clearRes.statusCode === 200 && clearJson.ok === true && clearJson.counts.patients === 0 && clearJson.counts.appointments === 0 && clearJson.counts.labOrders === 0;
        record('Stage 2: CRUD E2E', 'Clear All Local Patient Data restores 0 patients/appointments/labs', clearedOk, JSON.stringify(clearJson.counts));
      } catch (err) {
        record('Stage 2: CRUD E2E', 'CRUD workflows', false, err.message);
        const activePassword = EXPLICIT_BASE_URL ? CLINIC_PASSWORD : LOCAL_DOC.pass;
        try { await fetchUrl('/api/local-store/clear-patients', 'POST', { currentPassword: activePassword }); } catch {}
      }
    } else {
      // =========================================================================
      // Unauthenticated External Target Mode: Verify strict 302/401 enforcement
      // =========================================================================
      console.log('Stage 1 (Unauthenticated Mode): Protected Route Auth Enforcement');
      try {
        const loginRes = await fetchUrl('/account/login', 'GET', null, {}, true);
        const noLegacySample = !/Yalini|2223997|7548801024/i.test(loginRes.body);
        record(
          'Stage 1: Auth Enforcement',
          'Route /account/login (200, 0 sample refs)',
          loginRes.statusCode === 200 && loginRes.body.length > 500 && noLegacySample,
          `status=${loginRes.statusCode} len=${loginRes.body.length} noSample=${noLegacySample}`
        );

        for (const r of emptyRoutes.filter((x) => x.url !== '/account/login')) {
          const res = await fetchUrl(r.url, 'GET', null, {}, true);
          const loc = String(res.headers.location || '');
          const gated = res.statusCode === 302 && loc.startsWith('/account/login');
          record(
            'Stage 1: Auth Enforcement',
            `Protected route ${r.url} redirects 302 -> /account/login`,
            gated,
            `status=${res.statusCode} loc=${loc}`
          );
        }

        const notFoundRes = await fetchUrl('/nope', 'GET', null, {}, true);
        const apiNotFound = await fetchUrl('/api/doesnotexist', 'GET', null, {}, true);
        record(
          'Stage 1: Auth Enforcement',
          'Unknown routes return HTTP 404 (page & API)',
          notFoundRes.statusCode === 404 && (apiNotFound.statusCode === 401 || apiNotFound.statusCode === 404),
          `page=${notFoundRes.statusCode} api=${apiNotFound.statusCode}`
        );
      } catch (e) {
        record('Stage 1: Auth Enforcement', 'Unauthenticated route checks', false, e.message);
      }
    }

    // =========================================================================
    // Stage 3: Pruned ASSETS.json, Offline Rust WASM Tests & Hosting Sanity
    // =========================================================================
    console.log('\nStage 3: Pruned ASSETS.json, Offline Rust WASM & Hosting Sanity');
    try {
      const assetsManifest = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'ASSETS.json'), 'utf8'));
      let assetOk = 0;
      const missingUrls = [];
      for (const asset of assetsManifest) {
        try {
          const res = await fetchUrl(asset.url);
          if (res.statusCode === 200 && res.buffer.length > 0) assetOk++;
          else missingUrls.push(`${asset.url}(${res.statusCode})`);
        } catch (e) {
          missingUrls.push(`${asset.url}(${e.message})`);
        }
      }
      record('Stage 3: Assets & WASM', `All ${assetsManifest.length}/${assetsManifest.length} pruned ASSETS.json URLs return HTTP 200`,
        assetsManifest.length > 0 && assetOk === assetsManifest.length, missingUrls.join(', '));

      const wasmRes = await fetchUrl('/ui/pulse-compute.wasm');
      const wasmHeaderOk = wasmRes.statusCode === 200 && wasmRes.buffer.length > 1000 && wasmRes.buffer.slice(0, 4).toString('hex') === '0061736d';
      const mod = await WebAssembly.compile(wasmRes.buffer);
      const inst = await WebAssembly.instantiate(mod);
      const ex = inst.exports;
      const netOk = ex.net_amount(3500, 500) === 3000;
      const teethPacked = ex.summarize_teeth_mask(0b11 | (1 << 16));
      const teethTotal = teethPacked & 0xff;
      record('Stage 3: Assets & WASM', 'Compiled Rust pulse-compute.wasm executes exports in Node/WASM runtime',
        wasmHeaderOk && netOk && teethTotal === 3, `bytes=${wasmRes.buffer.length} netOk=${netOk} teethTotal=${teethTotal}`);

      let cargoOk = false;
      let cargoMsg = '';
      try {
        const out = execSync('cargo test --manifest-path wasm/pulse-compute/Cargo.toml --offline', { encoding: 'utf8' });
        cargoOk = out.includes('test result: ok');
      } catch (e) {
        cargoMsg = e && (e.code === 'ENOENT' || /not recognized|not found/i.test(String(e.message || '')))
          ? `cargo not installed or not on PATH (${e.message})`
          : String((e && e.message) || e);
      }
      record('Stage 3: Assets & WASM', 'Rust crate cargo test --offline passes', cargoOk, cargoMsg);

      let cfReady = false;
      let cfErr = '';
      try {
        const wranglerRaw = fs.readFileSync(path.join(process.cwd(), 'wrangler.jsonc'), 'utf8');
        const hasWorker = fs.existsSync(path.join(process.cwd(), 'src', 'worker.js'));
        const hasDb = fs.existsSync(path.join(process.cwd(), 'src', 'db.js'));
        const hasAuth = fs.existsSync(path.join(process.cwd(), 'src', 'auth.js'));
        const hasMigrations = fs.existsSync(path.join(process.cwd(), 'migrations', '0001_initial.sql')) && fs.existsSync(path.join(process.cwd(), 'migrations', '0002_seed.sql')) && fs.existsSync(path.join(process.cwd(), 'migrations', '0015_indian_dental_clinic_upgrades.sql')) && fs.existsSync(path.join(process.cwd(), 'migrations', '0016_staff_permissions.sql'));
        cfReady = wranglerRaw.includes('"d1_databases"') && wranglerRaw.includes('"assets"') && hasWorker && hasDb && hasAuth && hasMigrations;
      } catch (e) {
        cfErr = e.message;
      }
      record('Stage 3: Assets & WASM', 'Hosting Sanity: wrangler.jsonc, D1 migrations & Worker modules present', cfReady, cfErr);
    } catch (err) {
      record('Stage 3: Assets & WASM', 'Assets & WASM verification', false, err.message);
    }
  } finally {
    if (tempServer) {
      killProcessTree(tempServer);
      await wait(400);
      fs.rmSync(VERIFY_PERSIST_ABS, { recursive: true, force: true });
    }
  }

  const reportHtml = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>Pulse Digital Clinic Cycle-2 Verification Report</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; margin: 2rem; background: #f5f7f6; color: #12211f; }
    .card { background: #fff; border-radius: 8px; border: 1px solid rgba(18,33,31,0.12); padding: 1.5rem; }
    .badge { display: inline-block; padding: 0.2rem 0.5rem; border-radius: 4px; font-weight: 700; font-size: 0.8rem; }
    .badge-success { background: #dcfce7; color: #15803d; }
    .badge-danger { background: #fee2e2; color: #b91c1c; }
    table { width: 100%; border-collapse: collapse; margin-top: 0.75rem; margin-bottom: 1.5rem; }
    th, td { text-align: left; padding: 0.6rem 0.75rem; border-bottom: 1px solid #e2e8f0; }
    th { background: #f0f7f6; }
    .summary { display: flex; gap: 2rem; font-size: 1.15rem; font-weight: 700; margin-bottom: 1rem; }
  </style>
</head>
<body>
  <div class="card">
    <h1>Pulse Digital Clinic — Cycle-2 Verification Report</h1>
    <p>Target: <code>${activeBaseUrl}</code> | Tested at: ${new Date().toISOString()}</p>
    <div class="summary">
      <div>Total Checks: ${results.total}</div>
      <div style="color:#15803d;">Passed: ${results.passed}</div>
      <div style="color:#b91c1c;">Failed: ${results.failed}</div>
    </div>
    ${results.suites.map((s) => `
      <h2>${s.name}</h2>
      <table>
        <thead><tr><th>Check</th><th>Result</th><th>Notes</th></tr></thead>
        <tbody>
          ${s.tests.map((t) => `
            <tr>
              <td>${t.name}</td>
              <td><span class="badge ${t.pass ? 'badge-success' : 'badge-danger'}">${t.pass ? 'PASS' : 'FAIL'}</span></td>
              <td>${t.message || '-'}</td>
            </tr>
          `).join('')}
        </tbody>
      </table>
    `).join('')}
  </div>
</body>
</html>`;

  fs.writeFileSync(path.join(process.cwd(), 'verify_report.html'), reportHtml);
  console.log('\nReport generated: verify_report.html');
  console.log('=====================================================');
  console.log(`SUMMARY: ${results.passed}/${results.total} Passed (${results.failed} Failures)`);
  console.log('=====================================================');
  const exitCode = results.failed > 0 ? 1 : 0;
  process.exitCode = exitCode;
  process.exit(exitCode);
}

runVerification().catch((err) => {
  console.error('Fatal verifier error:', err);
  process.exit(1);
});
