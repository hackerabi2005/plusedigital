const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { chromium } = require('playwright');
const store = require('./lib/store');

const PORT = 3099;
const BASE = `http://127.0.0.1:${PORT}`;
const WRANGLER_BIN = path.join(__dirname, 'node_modules', 'wrangler', 'bin', 'wrangler.js');
const TEST_PERSIST_DIR = path.join(os.tmpdir(), `pulse_d1_test_${Date.now()}`);
const TEST_AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';
const TEST_ADMIN_PASSWORD = 'TestAdminPass#2026!';
const TEST_DOC_LOGIN = 'DG-PERSIST';
const TEST_PASSWORD = 'PersistDoctorPass#2026';

let sessionCookie = '';

const request = (pathname, method = 'GET', body = null, headers = {}, skipCookie = false) => new Promise((resolve, reject) => {
  const isForm = typeof body === 'string';
  const payload = body === null || body === undefined ? null : (isForm ? body : JSON.stringify(body));
  const upperMethod = String(method || 'GET').toUpperCase();
  const originHeader = upperMethod !== 'GET' && upperMethod !== 'HEAD' && upperMethod !== 'OPTIONS'
    ? { Origin: BASE }
    : {};
  const req = http.request({
    hostname: '127.0.0.1',
    port: PORT,
    path: pathname,
    method: upperMethod,
    headers: {
      ...originHeader,
      ...(!skipCookie && sessionCookie ? { Cookie: sessionCookie } : {}),
      ...(payload !== null ? {
        'Content-Type': isForm ? 'application/x-www-form-urlencoded' : 'application/json',
        'Content-Length': Buffer.byteLength(payload)
      } : {}),
      ...headers
    }
  }, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8');
      let json = null;
      try { json = JSON.parse(text); } catch {}
      resolve({ status: res.statusCode, headers: res.headers, text, json });
    });
  });
  req.on('error', reject);
  if (payload !== null) req.write(payload);
  req.end();
});

function applyTestMigrations() {
  execFileSync(
    process.execPath,
    [WRANGLER_BIN, 'd1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', TEST_PERSIST_DIR],
    { cwd: __dirname, stdio: 'inherit' }
  );
}

const startServer = () => spawn(
  process.execPath,
  [
    WRANGLER_BIN, 'dev',
    '--port', String(PORT),
    '--ip', '127.0.0.1',
    '--local',
    '--show-interactive-dev-session', 'false',
    '--persist-to', TEST_PERSIST_DIR,
    '--var', `AUTH_SECRET:${TEST_AUTH_SECRET}`,
    '--var', `ADMIN_PASSWORD:${TEST_ADMIN_PASSWORD}`
  ],
  { cwd: __dirname, stdio: ['ignore', 'pipe', 'pipe'] }
);

const stopServer = (child) => new Promise((resolve) => {
  if (!child || child.exitCode !== null) return resolve();
  let done = false;
  const finish = () => { if (!done) { done = true; resolve(); } };
  child.once('exit', finish);
  if (process.platform === 'win32' && child.pid) {
    try { execFileSync('taskkill', ['/F', '/T', '/PID', String(child.pid)], { stdio: 'ignore' }); } catch {}
  } else {
    try { child.kill('SIGTERM'); } catch {}
  }
  setTimeout(finish, 2000);
});

async function waitForServer(child) {
  let stderrTail = '';
  if (child && child.stdout) child.stdout.resume();
  if (child && child.stderr) {
    child.stderr.on('data', (d) => { stderrTail = (stderrTail + d.toString()).slice(-2000); });
  }
  for (let i = 0; i < 90; i++) {
    if (child && child.exitCode !== null) {
      throw new Error(`Wrangler dev exited early (${child.exitCode}): ${stderrTail}`);
    }
    try {
      const res = await request('/account/login', 'GET', null, {}, true);
      if (res.status === 200) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`Wrangler dev server timeout: ${stderrTail}`);
}

async function launchBrowser() {
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch {}
  }
  throw new Error('No Chromium/Chrome/Edge browser available');
}

