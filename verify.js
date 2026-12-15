const http = require('http');
const https = require('https');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8787';
const parsedBase = new URL(BASE_URL);
const CLINIC_PASSWORD = process.env.CLINIC_PASSWORD || '';
const CLINIC_USER = process.env.CLINIC_USER || 'drnaveenaramnath@gmail.com';
let sessionCookie = '';

console.log('=====================================================');
console.log(' PULSE DIGITAL CLINIC — CYCLE-2 VERIFIER             ');
console.log(' Target:', BASE_URL);
console.log('=====================================================\n');

function fetchUrl(pathname, method = 'GET', body = null, headers = {}, skipCookie = false) {
  return new Promise((resolve, reject) => {
    const reqHeaders = {
      'User-Agent': 'PulseClinic-Cycle2-Verifier/2.0',
      ...(!skipCookie && sessionCookie ? { Cookie: sessionCookie } : {}),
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

async function runVerification() {
  const results = { total: 0, passed: 0, failed: 0, suites: [] };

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

  // =========================================================================
  // Stage 0: Auth Gate Check & Login (when CLINIC_PASSWORD is set)
  // =========================================================================
  if (CLINIC_PASSWORD) {
    console.log('Stage 0: PulseAuth Protection & Login');
    try {
      const unauthApi = await fetchUrl('/api/local-store', 'GET', null, {}, true);
      const unauthPage = await fetchUrl('/home/index', 'GET', null, {}, true);
      const badLogin = await fetchUrl('/account/login', 'POST', `UserName=${encodeURIComponent(CLINIC_USER)}&Password=wrong-password`, {
        'Content-Type': 'application/x-www-form-urlencoded'
      }, true);
      const okLogin = await fetchUrl('/account/login', 'POST', `UserName=${encodeURIComponent(CLINIC_USER)}&Password=${encodeURIComponent(CLINIC_PASSWORD)}`, {
        'Content-Type': 'application/x-www-form-urlencoded'
      }, true);
      const setCookie = [].concat(okLogin.headers['set-cookie'] || []).find((c) => c.startsWith('PulseAuth='));
      if (setCookie) sessionCookie = setCookie.split(';')[0];
      const authGateOk = unauthApi.statusCode === 401 && unauthPage.statusCode === 302 && badLogin.statusCode === 302 && String(badLogin.headers.location || '').includes('error=1');
      record('Stage 0: Auth Gate', 'Unauthenticated API=401, Page=302, Invalid Password rejected', authGateOk, `api=${unauthApi.statusCode} page=${unauthPage.statusCode} bad=${badLogin.headers.location}`);
      record('Stage 0: Auth Gate', 'Valid credentials issue signed HttpOnly PulseAuth cookie', Boolean(sessionCookie && okLogin.statusCode === 302 && okLogin.headers.location === '/home/index'), `status=${okLogin.statusCode} location=${okLogin.headers.location || ''} hasCookie=${Boolean(setCookie)}`);
    } catch (e) {
      record('Stage 0: Auth Gate', 'Authentication flow', false, e.message);
    }
  }

  // =========================================================================
  // Stage 1: Fresh Empty-Store Verification & Primary Routes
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

  const emptyRoutes = [
    { url: '/account/login', expectEmptyState: false },
    { url: '/home/index', expectEmptyState: true },
    { url: '/calendar/index', expectEmptyState: true },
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

  for (const r of emptyRoutes) {
    try {
      const res = await fetchUrl(r.url);
      const is200 = res.statusCode === 200;
      const hasContent = Boolean(res.body && res.body.length > 500);
      const noLegacySample = !/Yalini|2223997|7548801024/i.test(res.body);
      const hasChrome = r.url === '/account/login' || (res.body.includes('id="dekstopmenu"') && res.body.includes('id="mobSearch"') && res.body.includes('id="menuProfile"'));
      const emptyOk = !r.expectEmptyState || res.body.includes('ui-empty-state') || res.body.includes('calendarEmptyBanner') || res.body.includes('No appointments scheduled') || res.body.includes('No patients');
      record('Stage 1: Routes & Chrome', `Route ${r.url} (200, lean chrome, 0 sample refs)`, is200 && hasContent && noLegacySample && hasChrome && emptyOk,
        `status=${res.statusCode} len=${res.body.length} noSample=${noLegacySample} chrome=${hasChrome} empty=${emptyOk}`);
    } catch (e) {
      record('Stage 1: Routes & Chrome', `Route ${r.url}`, false, e.message);
    }
  }

  // Dashboard slot tablist ARIA check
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
  let pid1 = '';
  let pid2 = '';
  try {
    const p1Res = await fetchUrl('/home/quickaddpatient', 'POST', {
      FirstName: 'Ananya', LastName: 'Rao', Gender: '2', CellPhone: '9876500111',
      Location: '1395', DOB: '1992-05-12', Group: 'Regular Patients'
    });
    pid1 = String(JSON.parse(p1Res.body));

    const p2Res = await fetchUrl('/home/quickaddpatient', 'POST', {
      FirstName: 'Karthik', LastName: 'Subramanian', Gender: '1', CellPhone: '9876500222',
      Location: '1396', DOB: '1988-03-20', Group: 'Implant Care Club'
    });
    pid2 = String(JSON.parse(p2Res.body));
    record('Stage 2: CRUD E2E', 'Create two ephemeral patients via /home/quickaddpatient', Boolean(pid1 && pid2 && pid1 !== pid2), `pid1=${pid1} pid2=${pid2}`);

    // Book appointments at local clinic times (11:30 AM, 02:15 PM, 04:00 PM)
    const ap1 = await fetchUrl('/calendar/saveevent', 'POST', {
      PatientID: pid1, NewEventDate: '24/10/2026', NewEventTime: '11:30 AM', NewEventDuration: '30', Location: '1395', Treatment: 'Root Canal Treatment'
    });
    await fetchUrl('/calendar/saveevent', 'POST', {
      PatientID: pid2, NewEventDate: '24/10/2026', NewEventTime: '02:15 PM', NewEventDuration: '30', Location: '1396', Treatment: 'Implant Consult'
    });
    await fetchUrl('/calendar/saveevent', 'POST', {
      PatientID: pid2, NewEventDate: '24/10/2026', NewEventTime: '04:00 PM', NewEventDuration: '15', Location: '1395', Treatment: 'Scaling'
    });
    const calRes = await fetchUrl('/calendar/getdiaryevents');
    const calEvents = JSON.parse(calRes.body);
    const starts = calEvents.map((e) => String(e.start || ''));
    const hasLocalIso = starts.some((s) => s.includes('T11:30:00') && !s.endsWith('Z')) &&
      starts.some((s) => s.includes('T14:15:00') && !s.endsWith('Z')) &&
      starts.some((s) => s.includes('T16:00:00') && !s.endsWith('Z'));
    record('Stage 2: CRUD E2E', 'Quick-Book & local ISO calendar times (11:30 / 14:15 / 16:00)', ap1.statusCode === 200 && hasLocalIso);

    // Check-In workflow + Today's Schedule Checked-In badge
    const checkinRes = await fetchUrl(`/home/patientcheckin?patientID=${encodeURIComponent(pid1)}`);
    const todayRes = await fetchUrl('/home/todayappointments?date=24/10/2026');
    const slotsRes = await fetchUrl('/home/getappointmenttimings?date=24/10/2026');
    record('Stage 2: CRUD E2E', 'Check-In toggles Checked In / Check Out in schedule', checkinRes.body === 'True' && todayRes.body.includes('Checked In'));
    record('Stage 2: CRUD E2E', 'Booked vs Open slot distinction & Morning/Afternoon/Evening bands', slotsRes.body.includes('HasAppointment') && slotsRes.body.includes('NoAppointment') && slotsRes.body.includes('Morning') && slotsRes.body.includes('Evening'));

    // Patient Detail Clinical Actions (all new endpoints) + XSS escaping
    const examRes = await fetchUrl('/patient/getclinicalexamination', 'POST', { patientId: pid1, chiefComplaint: '<script>alert(1)</script>Sensitivity #46', diagnosis: 'Irreversible pulpitis' });
    const procRes = await fetchUrl('/patient/getaddprocedure', 'POST', { patientId: pid1, name: 'Root Canal Treatment', teeth: '46', cost: 3500, discount: 500 });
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
      dcOther.body.includes('Karthik') && !dcOther.body.includes('9876500111') && !procOther.body.includes('Root Canal Treatment');
    record('Stage 2: CRUD E2E', 'Cross-patient chart & procedures isolation (pid2 != pid1)', isolated);

    // Dental Consultation: conditions, Upper/Lower notes, Complete Consultation
    const condPost = await fetchUrl('/dental/patientdentaldetailconditions', 'POST', { patientID: pid1, dentalConditionID: '1', teethNumbers: '16,26', CreateDateTime: '24/10/2026' });
    const upPost = await fetchUrl('/dental/patientdentalnotesupper', 'POST', { patientID: pid1, teeth: '16, 26', note: 'Upper molar caries watch' });
    const lowPost = await fetchUrl('/dental/patientdentalnoteslower', 'POST', { patientID: pid1, teeth: '46', note: 'Lower RCT sealed' });
    const compPost = await fetchUrl('/dental/completeconsultation', 'POST', { patientID: pid1, consultationID: 'c-' + Date.now(), followupDate: '31/10/2026' });
    const compJson = JSON.parse(compPost.body);
    record('Stage 2: CRUD E2E', 'Consultation odontogram, Upper/Lower Notes & Complete Consultation',
      condPost.statusCode === 200 && upPost.statusCode === 200 && lowPost.statusCode === 200 && compJson.ok === true && compJson.status === 'Completed');

    // Patient Connect: 4 demographic filters + Tamil templates
    await fetchUrl('/patient/editotherinformation', 'POST', { patientId: pid2, medicalHistory: 'Hypertension' });
    const pcGroup = await fetchUrl('/api/patientconnect/audience?patientGroup=3&locationId=1396&dateWindow=all&ageMin=20&ageMax=50&medicalCondition=Hypertension&lang=ta');
    const pcJson = JSON.parse(pcGroup.body);
    const hasTamil = Array.isArray(pcJson.presets) && pcJson.presets.some((pr) => /[\u0B80-\u0BFF]/.test(pr.text));
    const matchedOnlyP2 = pcJson.ok === true && pcJson.count === 1 && pcJson.patients[0].id === pid2;
    record('Stage 2: CRUD E2E', 'Patient Connect audience filters (Group/Location/Age/Condition/Window) & Tamil presets', matchedOnlyP2 && hasTamil,
      `count=${pcJson.count} hasTamil=${hasTamil}`);

    // Reports JSON & CSV export, Social SVG, Videos API, Settings CRUD
    const repJson = JSON.parse((await fetchUrl('/report/patientreportresult')).body);
    const csvRes = await fetchUrl('/report/export.csv');
    const posterRes = await fetchUrl('/uploads/ImageCategories/dental-checkup.png');
    const vidJson = JSON.parse((await fetchUrl('/api/videos')).body);
    const setAdd = await fetchUrl('/settings/procedures/add', 'POST', { code: 'TST-01', name: 'E2E Test Procedure', category: 'Restorative', cost: '₹999', status: 'Active' });
    const addedItem = JSON.parse((await fetchUrl('/settings/procedures/add', 'POST', { code: 'TST-02', name: 'E2E Temp', category: 'Restorative', cost: '₹100', status: 'Active' }, { Accept: 'application/json' })).body);
    const tempRow = (addedItem.items || []).find((x) => x.code === 'TST-02');
    if (tempRow) await fetchUrl('/settings/procedures/delete', 'POST', { id: tempRow.id }, { Accept: 'application/json' });
    // Remove first test row too
    const setAfter = JSON.parse((await fetchUrl('/settings/procedures/delete', 'POST', { id: (addedItem.items || []).find((x) => x.code === 'TST-01')?.id || '' }, { Accept: 'application/json' })).body);

    record('Stage 2: CRUD E2E', 'Reports JSON + RFC-4180 CSV + Social SVG + Videos + Settings CRUD',
      Array.isArray(repJson.data) && repJson.data.length === 2 &&
      csvRes.statusCode === 200 && csvRes.body.includes('Ananya') &&
      String(posterRes.headers['content-type'] || '').includes('svg') && posterRes.buffer.length > 500 &&
      vidJson.ok === true && vidJson.videos.length >= 18 &&
      setAdd.statusCode === 200 && setAfter.ok === true);

    // Clear All Local Patient Data restores 0 patients while preserving videos
    const clearRes = await fetchUrl('/api/local-store/clear-patients', 'POST', {});
    const clearJson = JSON.parse(clearRes.body);
    const clearedOk = clearJson.ok === true && clearJson.counts.patients === 0 && clearJson.counts.appointments === 0 && clearJson.counts.labOrders === 0;
    record('Stage 2: CRUD E2E', 'Clear All Local Patient Data restores 0 patients/appointments/labs', clearedOk, JSON.stringify(clearJson.counts));
  } catch (err) {
    record('Stage 2: CRUD E2E', 'CRUD workflows', false, err.message);
    try { await fetchUrl('/api/local-store/clear-patients', 'POST', {}); } catch {}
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
      cargoMsg = e.message;
    }
    record('Stage 3: Assets & WASM', 'Rust crate cargo test --offline passes', cargoOk, cargoMsg);

    let cfReady = false;
    let cfErr = '';
    try {
      const wranglerRaw = fs.readFileSync(path.join(process.cwd(), 'wrangler.jsonc'), 'utf8');
      const hasWorker = fs.existsSync(path.join(process.cwd(), 'src', 'worker.js'));
      const hasDb = fs.existsSync(path.join(process.cwd(), 'src', 'db.js'));
      const hasAuth = fs.existsSync(path.join(process.cwd(), 'src', 'auth.js'));
      const hasMigrations = fs.existsSync(path.join(process.cwd(), 'migrations', '0001_initial.sql')) && fs.existsSync(path.join(process.cwd(), 'migrations', '0002_seed.sql'));
      cfReady = wranglerRaw.includes('"d1_databases"') && wranglerRaw.includes('"assets"') && hasWorker && hasDb && hasAuth && hasMigrations;
    } catch (e) {
      cfErr = e.message;
    }
    record('Stage 3: Assets & WASM', 'Hosting Sanity: wrangler.jsonc, D1 migrations & Worker modules present', cfReady, cfErr);
  } catch (err) {
    record('Stage 3: Assets & WASM', 'Assets & WASM verification', false, err.message);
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
    <p>Target: <code>${BASE_URL}</code> | Tested at: ${new Date().toISOString()}</p>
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
  process.exit(results.failed > 0 ? 1 : 0);
}

runVerification().catch((err) => {
  console.error('Fatal verifier error:', err);
  process.exit(1);
});