async function main() {
  fs.rmSync(TEST_PERSIST_DIR, { recursive: true, force: true });
  fs.mkdirSync(TEST_PERSIST_DIR, { recursive: true });
  applyTestMigrations();

  let server = startServer();
  let browser = null;
  try {
    await waitForServer(server);

    // Stage 0: Verify PulseAuth blocks unauthenticated access, provision a multi-tenant doctor, and sign in cleanly
    const unauth = await request('/api/local-store', 'GET', null, {}, true);
    assert.strictEqual(unauth.status, 401, 'Unauthenticated API call must return 401');

    const adminLogin = await request(
      '/admin/login',
      'POST',
      `Password=${encodeURIComponent(TEST_ADMIN_PASSWORD)}`,
      {},
      true
    );
    assert.strictEqual(adminLogin.status, 302, 'Admin login must redirect');
    const adminCookie = [].concat(adminLogin.headers['set-cookie'] || []).find((c) => c.startsWith('DentagramAdmin='));
    assert.ok(adminCookie, 'Admin login must issue DentagramAdmin cookie');

    const createDocRes = await request(
      '/api/admin/doctors',
      'POST',
      { loginId: TEST_DOC_LOGIN, password: TEST_PASSWORD, email: 'persist-doc@example.com' },
      { Cookie: adminCookie.split(';')[0] },
      true
    );
    assert.strictEqual(createDocRes.status, 200, 'Admin must provision test doctor account');

    const loginRes = await request(
      '/account/login',
      'POST',
      `UserName=${encodeURIComponent(TEST_DOC_LOGIN)}&Password=${encodeURIComponent(TEST_PASSWORD)}`,
      {},
      true
    );
    assert.strictEqual(loginRes.status, 302);
    const cookieHeader = [].concat(loginRes.headers['set-cookie'] || []).find((c) => c.startsWith('PulseAuth='));
    assert.ok(cookieHeader, 'Login must issue PulseAuth cookie');
    sessionCookie = cookieHeader.split(';')[0];

    const onboardRes = await request(
      '/onboarding/profile',
      'POST',
      new URLSearchParams({
        doctorName: 'Dr. Persist Test',
        clinicName: 'Persist Dental Studio',
        qualification: 'BDS',
        phone: '9876543210',
        email: 'persist-doc@example.com',
        branch1Name: 'Main Clinic',
        city: 'Bengaluru',
        state: 'Karnataka'
      }).toString()
    );
    assert.strictEqual(onboardRes.status, 302, 'Doctor onboarding must redirect to /home/index');

    // Stage 1: Verify zero-patient clean startup in D1
    const initial = (await request('/api/local-store')).json;
    assert.strictEqual(initial.counts.patients, 0, 'Fresh boot must start with 0 patients');
    assert.strictEqual(initial.counts.appointments, 0, 'Fresh boot must start with 0 appointments');
    assert.strictEqual(initial.counts.labOrders, 0, 'Fresh boot must start with 0 lab orders');
    assert.ok(!/Yalini|2223997/i.test(JSON.stringify(initial)), 'Initial store must contain zero legacy sample references');

    // Stage 2: Create ephemeral patient + clinical records & verify D1 SQLite persistence across Worker restart
    const pid = String((await request('/home/quickaddpatient', 'POST', {
      FirstName: 'PersistTest', LastName: 'Patient', Gender: '2', CellPhone: '9876543210', Location: '1395', DOB: '1991-08-15', Group: 'Implant Care Club'
    })).json);
    assert.ok(pid && pid !== '2223997');

    const futureDt1 = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY());
    futureDt1.setDate(futureDt1.getDate() + 2);
    const futureDate1 = store.formatDDMMYYYY(futureDt1);
    const futureDt2 = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY());
    futureDt2.setDate(futureDt2.getDate() + 3);
    const futureDate2 = store.formatDDMMYYYY(futureDt2);

    const saveApptRes = await request('/calendar/saveevent', 'POST', { PatientID: pid, NewEventDate: futureDate1, NewEventTime: '11:30 AM', NewEventDuration: '30', Location: 'loc-1', Treatment: 'Persist RCT' });
    assert.strictEqual(saveApptRes.status, 200, `Expected saveevent 200, got ${saveApptRes.status}: ${saveApptRes.text}`);
    const checkinRes = await request(`/home/patientcheckin?patientID=${encodeURIComponent(pid)}`, 'POST', {});
    assert.strictEqual(checkinRes.status, 200);
    assert.ok(checkinRes.text === 'True' || (checkinRes.json && checkinRes.json.ok === true), 'Check-in must succeed');
    await request('/patient/getclinicalexamination', 'POST', { patientId: pid, chiefComplaint: 'Cold sensitivity #16', diagnosis: 'Pulpitis' });
    await request('/patient/getpatientnotes', 'POST', { patientId: pid, arch: 'Upper', note: 'Persisted note' });
    await request('/patient/getaddbill', 'POST', { patientId: pid, description: 'Persisted Crown', total: 4500, paid: 1000, mode: 'UPI' });
    await request('/patient/getaddprocedure', 'POST', { patientId: pid, teeth: '16', name: 'Persisted Endo', cost: 3200, discount: 200 });
    await request('/patient/getaddprescription', 'POST', { patientId: pid, medicine: 'Tab. Persist 500mg', dosage: '1-0-1', duration: '3 Days' });
    await request('/patient/addpatientlaborder', 'POST', { patientId: pid, labName: 'Dentcare', title: 'Persisted Zirconia', tooth: '16' });
    await request('/patient/sendmessage', 'POST', { patientId: pid, type: 'SMS', message: 'Persisted SMS' });

    await stopServer(server);
    server = startServer();
    await waitForServer(server);

    const after = (await request('/api/local-store')).json;
    assert.strictEqual(after.counts.patients, 1);
    assert.strictEqual(after.counts.appointments, 1);
    assert.ok(after.state.clinicalExams.some((e) => e.chiefComplaint === 'Cold sensitivity #16'));
    assert.ok(after.state.notes.some((n) => n.note === 'Persisted note'));
    assert.strictEqual((after.state.patientBills[pid] || []).length, 1);
    assert.ok(after.state.dentalProcedures.some((p) => p.name === 'Persisted Endo'));
    assert.ok(after.state.prescriptions.some((rx) => rx.medicine === 'Tab. Persist 500mg'));
    assert.ok(after.state.labOrders.some((o) => o.title === 'Persisted Zirconia'));
    assert.ok(after.state.communicationsList.some((c) => c.message === 'Persisted SMS'));

    // Browser verification (logging in via /account/login form)
    browser = await launchBrowser();
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    const errors = [];
    const externalRequests = [];
    await page.route('**/*', (route) => {
      const u = new URL(route.request().url());
      if (!['localhost', '127.0.0.1'].includes(u.hostname)) {
        externalRequests.push(u.href);
        return route.abort();
      }
      return route.continue();
    });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${BASE}/account/login`, { waitUntil: 'networkidle' });
    await page.fill('#UserName', TEST_DOC_LOGIN);
    await page.fill('#Password', TEST_PASSWORD);
    await Promise.all([
      page.waitForURL((u) => u.pathname === '/home/index'),
      page.click('button[type="submit"]')
    ]);

    for (const r of ['/account/login', '/home/index', '/calendar/index', `/patient/detail?patientid=${pid}`, `/dental/consultation?patientid=${pid}`, '/lab/laboratory', '/report/reports']) {
      await page.goto(`${BASE}${r}`, { waitUntil: 'networkidle' });
      const visibleLogos = await page.evaluate(() => {
        const sels = ['#PulseNavLogo', '#desktopLogo', '#mobileLogo', 'img[src*="clinic-logo.svg"]', '.login-logo', '.ui-header-brand'];
        return sels.filter((s) => [...document.querySelectorAll(s)].some((el) => {
          const rect = el.getBoundingClientRect();
          const st = getComputedStyle(el);
          return rect.width > 0 && rect.height > 0 && st.display !== 'none' && st.visibility !== 'hidden';
        }));
      });
      assert.strictEqual(visibleLogos.length, 0, `Visible brand logos found on ${r}: ${visibleLogos.join(', ')}`);
    }

    await page.goto(`${BASE}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.pulseLocalStore && typeof window.pulseLocalStore.sync === 'function'), null, { timeout: 5000 });
    await page.evaluate(() => window.pulseLocalStore.sync(true));
    const snap = await page.evaluate(() => window.pulseLocalStore.getSnapshot());
    assert.ok(snap && snap.ok && snap.counts && snap.counts.patients === 1, 'Dashboard summary sync must report 1 active patient');

    await page.waitForFunction(() => Boolean(window.pulseWasm && window.pulseWasm.isLoaded()), null, { timeout: 5000 });
    const wasmRes = await page.evaluate(() => ({
      net: window.pulseWasm.netAmount(3500, 500),
      pending: window.pulseWasm.pendingBalance([{ amount: 4500, paid: 1000 }, { amount: 800, paid: 0 }]),
      exact: window.pulseWasm.scoreMatch('PersistTest', 'PersistTest'),
      miss: window.pulseWasm.scoreMatch('xyz', 'PersistTest'),
      batch: window.pulseWasm.batchInvoiceTotals([{ cost: 3500, discount: 500 }, { cost: 1200, discount: 200 }]),
      teeth: window.pulseWasm.summarizeTeethMask(['16', '26', '46'])
    }));
    assert.strictEqual(wasmRes.net, 3000);
    assert.strictEqual(wasmRes.pending, 4300);
    assert.ok(wasmRes.exact >= 100 && wasmRes.miss === 0);
    assert.deepStrictEqual(wasmRes.batch, { gross: 4700, discount: 700, net: 4000, count: 2 });
    assert.strictEqual(wasmRes.teeth.total, 3);

    await page.waitForFunction(() => Boolean(window.htmx), null, { timeout: 5000 });
    const htmxSwapped = await page.evaluate(async () => {
      const box = document.createElement('div');
      box.id = 'htmxTestTarget';
      document.body.appendChild(box);
      await window.htmx.ajax('GET', '/home/getappointmentdays?start=7', '#htmxTestTarget');
      return box.innerHTML;
    });
    assert.ok(htmxSwapped.includes('hx-get="/home/getappointmenttimings'), 'HTMX partial swap must render hx-get day items');

    await page.keyboard.press('Control+k');
    await page.keyboard.type('PersistTest');
    await page.waitForSelector('.ui-search-dropdown[role="listbox"] .ui-search-item[role="option"]', { state: 'visible', timeout: 5000 });
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');

    const beforeAppts = (await request('/api/local-store')).json.counts.appointments;
    await page.evaluate(({ id, dt }) => window.uiOpenQuickBook({ patientId: id, date: dt, time: '11:30 AM' }), { id: pid, dt: futureDate2 });
    await page.waitForSelector('#uiQuickBookSubmitBtn', { state: 'visible', timeout: 5000 });
    await page.waitForFunction(() => {
      const t = document.getElementById('eventTitle');
      return t && t.value && t.value.trim().length > 0;
    }, null, { timeout: 5000 });
    await page.click('#uiQuickBookSubmitBtn');
    await page.waitForSelector('#uiQuickBookBackdrop', { state: 'detached', timeout: 5000 });
    const afterAppts = (await request('/api/local-store')).json.counts.appointments;
    assert.strictEqual(afterAppts, beforeAppts + 1, 'Quick-Book modal must persist new appointment');

    await page.goto(`${BASE}/dental/consultation?patientid=${encodeURIComponent(pid)}`, { waitUntil: 'networkidle' });
    await page.waitForSelector('#section1 .tooth', { state: 'visible', timeout: 5000 });
    await page.click('#caries');
    await page.waitForSelector('#dcChartAlert', { state: 'visible', timeout: 3000 });

    await page.goto(`${BASE}/home/profileview`, { waitUntil: 'networkidle' });
    await page.click('#clearLocalPatientsBtn');
    await page.waitForSelector('.ui-confirm-dialog input[type="password"]', { state: 'visible', timeout: 3000 });
    await page.fill('.ui-confirm-dialog input[type="password"]', TEST_PASSWORD);
    await page.click('.ui-confirm-dialog .ui-btn-danger');
    await page.waitForFunction(() => document.getElementById('metricPatients')?.textContent?.trim() === '0', null, { timeout: 5000 });

    assert.strictEqual(externalRequests.length, 0, `External requests blocked: ${externalRequests.join(', ')}`);
    assert.strictEqual(errors.length, 0, errors.join('; '));

    const cleared = (await request('/api/local-store')).json;
    assert.strictEqual(cleared.counts.patients, 0);
    assert.strictEqual(cleared.counts.appointments, 0);
    console.log('ALL CLOUDFLARE WORKERS + D1 PERSISTENCE, AUTH, HTMX, RUST WASM, AND BROWSER TESTS PASSED');
  } finally {
    if (browser) await browser.close();
    await stopServer(server);
    await new Promise((r) => setTimeout(r, 300));
    try { fs.rmSync(TEST_PERSIST_DIR, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => { console.error('TEST FAILED:', err); process.exit(1); });
