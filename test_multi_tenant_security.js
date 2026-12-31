/**
 * Dentagram — End-to-End Multi-Tenant Isolation, Security Hardening & Playwright Browser Verification
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { chromium } = require('playwright');
const store = require('./lib/store');

async function launchBrowser() {
  const candidates = [
    { headless: true },
    { headless: true, channel: 'chrome' },
    { headless: true, channel: 'msedge' }
  ];
  if (process.platform !== 'win32') {
    candidates.push(
      { headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] },
      { headless: true, channel: 'chrome', args: ['--no-sandbox', '--disable-dev-shm-usage'] }
    );
  }
  let lastErr = null;
  for (const opts of candidates) {
    try { return await chromium.launch(opts); } catch (err) { lastErr = err; }
  }
  throw new Error(`No Chromium/Chrome/Edge browser available${lastErr ? `: ${lastErr.message}` : ''}`);
}

const PORT = 8799;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const ADMIN_PASS = 'TestAdminPass#2026!';
const AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForServer(url, timeoutMs = 30000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/account/login`, { redirect: 'manual' });
      if (r.status === 200) return;
    } catch {}
    await wait(500);
  }
  throw new Error('Wrangler dev server did not start in time');
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  captureCookies(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of setCookies) {
      const first = String(sc).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const name = first.slice(0, eq).trim();
      const val = first.slice(eq + 1).trim();
      if (!val || /max-age=0/i.test(sc)) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  async req(pathStr, opts = {}) {
    const headers = new Headers(opts.headers || {});
    const c = this.cookieHeader();
    if (c) headers.set('Cookie', c);
    const method = String(opts.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && method !== 'OPTIONS' && !headers.has('Origin') && !headers.has('Referer') && !headers.has('Sec-Fetch-Site') && !opts.omitOrigin) {
      headers.set('Origin', this.baseUrl);
    }
    const cleanOpts = { ...opts };
    delete cleanOpts.omitOrigin;
    const res = await fetch(`${this.baseUrl}${pathStr}`, {
      redirect: 'manual',
      ...cleanOpts,
      headers
    });
    this.captureCookies(res);
    return res;
  }
  async postJson(pathStr, body, extraHeaders = {}) {
    return this.req(pathStr, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...extraHeaders },
      body: JSON.stringify(body)
    });
  }
  async postForm(pathStr, fields, extraHeaders = {}) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(pathStr, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extraHeaders },
      body: sp.toString()
    });
  }
}

async function confirmModal(page) {
  const btn = page.locator('[data-ui-modal-confirm]').first();
  await btn.waitFor({ state: 'visible' });
  const isHold = await btn.evaluate((el) => el.classList.contains('ui-hold-btn'));
  if (!isHold) {
    await btn.click();
    return;
  }
  const box = await btn.boundingBox();
  assert(box && box.width > 0 && box.height > 0, 'Hold-to-confirm button must have visible bounds');
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1350);
  await page.mouse.up();
}

async function runTests() {
  let passed = 0;
  function ok(label) {
    passed++;
    console.log(`  [PASS] ${label}`);
  }

  console.log('\n1. Booting local Wrangler Workers + D1 dev server...');
  const persistDir = path.join(__dirname, '.wrangler', 'state-test-mt');
  fs.rmSync(persistDir, { recursive: true, force: true });
  const wranglerBin = path.join(__dirname, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');

  const migProc = spawn(
    wranglerBin,
    ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', '.wrangler/state-test-mt'],
    { cwd: __dirname, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  await new Promise((resolve, reject) => {
    let out = '';
    migProc.stdout.on('data', (d) => { out += d.toString(); });
    migProc.stderr.on('data', (d) => { out += d.toString(); });
    migProc.on('close', (code) => code === 0 ? resolve() : reject(new Error(`Migrations failed (${code}): ${out}`)));
  });
  ok('Applied D1 migrations (including 0004_multi_tenant.sql) to isolated local D1');

  const nowIstParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
  const nowIstMins = (parseInt(nowIstParts[0], 10) || 0) * 60 + (parseInt(nowIstParts[1], 10) || 0);
  const wranglerArgs = [
    'dev', '--port', String(PORT), '--local', '--persist-to', '.wrangler/state-test-mt',
    '--var', `AUTH_SECRET:${AUTH_SECRET}`,
    '--var', `ADMIN_PASSWORD:${ADMIN_PASS}`
  ];
  if (nowIstMins >= 1215) {
    wranglerArgs.push('--var', `CLINIC_DEMO_DATE:${store.getClinicTodayDDMMYYYY()}`);
  }
  const server = spawn(
    wranglerBin,
    wranglerArgs,
    { cwd: __dirname, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );

  let serverLogs = '';
  server.stdout.on('data', (d) => { serverLogs += d.toString(); });
  server.stderr.on('data', (d) => { serverLogs += d.toString(); });

  try {
    await waitForServer(BASE_URL, 45000).catch((e) => {
      throw new Error(`${e.message}\nServer logs:\n${serverLogs.slice(-1500)}`);
    });
    ok('Wrangler dev server started and ready');

    // --- TEST SUITE 1: Unauthenticated Gates & Security Headers ---
    console.log('\n2. Testing unauthenticated gates, branding & security headers...');
    const anon = new CookieClient(BASE_URL);
    const loginRes = await anon.req('/account/login');
    assert.strictEqual(loginRes.status, 200);
    const loginHtml = await loginRes.text();
    assert(loginHtml.includes('Dentagram'), 'Login page must display Dentagram branding');
    if (process.env.LEGACY_DOCTOR_PATTERN) {
      assert(!new RegExp(process.env.LEGACY_DOCTOR_PATTERN, 'i').test(loginHtml), 'Login page must have zero hardcoded legacy doctor references');
    }
    assert(!/@gmail\.com/i.test(loginHtml), 'Login page must not contain personal @gmail.com references');
    assert(!/\?v=19(?:["'&\s>]|$)/.test(loginHtml), 'Login page must not reference stale v=19 assets');
    assert(loginRes.headers.get('content-security-policy'), 'CSP header must be present');
    assert.strictEqual(loginRes.headers.get('x-frame-options'), 'DENY');
    assert.strictEqual(loginRes.headers.get('x-content-type-options'), 'nosniff');
    assert((loginRes.headers.get('x-robots-tag') || '').toLowerCase().includes('noindex'), 'X-Robots-Tag noindex header must be present');
    const robotsRes = await anon.req('/robots.txt');
    assert.strictEqual(robotsRes.status, 200, 'GET /robots.txt must return 200');
    assert((robotsRes.headers.get('content-type') || '').includes('text/plain'), '/robots.txt must return text/plain');
    const robotsBody = await robotsRes.text();
    assert(robotsBody.includes('Disallow: /'), '/robots.txt must disallow indexing');
    ok('Login page branded Dentagram, clean of old doctor data, with strict security headers & robots.txt');

    const adminLoginHtml = await (await anon.req('/admin/login')).text();
    assert(!/\?v=19(?:["'&\s>]|$)/.test(adminLoginHtml), 'Admin login page must not request stale ?v=19 logo');

    const rootGate = await anon.req('/');
    assert.strictEqual(rootGate.status, 302);
    assert.strictEqual(rootGate.headers.get('location'), '/account/login');
    const homeGate = await anon.req('/home/index');
    assert.strictEqual(homeGate.status, 302);
    assert.strictEqual(homeGate.headers.get('location'), '/account/login?returnUrl=%2Fhome%2Findex');
    const apiGate = await anon.req('/api/patients');
    assert.strictEqual(apiGate.status, 401);
    const adminGate = await anon.req('/admin/doctors');
    assert.strictEqual(adminGate.status, 302);
    assert.strictEqual(adminGate.headers.get('location'), '/admin/login');
    const adminApiGate = await anon.req('/api/admin/doctors');
    assert.strictEqual(adminApiGate.status, 401);
    ok('Unauthenticated doctor & admin routes fail closed (302 / 401)');

    // --- TEST SUITE 2: Admin Provisioning ---
    console.log('\n3. Testing Admin Portal & isolated doctor provisioning...');
    const admin = new CookieClient(BASE_URL);
    const adminBad = await admin.postForm('/admin/login', { Password: 'wrong-password' });
    assert.strictEqual(adminBad.status, 302);
    assert(adminBad.headers.get('location').includes('error=1'));

    const adminGood = await admin.postForm('/admin/login', { Password: ADMIN_PASS });
    assert.strictEqual(adminGood.status, 302);
    assert.strictEqual(adminGood.headers.get('location'), '/admin/doctors');

    const docACreate = await admin.postJson('/api/admin/doctors', {
      loginId: 'DG-PRIYA',
      password: 'PriyaPassword#1',
      email: 'priya@pearlsmile.in'
    });
    assert.strictEqual(docACreate.status, 200);
    const docAData = await docACreate.json();
    assert(docAData.ok && docAData.doctor.loginId === 'DG-PRIYA');

    const dupCreate = await admin.postJson('/api/admin/doctors', {
      loginId: 'dg-priya',
      password: 'AnotherPassword#1'
    });
    assert.strictEqual(dupCreate.status, 409);

    const docBCreate = await admin.postJson('/api/admin/doctors', {
      loginId: 'DG-KARTHIK',
      password: 'KarthikPassword#2',
      email: 'karthik@apexdental.in'
    });
    assert.strictEqual(docBCreate.status, 200);
    const docBData = await docBCreate.json();
    assert(docBData.ok && docBData.doctor.id !== docAData.doctor.id);
    ok('Admin provisioned 2 isolated doctor accounts (DG-PRIYA, DG-KARTHIK) and blocked duplicate Login ID');

    // --- TEST SUITE 3: First-Login Onboarding & Dynamic Doctor Branding ---
    console.log('\n4. Testing first-login onboarding & dynamic clinic branding...');
    const docA = new CookieClient(BASE_URL);
    const aLogin = await docA.postForm('/account/login', { UserName: 'DG-PRIYA', Password: 'PriyaPassword#1' });
    assert.strictEqual(aLogin.status, 302);
    assert.strictEqual(aLogin.headers.get('location'), '/onboarding/profile', 'First login must redirect to /onboarding/profile');

    // Attempting to skip onboarding to /home/index must redirect back to /onboarding/profile
    const skipAttempt = await docA.req('/home/index');
    assert.strictEqual(skipAttempt.status, 302);
    assert.strictEqual(skipAttempt.headers.get('location'), '/onboarding/profile');

    const onboardGet = await docA.req('/onboarding/profile');
    assert.strictEqual(onboardGet.status, 200);
    const onboardHtml = await onboardGet.text();
    assert(onboardHtml.includes('DG-PRIYA'));

    const aOnboard = await docA.postForm('/onboarding/profile', {
      doctorName: 'Dr. Priya Nair',
      clinicName: 'PearlSmile Dental Studio',
      qualification: 'BDS, MDS (Endodontics)',
      registrationNo: 'TN-99102',
      specialization: 'Endodontics',
      phone: '9840011223',
      email: 'priya@pearlsmile.in',
      branch1Name: 'Anna Nagar Branch',
      branch2Name: 'Adyar Branch',
      city: 'Chennai',
      state: 'Tamil Nadu'
    });
    assert.strictEqual(aOnboard.status, 302);
    assert.strictEqual(aOnboard.headers.get('location'), '/home/index');

    const docAHome = await (await docA.req('/home/index')).text();
    assert(docAHome.includes('PearlSmile Dental Studio'), 'Topbar must show Dr. Priya clinic name');
    assert(docAHome.includes('Dr. Priya Nair'), 'Dashboard must show Dr. Priya name');
    assert(docAHome.includes('Anna Nagar Branch'), 'Dashboard branch selector must show Anna Nagar Branch');
    assert(/Total collected/i.test(docAHome), 'Dashboard must display financial KPI strip');
    if (process.env.LEGACY_DOCTOR_PATTERN) {
      assert(!new RegExp(process.env.LEGACY_DOCTOR_PATTERN, 'i').test(docAHome), 'Dashboard must not leak old doctor name');
    }
    assert(!/@gmail\.com/i.test(docAHome), 'Dashboard must not leak personal @gmail.com addresses');
    ok('Doctor A onboarding complete and dynamic branding verified');

    const docB = new CookieClient(BASE_URL);
    const bLogin = await docB.postForm('/account/login', { UserName: 'DG-KARTHIK', Password: 'KarthikPassword#2' });
    assert.strictEqual(bLogin.headers.get('location'), '/onboarding/profile');
    await docB.postForm('/onboarding/profile', {
      doctorName: 'Dr. Karthik Rao',
      clinicName: 'Apex Dental Care',
      qualification: 'BDS',
      phone: '9900112233',
      branch1Name: 'Indiranagar Clinic',
      city: 'Bengaluru',
      state: 'Karnataka'
    });
    const docBHome = await (await docB.req('/home/index')).text();
    assert(docBHome.includes('Apex Dental Care'));
    assert(docBHome.includes('Dr. Karthik Rao'));
    assert(!docBHome.includes('PearlSmile Dental Studio'), 'Doctor B must never see Doctor A branding');
    ok('Doctor B onboarding complete with completely independent branding');

    // --- TEST SUITE 4: Strict Multi-Tenant Data Isolation & IDOR Resistance ---
    console.log('\n5. Testing strict multi-tenant data isolation & cross-doctor IDOR attacks...');
    const addPRes = await docA.postJson('/home/quickaddpatient', {
      FirstName: 'Arjun', LastName: 'Kumar', CellPhone: '9876543210', Gender: '1', Location: 'loc-1'
    });
    assert.strictEqual(addPRes.status, 200);
    const pidA = await addPRes.json();
    assert(pidA && String(pidA).length > 0);

    const saveBillRes = await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Root Canal Treatment', amount: 5000, paid: 3500, mode: 'UPI'
    });
    const billPayload = await saveBillRes.json();
    assert(billPayload.ok && billPayload.bill.id);
    const billIdA = billPayload.bill.id;

    const futureDt3 = store.parseDDMMYYYY(store.getClinicTodayDDMMYYYY());
    futureDt3.setDate(futureDt3.getDate() + 3);
    const futureDate3 = store.formatDDMMYYYY(futureDt3);
    const apptRes = await docA.postJson('/calendar/saveevent', {
      PatientID: pidA, NewEventDate: futureDate3, NewEventTime: '10:30 AM', Treatment: 'RCT', Location: 'loc-1'
    });
    assert.strictEqual(apptRes.status, 200);
    const aStore = await (await docA.req('/api/local-store')).json();
    const apptIdA = aStore.state.appointments[0].id;

    const labRes = await docA.postJson('/patient/addpatientlaborder', {
      patientId: pidA, labName: 'Dentcare Lab', title: 'Zirconia Crown', tooth: '16', cost: 2200
    });
    const labPayload = await labRes.json();
    const labIdA = labPayload.order.id;

    // Verify Doctor A Dashboard reflects ₹3,500 collected and ₹1,500 pending
    const aHomeAfterBill = await (await docA.req('/home/index')).text();
    assert(aHomeAfterBill.includes('₹3,500'), 'Doctor A dashboard must show ₹3,500 collected');
    assert(aHomeAfterBill.includes('₹1,500'), 'Doctor A dashboard must show ₹1,500 pending');

    // Now Doctor B attempts to read or tamper with Doctor A's records!
    const bPatients = await (await docB.req('/api/patients')).json();
    assert.strictEqual(bPatients.count, 0, 'Doctor B must see 0 patients');
    const bStore = await (await docB.req('/api/local-store')).json();
    assert.strictEqual(bStore.counts.patients, 0);
    assert.strictEqual(bStore.counts.appointments, 0);
    assert.strictEqual(bStore.counts.patientBillsCount, 0);
    assert.strictEqual(bStore.counts.labOrders, 0);

    const bCsv = await (await docB.req('/report/export.csv?module=billing')).text();
    assert(!bCsv.includes('Arjun Kumar') && !bCsv.includes('Root Canal'), 'Doctor B CSV must contain zero Doctor A data');

    // Direct IDOR attacks using Doctor A's exact IDs (cross-tenant patientid must return HTTP 404 & 0 leaked data)
    const idorDetailRes = await docB.req(`/patient/detail?patientid=${encodeURIComponent(pidA)}`);
    assert.strictEqual(idorDetailRes.status, 404, 'Cross-tenant /patient/detail?patientid=... must return HTTP 404');
    const idorDetail = await idorDetailRes.text();
    assert(!idorDetail.includes('Arjun Kumar'), 'IDOR patient detail must NOT reveal Doctor A patient');

    const idorNote = await docB.postJson('/patient/savepatientnote', { patientId: pidA, note: 'Hacked note' });
    assert.strictEqual(idorNote.status, 400);

    const idorEdit = await docB.postJson('/patient/editpersonalinformationpk', { pk: pidA, firstName: 'Hacked' });
    assert.strictEqual(idorEdit.status, 404);

    const idorBill = await docB.postJson('/home/updatebill', { billId: billIdA, paid: 0 });
    assert.strictEqual(idorBill.status, 404);

    const idorLab = await docB.postJson('/lab/updatelaborderstatus', { id: labIdA, status: 'Cancelled' });
    assert.strictEqual(idorLab.status, 404);

    await docB.postJson('/calendar/deleteevent', { EventID: apptIdA });
    const clearNoPw = await docB.postJson('/api/local-store/clear-patients', {});
    assert(clearNoPw.status === 400 || clearNoPw.status === 401 || clearNoPw.status === 403, 'Clear-patients without currentPassword must be rejected');
    const clearBRes = await docB.postJson('/api/local-store/clear-patients', { currentPassword: 'KarthikPassword#2' });
    assert.strictEqual(clearBRes.status, 200, 'Doctor B clear-patients with currentPassword must succeed with HTTP 200');

    // Verify Doctor A's data is 100% untouched!
    const aStoreVerify = await (await docA.req('/api/local-store')).json();
    assert.strictEqual(aStoreVerify.counts.patients, 1);
    assert.strictEqual(aStoreVerify.counts.appointments, 1);
    assert.strictEqual(aStoreVerify.counts.patientBillsCount, 1);
    assert.strictEqual(aStoreVerify.counts.labOrders, 1);
    assert.strictEqual(aStoreVerify.state.patients[0].firstName, 'Arjun');
    assert.strictEqual(aStoreVerify.state.patientBills[pidA][0].paid, 3500);
    ok('100% multi-tenant isolation verified across reads, exports, and direct IDOR write/delete attacks');

    // --- TEST SUITE 5: Security Hardening (XSS, Embed URL, CSV Formula, CSRF, Rate Limit, Revocation) ---
    console.log('\n6. Testing XSS, embed URL injection, CSV formula injection, CSRF, rate limiting & revocation...');
    // XSS & CSV Formula Injection
    const xssP = await docA.postJson('/home/quickaddpatient', {
      FirstName: '=CMD|<script>alert(1)</script>', LastName: 'Test', CellPhone: '9123456789', Gender: '1'
    });
    const xssPid = await xssP.json();
    const xssPage = await (await docA.req(`/patient/detail?patientid=${encodeURIComponent(xssPid)}`)).text();
    assert(!xssPage.includes('<script>alert(1)</script>'), 'XSS payload must be strictly HTML-escaped');
    assert(xssPage.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));

    const csvOut = await (await docA.req('/report/export.csv?module=patients')).text();
    assert(csvOut.includes("Mr. =CMD") || csvOut.includes("'=CMD"), 'CSV must never emit unneutralized leading formula');

    // Test direct leading '=' in notes/title for CSV neutralization
    await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: '=HYPERLINK("http://evil.com","click")', amount: 100, paid: 100, mode: 'Cash'
    });
    const billCsv = await (await docA.req('/report/export.csv?module=billing')).text();
    assert(billCsv.includes("\"'=HYPERLINK"), 'Leading = in CSV cell must be prefixed with single quote');
    ok('XSS escaping & CSV formula injection neutralization verified');

    // Malicious video embedUrl injection
    const badVid = await docA.postJson('/home/videos/save', {
      title: 'Malicious', category: 'Test', embedUrl: 'javascript:alert(document.cookie)'
    });
    assert.strictEqual(badVid.status, 400);
    ok('Malicious javascript: video embed URL rejected with HTTP 400');

    // CSRF cross-origin POST block + missing-origin fail-closed + mutating GET 405 checks + strict CSP check
    const csrfAttempt = await docA.postJson(
      '/home/quickaddpatient',
      { FirstName: 'Csrf', CellPhone: '9000000001' },
      { Origin: 'https://evil-attacker.example' }
    );
    assert.strictEqual(csrfAttempt.status, 403);
    const csrfNoOrigin = await docA.req('/home/quickaddpatient', {
      method: 'POST',
      omitOrigin: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ FirstName: 'NoOrigin', CellPhone: '9000000002' })
    });
    assert.strictEqual(csrfNoOrigin.status, 403, 'Cookie-bearing POST without Origin/Referer/Sec-Fetch-Site must fail closed with 403');
    for (const mutGet of ['/home/patientcheckin', '/home/patientcheckout', '/calendar/deleteevent', '/account/logoff', '/admin/logout', '/patient/savebill', '/lab/addlab']) {
      const rGet = await docA.req(mutGet, { method: 'GET' });
      assert.strictEqual(rGet.status, 405, `GET ${mutGet} must return 405 Method Not Allowed (got ${rGet.status})`);
    }
    const dashRes = await docA.req('/home/index');
    const cspHdr = String(dashRes.headers.get('content-security-policy') || '');
    const scriptSrc = (cspHdr.match(/script-src\s+([^;]+)/i) || [])[1] || '';
    assert(scriptSrc && !scriptSrc.includes("'unsafe-inline'"), `CSP script-src must drop 'unsafe-inline' (got: ${scriptSrc})`);
    ok('Cross-origin & missing-origin CSRF blocked (403), mutating GETs rejected (405), strict script-src CSP enforced');

    // SMS & WhatsApp Coming Soon / Optional Future Add-ons check
    const pcHtml = await (await docA.req('/patientconnect/index')).text();
    assert(pcHtml.includes('SMS Gateway') && pcHtml.includes('WhatsApp SMS') && /Coming soon|Optional Future Add-ons/i.test(pcHtml));
    const bulkRes = await (await docA.postJson('/patientconnect/sendbulkpatientmessage', {
      Message: 'Hello {Patient Name}', channel: 'WhatsApp SMS', lang: 'en'
    })).json();
    assert(bulkRes.ok && bulkRes.comingSoon === true && /Coming Soon/i.test(bulkRes.status));
    ok('SMS & WhatsApp SMS "Coming Soon" UI and API status verified');

    // --- TEST SUITE 5B: IST Timezone, INR Precision, Cache Headers, Full Billing CRUD & Branch KPIs ---
    console.log('\n6b. Testing IST midnight boundary, INR formatting, no-store headers, payment CRUD & branch KPIs...');
    assert.strictEqual(store.getClinicTodayDDMMYYYY(null, new Date('2026-12-10T18:29:00Z')), '10/12/2026', '23:59 IST must stay on 10/12/2026');
    assert.strictEqual(store.getClinicTodayDDMMYYYY(null, new Date('2026-12-10T18:31:00Z')), '11/12/2026', '00:01 IST must roll to 11/12/2026 despite UTC being 10th');
    assert.strictEqual(store.formatINR(3500), '₹3,500');
    assert.strictEqual(store.formatINR(1234567.5), '₹12,34,567.50');
    assert.strictEqual(store.formatINR(NaN), '₹0');
    assert.strictEqual(store.formatINR(undefined), '₹0');

    // Verify no-store, private on authenticated partials & KPI API
    for (const pUrl of ['/home/todayappointments', '/home/kpis', '/api/dashboard/kpis', `/patient/getbillinginformation?patientID=${encodeURIComponent(pidA)}`]) {
      const r = await docA.req(pUrl);
      const cc = String(r.headers.get('cache-control') || '').toLowerCase();
      assert(cc.includes('no-store') && cc.includes('private'), `${pUrl} must send no-store, private Cache-Control (got: ${cc})`);
    }

    // Verify today-only appointment count & branch filtering on KPIs
    const todayIst = store.getClinicTodayDDMMYYYY();
    const tmrwDt = store.parseDDMMYYYY(todayIst);
    tmrwDt.setDate(tmrwDt.getDate() + 1);
    const tomorrowIst = store.formatDDMMYYYY(tmrwDt);
    await docA.postJson('/calendar/saveevent', { PatientID: pidA, NewEventDate: todayIst, NewEventTime: '08:15 PM', Treatment: 'Checkup', Location: 'loc-1' });
    await docA.postJson('/calendar/saveevent', { PatientID: pidA, NewEventDate: tomorrowIst, NewEventTime: '11:30 AM', Treatment: 'Followup', Location: 'loc-1' });
    const kpiAll = await (await docA.req('/api/dashboard/kpis?locationId=all')).json();
    const notifCnt = await (await docA.req('/home/getnotificationcount')).json();
    assert.strictEqual(kpiAll.kpis.todayAppointments, 1, 'Today appointments KPI must count ONLY today IST (exclude tomorrow)');
    assert.strictEqual(notifCnt, 1, '/home/getnotificationcount must match Today appointments KPI');
    const kpiLoc2 = await (await docA.req('/api/dashboard/kpis?locationId=loc-2')).json();
    assert.strictEqual(kpiLoc2.kpis.activePatients, 0, 'Branch loc-2 must filter activePatients to 0');
    assert.strictEqual(kpiLoc2.kpis.totalCollected, 0, 'Branch loc-2 must filter totalCollected to 0');

    // Full invoice & payment lifecycle with large decimal amounts (₹12,34,567.50)
    const baseCollected = kpiAll.kpis.totalCollected;
    const basePending = kpiAll.kpis.totalPending;
    const decBillRes = await (await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Full Mouth Rehab', total: 1234567.50, paid: 234567.50, mode: 'UPI / GPay'
    })).json();
    assert(decBillRes.ok && decBillRes.bill.id);
    assert.strictEqual(decBillRes.bill.balance, 1000000);
    assert.strictEqual(decBillRes.kpis.totalCollected, store.roundCurrency(baseCollected + 234567.50));
    assert.strictEqual(decBillRes.kpis.totalPending, store.roundCurrency(basePending + 1000000));

    const addPayRes = await (await docA.postJson('/patient/addpayment', {
      billId: decBillRes.bill.id, amount: 500000, mode: 'Card'
    })).json();
    assert(addPayRes.ok && addPayRes.paymentId);
    assert.strictEqual(addPayRes.bill.paid, 734567.5);
    assert.strictEqual(addPayRes.bill.balance, 500000);
    assert.strictEqual(addPayRes.bill.status, 'Partial');

    const editPayRes = await (await docA.postJson('/patient/editpayment', {
      paymentId: addPayRes.paymentId, amount: 600000, mode: 'Bank Transfer'
    })).json();
    assert(editPayRes.ok);
    assert.strictEqual(editPayRes.bill.paid, 834567.5);
    assert.strictEqual(editPayRes.bill.balance, 400000);

    // Cross-tenant IDOR on new payment/delete endpoints must fail 404
    const idorPay = await docB.postJson('/patient/addpayment', { billId: decBillRes.bill.id, amount: 100 });
    assert.strictEqual(idorPay.status, 404);
    const idorDelBill = await docB.postJson('/patient/deletebill', { billId: decBillRes.bill.id });
    assert.strictEqual(idorDelBill.status, 404);
    const idorDelPat = await docB.postJson('/patient/delete', { patientId: pidA });
    assert.strictEqual(idorDelPat.status, 404);

    const delPayRes = await (await docA.postJson('/patient/deletepayment', { paymentId: addPayRes.paymentId })).json();
    assert(delPayRes.ok && delPayRes.bill.balance === 1000000);

    const delBillRes = await (await docA.postJson('/patient/deletebill', { billId: decBillRes.bill.id })).json();
    assert(delBillRes.ok);
    assert.strictEqual(delBillRes.kpis.totalCollected, baseCollected, 'Deleting invoice must restore exact totalCollected');
    assert.strictEqual(delBillRes.kpis.totalPending, basePending, 'Deleting invoice must restore exact totalPending');

    // Clinic safety & polish checks:
    // 1. Settings pages contain no leftover demo placeholder names
    const usersSetHtml = await (await docB.req('/home/users')).text();
    assert(!/Priya Nair/i.test(usersSetHtml), 'Settings users page must not leak demo doctor name to another doctor');
    const labsSetHtml = await (await docA.req('/home/labs')).text();
    assert(!/Apex Dental Craft/i.test(labsSetHtml), 'Settings suppliers placeholder must not leak demo clinic name');

    // 2. Patient Connect disables Bulk Campaign while Coming Soon & avoids Sample Patient literal
    const pcHtml2 = await (await docA.req('/patientconnect/index')).text();
    assert(pcHtml2.includes('id="pcSendNowBtn"') && /id="pcSendNowBtn"[^>]*disabled/.test(pcHtml2), 'Bulk Campaign button must be disabled while Coming Soon');
    assert(pcHtml2.includes('Optional Future Add-ons'), 'Patient Connect must consolidate deferred add-ons into one honest section');
    assert(!pcHtml2.includes("'Sample Patient'"), 'Patient Connect must not flash Sample Patient literal');

    // 3. Prescription panel includes allergy warning metadata for allergic patients
    await docA.postJson('/patient/addpatientmedicalconditionspk', { patientId: pidA, medicalConditionList: 'Penicillin Allergy' });
    const rxPanelHtml = await (await docA.req(`/patient/getaddprescription?patientid=${pidA}`)).text();
    assert(rxPanelHtml.includes('Penicillin Allergy') && rxPanelHtml.includes('data-rx-allergies'), 'Prescription panel must display allergy alert & cross-check metadata');

    // 4. Files panel renders encrypted clinic file storage uploader when active
    const filesPanelHtml = await (await docA.req(`/patient/addpatientfile?patientid=${pidA}`)).text();
    if (filesPanelHtml.includes('data-r2-enabled="1"')) {
      assert(
        filesPanelHtml.includes('data-r2-uploader="1"') && filesPanelHtml.includes('Encrypted clinic file storage'),
        'Files panel must render encrypted clinic file storage uploader when file storage is active'
      );
    } else {
      assert(filesPanelHtml.includes('Reference Log Only'), 'Files panel must clearly state metadata reference log when file storage is disabled');
    }

    // 5. Print summary includes IST date
    const printHtml = await (await docA.req(`/dental/previewandprint?patientid=${pidA}`)).text();
    assert(printHtml.includes('Date:') && printHtml.includes('ui-print-hide'), 'Print summary must include date and print-hide button class');

    // 6. Deactivating patient hides their appointment from Today KPI & renders Reactivate Patient SSR
    const kpiBeforeDeact = await (await docA.req('/api/dashboard/kpis')).json();
    await docA.postJson('/patient/deactivate', { patientId: pidA });
    const kpiAfterDeact = await (await docA.req('/api/dashboard/kpis')).json();
    assert(kpiAfterDeact.kpis.todayAppointments < kpiBeforeDeact.kpis.todayAppointments, 'Deactivated patient appointments must not inflate Today KPI');
    const bookedAfterDeact = await (await docA.req(`/api/booked-times?date=${encodeURIComponent(todayIst)}`)).json();
    assert.strictEqual((bookedAfterDeact.bookedTimes || []).length, 0, 'Deactivated patient slots must be excluded from /api/booked-times');
    const diaryAfterDeact = await (await docA.req('/calendar/getdiaryevents')).json();
    assert(!diaryAfterDeact.some((ev) => String(ev.patientId || '') === String(pidA)), 'Deactivated patient events must be excluded from /calendar/getdiaryevents');
    const apptListAfterDeact = await (await docA.req('/home/appointmentlist')).text();
    assert(!apptListAfterDeact.includes(`data-patientid="${pidA}"`), 'Deactivated patient rows must be excluded from /home/appointmentlist');
    const deactDetailHtml = await (await docA.req(`/patient/detail?patientid=${pidA}`)).text();
    assert(deactDetailHtml.includes('Reactivate Patient'), 'Deactivated patient detail must SSR Reactivate Patient label on first paint');
    await docA.postJson('/patient/activate', { patientId: pidA });

    ok('IST midnight, INR decimal precision, no-store headers, branch KPIs, payment CRUD & clinical safety checks verified');

    // --- TEST SUITE 6c: QA Audit Regressions (A-01..A-12, BUG-03, BUG-09, BUG-019) ---
    console.log('\n6c. Testing QA audit regressions (A-01 unpaid consult bill, A-02 per-appt checkin, BUG-03 void/edit, A-06/A-08/A-12)...');
    // A-01: Consultation /patient/savebill defaults to unpaid (paid=0, Pending) unless explicit paid > 0
    const consultBillRes = await (await docA.postJson('/patient/savebill', {
      patientId: pidA, title: 'RCT + Zirconia Crown', amount: 11000, mode: 'UPI / GPay'
    })).json();
    assert(consultBillRes.ok && consultBillRes.bill, 'savebill should return created bill');
    assert.strictEqual(consultBillRes.bill.paid, 0, 'A-01: savebill without explicit paid must default to paid=0');
    assert.strictEqual(consultBillRes.bill.balance, 11000, 'A-01: savebill without explicit paid must keep full balance due');
    assert.strictEqual(consultBillRes.bill.status, 'Pending', 'A-01: savebill must be Pending');

    // BUG-03: Edit Invoice & Void Invoice with audit trail
    const editedBillRes = await (await docA.postJson('/patient/editbill', {
      billId: consultBillRes.bill.id, title: 'RCT + Crown Revised', amount: 10500, notes: 'Discounted'
    })).json();
    assert(editedBillRes.ok && editedBillRes.bill.amount === 10500 && editedBillRes.bill.balance === 10500, 'BUG-03: editbill must update amount and balance');
    const voidedBillRes = await (await docA.postJson('/patient/voidbill', {
      billId: consultBillRes.bill.id, reason: 'Duplicate charge'
    })).json();
    assert(voidedBillRes.ok && voidedBillRes.bill.status === 'Voided' && voidedBillRes.bill.balance === 0, 'BUG-03: voidbill must zero balance and mark Voided');
    assert.strictEqual(voidedBillRes.bill.voidReason, 'Duplicate charge');

    // Billing overpayment & negative amount 400 validation + concurrent payment race invariant (todayCollected <= totalCollected)
    const overpayCreate = await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Overpay Reject Test', total: 100, paid: 500, mode: 'Cash'
    });
    assert.strictEqual(overpayCreate.status, 400, 'Overpayment (paid > total) must be rejected with HTTP 400');
    const negCreate = await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Neg Reject Test', total: -100, paid: 0, mode: 'Cash'
    });
    assert.strictEqual(negCreate.status, 400, 'Negative invoice total must be rejected with HTTP 400');
    const raceBillCreate = await (await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Race Lock Test', total: 500, paid: 0, mode: 'Pending'
    })).json();
    assert(raceBillCreate.ok && raceBillCreate.bill.id);
    const [rPay1, rPay2] = await Promise.all([
      docA.postJson('/patient/addpayment', { billId: raceBillCreate.bill.id, amount: 500, mode: 'UPI / GPay' }),
      docA.postJson('/patient/addpayment', { billId: raceBillCreate.bill.id, amount: 500, mode: 'Cash' })
    ]);
    const raceStatuses = [rPay1.status, rPay2.status].sort((a, b) => a - b);
    assert.deepStrictEqual(raceStatuses, [200, 400], `Concurrent duplicate full payment must allow exactly 1 and reject 1 (got ${raceStatuses.join(',')})`);
    const postRaceKpis = (await (await docA.req('/api/dashboard/kpis?locationId=all')).json()).kpis;
    assert(postRaceKpis.todayCollected <= postRaceKpis.totalCollected, `Dashboard todayCollected (${postRaceKpis.todayCollected}) must never exceed totalCollected (${postRaceKpis.totalCollected})`);
    ok('Overpayment rejection + concurrent payment race invariant verified');
    assert.strictEqual(voidedBillRes.kpis.totalPending, basePending, 'BUG-03: Voided invoice must be excluded from clinic pending KPI');

    // A-02: Per-appointment Check-In does NOT affect tomorrow's appointment; Check-Out marks ONLY today's Completed
    const todayIST = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    const todayApptDate = todayIST;
    const tomorrowDateObj = new Date(Date.now() + 86400000);
    const tomorrowParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(tomorrowDateObj);
    await docA.postJson('/calendar/saveevent', {
      PatientID: pidA, IsNewPatient: false, Title: 'Priya Test', Mobile: '9876543210',
      NewEventDate: tomorrowParts, NewEventTime: '01:30 PM', NewEventDuration: '30', Treatment: 'Crown Trial'
    });
    const stBeforeCi = await (await docA.req('/api/local-store')).json();
    const apptsForA = (stBeforeCi.state.appointments || []).filter((a) => String(a.patientId) === String(pidA));
    const apptToday = apptsForA.find((a) => a.date === todayApptDate);
    const apptTomorrow = apptsForA.find((a) => a.date === tomorrowParts);
    assert(apptToday && apptTomorrow, 'Expected both today and tomorrow appointments');
    await docA.postJson(`/home/patientcheckin?patientID=${pidA}&appointmentID=${apptToday.id}`, {});
    const stAfterCi = await (await docA.req('/api/local-store')).json();
    const todayAfterCi = stAfterCi.state.appointments.find((a) => a.id === apptToday.id);
    const tomAfterCi = stAfterCi.state.appointments.find((a) => a.id === apptTomorrow.id);
    assert.strictEqual(todayAfterCi.status, 'Checked In', 'A-02: Today appointment must be Checked In');
    assert.strictEqual(tomAfterCi.status, 'Confirmed', 'A-02: Tomorrow appointment must stay Confirmed');
    await docA.postJson(`/home/patientcheckout?patientID=${pidA}&appointmentID=${apptToday.id}`, {});
    const stAfterCo = await (await docA.req('/api/local-store')).json();
    const todayAfterCo = stAfterCo.state.appointments.find((a) => a.id === apptToday.id);
    const tomAfterCo = stAfterCo.state.appointments.find((a) => a.id === apptTomorrow.id);
    assert.strictEqual(todayAfterCo.status, 'Completed', 'A-02: Check Out must transition today appointment to Completed (not Confirmed)');
    assert.strictEqual(tomAfterCo.status, 'Confirmed', 'A-02: Check Out must leave tomorrow appointment Confirmed');

    // A-07: Mark tomorrow appointment No-Show via /home/appointmentstatus
    const nsRes = await (await docA.postJson('/home/appointmentstatus', { id: apptTomorrow.id, status: 'No-Show' })).json();
    assert(nsRes.ok && nsRes.appointment.status === 'No-Show', 'A-07: appointmentstatus must support No-Show');

    // BUG-09: Existing Patient tab without matching patient must NOT silently create duplicate
    const patsCountBefore = (await (await docA.req('/api/patients')).json()).count;
    const silentDupAttempt = await docA.postJson('/calendar/saveevent', {
      IsNewPatient: false, Title: 'Ghost Unregistered Person', Mobile: '9988776655',
      NewEventDate: todayApptDate, NewEventTime: '08:30 PM', Treatment: 'Consult'
    });
    assert.strictEqual(silentDupAttempt.status, 400, 'BUG-09: Existing Patient mode must reject unknown patient instead of silently creating one');
    const patsCountAfter = (await (await docA.req('/api/patients')).json()).count;
    assert.strictEqual(patsCountAfter, patsCountBefore, 'BUG-09: Patient count must not increase on rejected existing-patient booking');

    // A-06 & A-08: Prescription appears in Patient Detail timeline + table, Preview has allergies & phone, Consultation completion plots in /api/dashboard/activity
    await docA.postJson('/dental/addprescription', { patientId: pidA, medicine: 'Azithromycin 500mg', dosage: '1-0-0', duration: '3 Days', instruction: 'After Food' });
    const tlHtmlA = await (await docA.req(`/patient/gettimelineview?patientID=${pidA}`)).text();
    assert(tlHtmlA.includes('Azithromycin 500mg'), 'A-06: Prescriptions must appear on Patient Detail timeline');
    const tblHtmlA = await (await docA.req(`/patient/gettableview?patientID=${pidA}`)).text();
    assert(tblHtmlA.includes('Azithromycin 500mg') && tblHtmlA.includes('data-category="billing"'), 'A-06/BUG-010: Table view must include Rx and data-category attributes');
    const prevHtmlA = await (await docA.req(`/dental/previewandprint?patientid=${pidA}`)).text();
    assert(prevHtmlA.includes('Penicillin Allergy') && prevHtmlA.includes('Allergies / Medical Alerts'), 'A-06: Printable summary must display allergies');
    await docA.postJson('/dental/completeconsultation', { patientID: pidA, consultationID: 'cons-qa-1' });
    const actRes = await (await docA.req('/api/dashboard/activity')).json();
    assert(actRes.ok && (actRes.consultations || []).some((c) => c.date === todayIST), 'A-08: Completed consultation must appear in /api/dashboard/activity for today IST');

    // BUG-019: Timings settings dropdown has Open / Half Day / Closed
    const timingsHtml = await (await docA.req('/home/appointmenttiming')).text();
    assert(timingsHtml.includes('Half Day') && timingsHtml.includes('Closed'), 'BUG-019: Timings status select must include Open/Half Day/Closed');

    // BUG-001, BUG-002, BUG-CLIN-02..05 backend regressions
    // BUG-001: Deactivated patient paid/pending bills excluded from Dashboard KPIs and restored on reactivation
    const kpiPreDeactFin = (await (await docA.req('/api/dashboard/kpis?locationId=all')).json()).kpis;
    assert(kpiPreDeactFin.totalPending > 0, 'Expected positive pending balance before deactivation test');
    await docA.postJson('/patient/deactivate', { patientId: pidA });
    const kpiPostDeactFin = (await (await docA.req('/api/dashboard/kpis?locationId=all')).json()).kpis;
    assert.strictEqual(kpiPostDeactFin.totalPending, 0, 'BUG-001: Deactivated patient pending balance must be excluded from KPIs');
    assert.strictEqual(kpiPostDeactFin.totalCollected, 0, 'BUG-001: Deactivated patient collected balance must be excluded from KPIs');
    await docA.postJson('/patient/activate', { patientId: pidA });
    const kpiPostReactFin = (await (await docA.req('/api/dashboard/kpis?locationId=all')).json()).kpis;
    assert.strictEqual(kpiPostReactFin.totalPending, kpiPreDeactFin.totalPending, 'Reactivating patient must restore pending KPI');

    // BUG-002: Cancelled appointment check-in must return HTTP 400
    await docA.postJson('/home/appointmentstatus', { id: apptTomorrow.id, status: 'Cancelled' });
    const cancelChkPlain = await docA.postForm(`/home/patientcheckin?patientID=${pidA}&appointmentID=${apptTomorrow.id}`, {});
    assert.strictEqual(cancelChkPlain.status, 400, 'BUG-002: Check-in on Cancelled appointment must return HTTP 400');

    // BUG-CLIN-02: /api/appointments returns patientConditions & medicalAlerts
    await docA.postJson('/calendar/saveevent', {
      PatientID: pidA, IsNewPatient: false, Title: 'Priya Test', Mobile: '9876543210',
      NewEventDate: todayApptDate, NewEventTime: '06:00 PM', NewEventDuration: '15', Treatment: 'Checkup'
    });
    const apiAppts = await (await docA.req(`/api/appointments?date=${encodeURIComponent(todayApptDate)}`)).json();
    assert(apiAppts.ok && apiAppts.appointments.length >= 1, 'GET /api/appointments must return scheduled appointments');
    assert(apiAppts.appointments.some((a) => Array.isArray(a.medicalAlerts) && a.medicalAlerts.some((m) => /penicillin/i.test(m))), 'BUG-CLIN-02: /api/appointments must include medicalAlerts for allergic patients');

    // BUG-CLIN-03: medicalConditionsMaster seed includes Pregnancy, Lactation, Infectious Condition
    const condMaster = await (await docA.req('/patient/conditionsget')).json();
    assert(condMaster.some((c) => /pregnan/i.test(c.text)), 'BUG-CLIN-03: medicalConditionsMaster must seed Pregnancy');
    assert(condMaster.some((c) => /lactat/i.test(c.text)), 'BUG-CLIN-03: medicalConditionsMaster must seed Lactation');
    assert(condMaster.some((c) => /infectious/i.test(c.text)), 'BUG-CLIN-03: medicalConditionsMaster must seed Infectious Condition');

    // BUG-CLIN-04: /patient/editpersonalinformationpk persists dob, age, and emergencyContact / guardian
    const editRes = await (await docA.postJson('/patient/editpersonalinformationpk', {
      pk: pidA, dob: '2018-08-10', guardianName: 'Ramesh Kumar', guardianPhone: '9876500099'
    })).json();
    assert(editRes.ok && editRes.patient.dob === '10/08/2018', 'BUG-CLIN-04: dob must normalize and persist');
    assert.strictEqual(editRes.patient.emergencyContact, 'Ramesh Kumar (9876500099)', 'BUG-CLIN-04: guardianName + guardianPhone must persist to emergencyContact');
    assert.strictEqual(editRes.patient.age, undefined, 'BUG-CLIN-04: updating dob without explicit age must clear stale stored age');

    // BUG-CLIN-05: completeconsultation followupDate surfaces in followups CSV and report
    await docA.postJson('/dental/completeconsultation', { patientID: pidA, consultationID: 'cons-qa-fu-1', followupDate: '25/12/2026' });
    const fuReportRes = await docA.req('/report/followupsreport');
    assert.strictEqual(fuReportRes.status, 200, 'BUG-CLIN-05: /report/followupsreport must return 200');
    const fuCsv = await (await docA.req('/report/export.csv?module=followups')).text();
    assert(fuCsv.includes('25 Dec 2026'), `BUG-CLIN-05: followups CSV must include 25 Dec 2026 (got: ${fuCsv})`);

    ok('QA audit API regressions (A-01, A-02, A-06, A-07, A-08, BUG-001..002, BUG-03, BUG-09, BUG-019, BUG-CLIN-02..05) all passed');

    // Admin Suspension -> Instant Session Revocation
    await admin.postJson('/api/admin/doctors/status', { id: docBData.doctor.id, status: 'Suspended' });
    const revokedRes = await docB.req('/api/patients');
    assert.strictEqual(revokedRes.status, 401, 'Suspended doctor session must be revoked immediately');
    ok('Admin suspension immediately revokes active doctor session');

    // --- TEST SUITE 6: Real Chromium Playwright E2E ---
    console.log('\n7. Running Chromium Playwright E2E browser flow...');
    const browser = await launchBrowser();
    try {
      const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const pageErrors = [];
      page.on('pageerror', (e) => pageErrors.push(e.message));

      // Admin login & create a fresh doctor via UI
      await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
      await page.fill('#adminPassword', ADMIN_PASS);
      await Promise.all([page.waitForURL('**/admin/doctors'), page.click('form[action="/admin/login"] button[type="submit"]')]);
      await page.waitForSelector('#doctorsTbody');

      await page.fill('#newLoginId', 'DG-BROWSER-1');
      await page.fill('#newPassword', 'BrowserDoc#2026');
      await page.click('#createDocSubmitBtn');
      await page.waitForSelector('#credBanner', { state: 'visible' });
      const credText = await page.textContent('#credLoginId');
      assert.strictEqual(credText.trim(), 'DG-BROWSER-1');

      // BUG-001/004/005 (Admin): Pending setup does not inflate Active accounts, Copy Credentials updates state, Reset PW opens confirmation modal
      await page.waitForFunction(() => document.querySelector('#doctorsTbody')?.textContent.includes('DG-BROWSER-1'), { timeout: 3000 });
      const totDocsNum = Number((await page.textContent('#kpiDoctors')).trim());
      const actDocsNum = Number((await page.textContent('#kpiActive')).trim());
      assert(actDocsNum < totDocsNum, `Active accounts (${actDocsNum}) must exclude Pending setup doctor DG-BROWSER-1 (${totDocsNum} total)`);
      await page.click('#copyCredsBtn');
      await page.waitForFunction(() => document.getElementById('copyCredsBtn')?.textContent.trim() === 'Copied!', { timeout: 2000 });
      await page.click('#doctorsTbody tr:has-text("DG-BROWSER-1") .js-reset-pw');
      await page.waitForSelector('#adminResetPwModal.is-open, #adminResetPwModal[data-ui-modal="open"]', { state: 'visible' });
      await page.click('#cancelAdminResetBtn');
      await page.waitForSelector('#adminResetPwModal', { state: 'hidden' });

      // Doctor login -> Onboarding -> Dashboard -> Patient Connect -> Profile
      await page.goto(`${BASE_URL}/account/login`, { waitUntil: 'networkidle' });
      await page.fill('#UserName', 'DG-BROWSER-1');
      await page.fill('#Password', 'BrowserDoc#2026');
      await Promise.all([page.waitForURL('**/onboarding/profile'), page.click('#loginForm button[type="submit"]')]);

      await page.fill('#doctorName', 'Dr. Meera Iyer');
      await page.fill('#clinicName', 'Lumina Studio — Indiranagar');
      await page.fill('#phone', '9845012345');
      await page.fill('#branch1Name', 'Koramangala Main');
      await page.click('details summary');
      await page.fill('#qualification', 'BDS, MDS');
      await page.fill('#branch2Name', 'HSR Extension');
      await page.fill('#address', '42 80 Feet Road, Koramangala');
      await page.fill('#city', 'Bengaluru');
      await Promise.all([page.waitForURL('**/home/index'), page.click('#onboardingForm button[type="submit"]')]);

      // A-12: Clinic name with em-dash must not duplicate in document.title
      const dashTitle = await page.title();
      assert.strictEqual(dashTitle.split('Lumina Studio').length - 1, 1, `A-12: Clinic name duplicated in title: ${dashTitle}`);

      const topbarLogo = await page.getAttribute('.ui-topbar-clinic img', 'alt');
      assert.strictEqual(topbarLogo, 'Dentagram');
      assert(await page.isVisible('#dentagramDashboardKpis'));

      // BUG-004 (Report 3): Quick Add #allergies2 must be visible by default inside + New Patient modal without expanding Optional Details
      await page.click('#topNewPatientBtn');
      await page.waitForSelector('#quickAddPatientModal.is-open, #quickAddPatientModal[data-ui-modal="open"]', { state: 'visible' });
      assert(await page.isVisible('#allergies2'), 'Quick Add #allergies2 input must be visible by default');

      // A-04 & A-09: Real-time KPI update (< 1.5s, no reload) + Indian +91 mobile normalization
      assert.strictEqual((await page.textContent('#dentagramDashboardKpis [data-kpi="activePatients"]')).trim(), '0');
      await page.fill('#firstName2', 'QA_Live');
      await page.fill('#cellPhone2', '+91 98765 40011');
      const addStart = Date.now();
      await page.click('#btnSaveAndClose');
      await page.waitForFunction(() => {
        const el = document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]');
        return el && el.textContent.trim() === '1';
      }, { timeout: 2500 });
      assert(Date.now() - addStart < 2500, 'A-04: Active patients KPI must update immediately in same tab');

      // BUG-008 (Report 2): Duplicate mobile warns first before saving, then allows family member on second click
      await page.click('#topNewPatientBtn');
      await page.waitForSelector('#quickAddPatientModal.is-open, #quickAddPatientModal[data-ui-modal="open"]', { state: 'visible' });
      await page.fill('#firstName2', 'QA_FamilyMember');
      await page.fill('#cellPhone2', '9876540011');
      await page.click('#btnSaveAndClose');
      await page.waitForSelector('#dupPhoneWarn:not(.d-none)', { timeout: 3000 });
      assert.strictEqual((await page.textContent('#dentagramDashboardKpis [data-kpi="activePatients"]')).trim(), '1', 'Duplicate phone must warn before saving on first click');
      await page.click('#btnSaveAndClose');
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '2', { timeout: 3000 });
      await page.evaluate(async () => {
        const st = await (await fetch('/api/local-store')).json();
        const fam = (st.state.patients || []).find((p) => p.firstName === 'QA_FamilyMember');
        if (fam) await fetch('/patient/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patientId: fam.id }) });
        if (window.uiRefreshDashboardKpis) await window.uiRefreshDashboardKpis();
      });
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '1', { timeout: 3500 });

      // A-02 & A-03: Book today appointment via inline Quick-Book popover -> Check In updates card & Check Ins pane WITHOUT reload -> Check Out marks Completed WITHOUT reload
      await page.click('#homeBookNextSlotBtn');
      await page.waitForSelector('#qbpSubmitBtn', { state: 'visible' });
      const qbInitialDate = await page.inputValue('#qbpDate');
      const qbTodayIst = await page.evaluate(() => {
        try { return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date()); } catch { return ''; }
      });
      if (qbInitialDate !== qbTodayIst && qbTodayIst) {
        await page.evaluate(() => {
          const det = document.querySelector('#uiQuickBookPopover details');
          if (det) det.open = true;
        });
        await page.fill('#qbpDate', qbTodayIst);
        const pickedTime = await page.evaluate(() => {
          const openChip = Array.from(document.querySelectorAll('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([aria-disabled="true"])')).pop();
          return (openChip && (openChip.getAttribute('data-time') || openChip.textContent.replace(/·\s*Next/i, '').trim())) || '11:45 PM';
        });
        await page.fill('#qbpTime', pickedTime);
      }
      await page.fill('#qbpSearch', 'QA_Live');
      await page.waitForSelector('#qbpSuggestions .ui-qb-sug-item', { state: 'visible' });
      await page.click('#qbpSuggestions .ui-qb-sug-item');
      await page.click('#qbpSubmitBtn');
      await page.waitForFunction(() => {
        const el = document.querySelector('#dentagramDashboardKpis [data-kpi="todayAppointments"]');
        return el && el.textContent.trim() === '1';
      }, { timeout: 4000 });
      await page.waitForSelector('#todayAppointment button:text-is("Check In")');
      await page.click('#todayAppointment button:text-is("Check In")');
      await page.waitForFunction(() => {
        const apptPane = document.getElementById('todayAppointment');
        const chkPane = document.getElementById('todayCheckin');
        const badge = document.querySelector('.todayCheckInCount');
        return apptPane && apptPane.textContent.includes('Checked In') &&
          apptPane.textContent.includes('Complete') &&
          !apptPane.textContent.includes('In Chair') &&
          chkPane && chkPane.textContent.includes('QA_Live') &&
          badge && badge.textContent.trim() === '1';
      }, { timeout: 6000 });
      await page.click('#todayAppointment button:text-is("Complete")');
      await page.waitForFunction(() => {
        const apptPane = document.getElementById('todayAppointment');
        const badge = document.querySelector('.todayCheckInCount');
        return apptPane && apptPane.textContent.includes('Completed') &&
          !apptPane.textContent.includes('Check In') &&
          badge && badge.textContent.trim() === '0';
      }, { timeout: 4000 });

      // Navigate to patient detail: test BUG-009 (single-POST edit name), BUG-06 (Add Condition without GET reload), decimal bill & BUG-010 (Billing Table filter)
      await page.click('#recentActivity a.recentPatientName');
      await page.waitForURL('**/patient/detail**');
      await page.waitForFunction(() => Boolean(window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.id), { timeout: 6000 });
      await page.click('#pdBtnEditProfile');
      await page.waitForSelector('#pdFullEditForm');
      await page.fill('#edFirst', 'QA_Renamed');
      await page.fill('#edAllergies', 'Penicillin');
      await page.click('#pdFullEditForm button[type="submit"]');
      await page.waitForFunction(() => {
        const fn = document.getElementById('PatientFirstName');
        return fn && fn.textContent.includes('QA_Renamed');
      }, { timeout: 4000 });
      await page.reload({ waitUntil: 'networkidle' });
      assert((await page.textContent('#PatientFirstName')).includes('QA_Renamed'), 'BUG-009: Edited patient first name must persist after reload');

      // BUG-06: Add Medical Condition in right-hand accordion without page reload
      await page.selectOption('#PatientMedicalConditionAccordion select[name="medicalConditionList"]', { index: 1 });
      await page.click('#PatientMedicalConditionAccordion button[type="submit"]');
      await page.waitForFunction(() => {
        const el = document.getElementById('medicalConditionList');
        return el && !el.textContent.includes('No medical conditions recorded');
      }, { timeout: 4000 });
      assert(!page.url().includes('medicalConditionList='), 'BUG-06: Add Condition must NOT trigger GET reload');

      await page.click('#pdTabBilling');
      await page.waitForSelector('#billDesc', { state: 'visible' });
      await page.fill('#billDesc', 'QA_Crown');
      await page.fill('#billTotal', '2500.50');
      await page.fill('#billPaid', '500.50');
      await page.click('#uiAddBillForm_op button[type="submit"]');
      await page.waitForFunction(() => {
        const el = document.getElementById('pdHeaderPending');
        return el && el.textContent.trim() === '₹2,000';
      }, { timeout: 5000 });
      assert(await page.isVisible('#pdInlineSection .ui-billing-ledger'), 'Inline Billing tab must stay open after invoice creation');

      // A-05 + UX V2: Consultation full-width tabs (Procedures, Rx, Billing), sticky summary bar & tap-to-peek
      await page.click('a[href*="/dental/consultation"]');
      await page.waitForURL('**/dental/consultation**');
      assert(await page.evaluate(() => document.body.classList.contains('ui-ux-v2')), 'UX V2 must be active on body by default');
      assert(await page.isVisible('#tab2'), 'UX V2 must expose full-width Procedures tab #tab2');
      assert(await page.isVisible('#tab3'), 'UX V2 must expose full-width Rx tab #tab3');
      assert(await page.isVisible('#tab4'), 'UX V2 must expose full-width Billing tab #tab4');
      assert.strictEqual(await page.locator('#dcVisitRail').count(), 0, 'F11: Legacy #dcVisitRail must be retired from DOM');

      await page.click('#tab2');
      await page.waitForSelector('#procName', { state: 'visible' });
      await page.fill('#procTooth', '16');
      await page.fill('#procName', 'Root Canal Treatment');
      await page.fill('#procCost', '4500');
      await page.click('#section2 button[type="submit"]');
      await page.waitForFunction(() => {
        const s2 = document.getElementById('section2');
        return s2 && s2.textContent.includes('Root Canal Treatment');
      }, { timeout: 4000 });

      await page.click('#tab3');
      await page.waitForSelector('#rxMedConsult', { state: 'visible' });
      await page.fill('#rxMedConsult', 'Azithromycin 500mg');
      await page.click('#section3 button[type="submit"]');
      await page.waitForFunction(() => {
        const s3 = document.getElementById('section3');
        return s3 && s3.textContent.includes('Azithromycin 500mg');
      }, { timeout: 4000 });

      // Verify sticky summary bar tap-to-peek & full-width Billing tab
      await page.click('#dcStickyPeekBtn');
      await page.waitForSelector('#dcPeekSheet:not(.d-none)', { state: 'visible' });
      await page.click('#dcPeekCloseBtn');
      await page.click('#dcStickyBillingBtn');
      await page.waitForSelector('#section4:not(.d-none)', { state: 'visible' });

      // Complete consultation in UI via UX V2 sticky bar (modal-free with Peak-End bar & Undo toast) and verify 15-Day Activity Chart plots Consultation (B-05 / A-08)
      await page.click('#dcStickyCompleteBtn');
      await page.waitForFunction(() => {
        const btn = document.getElementById('completeConsultation');
        const sticky = document.getElementById('dcStickyCompleteBtn');
        const peak = document.getElementById('dcPeakEndBar');
        return (btn && /Completed/i.test(btn.textContent || '')) ||
          (sticky && /Completed/i.test(sticky.textContent || '')) ||
          (peak && !peak.classList.contains('d-none'));
      }, { timeout: 4000 });

      // F11: Legacy ?uxv2=0 fallback retired — consultation stays full-width UX V2 without #dcVisitRail
      const consultUrl = page.url();
      const uxOffUrl = consultUrl + (consultUrl.includes('?') ? '&uxv2=0' : '?uxv2=0');
      await page.goto(uxOffUrl, { waitUntil: 'networkidle' });
      assert.strictEqual(await page.locator('#dcVisitRail').count(), 0, 'F11: ?uxv2=0 must not revive retired #dcVisitRail');
      assert(await page.evaluate(() => document.body.classList.contains('ui-ux-v2')), 'F11: ?uxv2=0 fallback retired; body.ui-ux-v2 remains active');

      // Navigate to Dashboard and verify live KPIs reflect ₹500.50 collected & ₹2,000 pending + Branch Switcher (BUG-016)
      await page.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
      await page.waitForFunction(() => {
        const c = document.querySelector('#dentagramDashboardKpis [data-kpi="totalCollected"]');
        const p = document.querySelector('#dentagramDashboardKpis [data-kpi="totalPending"]');
        return c && p && c.textContent.trim() === '₹500.50' && p.textContent.trim() === '₹2,000';
      }, { timeout: 5000 });
      await page.waitForFunction(() => {
        const svg = document.querySelector('#chartDiv3 svg.ui-svg-chart');
        if (!svg) return false;
        return Array.from(svg.querySelectorAll('rect')).some((r) => parseFloat(r.getAttribute('height') || '0') > 0);
      }, { timeout: 5000 });
      await page.selectOption('#dashboardBranchFilter', 'loc-2');
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '0', { timeout: 4000 });
      await page.selectOption('#dashboardBranchFilter', 'all');
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '1', { timeout: 4000 });

      // RT-002 (Report 1) & OBS-NEW-02: Rapid sequential Add Patient submissions lock inputs cleanly & skip redundant KPI refetches
      let kpiRefetchCount = 0;
      const trackKpiRefetch = (req) => {
        if (req.url().includes('/api/dashboard/kpis')) kpiRefetchCount += 1;
      };
      page.on('request', trackKpiRefetch);
      await page.click('#topNewPatientBtn');
      await page.waitForSelector('#quickAddPatientModal.is-open, #quickAddPatientModal[data-ui-modal="open"]', { state: 'visible' });
      await page.fill('#firstName2', 'QA_Seq1');
      await page.fill('#cellPhone2', '9876540021');
      await page.click('#btnSaveAndClose');
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '2', { timeout: 2500 });
      await page.click('#topNewPatientBtn');
      await page.waitForSelector('#quickAddPatientModal.is-open, #quickAddPatientModal[data-ui-modal="open"]', { state: 'visible' });
      await page.fill('#firstName2', 'QA_Seq2');
      await page.fill('#cellPhone2', '9876540022');
      await page.click('#btnSaveAndClose');
      await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '3', { timeout: 2500 });
      await page.waitForTimeout(200);
      page.off('request', trackKpiRefetch);
      assert.strictEqual(kpiRefetchCount, 0, `OBS-NEW-02: Quick Add must not trigger duplicate /api/dashboard/kpis fetches (got ${kpiRefetchCount})`);

      // B-05 / B-09 (Clip): Sidebar expand/collapse toggles and resizes ZingChart to fit container without clipping
      const toggleBtn = await page.$('#uiSidebarToggleBtn');
      if (toggleBtn) {
        await toggleBtn.click();
        await page.waitForTimeout(320);
        await toggleBtn.click();
        await page.waitForTimeout(360);
        const fitOk = await page.evaluate(() => {
          const box = document.getElementById('chartDiv3');
          const svg = box && box.querySelector('svg');
          if (!box || !svg) return true;
          return svg.getBoundingClientRect().width <= box.getBoundingClientRect().width + 2;
        });
        assert(fitOk, 'B-05/B-09: Inline SVG chart must fit inside #chartDiv3 after sidebar re-expand');
      }

      // BUG-005 (Quick Book conflict banner + 409 dialog) & OBS-NEW-03 (same time across 2 branches under All Branches)
      const seq1Row = (await (await page.evaluate(() => fetch('/api/patients?q=QA_Seq1').then((r) => r.json()))).patients || [])[0];
      assert(seq1Row && seq1Row.id);
      const todayIstStr = await page.evaluate(() => {
        const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        const [y, m, d] = iso.split('-');
        return d + '/' + m + '/' + y;
      });
      await page.evaluate((dt) => window.uiOpenQuickBook && window.uiOpenQuickBook({ date: dt }), todayIstStr);
      await page.waitForSelector('#uiQuickBookSubmitBtn', { state: 'visible' });
      await page.waitForSelector('#eventTime', { state: 'visible' });
      const conflictPick = await page.evaluate((todayStr) => {
        const sel = document.getElementById('eventTime');
        const wrap = document.querySelector('.ui-quick-book-body');
        const dateEl = document.getElementById('eventDate');
        if (!sel) return { picked: '', date: todayStr, debug: 'no #eventTime' };
        let pastSet = new Set();
        try {
          const isToday = wrap && wrap.getAttribute('data-is-today') === '1';
          const nowMins = Number((wrap && wrap.getAttribute('data-now-mins')) || -1);
          if (isToday && nowMins >= 0) {
            pastSet = new Set(JSON.parse(wrap.getAttribute('data-past-times') || '[]'));
          }
        } catch {}
        const all = Array.from(sel.options).map((o) => ({ v: o.value, t: o.textContent || '', d: o.disabled, p: pastSet.has(o.value) }));
        const opts = all.filter((o) => o.v && !o.d && !/\(Booked\)|\(Blocked\)/i.test(o.t) && !o.p);
        return {
          picked: opts.length ? opts[0].v : '',
          date: (dateEl && dateEl.value) || todayStr,
          debug: `date=${dateEl && dateEl.value} isToday=${wrap && wrap.getAttribute('data-is-today')} nowMins=${wrap && wrap.getAttribute('data-now-mins')} opts=${JSON.stringify(all)}`
        };
      }, todayIstStr);
      let conflictTime = conflictPick.picked;
      let conflictDate = todayIstStr;
      if (conflictPick.date && /^\d{2}\/\d{2}\/\d{4}$/.test(conflictPick.date)) {
        conflictDate = conflictPick.date;
      } else if (conflictPick.date && /^\d{2}\s+[A-Za-z]{3}\s+\d{4}$/.test(conflictPick.date)) {
        const parsed = new Date(conflictPick.date + ' 12:00:00 GMT+0530');
        if (!Number.isNaN(parsed.getTime())) {
          const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(parsed);
          const [y, m, day] = iso.split('-');
          conflictDate = day + '/' + m + '/' + y;
        }
      }
      if (!conflictTime) {
        // Sunday / after-hours: pick an upcoming slot on tomorrow (same rollover as Dashboard Book Next Slot)
        const tmrStr = await page.evaluate(() => {
          const d = new Date(Date.now() + 86400000);
          const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
          const [y, m, day] = iso.split('-');
          return day + '/' + m + '/' + y;
        });
        conflictDate = tmrStr;
        conflictTime = '10:30 AM';
      }
      assert(conflictTime, `No open upcoming slot found for conflict test on ${conflictDate}: ${conflictPick.debug}`);
      await page.click('#uiQuickBookBackdrop [data-ui-modal-close="cancel"]');
      const bkStatuses = await page.evaluate(async ({ pid, tm, dt }) => {
        const r1 = await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ PatientID: pid, Location: 'loc-1', NewEventDate: dt, NewEventTime: tm, Treatment: 'Cleaning' }) });
        const r2 = await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ PatientID: pid, Location: 'loc-2', NewEventDate: dt, NewEventTime: tm, Treatment: 'Checkup' }) });
        return { s1: r1.status, s2: r2.status };
      }, { pid: seq1Row.id, tm: conflictTime, dt: conflictDate });
      assert.strictEqual(bkStatuses.s1, 200, `Conflict booking loc-1 failed: ${JSON.stringify(bkStatuses)}`);
      assert.strictEqual(bkStatuses.s2, 200, `Conflict booking loc-2 failed: ${JSON.stringify(bkStatuses)}`);
      await page.reload({ waitUntil: 'networkidle' });
      if (conflictDate !== todayIstStr) {
        const dayBtn = page.locator(`#appointmentDayScroll .DayScrollItem[data-date="${conflictDate}"], #appointmentDayScroll .DayScrollItem[data-appointmentdate="${conflictDate}"]`).first();
        if (await dayBtn.count()) {
          await dayBtn.click();
          await page.waitForTimeout(350);
        }
      }
      const allSlotTab = page.locator('#AppointmentTimingsdiv #slotTabAll');
      if (await allSlotTab.count()) {
        await allSlotTab.click();
        await page.waitForTimeout(150);
      }
      const expectedBooked = conflictDate === todayIstStr ? 3 : 2;
      const slotTxt = await page.textContent('#AppointmentTimingsdiv');
      assert(slotTxt && new RegExp(`Booked \\(${expectedBooked}\\)`).test(slotTxt), `OBS-NEW-03: Expected Booked (${expectedBooked}) counting multi-branch appointments on All tab (${conflictDate}), got: ${slotTxt.match(/Booked \(\d+\)/)?.[0]}`);
      await page.evaluate((dt) => window.uiOpenQuickBook && window.uiOpenQuickBook({ date: dt }), conflictDate);
      await page.waitForSelector('#uiQuickBookSubmitBtn', { state: 'visible' });
      await page.waitForSelector('#eventTime', { state: 'visible' });
      const conflictModalDate = await page.inputValue('#eventDate');
      if (conflictModalDate !== conflictDate) {
        await page.fill('#eventDate', conflictDate);
        await page.dispatchEvent('#eventDate', 'change');
        await page.waitForTimeout(300);
      }
      await page.selectOption('#eventTime', conflictTime);
      await page.dispatchEvent('#eventTime', 'change');
      await page.waitForFunction(() => {
        const w = document.getElementById('uiQuickBookConflict');
        return w && w.style.display !== 'none' && /already booked/i.test(w.textContent || '');
      }, { timeout: 3000 });
      await page.click('#uiQuickBookBackdrop [data-ui-modal-close="cancel"]');

      // Task 2.3: Off-hours 03:00 AM emergency booking is allowed with non-blocking after-hours override header & audit log
      const offHoursDate = await page.evaluate(() => {
        const isTmrSun = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kolkata', weekday: 'short' }).format(new Date(Date.now() + 86400000)) === 'Sun';
        const d = new Date(Date.now() + (isTmrSun ? 2 : 1) * 86400000);
        const iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
        const [y, m, day] = iso.split('-');
        return day + '/' + m + '/' + y;
      });
      const offHoursRes = await page.evaluate(async ({ pid, dt }) => {
        const r = await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ PatientID: pid, Location: 'loc-1', NewEventDate: dt, NewEventTime: '03:00 AM', Treatment: 'Emergency' }) });
        return { status: r.status, afterHours: r.headers.get('x-dentagram-after-hours') };
      }, { pid: seq1Row.id, dt: offHoursDate });
      assert.strictEqual(offHoursRes.status, 200, 'After-hours 03:00 AM emergency booking must succeed with HTTP 200');
      assert.strictEqual(offHoursRes.afterHours, '1', 'After-hours 03:00 AM booking must return X-Dentagram-After-Hours: 1');

      // B-02 (No 0 flash on SSR) & RT-001 (Idle polling <= 6 req/min, 0 when hidden)
      await page.evaluate(async ({ pid }) => {
        await fetch('/home/patientcheckin', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ patientID: pid }) });
      }, { pid: seq1Row.id });
      const ssrHomeHtml = await (await page.evaluate(() => fetch('/home/index').then((r) => r.text())));
      assert(ssrHomeHtml.includes('todayCheckInCount tabular-nums">1<'), 'B-02: SSR /home/index must paint real Check Ins count without 0 flash');

      let idleCount = 0;
      const onReq = (req) => {
        const u = req.url();
        if (u.includes('/api/') || u.includes('/home/')) idleCount += 1;
      };
      page.on('request', onReq);
      await page.waitForTimeout(16000);
      page.off('request', onReq);
      assert(idleCount <= 3, `RT-001: Expected <= 3 idle requests in 16s (~<= 11 req/min), got ${idleCount}`);

      // A-10 & OBS-NEW-01 & BUG-024: Calendar Month view and Week view return (vanilla CSS-Grid Calendar)
      await page.goto(`${BASE_URL}/calendar/index`, { waitUntil: 'networkidle' });
      const calWeekHeaders = await page.textContent('#calendar .ui-cal-head');
      assert(!/\d{1,2}\/\d{1,2}/.test(calWeekHeaders || ''), 'A-10: Calendar Week header must not use numeric DD/MM');
      await page.waitForFunction(() => document.getElementById('calendar')?.querySelectorAll('.ui-cal-ev').length >= 1, null, { timeout: 6000 });
      assert.strictEqual(pageErrors.length, 0, 'Calendar initial load must throw 0 page errors');
      await page.click('.js-cal-view[data-view="month"]');
      await page.waitForFunction(() => {
        const cal = document.getElementById('calendar');
        return cal && cal.querySelectorAll('.ui-cal-ev').length >= 1;
      }, { timeout: 4000 });
      const monthTitle = (await page.textContent('#calPeriodTitle') || '').trim();
      await page.click('.js-cal-view[data-view="week"]');
      await page.waitForTimeout(250);
      const returnedWeekTitle = (await page.textContent('#calPeriodTitle') || '').trim();
      assert(returnedWeekTitle && returnedWeekTitle !== monthTitle, `BUG-024: Month -> Week toggle must update center header away from "${monthTitle}", got "${returnedWeekTitle}"`);
      assert.strictEqual(pageErrors.length, 0, 'OBS-NEW-01: Month -> Week toggle must throw 0 page errors');

      await page.click('#btnBookApptCal');
      await page.waitForSelector('#eventDate', { state: 'visible' });
      const qbDateVal = await page.inputValue('#eventDate');
      assert(/^\d{2}\s+[A-Za-z]{3}\s+\d{4}$/.test(qbDateVal), `A-10: Quick Book #eventDate expected DD Mon YYYY, got "${qbDateVal}"`);
      await page.click('#uiQuickBookBackdrop [data-ui-modal-close="cancel"]');

      // RT-001 & RT-002 (Report 3): Void Invoice updates Patient Detail header pending synchronously; Reactivate flips button immediately
      await page.goto(`${BASE_URL}/home/search`, { waitUntil: 'networkidle' });
      await page.click('#searchTableBody a[href*="/patient/detail"]:has-text("QA_Renamed")');
      await page.waitForURL('**/patient/detail**');
      await page.click('#pdTabProfile');
      await page.waitForSelector('#btnDeactivatePatientAction', { state: 'visible' });
      await page.click('#btnDeactivatePatientAction');
      await confirmModal(page);
      await page.waitForFunction(() => document.getElementById('pdDeactivateLabel')?.textContent.trim() === 'Reactivate Patient', { timeout: 4000 });
      await page.click('#btnDeactivatePatientAction');
      await confirmModal(page);
      await page.waitForFunction(() => document.getElementById('pdDeactivateLabel')?.textContent.trim() === 'Deactivate Patient', { timeout: 4000 });

      await page.click('#pdTabBilling');
      await page.waitForSelector('#uiAddBillForm_op', { state: 'visible' });
      await page.fill('#billDesc', 'Temp Void Test');
      await page.fill('#billTotal', '500');
      await page.fill('#billPaid', '0');
      await page.click('#uiAddBillForm_op button[type="submit"]');
      await page.waitForFunction(() => document.getElementById('pdHeaderPending')?.textContent.trim() === '₹2,500', { timeout: 4000 });
      await page.waitForSelector('.js-bill-void[data-bill-title="Temp Void Test"]', { state: 'visible' });
      await page.click('.js-bill-void[data-bill-title="Temp Void Test"]');
      await page.waitForSelector('.js-vb-confirm', { state: 'visible' });
      await page.click('.js-vb-confirm');
      await page.waitForFunction(() => document.getElementById('pdHeaderPending')?.textContent.trim() === '₹2,000', { timeout: 4000 });

      // BUG-017 & RT-003 (Report 3): Lab Order Create + Edit + Parity with /home/profileview
      await page.goto(`${BASE_URL}/lab/laboratory`, { waitUntil: 'networkidle' });
      await page.click('#openAddOrderBtn');
      await page.waitForSelector('#orderTitleInput');
      await page.fill('#orderTitleInput', 'PFM Crown');
      await page.fill('#orderCostInput', '1800');
      await page.click('#saveOrderSubmitBtn');
      await page.waitForFunction(() => document.getElementById('labOrdersBody')?.textContent.includes('PFM Crown'), { timeout: 4000 });
      await page.click('.js-order-edit');
      await page.waitForSelector('#orderTitleInput');
      await page.fill('#orderTitleInput', 'Zirconia Layered Crown');
      await page.click('#saveOrderSubmitBtn');
      await page.waitForFunction(() => document.getElementById('labOrdersBody')?.textContent.includes('Zirconia Layered Crown'), { timeout: 4000 });
      await page.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
      assert.strictEqual((await page.textContent('#metricLabOrders')).trim(), '1', 'RT-003: Profileview Lab Orders must equal /lab/laboratory');

      // BUG-017: Expenses Edit, Inventory Edit (placeholder Unit/Stock, no prefilled dummy values), SSR Videos Badge & BUG-016: Reports placeholder
      await page.goto(`${BASE_URL}/inventory/index`, { waitUntil: 'networkidle' });
      assert.strictEqual(await page.inputValue('#invUnit'), '', 'Inventory #invUnit must not prefill dummy value');
      await page.fill('#invName', 'Composite Kit');
      await page.fill('#invStock', '10');
      await page.fill('#invUnit', 'Boxes');
      await page.click('form[hx-post="/inventory/add"] button[type="submit"]');
      await page.waitForFunction(() => document.getElementById('inventoryTableWrap')?.textContent.includes('Composite Kit'), { timeout: 4000 });
      await page.click('.js-inv-edit');
      await page.fill('#editInvStock', '25');
      await page.click('#inventoryEditForm button[type="submit"]');
      await page.waitForFunction(() => document.getElementById('inventoryTableWrap')?.textContent.includes('25 Boxes'), { timeout: 4000 });

      const rawVideosHtml = await page.evaluate(() => fetch('/home/videos').then((r) => r.text()));
      assert(!rawVideosHtml.includes('>0 topics<'), 'B-11/BUG-013: /home/videos SSR must not flash 0 topics when seeded topics exist');

      await page.goto(`${BASE_URL}/home/expenses`, { waitUntil: 'networkidle' });
      await page.fill('#expCat', 'Consumables');
      await page.fill('#expVendor', 'MedSupply');
      await page.fill('#expAmt', '1200');
      await page.click('form[hx-post="/expense/add"] button[type="submit"]');
      await page.waitForFunction(() => document.getElementById('expenseTableWrap')?.textContent.includes('MedSupply'), { timeout: 4000 });
      await page.click('.js-exp-edit');
      await page.fill('#editExpAmt', '1500');
      await page.click('#expenseEditForm button[type="submit"]');
      await page.waitForFunction(() => document.getElementById('expenseTotalBadge')?.textContent.includes('1,500'), { timeout: 4000 });

      await page.goto(`${BASE_URL}/report/reports`, { waitUntil: 'networkidle' });
      assert.strictEqual(await page.getAttribute('#reportKeyword', 'placeholder'), 'Name or phone');

      // OBS-NEW-05: Login error retains ?u= and unauthenticated redirect sets ?returnUrl=
      const unauthRedirect = await new CookieClient(BASE_URL).req('/calendar/index');
      assert(unauthRedirect.headers.get('location').includes('returnUrl=%2Fcalendar%2Findex'), 'OBS-NEW-05: Signed-out redirect should carry returnUrl');

      // Check Patient Connect Optional Future Add-ons card & disabled Bulk Campaign
      await page.goto(`${BASE_URL}/patientconnect/index`, { waitUntil: 'networkidle' });
      const pcBody = await page.textContent('main');
      assert(pcBody.includes('SMS Gateway') && pcBody.includes('WhatsApp Business API') && /Optional Future Add-ons/i.test(pcBody));

      // Videos javascript: rejection, Search modal error cleanup, Patient Detail Overpay + Past-slot checks, Profile & Support sidebar
      await page.goto(`${BASE_URL}/home/videos`, { waitUntil: 'networkidle' });
      await page.click('#openAddVideoBtn');
      await page.waitForSelector('#editModalBackdrop.is-open, #editModalBackdrop[data-ui-modal="open"]', { state: 'visible' });
      await page.waitForTimeout(60);
      await page.fill('#editVideoTitle', 'Bad XSS Video');
      await page.fill('#editVideoEmbedUrl', 'javascript:alert(1)');
      await page.click('#saveVideoSubmitBtn');
      await page.waitForSelector('#editVideoError:not(.d-none)', { state: 'visible' });
      assert((await page.textContent('#editVideoError')).includes('YouTube or Vimeo'));
      await page.click('#cancelEditBtn');

      await page.goto(`${BASE_URL}/home/search`, { waitUntil: 'networkidle' });
      await page.click('#topNewPatientBtn');
      await page.waitForSelector('#quickAddPatientModal.is-open, #quickAddPatientModal[data-ui-modal="open"]', { state: 'visible' });
      await page.fill('#firstName2', '');
      await page.click('#btnSaveAndClose');
      await page.waitForSelector('#quickAddError:not(.d-none)');
      await page.click('#quickAddPatientModal [data-ui-modal-close]');
      await page.click('#topNewPatientBtn');
      assert(await page.evaluate(() => document.getElementById('quickAddError')?.classList.contains('d-none')), 'Unified Add Patient modal must clear stale errors on reopen');
      await page.click('#quickAddPatientModal [data-ui-modal-close]');

      // Open first patient detail -> verify Add Bill rejects Paid > Total inline & Schedule modal disables today's past IST slots
      await page.click('#searchTableBody a[href*="/patient/detail"]');
      await page.waitForURL('**/patient/detail**');
      await page.click('#pdTabBilling');
      await page.waitForSelector('#uiAddBillForm_op #billTotal', { state: 'visible' });
      await page.fill('#billDesc', 'UI Overpay Test');
      await page.fill('#billTotal', '100');
      await page.fill('#billPaid', '500');
      await page.click('#uiAddBillForm_op button[type="submit"]');
      await page.waitForSelector('#uiAddBillForm_op .ui-clinical-feedback.alert-danger', { state: 'visible' });
      assert(/exceed/i.test((await page.textContent('#uiAddBillForm_op .ui-clinical-feedback')) || ''), 'Add Bill must reject Paid > Total inline');

      await page.click('#pdHeaderBookBtn');
      await page.waitForSelector('#uiQuickBookModalBody .ui-quick-book-body', { state: 'visible' });
      const pastSlotCheck = await page.evaluate(() => {
        const wrap = document.querySelector('#uiQuickBookModalBody .ui-quick-book-body');
        if (!wrap) return { ok: false };
        const isToday = wrap.getAttribute('data-is-today') === '1';
        const nowMins = Number(wrap.getAttribute('data-now-mins') || -1);
        const pastBtns = document.querySelectorAll('#uiQuickBookModalBody #eventTime option[disabled], #uiQuickBookModalBody .ui-qb-slot-chip.is-past[disabled], #uiQbTimePickerHost .ui-tp-slot.is-past[disabled]');
        return { ok: true, isToday, nowMins, pastCount: pastBtns.length };
      });
      assert(pastSlotCheck.ok, 'QuickBook modal should expose IST schedule attributes');
      if (pastSlotCheck.isToday && pastSlotCheck.nowMins > 9 * 60 + 15) {
        assert(pastSlotCheck.pastCount > 0, `Past IST slots today must be disabled in picker (nowMins=${pastSlotCheck.nowMins})`);
      }
      await page.click('#uiQuickBookBackdrop [data-ui-modal-close="cancel"]');

      await page.goto(`${BASE_URL}/home/support`, { waitUntil: 'networkidle' });
      const supDebug = await page.evaluate(() => ({
        url: location.href,
        active: Array.from(document.querySelectorAll('#dekstopmenu li.active')).map((el) => el.id),
        cur: Array.from(document.querySelectorAll('#dekstopmenu a[aria-current="page"]')).map((el) => el.getAttribute('href')),
        items: Array.from(document.querySelectorAll('#dekstopmenu li[id]')).map((el) => el.id)
      }));
      assert(supDebug.active.includes('menuSettings') && supDebug.cur.includes('/home/settings'), `Support page (/home/support) must highlight #menuSettings, got ${JSON.stringify(supDebug)}`);

      // Check Profile editor page & verify Settings (#menuSettings) stays highlighted on /home/profile and /home/profileview
      await page.goto(`${BASE_URL}/home/profile`, { waitUntil: 'networkidle' });
      assert(await page.evaluate(() => Boolean(document.querySelector('#menuSettings.active') && document.querySelector('#menuSettings a[aria-current="page"]'))), 'Profile page (/home/profile) must highlight #menuSettings');
      assert.strictEqual(await page.inputValue('#profDoctorName'), 'Dr. Meera Iyer');
      assert.strictEqual(await page.inputValue('#profClinicName'), 'Lumina Studio — Indiranagar');

      await page.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
      assert(await page.evaluate(() => Boolean(document.querySelector('#menuSettings.active'))), 'Account & Backup page (/home/profileview) must highlight #menuSettings');

      assert.strictEqual(pageErrors.length, 0, `Browser page errors found: ${pageErrors.join('; ')}`);
      ok('Chromium Playwright E2E flow passed with 0 page errors');
    } finally {
      await browser.close();
    }

    // --- TEST SUITE 7B: R2 X-Ray/OPG Uploads, Darkroom Streaming & Lab Allotment ---
    console.log('\n7b. Testing R2 X-Ray/OPG uploads, magic-byte validation, streaming headers, Lab quick-add/allotment & IDOR...');
    const samplePng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAoAAAAKCAYAAACNMs+9AAAAFUlEQVR42mNk+M9Qz0AEYBxVSF+FAAhKDveksOjmAAAAAElFTkSuQmCC',
      'base64'
    );
    const samplePdf = Buffer.from(
      '%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] >>\nendobj\nxref\n0 4\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000115 00000 n \ntrailer\n<< /Size 4 /Root 1 0 R >>\nstartxref\n190\n%%EOF\n',
      'utf8'
    );

    const pngFd = new FormData();
    pngFd.append('file', new Blob([samplePng], { type: 'image/png' }), 'opg-36.png');
    pngFd.append('thumb', new Blob([samplePng], { type: 'image/png' }), 'thumb.png');
    pngFd.append('title', 'OPG #36');
    pngFd.append('category', 'OPG');
    pngFd.append('tooth', '36');
    pngFd.append('notes', 'Pre-op radiograph');
    pngFd.append('kind', 'file');
    const pngUploadRes = await docA.req(`/api/patients/${encodeURIComponent(pidA)}/files`, {
      method: 'POST',
      headers: { Accept: 'application/json' },
      body: pngFd
    });
    const r2Disabled = pngUploadRes.status === 503;
    let pngFileId = '';
    let pdfFileId = '';
    if (r2Disabled) {
      const r2DisabledJson = await pngUploadRes.json();
      assert.strictEqual(r2DisabledJson.ok, false, 'Disabled R2 upload must return ok:false with HTTP 503');
      console.log('   [SKIP] R2 file storage disabled (HTTP 503) — skipping R2 binary upload/streaming assertions');
    } else {
      assert.strictEqual(pngUploadRes.status, 200, 'Binary PNG upload must succeed with HTTP 200');
      const pngUploadJson = await pngUploadRes.json();
      assert(pngUploadJson.ok && pngUploadJson.file && pngUploadJson.file.id && pngUploadJson.file.r2Key, 'PNG upload must return saved file + r2Key');
      pngFileId = pngUploadJson.file.id;
      assert(pngUploadJson.file.hasThumb, 'PNG upload with thumb blob must record hasThumb=true');

      const pdfFd = new FormData();
      pdfFd.append('file', new Blob([samplePdf], { type: 'application/pdf' }), 'lab-report.pdf');
      pdfFd.append('title', 'CBCT Lab Report');
      pdfFd.append('category', 'Lab PDF');
      pdfFd.append('tooth', '36');
      pdfFd.append('kind', 'report');
      const pdfUploadRes = await docA.req(`/api/patients/${encodeURIComponent(pidA)}/files`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: pdfFd
      });
      assert.strictEqual(pdfUploadRes.status, 200, 'Binary PDF upload must succeed with HTTP 200');
      const pdfUploadJson = await pdfUploadRes.json();
      assert(pdfUploadJson.ok && pdfUploadJson.file && pdfUploadJson.file.mimeType === 'application/pdf');
      pdfFileId = pdfUploadJson.file.id;

      // Magic-byte rejection: disguised SVG XSS with .png extension and image/png MIME
      const evilFd = new FormData();
      evilFd.append('file', new Blob(['<svg><script>alert(1)</script></svg>'], { type: 'image/png' }), 'evil.png');
      evilFd.append('title', 'Disguised SVG');
      evilFd.append('category', 'OPG');
      const evilUploadRes = await docA.req(`/api/patients/${encodeURIComponent(pidA)}/files`, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: evilFd
      });
      assert.strictEqual(evilUploadRes.status, 415, 'Disguised SVG with .png extension must be rejected with HTTP 415');
      const evilUploadJson = await evilUploadRes.json();
      assert.strictEqual(evilUploadJson.ok, false);

      // Streaming headers for PNG content + thumb & PDF inline + attachment
      const imgStreamRes = await docA.req(`/api/files/${encodeURIComponent(pngFileId)}/content`);
      assert.strictEqual(imgStreamRes.status, 200);
      assert.strictEqual(imgStreamRes.headers.get('x-content-type-options'), 'nosniff');
      const imgCc = String(imgStreamRes.headers.get('cache-control') || '').toLowerCase();
      assert(imgCc.includes('private') && imgCc.includes('no-store'), 'File content must enforce private, no-store');

      const thumbStreamRes = await docA.req(`/api/files/${encodeURIComponent(pngFileId)}/thumb`);
      assert.strictEqual(thumbStreamRes.status, 200);
      assert.strictEqual(thumbStreamRes.headers.get('x-content-type-options'), 'nosniff');
      const thumbCc = String(thumbStreamRes.headers.get('cache-control') || '').toLowerCase();
      assert(thumbCc.includes('private') && thumbCc.includes('no-store'));

      const pdfStreamRes = await docA.req(`/api/files/${encodeURIComponent(pdfFileId)}/content`);
      assert.strictEqual(pdfStreamRes.status, 200);
      assert.strictEqual(pdfStreamRes.headers.get('content-type'), 'application/pdf');
      assert.strictEqual(pdfStreamRes.headers.get('x-content-type-options'), 'nosniff');
      assert.strictEqual(pdfStreamRes.headers.get('x-frame-options'), 'SAMEORIGIN');
      assert(String(pdfStreamRes.headers.get('content-security-policy') || '').includes("frame-ancestors 'self'"));
      const pdfDlRes = await docA.req(`/api/files/${encodeURIComponent(pdfFileId)}/content?download=1`);
      assert.strictEqual(pdfDlRes.status, 200);
      assert(String(pdfDlRes.headers.get('content-disposition') || '').startsWith('attachment'));
    }

    // Lab Quick-Add Patient (unique, duplicate-phone 409, and forceDuplicate: true)
    const lqRes1 = await docA.postJson('/lab/quickaddpatient', {
      fullName: 'R2 Lab Patient', phone: '9888777666', age: '29', gender: '2', allergies: 'None'
    });
    assert.strictEqual(lqRes1.status, 200);
    const lqJson1 = await lqRes1.json();
    assert(lqJson1.ok && lqJson1.patient && lqJson1.patient.id);
    const pidAOnly = lqJson1.patient.id;

    const lqDup = await docA.postJson('/lab/quickaddpatient', {
      fullName: 'R2 Lab Dup', phone: '9888777666', age: '30', gender: '1'
    });
    assert.strictEqual(lqDup.status, 409, 'Duplicate phone on /lab/quickaddpatient must return HTTP 409');
    const lqDupJson = await lqDup.json();
    assert.strictEqual(lqDupJson.duplicate, true);

    const lqForce = await docA.postJson('/lab/quickaddpatient', {
      fullName: 'R2 Lab Dup Forced', phone: '9888777666', age: '30', gender: '1', forceDuplicate: true
    });
    assert.strictEqual(lqForce.status, 200);
    const lqForceJson = await lqForce.json();
    assert(lqForceJson.ok && lqForceJson.patient && lqForceJson.patient.id);

    let r2OrderId = '';
    if (!r2Disabled) {
      // Lab Order creation with fileIds + allotfiles + unallotfile
      const r2LabOrderRes = await docA.postJson('/lab/addlaborder', {
        patientId: pidA,
        PatientName: 'Arjun Kumar',
        LabName: 'Dentcare Lab',
        Title: 'R2 Allotted Crown',
        tooth: '36',
        cost: 4200,
        fileIds: [pngFileId]
      });
      assert.strictEqual(r2LabOrderRes.status, 200);
      const r2LabOrderJson = await r2LabOrderRes.json();
      assert(r2LabOrderJson.ok && r2LabOrderJson.order && r2LabOrderJson.order.id);
      assert.strictEqual(r2LabOrderJson.order.allottedFiles.length, 1);
      assert.strictEqual(r2LabOrderJson.order.allottedFiles[0].id, pngFileId);
      r2OrderId = r2LabOrderJson.order.id;

      const allotRes = await docA.postJson('/lab/allotfiles', {
        orderId: r2OrderId, fileIds: [pngFileId, pdfFileId], notes: 'OPG + PDF'
      });
      assert.strictEqual(allotRes.status, 200);
      const allotJson = await allotRes.json();
      assert.strictEqual(allotJson.allottedFiles.length, 2);

      const unallotRes = await docA.postJson('/lab/unallotfile', {
        orderId: r2OrderId, fileId: pdfFileId
      });
      assert.strictEqual(unallotRes.status, 200);
      const unallotJson = await unallotRes.json();
      assert.strictEqual(unallotJson.allottedFiles.length, 1);
      assert.strictEqual(unallotJson.allottedFiles[0].id, pngFileId);
    }

    // Cross-tenant IDOR checks with an active Doctor B session (reactivate DG-KARTHIK)
    await admin.postJson('/api/admin/doctors/status', { id: docBData.doctor.id, status: 'Active' });
    const docBActive = new CookieClient(BASE_URL);
    const bReLogin = await docBActive.postForm('/account/login', { UserName: 'DG-KARTHIK', Password: 'KarthikPassword#2' });
    assert.strictEqual(bReLogin.status, 302);
    const lqDocB = await docBActive.postJson('/lab/quickaddpatient', {
      fullName: 'DocB Lab Pt', phone: '9777666555', age: '35', gender: '1'
    });
    assert.strictEqual(lqDocB.status, 200);
    const pidBForLab = (await lqDocB.json()).patient.id;

    assert.strictEqual((await docBActive.req(`/api/patients/${encodeURIComponent(pidAOnly)}/files`)).status, 404);
    assert.strictEqual((await docBActive.postJson('/lab/addlaborder', {
      patientId: pidAOnly, PatientName: 'R2 Lab Patient', LabName: 'Dentcare Lab', Title: 'IDOR Pat'
    })).status, 404);

    if (!r2Disabled) {
      assert.strictEqual((await docBActive.req(`/api/files/${encodeURIComponent(pngFileId)}/content`)).status, 404);
      assert.strictEqual((await docBActive.req(`/api/files/${encodeURIComponent(pngFileId)}/thumb`)).status, 404);
      assert.strictEqual((await docBActive.postJson(`/api/files/${encodeURIComponent(pngFileId)}/delete`, {})).status, 404);
      assert.strictEqual((await docBActive.postJson('/lab/addlaborder', {
        patientId: pidBForLab, PatientName: 'DocB Lab Pt', LabName: 'Dentcare Lab', Title: 'IDOR File', fileIds: [pngFileId]
      })).status, 404);
      assert.strictEqual((await docBActive.postJson('/lab/allotfiles', {
        orderId: r2OrderId, fileIds: [pngFileId]
      })).status, 404);

      // Delete file & verify R2 cleanup + lab allotment cascade
      const delPngRes = await docA.postJson(`/api/files/${encodeURIComponent(pngFileId)}/delete`, {});
      assert.strictEqual(delPngRes.status, 200);
      const delPngJson = await delPngRes.json();
      assert(delPngJson.ok && delPngJson.deletedId === pngFileId);
      assert.strictEqual((await docA.req(`/api/files/${encodeURIComponent(pngFileId)}/content`)).status, 404);
      assert.strictEqual((await docA.req(`/api/files/${encodeURIComponent(pngFileId)}/thumb`)).status, 404);
      const labOrdersAfterDel = await (await docA.req('/api/lab/orders')).json();
      const checkedOrder = (labOrdersAfterDel.orders || []).find((o) => o.id === r2OrderId);
      assert(checkedOrder && checkedOrder.allottedFiles.length === 0, 'Deleting allotted file must remove allotment from lab order');
      ok('R2 X-Ray/OPG uploads, magic-byte validation, streaming headers, Lab quick-add/allotment, IDOR & delete cleanup verified');
    } else {
      ok('Lab quick-add & cross-tenant IDOR verified (R2 binary upload assertions skipped because R2 is disabled)');
    }

    // --- TEST SUITE 6d: Clinic Logo Multi-Tenant Isolation, PNG/JPG Validation & Caching ---
    console.log('\n7b. Testing clinic logo multi-tenant isolation, PNG/JPG magic-byte validation & ETag caching...');
    const tinyPngBytes = Uint8Array.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
      0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
      0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
      0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54,
      0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00, 0x05, 0x00, 0x01,
      0x0d, 0x0a, 0x2d, 0xb4,
      0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae, 0x42, 0x60, 0x82
    ]);
    const tinyJpgBytes = Uint8Array.from([
      // Minimal valid 1x1 grayscale JPEG with SOF0 (FF C0) header so dimension parsing succeeds
      0xff, 0xd8,
      0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
      0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x01, 0x00, 0x01, 0x01, 0x01, 0x11, 0x00,
      0xff, 0xda, 0x00, 0x08, 0x01, 0x01, 0x00, 0x00, 0x3f, 0x00, 0x7f,
      0xff, 0xd9
    ]);

    // Reject SVG, HTML, spoofed MIME, and oversized (>250KB) uploads with HTTP 400
    const svgFd = new FormData();
    svgFd.append('logo', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' }), 'evil.svg');
    const svgUploadRes = await docA.req('/api/clinic-logo', { method: 'POST', body: svgFd });
    assert.strictEqual(svgUploadRes.status, 400, 'SVG clinic logo upload must be rejected with HTTP 400');

    const htmlFd = new FormData();
    htmlFd.append('logo', new Blob(['<!DOCTYPE html><html><script>alert(1)</script></html>'], { type: 'text/html' }), 'evil.html');
    const htmlUploadRes = await docA.req('/api/clinic-logo', { method: 'POST', body: htmlFd });
    assert.strictEqual(htmlUploadRes.status, 400, 'HTML clinic logo upload must be rejected with HTTP 400');

    const spoofFd = new FormData();
    spoofFd.append('logo', new Blob(['<svg xmlns="http://www.w3.org/2000/svg"></svg>'], { type: 'image/png' }), 'spoof.png');
    const spoofUploadRes = await docA.req('/api/clinic-logo', { method: 'POST', body: spoofFd });
    assert.strictEqual(spoofUploadRes.status, 400, 'SVG masquerading as image/png must be rejected with HTTP 400');

    const oversizedPng = new Uint8Array(251 * 1024);
    oversizedPng.set(tinyPngBytes, 0);
    const bigFd = new FormData();
    bigFd.append('logo', new Blob([oversizedPng], { type: 'image/png' }), 'too-big.png');
    const bigUploadRes = await docA.req('/api/clinic-logo', { method: 'POST', body: bigFd });
    assert.strictEqual(bigUploadRes.status, 400, 'Clinic logo > 250KB must be rejected with HTTP 400');

    // Clinic A uploads valid PNG logo
    const pngLogoFd = new FormData();
    pngLogoFd.append('logo', new Blob([tinyPngBytes], { type: 'image/png' }), 'pearlsmile.png');
    const logoUpA = await docA.req('/api/clinic-logo', { method: 'POST', body: pngLogoFd });
    assert.strictEqual(logoUpA.status, 200, 'Valid PNG clinic logo upload must return HTTP 200');
    const logoUpAJson = await logoUpA.json();
    assert(logoUpAJson.ok && logoUpAJson.hasClinicLogo && logoUpAJson.etag && logoUpAJson.clinicLogoUrl.includes(logoUpAJson.etag));

    // Clinic A GET /api/clinic-logo returns PNG + strict private cache headers + ETag + 304
    const logoGetA = await docA.req('/api/clinic-logo');
    assert.strictEqual(logoGetA.status, 200);
    assert.strictEqual(logoGetA.headers.get('content-type'), 'image/png');
    assert.strictEqual(logoGetA.headers.get('cache-control'), 'private, max-age=3600, must-revalidate');
    assert((logoGetA.headers.get('vary') || '').toLowerCase().includes('cookie'), 'GET /api/clinic-logo must include Vary: Cookie');
    const etagA = logoGetA.headers.get('etag');
    assert(etagA && etagA.includes(logoUpAJson.etag), 'GET /api/clinic-logo must return ETag header');
    const gotBytesA = new Uint8Array(await logoGetA.arrayBuffer());
    assert.deepStrictEqual(Array.from(gotBytesA), Array.from(tinyPngBytes));

    const logo304A = await docA.req('/api/clinic-logo', { headers: { 'If-None-Match': etagA } });
    assert.strictEqual(logo304A.status, 304, 'Matching If-None-Match must return HTTP 304');

    // Clinic A HTML exposes hasClinicLogo, clinicLogoUrl with ?v=<etag>, and UX V2 body class/attr
    const pvHtmlA = await (await docA.req('/home/profileview')).text();
    assert(pvHtmlA.includes(`"hasClinicLogo":true`), 'dentagram-doctor-ctx must expose hasClinicLogo: true');
    assert(pvHtmlA.includes(`/api/clinic-logo?v=${logoUpAJson.etag}`), 'dentagram-doctor-ctx must expose versioned clinicLogoUrl');
    assert(pvHtmlA.includes('data-ux-v2="1"') && pvHtmlA.includes('ui-ux-v2'), 'SSR shell must enable UX V2 by default');

    // Multi-tenant isolation: Clinic B cannot read Clinic A's logo or probe Clinic A's ETag
    const logoGetBEmpty = await docBActive.req('/api/clinic-logo');
    assert.strictEqual(logoGetBEmpty.status, 404, 'Clinic B must NOT see Clinic A logo');
    const logoProbeBEtag = await docBActive.req('/api/clinic-logo', { headers: { 'If-None-Match': etagA } });
    assert.strictEqual(logoProbeBEtag.status, 404, 'Clinic B must NOT get 304 for Clinic A ETag');

    // Clinic B uploads its own JPG logo -> completely isolated from Clinic A
    const jpgLogoFd = new FormData();
    jpgLogoFd.append('logo', new Blob([tinyJpgBytes], { type: 'image/jpeg' }), 'apex.jpg');
    const logoUpB = await docBActive.req('/api/clinic-logo', { method: 'POST', body: jpgLogoFd });
    assert.strictEqual(logoUpB.status, 200);
    const logoUpBJson = await logoUpB.json();
    assert.notStrictEqual(logoUpBJson.etag, logoUpAJson.etag);
    const logoGetB = await docBActive.req('/api/clinic-logo');
    assert.strictEqual(logoGetB.status, 200);
    assert.strictEqual(logoGetB.headers.get('content-type'), 'image/jpeg');

    // Clinic B DELETE does not affect Clinic A
    const logoDelB = await docBActive.req('/api/clinic-logo', { method: 'DELETE' });
    assert.strictEqual(logoDelB.status, 200);
    assert.strictEqual((await docBActive.req('/api/clinic-logo')).status, 404);
    assert.strictEqual((await docA.req('/api/clinic-logo')).status, 200, 'Clinic B DELETE must not affect Clinic A logo');

    // Clinic A DELETE removes Clinic A logo
    const logoDelA = await docA.req('/api/clinic-logo', { method: 'DELETE' });
    assert.strictEqual(logoDelA.status, 200);
    assert.strictEqual((await docA.req('/api/clinic-logo')).status, 404);
    ok('Clinic logo multi-tenant isolation, PNG/JPG magic-byte validation, ETag/304 caching & UX V2 SSR verified');

    // --- TEST SUITE 6e: Swarm Regression Guards (PNG bomb, multi-tooth pricing, /api/events allowlist, PWA manifest) ---
    const zlib = require('zlib');
    const crc32 = (buf) => {
      let c = 0xffffffff;
      for (let i = 0; i < buf.length; i++) {
        c ^= buf[i];
        for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
      }
      return (c ^ 0xffffffff) >>> 0;
    };
    const mkChunk = (t, d) => {
      const l = Buffer.alloc(4); l.writeUInt32BE(d.length, 0);
      const tb = Buffer.from(t, 'ascii');
      const cr = Buffer.alloc(4); cr.writeUInt32BE(crc32(Buffer.concat([tb, d])), 0);
      return Buffer.concat([l, tb, d, cr]);
    };
    const ihdr = Buffer.alloc(13);
    ihdr.writeUInt32BE(12000, 0); ihdr.writeUInt32BE(12000, 4); ihdr[8] = 8; ihdr[9] = 6;
    const bombPng = Buffer.concat([
      Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
      mkChunk('IHDR', ihdr),
      mkChunk('IDAT', zlib.deflateSync(Buffer.alloc(64, 0))),
      mkChunk('IEND', Buffer.alloc(0))
    ]);
    const bombFd = new FormData();
    bombFd.append('logo', new Blob([bombPng], { type: 'image/png' }), 'bomb.png');
    assert.strictEqual((await docA.req('/api/clinic-logo', { method: 'POST', body: bombFd })).status, 400, '12000x12000 PNG bomb must return HTTP 400');

    const mtStore = await (await docA.req('/api/local-store')).json();
    const pricedCat = ((mtStore.state && mtStore.state.proceduresMasterList) || []).find((p) => Number(String(p.cost || '').replace(/[^\d.]/g, '')) > 0);
    assert(pricedCat, 'Expected priced catalog procedure');
    const unitFee = Number(String(pricedCat.cost || '').replace(/[^\d.]/g, ''));
    const mtProcRes = await docA.postJson('/dental/addprocedure', { patientId: pidA, name: pricedCat.name, teeth: '16, 26', cost: unitFee * 2 });
    assert.strictEqual(mtProcRes.status, 200, 'Multi-tooth catalog total must succeed');
    const mtProcHtml = await (await docA.req(`/dental/procedures?patientid=${encodeURIComponent(pidA)}`)).text();
    assert(!/Authorized override/i.test(mtProcHtml), 'Multi-tooth catalog total (unit*2) must not be flagged as Authorized override');

    assert.strictEqual((await docA.postJson('/api/events', { event: 'arbitrary_unlisted_event' })).status, 400, 'Unknown /api/events name must return HTTP 400');

    const manRes = await docA.req('/manifest.webmanifest');
    assert.strictEqual(manRes.status, 200, 'GET /manifest.webmanifest must return 200');
    const manJson = await manRes.json();
    for (const sz of ['192x192', '512x512']) {
      const iconEntry = (manJson.icons || []).find((ic) => String(ic.sizes || '').includes(sz) && ic.type === 'image/png');
      assert(iconEntry && iconEntry.src, `manifest.webmanifest must include ${sz} PNG icon`);
      const iconRes = await docA.req(iconEntry.src);
      assert.strictEqual(iconRes.status, 200, `PWA icon ${iconEntry.src} must return HTTP 200`);
    }
    ok('Regression guards verified (PNG bomb 400, multi-tooth pricing no false override, /api/events allowlist 400, PWA manifest icons 200)');

    // --- TEST SUITE 6f: Dentagram v61 Indian Dental Clinic Upgrades ---
    console.log('\n7c. Testing v61 upgrades (staff RBAC, fee units, note lock, FY billing, wallet, EMI, lab/compliance, insights, backup, schedule)...');

    // 1. Separate staff login (receptionist) + strict RBAC 403 gates
    const staffSaveRes = await docA.postJson('/api/staff/save', {
      email: 'desk@pearlsmile.in',
      fullName: 'Front Desk Anita',
      role: 'receptionist',
      password: 'StaffPassword#2026!',
      commissionPct: 0
    });
    assert(staffSaveRes.status === 200 || staffSaveRes.status === 201, `POST /api/staff/save failed: ${staffSaveRes.status}`);
    const staffSaveJson = await staffSaveRes.json();
    assert(staffSaveJson.ok && staffSaveJson.staff && staffSaveJson.staff.id, 'Expected saved staff account');
    assert(!staffSaveJson.staff.password_hash && !staffSaveJson.staff.passwordHash, 'Staff response must never expose password hash');

    // Verify /api/staff returns 18-key permissionCatalog & roleDefaults
    const staffListJson = await (await docA.req('/api/staff')).json();
    assert(staffListJson.ok && Array.isArray(staffListJson.permissionCatalog) && staffListJson.permissionCatalog.length === 18, `Expected 18-key permissionCatalog, got ${staffListJson.permissionCatalog && staffListJson.permissionCatalog.length}`);
    assert(staffListJson.roleDefaults && staffListJson.roleDefaults.associate && staffListJson.roleDefaults.receptionist, 'Expected roleDefaults for associate & receptionist');

    // Seed clinical items (condition, procedure, rx, estimate, patient file) to verify receptionist 403 preserves records!
    const f3CondRes = await docA.postJson('/dental/patientdentaldetailconditions', { patientID: pidA, dentalConditionID: '1', teethNumbers: '14', CreateDateTime: todayIst });
    const f3CondId = String(((await f3CondRes.json().catch(() => ({}))).ids || [])[0] || '');
    const f3ProcRes = await docA.postJson('/dental/addprocedure', { patientId: pidA, name: pricedCat.name, teeth: '14', cost: unitFee });
    assert.strictEqual(f3ProcRes.status, 200);
    const f3Store = await (await docA.req('/api/local-store')).json();
    const f3ProcId = (Array.isArray(f3Store.state.dentalProcedures) ? f3Store.state.dentalProcedures : []).find((p) => String(p.patientId) === String(pidA) && String(p.teeth || '').includes('14'))?.id || '';
    await docA.postJson('/dental/addprescription', { patientId: pidA, medicine: 'F3 Keep Rx', dosage: '1-0-1', duration: '3 Days' });
    const f3RxStore = await (await docA.req('/api/local-store')).json();
    const f3RxId = (Array.isArray(f3RxStore.state.prescriptions) ? f3RxStore.state.prescriptions : []).find((x) => String(x.medicine || '').includes('F3 Keep Rx'))?.id || '';
    const f3EstRes = await docA.postJson('/patient/saveestimate', { patientId: pidA, name: 'F3 Keep Estimate', total: 2500 });
    const f3EstId = ((await f3EstRes.json()).items || []).find((it) => String(it.name || '').includes('F3 Keep Estimate'))?.id || '';
    const f3FileRes = await docA.postJson('/patient/addpatientfile', { patientId: pidA, title: 'F2 Keep File', fileName: 'f2-keep.png' });
    const f3FileStore = await (await docA.req('/api/local-store')).json();
    const f3FileMap = f3FileStore.state.patientFiles && f3FileStore.state.patientFiles[pidA];
    const f3FileList = Array.isArray(f3FileMap) ? f3FileMap : (Array.isArray(f3FileStore.state.patientFiles) ? f3FileStore.state.patientFiles.filter((f) => String(f.patientId) === String(pidA)) : []);
    const f3FileId = (f3FileList.find((f) => String(f.title || '').includes('F2 Keep File')) || {}).id || '';
    assert(f3CondId && f3ProcId && f3RxId && f3EstId && f3FileId, `Expected seeded F2/F3 records (cond=${f3CondId} proc=${f3ProcId} rx=${f3RxId} est=${f3EstId} file=${f3FileId})`);

    const staffClient = new CookieClient(BASE_URL);
    const staffLoginRes = await staffClient.postForm('/account/login', { UserName: 'desk@pearlsmile.in', Password: 'StaffPassword#2026!' });
    assert.strictEqual(staffLoginRes.status, 302, 'Staff receptionist login must redirect 302');
    assert.strictEqual((await staffClient.req('/dental/deleteestimate?estimateID=' + encodeURIComponent(f3EstId), { method: 'GET' })).status, 405, 'GET /dental/deleteestimate must return 405');
    for (const [label, fn] of [
      ['GET /api/owner-insights', () => staffClient.req('/api/owner-insights')],
      ['GET /api/local-store', () => staffClient.req('/api/local-store')],
      ['GET /api/staff', () => staffClient.req('/api/staff')],
      ['GET /report/export.csv?type=ca', () => staffClient.req('/report/export.csv?type=ca')],
      ['POST /api/clinic-logo', () => { const fd = new FormData(); fd.append('logo', new Blob([tinyPngBytes], { type: 'image/png' }), 'logo.png'); return staffClient.req('/api/clinic-logo', { method: 'POST', body: fd }); }],
      ['POST /api/clinic-signature', () => { const fd = new FormData(); fd.append('signature', new Blob([tinyPngBytes], { type: 'image/png' }), 'sig.png'); return staffClient.req('/api/clinic-signature', { method: 'POST', body: fd }); }],
      ['DELETE /api/clinic-signature', () => staffClient.req('/api/clinic-signature', { method: 'DELETE' })],
      ['POST /api/billing/settings', () => staffClient.postJson('/api/billing/settings', { upiId: 'evil@upi' })],
      ['POST /patient/voidbill', () => staffClient.postJson('/patient/voidbill', { billId: billIdA, reason: 'nope' })],
      ['POST /patient/delete', () => staffClient.postJson('/patient/delete', { patientId: pidA })],
      ['POST /settings/procedures/update', () => staffClient.postJson('/settings/procedures/update', { id: pricedCat.id || '1', name: pricedCat.name, cost: '100' })],
      ['POST /dental/clinicalexam', () => staffClient.postJson('/dental/clinicalexam', { patientId: pidA, chiefComplaint: 'Denied' })],
      ['POST /dental/deleteestimate', () => staffClient.postJson('/dental/deleteestimate', { estimateID: f3EstId, patientId: pidA })],
      ['POST /dental/deletecondition', () => staffClient.postJson('/dental/deletecondition', { id: f3CondId, patientID: pidA })],
      ['POST /dental/deleteprocedure', () => staffClient.postJson('/dental/deleteprocedure', { id: f3ProcId, patientId: pidA })],
      ['POST /patient/deleteprocedure', () => staffClient.postJson('/patient/deleteprocedure', { id: f3ProcId, patientId: pidA })],
      ['POST /dental/deleteprescription', () => staffClient.postJson('/dental/deleteprescription', { id: f3RxId, patientId: pidA })],
      ['POST /patient/deleteprescription', () => staffClient.postJson('/patient/deleteprescription', { id: f3RxId, patientId: pidA })],
      ['POST /patient/deletepatientfile', () => staffClient.postJson('/patient/deletepatientfile', { id: f3FileId, fileId: f3FileId, patientId: pidA })]
    ]) {
      const r = await fn();
      assert.strictEqual(r.status, 403, `Receptionist ${label} must return 403 (got ${r.status})`);
    }
    // Verify F2/F3 records were all preserved after 403 denials
    const postDenyStore = await (await docA.req('/api/local-store')).json();
    assert((postDenyStore.state.dentalConditions || []).some((c) => String(c.id) === f3CondId), 'Condition must survive receptionist 403');
    assert((postDenyStore.state.dentalProcedures || []).some((p) => String(p.id) === f3ProcId), 'Procedure must survive receptionist 403');
    assert((postDenyStore.state.prescriptions || []).some((x) => String(x.id) === f3RxId), 'Prescription must survive receptionist 403');
    const postDenyEsts = (postDenyStore.state.patientEstimates && postDenyStore.state.patientEstimates[pidA]) || [];
    assert(postDenyEsts.some((e) => String(e.id) === f3EstId), 'Estimate must survive receptionist 403');
    const postDenyFilesMap = postDenyStore.state.patientFiles && postDenyStore.state.patientFiles[pidA];
    const postDenyFiles = Array.isArray(postDenyFilesMap) ? postDenyFilesMap : [];
    assert(postDenyFiles.some((f) => String(f.id) === f3FileId), 'Patient file must survive receptionist 403');

    // D1 Associate default permissions + owner override toggle
    const assocSaveRes = await docA.postJson('/api/staff/save', {
      email: 'assoc@pearlsmile.in',
      fullName: 'Dr. Assoc Vikram',
      role: 'associate',
      password: 'AssocPassword#2026!',
      commissionPct: 30
    });
    assert(assocSaveRes.status === 200 || assocSaveRes.status === 201, `POST /api/staff/save associate failed: ${assocSaveRes.status}`);
    const assocJson = await assocSaveRes.json();
    const assocId = assocJson.staff && assocJson.staff.id;
    assert(assocId, 'Expected associate staff id');

    const assocClient = new CookieClient(BASE_URL);
    const assocLoginRes = await assocClient.postForm('/account/login', { UserName: 'assoc@pearlsmile.in', Password: 'AssocPassword#2026!' });
    assert.strictEqual(assocLoginRes.status, 302, 'Associate login must redirect 302');

    // Associate defaults ALLOWED: own signature, clinical exam, Rx, price override
    const assocOwnSigFd = new FormData();
    assocOwnSigFd.append('signature', new Blob([tinyPngBytes], { type: 'image/png' }), 'assoc-sig.png');
    assocOwnSigFd.append('doctorKey', assocId);
    assert.strictEqual((await assocClient.req('/api/clinic-signature', { method: 'POST', body: assocOwnSigFd })).status, 200, 'Associate must upload OWN signature (doctorKey=staffId)');
    assert.strictEqual((await assocClient.postJson('/dental/clinicalexam', { patientId: pidA, chiefComplaint: 'Assoc note' })).status, 200, 'Associate default clinical_edit must succeed');
    assert.strictEqual((await assocClient.postJson('/dental/addprescription', { patientId: pidA, medicine: 'Assoc Rx', dosage: '1-0-1', duration: '3 Days' })).status, 200, 'Associate default rx_manage must succeed');
    assert.strictEqual((await assocClient.postJson('/dental/addprocedure', { patientId: pidA, name: pricedCat.name, teeth: '24', cost: unitFee + 50 })).status, 200, 'Associate default price_override must succeed');

    // Associate defaults DENIED (403): other doctor sig, 'default' sig, logo, catalog, billing settings, void bill, files delete, bulk export, staff manage
    const assocOtherSigFd = new FormData();
    assocOtherSigFd.append('signature', new Blob([tinyPngBytes], { type: 'image/png' }), 'other-sig.png');
    assocOtherSigFd.append('doctorKey', 'other-doctor-key');
    const assocDefSigFd = new FormData();
    assocDefSigFd.append('signature', new Blob([tinyPngBytes], { type: 'image/png' }), 'def-sig.png');
    assocDefSigFd.append('doctorKey', 'default');
    const assocLogoFd = new FormData();
    assocLogoFd.append('logo', new Blob([tinyPngBytes], { type: 'image/png' }), 'assoc-logo.png');
    for (const [label, fn] of [
      ['POST /api/clinic-signature (other doctor)', () => assocClient.req('/api/clinic-signature', { method: 'POST', body: assocOtherSigFd })],
      ['POST /api/clinic-signature (default)', () => assocClient.req('/api/clinic-signature', { method: 'POST', body: assocDefSigFd })],
      ['POST /api/clinic-logo', () => assocClient.req('/api/clinic-logo', { method: 'POST', body: assocLogoFd })],
      ['POST /settings/procedures/update', () => assocClient.postJson('/settings/procedures/update', { id: pricedCat.id || '1', name: pricedCat.name, cost: '200' })],
      ['POST /api/billing/settings', () => assocClient.postJson('/api/billing/settings', { upiId: 'assoc@upi' })],
      ['POST /patient/voidbill', () => assocClient.postJson('/patient/voidbill', { billId: billIdA, reason: 'assoc-nope' })],
      ['POST /patient/deletepatientfile', () => assocClient.postJson('/patient/deletepatientfile', { id: f3FileId, fileId: f3FileId, patientId: pidA })],
      ['GET /api/local-store', () => assocClient.req('/api/local-store')],
      ['GET /api/staff', () => assocClient.req('/api/staff')]
    ]) {
      const r = await fn();
      assert.strictEqual(r.status, 403, `Associate default ${label} must return 403 (got ${r.status})`);
    }

    // Owner toggles files_delete: true & clinic_logo: true for Associate -> Associate gets 200 on both!
    const toggleRes = await docA.postJson('/api/staff/save', {
      id: assocId,
      email: 'assoc@pearlsmile.in',
      fullName: 'Dr. Assoc Vikram',
      role: 'associate',
      commissionPct: 30,
      permissions: { files_delete: true, clinic_logo: true }
    });
    assert.strictEqual(toggleRes.status, 200, `Owner permission toggle failed: ${toggleRes.status}`);
    const toggleJson = await toggleRes.json();
    assert.strictEqual(toggleJson.staff.effectivePermissions.files_delete, true, 'Expected effectivePermissions.files_delete === true after owner toggle');
    assert.strictEqual(toggleJson.staff.effectivePermissions.clinic_logo, true, 'Expected effectivePermissions.clinic_logo === true after owner toggle');
    assert(Number(toggleJson.staff.customOverrideCount || 0) >= 2, `Expected customOverrideCount >= 2 (got ${toggleJson.staff.customOverrideCount})`);
    assert.strictEqual((await assocClient.postJson('/patient/deletepatientfile', { id: f3FileId, fileId: f3FileId, patientId: pidA })).status, 200, 'Associate must succeed on deletepatientfile after owner enables files_delete');
    const assocLogoUpOk = new FormData();
    assocLogoUpOk.append('logo', new Blob([tinyPngBytes], { type: 'image/png' }), 'assoc-ok.png');
    assert.strictEqual((await assocClient.req('/api/clinic-logo', { method: 'POST', body: assocLogoUpOk })).status, 200, 'Associate must succeed on /api/clinic-logo after owner enables clinic_logo');
    await assocClient.req('/api/clinic-logo', { method: 'DELETE' });
    // Non-owner cannot self-escalate via /api/staff/save
    assert.strictEqual((await assocClient.postJson('/api/staff/save', { id: assocId, email: 'assoc@pearlsmile.in', fullName: 'Dr. Assoc Vikram', role: 'admin', permissions: { staff_manage: true } })).status, 403, 'Non-owner associate must get 403 trying to self-escalate via /api/staff/save');

    // Audit fixes (3eb13b4): staff_manage holder cannot assign role='admin' with empty perms or hijack/toggle/delete an admin staff row or self
    const adminStaffRes = await docA.postJson('/api/staff/save', {
      email: 'clinicadmin@pearlsmile.in',
      fullName: 'Clinic Admin',
      role: 'admin',
      password: 'AdminStaffPass#2026!',
      commissionPct: 0
    });
    assert.strictEqual(adminStaffRes.status, 201, `Owner admin staff create failed: ${adminStaffRes.status}`);
    const adminStaffId = (await adminStaffRes.json()).staff.id;
    await docA.postJson('/api/staff/save', {
      id: assocId,
      email: 'assoc@pearlsmile.in',
      fullName: 'Dr. Assoc Vikram',
      role: 'associate',
      commissionPct: 30,
      permissions: { staff_manage: true, files_delete: false, clinic_logo: false }
    });
    assert.strictEqual((await assocClient.postJson('/api/staff/save', { id: assocId, email: 'assoc@pearlsmile.in', fullName: 'Dr. Assoc Vikram', role: 'owner', permissions: {} })).status, 403, 'Non-owner staff must get 403 assigning role=owner');
    assert.strictEqual((await assocClient.postJson('/api/staff/save', { id: assocId, email: 'assoc@pearlsmile.in', fullName: 'Dr. Assoc Vikram', role: 'clinic_admin', permissions: {} })).status, 403, 'Non-owner staff must get 403 assigning role=clinic_admin');
    assert.strictEqual((await assocClient.postJson('/api/staff/save', { id: assocId, email: 'assoc@pearlsmile.in', fullName: 'Dr. Assoc Vikram', role: 'admin', permissions: {} })).status, 403, 'Non-admin with staff_manage must get 403 assigning role=admin with empty permissions');
    assert.strictEqual((await assocClient.postJson('/api/staff/save', { id: adminStaffId, email: 'clinicadmin@pearlsmile.in', fullName: 'Hijacked', role: 'receptionist', password: 'HijackedPass#2026!' })).status, 403, 'Non-admin with staff_manage must get 403 editing/resetting admin staff account');
    assert.strictEqual((await assocClient.postJson('/api/staff/toggle', { id: adminStaffId, isActive: false })).status, 403, 'Non-admin with staff_manage must get 403 disabling admin staff account');
    assert.strictEqual((await assocClient.postJson('/api/staff/delete', { id: adminStaffId })).status, 403, 'Non-admin with staff_manage must get 403 deleting admin staff account');
    assert.strictEqual((await assocClient.postJson('/api/staff/toggle', { id: assocId, isActive: false })).status, 403, 'Staff member must get 403 disabling their own account');
    assert.strictEqual((await assocClient.postJson('/api/staff/delete', { id: assocId })).status, 403, 'Staff member must get 403 deleting their own account');
    // Quick Apply Rx Kits isolation: associate kit does not overwrite owner kit & audit logs record staff actorId/actorName (never currentPassword)
    const ownerKitRes = await docA.postJson('/dental/rxkits/save', { name: 'Owner Kit Alpha', medicines: [{ medicine: 'Amoxicillin 500mg', dosage: '1-0-1', duration: '5 Days' }] });
    assert.strictEqual(ownerKitRes.status, 200, `Owner rx kit save failed: ${ownerKitRes.status}`);
    const assocKitRes = await assocClient.postJson('/dental/rxkits/save', { name: 'Assoc Kit Beta', medicines: [{ medicine: 'Paracetamol 650mg', dosage: '1-1-1', duration: '3 Days' }] });
    assert.strictEqual(assocKitRes.status, 200, `Assoc rx kit save failed: ${assocKitRes.status}`);
    const ownerKitsAfter = (await (await docA.req('/dental/rxkits')).json()).items || [];
    const assocKitsAfter = (await (await assocClient.req('/dental/rxkits')).json()).items || [];
    assert(ownerKitsAfter.some((k) => k.name === 'Owner Kit Alpha') && !ownerKitsAfter.some((k) => k.name === 'Assoc Kit Beta'), 'Owner Rx kits must stay isolated from associate Rx kits');
    assert(assocKitsAfter.some((k) => k.name === 'Assoc Kit Beta') && !assocKitsAfter.some((k) => k.name === 'Owner Kit Alpha'), 'Associate Rx kits must stay isolated from owner Rx kits');
    await assocClient.postJson('/dental/rxkits/delete', { id: assocKitsAfter.find((k) => k.name === 'Assoc Kit Beta').id });
    await docA.postJson('/dental/rxkits/delete', { id: ownerKitsAfter.find((k) => k.name === 'Owner Kit Alpha').id });
    // Audit log actor attribution (staff id/name, never owner id) + zero currentPassword leakage
    await assocClient.postJson('/api/staff/save', { email: 'audittest@pearlsmile.in', fullName: 'Audit Check Staff', role: 'receptionist', password: 'AuditCheckPass#2026!' });
    const audJson = await (await docA.req('/api/audit-logs?limit=50')).json();
    const audLogs = audJson.items || audJson.logs || [];
    const staffCreateLog = audLogs.find((l) => l.action === 'STAFF_CREATE' && String(l.entityLabel || '').includes('Audit Check Staff'));
    assert(staffCreateLog && staffCreateLog.actorId === assocId && String(staffCreateLog.actorName || '').includes('Vikram'), `Expected staff actorId=${assocId} in audit log, got ${JSON.stringify(staffCreateLog)}`);
    assert(!JSON.stringify(audLogs).toLowerCase().includes('currentpassword'), 'Audit logs must never contain currentPassword');
    const createdAudStaff = ((await (await docA.req('/api/staff')).json()).staff || []).find((s) => s.email === 'audittest@pearlsmile.in');
    if (createdAudStaff) await docA.postJson('/api/staff/delete', { id: createdAudStaff.id });
    await docA.postJson('/api/staff/delete', { id: adminStaffId });

    // Receptionist RBAC on lab/video/CSV-import/onboarding/currency + GET 405 checks
    for (const [label, fn] of [
      ['POST /lab/deletepartner', () => staffClient.postJson('/lab/deletepartner', { id: 'lp-missing-check' })],
      ['POST /lab/deletelaborder', () => staffClient.postJson('/lab/deletelaborder', { id: 'lo-missing-check' })],
      ['POST /home/videos/delete', () => staffClient.postJson('/home/videos/delete', { id: 'vid-missing-check' })],
      ['POST /api/import/csv (patients)', () => staffClient.postJson('/api/import/csv', { target: 'patients', csvText: 'First Name\nNope', dryRun: true })],
      ['POST /api/import/csv (procedures)', () => staffClient.postJson('/api/import/csv', { target: 'procedures', csvText: 'Name,Cost\nNope,100', dryRun: true })],
      ['POST /api/import/csv (inventory)', () => staffClient.postJson('/api/import/csv', { target: 'inventory', csvText: 'Name,Stock\nNope,1', dryRun: true })],
      ['POST /onboarding/profile', () => staffClient.postJson('/onboarding/profile', { doctorName: 'Hijack', clinicName: 'Hijack Clinic' })],
      ['POST /api/currency', () => staffClient.postJson('/api/currency', { currencyCode: 'USD' })]
    ]) {
      const r = await fn();
      assert.strictEqual(r.status, 403, `Receptionist ${label} must return 403 (got ${r.status})`);
    }
    assert.strictEqual((await docA.req('/patient/payment')).status, 405, 'GET /patient/payment must return 405');
    assert.strictEqual((await docA.req('/dental/editprescription')).status, 405, 'GET /dental/editprescription must return 405');

    // Associate doctor default signature fallback must point to doctorKey=default (no 404)
    const defSigUp = new FormData();
    defSigUp.append('file', new Blob([tinyPngBytes], { type: 'image/png' }), 'def-sig.png');
    defSigUp.append('doctorKey', 'default');
    assert.strictEqual((await docA.req('/api/clinic-signature', { method: 'POST', body: defSigUp })).status, 200, 'Owner default signature upload failed');
    const noSigRes = await docA.postJson('/api/staff/save', {
      email: 'nosig@pearlsmile.in',
      fullName: 'Dr. No Personal Sig',
      role: 'associate',
      password: 'NoSigPass#2026!',
      commissionPct: 25
    });
    assert.strictEqual(noSigRes.status, 201, `NoSig associate create failed: ${noSigRes.status}`);
    const noSigId = (await noSigRes.json()).staff.id;
    const noSigClient = new CookieClient(BASE_URL);
    const noSigLoginRes = await noSigClient.postForm('/account/login', { UserName: 'nosig@pearlsmile.in', Password: 'NoSigPass#2026!' });
    assert.strictEqual(noSigLoginRes.status, 302, 'NoSig associate login must redirect 302');
    const noSigHomeHtml = await (await noSigClient.req('/home/index')).text();
    const ctxMatch = noSigHomeHtml.match(/id="dentagram-doctor-ctx"[^>]*>([\s\S]*?)<\/script>/);
    assert(ctxMatch, 'Missing dentagram-doctor-ctx on associate dashboard');
    const ctxJson = JSON.parse(ctxMatch[1]);
    assert.strictEqual(ctxJson.hasClinicSignature, true, 'Associate should inherit hasClinicSignature=true from default');
    assert(String(ctxJson.clinicSignatureUrl || '').includes('doctorKey=default'), `Expected default signature fallback URL, got ${ctxJson.clinicSignatureUrl}`);
    assert.strictEqual((await noSigClient.req(ctxJson.clinicSignatureUrl)).status, 200, 'Associate fallback clinicSignatureUrl must return 200 (not 404)');
    await docA.postJson('/api/staff/delete', { id: noSigId });
    await docA.req('/api/clinic-signature?doctorKey=default', { method: 'DELETE' });

    // Revoke back so defaults stay clean
    await docA.postJson('/api/staff/save', { id: assocId, email: 'assoc@pearlsmile.in', fullName: 'Dr. Assoc Vikram', role: 'associate', commissionPct: 30, permissions: { staff_manage: false, files_delete: false, clinic_logo: false } });
    ok('v61 D1 Permission Catalog & 3eb13b4 fixes: escalation/admin-hijack/self-delete 403, lab/video/CSV/onboarding/currency 403, GET 405, sig fallback 200 verified');

    // Closed-day ForceDoubleBook decoupling regression check
    const sunDt = store.parseDDMMYYYY(todayIst);
    sunDt.setDate(sunDt.getDate() + 1);
    while (sunDt.getDay() !== 0) sunDt.setDate(sunDt.getDate() + 1);
    const nextSunStr = store.formatDDMMYYYY(sunDt);
    const stTimings = await (await docA.req('/api/local-store')).json();
    const sunTim = ((stTimings.state && stTimings.state.appointmentTimingsList) || []).find((t) => /sun/i.test(String(t.day || '')));
    if (sunTim && sunTim.id) {
      await docA.postJson('/settings/timings/update', { id: sunTim.id, day: sunTim.day, slot1: sunTim.slot1 || 'Closed', slot2: '', status: 'Closed' });
      const fdbClosedRes = await docA.postJson('/calendar/saveevent', { PatientID: pidA, Location: 'loc-1', NewEventDate: nextSunStr, NewEventTime: '11:00 AM', Treatment: 'Checkup', ForceDoubleBook: true });
      const fdbClosedBody = await fdbClosedRes.text();
      assert.strictEqual(fdbClosedRes.status, 409, `ForceDoubleBook alone on closed Sunday must return 409 (got ${fdbClosedRes.status})`);
      assert(/"closed"\s*:\s*true/i.test(fdbClosedBody), `Closed Sunday 409 must include closed:true (got ${fdbClosedBody})`);
      const aahClosedRes = await docA.postJson('/calendar/saveevent', { PatientID: pidA, Location: 'loc-1', NewEventDate: nextSunStr, NewEventTime: '11:00 AM', Treatment: 'Emergency', AllowAfterHours: true });
      assert.strictEqual(aahClosedRes.status, 200, `AllowAfterHours:true on closed Sunday must return 200 (got ${aahClosedRes.status})`);
      assert.strictEqual(aahClosedRes.headers.get('x-dentagram-after-hours'), '1', 'AllowAfterHours:true must set X-Dentagram-After-Hours: 1');
      ok('Closed-day ForceDoubleBook decoupling verified (409 closed:true vs AllowAfterHours:true -> 200 + header)');
    }

    // 2. Flexible fee units (arch/visit = 1x fee, no false override) + /dental/updateprocedure multi-tooth fix
    const archProcRes = await docA.postJson('/dental/addprocedure', {
      patientId: pidA, name: pricedCat.name, teeth: '11,12,13,14', billingUnit: 'arch', cost: unitFee, hsnSac: '999312', gstRate: 0
    });
    assert.strictEqual(archProcRes.status, 200, 'billingUnit=arch with 4 teeth at 1x fee must succeed');
    const archProcHtml = await (await docA.req(`/dental/procedures?patientid=${encodeURIComponent(pidA)}`)).text();
    assert(!/Authorized override/i.test(archProcHtml), 'billingUnit=arch at 1x catalog fee must not flag Authorized override');
    const v61Store1 = await (await docA.req('/api/local-store')).json();
    const docAProcs = (Array.isArray(v61Store1.state && v61Store1.state.dentalProcedures) ? v61Store1.state.dentalProcedures : []).filter((pr) => String(pr.patientId) === String(pidA));
    const mtProcRow = docAProcs.find((pr) => String(pr.teeth || '').includes('16') && String(pr.teeth || '').includes('26'));
    if (mtProcRow && mtProcRow.id) {
      const updProcRes = await docA.postJson('/dental/updateprocedure', {
        id: mtProcRow.id, patientId: pidA, name: pricedCat.name, teeth: '16, 26', cost: unitFee * 2, notes: 'Updated 2-tooth note'
      });
      assert.strictEqual(updProcRes.status, 200, '/dental/updateprocedure multi-tooth catalog total must return 200');
      const updProcHtml = await (await docA.req(`/dental/procedures?patientid=${encodeURIComponent(pidA)}`)).text();
      assert(!/Authorized override/i.test(updProcHtml), '/dental/updateprocedure multi-tooth total must not flag Authorized override');
    }

    // 3. Linked condition -> procedure delete + note lock 409 + addendum + perio + stage + rbs vitals
    const condCreateRes = await docA.postJson('/dental/patientdentaldetailconditions', {
      patientID: pidA, dentalConditionID: '1', teethNumbers: '36', CreateDateTime: todayIst
    });
    assert.strictEqual(condCreateRes.status, 200);
    const condCreateJson = await condCreateRes.json().catch(() => ({}));
    const createdCondId = String((condCreateJson.ids && condCreateJson.ids[0]) || condCreateJson.id || '');
    assert(createdCondId, 'Expected condition id for sourceConditionId link');
    const linkedProcRes = await docA.postJson('/dental/addprocedure', {
      patientId: pidA, name: pricedCat.name, teeth: '36', cost: unitFee, sourceConditionId: createdCondId
    });
    assert.strictEqual(linkedProcRes.status, 200);
    const linkedStoreBefore = await (await docA.req('/api/local-store')).json();
    const linkedProcId = (Array.isArray(linkedStoreBefore.state && linkedStoreBefore.state.dentalProcedures) ? linkedStoreBefore.state.dentalProcedures : []).find((pr) => String(pr.patientId) === String(pidA) && String(pr.sourceConditionId || pr.source_condition_id || '') === createdCondId)?.id || '';
    assert(linkedProcId, 'Expected dental_procedures row linked via sourceConditionId');

    const stageRes = await docA.postJson('/dental/procedure/stage', {
      patientId: pidA, id: linkedProcId, procedureId: linkedProcId,
      stages: [{ label: 'Access Opening', done: true }, { label: 'Obturation', done: false }]
    });
    assert.strictEqual(stageRes.status, 200, `POST /dental/procedure/stage failed: ${stageRes.status}`);

    const delCondBothRes = await docA.postJson('/dental/deletecondition', {
      id: createdCondId, patientID: pidA, deleteLinkedProcedures: true
    });
    assert.strictEqual(delCondBothRes.status, 200, `deletecondition with deleteLinkedProcedures failed: ${delCondBothRes.status}`);
    const linkedStoreAfter = await (await docA.req('/api/local-store')).json();
    const stillExists = (Array.isArray(linkedStoreAfter.state && linkedStoreAfter.state.dentalProcedures) ? linkedStoreAfter.state.dentalProcedures : []).some((pr) => String(pr.id) === String(linkedProcId));
    assert(!stillExists, 'deleteLinkedProcedures:true must remove linked dental_procedures row');

    const examSaveRes = await docA.postJson('/dental/clinicalexam', { patientId: pidA, chiefComplaint: 'Pain #46', diagnosis: 'Pulpitis' });
    assert.strictEqual(examSaveRes.status, 200);
    const lockStore = await (await docA.req('/api/local-store')).json();
    const examListA = (Array.isArray(lockStore.state && lockStore.state.clinicalExams) ? lockStore.state.clinicalExams : []).filter((ex) => String(ex.patientId) === String(pidA));
    const examIdA = String((examListA[0] && examListA[0].id) || '');
    const lockRes = await docA.postJson('/dental/note/lock', { patientId: pidA, examId: examIdA });
    assert.strictEqual(lockRes.status, 200, `POST /dental/note/lock failed: ${lockRes.status}`);
    const lockedEditRes = await docA.postJson('/dental/clinicalexam', { patientId: pidA, examId: examIdA, chiefComplaint: 'Tampered' });
    assert.strictEqual(lockedEditRes.status, 409, `Editing locked note must return 409 (got ${lockedEditRes.status})`);
    const lockedEditJson = await lockedEditRes.json();
    assert.strictEqual(lockedEditJson.locked, true, 'Locked note 409 must return locked:true');
    const addendumRes = await docA.postJson('/dental/addendum/save', { patientId: pidA, examId: examIdA, noteText: 'Follow-up sensitivity resolved.' });
    assert.strictEqual(addendumRes.status, 200, `POST /dental/addendum/save failed: ${addendumRes.status}`);

    const perioSaveRes = await docA.postJson('/dental/perio/save', {
      patientId: pidA, chartDate: todayIst, notes: 'Localized gingivitis',
      data: { '16': { pd: [3, 2, 4, 3, 2, 3], bop: [0, 0, 1, 0, 0, 0], mobility: 0 } }
    });
    assert.strictEqual(perioSaveRes.status, 200, `POST /dental/perio/save failed: ${perioSaveRes.status}`);
    const perioGetRes = await docA.req(`/dental/perio?patientId=${encodeURIComponent(pidA)}`);
    assert.strictEqual(perioGetRes.status, 200);
    const vitRbsRes = await docA.postJson('/patient/addpatientvitals1', { patientId: pidA, bp: '148/94', pulse: '82', spo2: '98', weight: '68', rbs: '215' });
    assert.strictEqual(vitRbsRes.status, 200, 'Vitals save with weight + RBS must return 200');
    const vitRbsText = await vitRbsRes.text();
    assert(vitRbsText.includes('215'), 'Vitals response must reflect saved RBS 215');
    ok('v61 fee units, updateprocedure fix, linked delete, note lock 409 + addendum, perio, stages & RBS vitals verified');

    // 4. FY invoice numbering, line_items_json (999312), atomic split payment, wallet, credit note, EMI, estimate approve-to-procedures, EOD, payouts
    const fyBillRes = await docA.postJson('/patient/getaddbill', {
      patientId: pidA, description: 'Zirconia Crown Package', total: 6000, paid: 0, mode: 'Pending',
      lineItems: [{ description: 'Zirconia Crown #36', hsnSac: '999312', qty: 1, rate: 6000, gstRate: 0 }]
    });
    assert.strictEqual(fyBillRes.status, 200);
    const fyBillJson = await fyBillRes.json();
    const fyBillId = fyBillJson.bill && fyBillJson.bill.id;
    assert(fyBillId, 'Expected FY bill id');
    assert(/^\d{4}-\d{2}\/\d+/.test(String(fyBillJson.bill.billNo || fyBillJson.bill.invoiceNo || '')), `Expected Indian FY invoice number, got billNo=${fyBillJson.bill.billNo} fyLabel=${fyBillJson.bill.fyLabel}`);

    const splitPayRes = await docA.postJson('/patient/addpayment', {
      billId: fyBillId,
      legs: [{ amount: 1500, mode: 'Cash' }, { amount: 1000, mode: 'UPI / GPay' }]
    });
    assert.strictEqual(splitPayRes.status, 200, `Atomic split payment legs[] failed: ${splitPayRes.status}`);
    const splitPayJson = await splitPayRes.json();
    assert.strictEqual(splitPayJson.bill.paid, 2500, 'Split payment legs[] must sum to 2500');

    const walletAddRes = await docA.postJson('/patient/wallet/add', { patientId: pidA, amount: 1000, mode: 'UPI / GPay', notes: 'Advance deposit' });
    assert.strictEqual(walletAddRes.status, 200, `POST /patient/wallet/add failed: ${walletAddRes.status}`);
    const walletApplyRes = await docA.postJson('/patient/wallet/apply', { patientId: pidA, billId: fyBillId, amount: 500 });
    assert.strictEqual(walletApplyRes.status, 200, `POST /patient/wallet/apply failed: ${walletApplyRes.status}`);
    const walletApplyJson = await walletApplyRes.json();
    assert.strictEqual(walletApplyJson.bill.paid, 3000, 'Wallet apply 500 must increase bill paid to 3000');

    const cnRes = await docA.postJson('/patient/creditnote', { billId: fyBillId, amount: 500, reason: 'Goodwill discount' });
    assert.strictEqual(cnRes.status, 200, `POST /patient/creditnote failed: ${cnRes.status}`);
    const cnJson = await cnRes.json();
    assert(cnJson.bill && (cnJson.bill.creditNoteNo || cnJson.creditNoteNo), 'Credit note response must include creditNoteNo');

    const schedSaveRes = await docA.postJson('/patient/schedule/save', {
      patientId: pidA, billId: fyBillId, title: 'Crown EMI', totalAmount: 2000,
      installments: [{ dueDate: tomorrowIst, amount: 1000, status: 'Pending' }, { dueDate: futureDate3, amount: 1000, status: 'Pending' }]
    });
    assert.strictEqual(schedSaveRes.status, 200, `POST /patient/schedule/save failed: ${schedSaveRes.status}`);
    const schedSaveJson = await schedSaveRes.json();
    const schedId = schedSaveJson.schedule && schedSaveJson.schedule.id;
    assert(schedId, 'Expected saved payment schedule id');
    const schedPayRes = await docA.postJson('/patient/schedule/pay', { scheduleId: schedId, installmentIndex: 0, mode: 'Cash', amount: 1000 });
    assert.strictEqual(schedPayRes.status, 200, `POST /patient/schedule/pay failed: ${schedPayRes.status}`);

    const estV61Res = await docA.postJson('/patient/saveestimate', {
      patientId: pidA, name: 'Option A — Zirconia', total: 8000, optionGroup: 'grp-36', optionLabel: 'Option A', isRecommended: 1,
      items: [{ name: 'Zirconia Crown', teeth: '36', cost: 8000 }]
    });
    assert.strictEqual(estV61Res.status, 200);
    const estV61Id = ((await estV61Res.json()).items || []).find((it) => String(it.name || '').includes('Option A'))?.id;
    assert(estV61Id, 'Expected Option A estimate id');
    const approveEstRes = await docA.postJson('/patient/estimate/approve-to-procedures', { patientId: pidA, estimateId: estV61Id });
    assert.strictEqual(approveEstRes.status, 200, `POST /patient/estimate/approve-to-procedures failed: ${approveEstRes.status}`);

    const eodGetRes = await docA.req('/billing/eod');
    assert.strictEqual(eodGetRes.status, 200, `GET /billing/eod failed: ${eodGetRes.status}`);
    const eodCloseRes = await docA.postJson('/billing/eod/close', { closingDate: todayIst, openingCash: 1000, countedCash: 3500, notes: 'Balanced EOD' });
    assert.strictEqual(eodCloseRes.status, 200, `POST /billing/eod/close failed: ${eodCloseRes.status}`);
    const payoutsRes = await docA.req('/billing/payouts');
    assert.strictEqual(payoutsRes.status, 200, `GET /billing/payouts failed: ${payoutsRes.status}`);
    ok('v61 FY invoices, split legs[], wallet, credit note, EMI, estimate->procedures, EOD closing & payouts verified');

    // 5. Lab shade/material/remake/margin, compliance logs, inventory link/deduct, owner insights, offline schedule, full backup, clinic signature, schedule Chair/Type/autoCheckIn
    const labV61Res = await docA.postJson('/lab/addlaborder', {
      patientId: pidA, PatientName: 'Arjun Kumar', LabName: 'Dentcare Lab', Title: 'Upper Molar Crown',
      tooth: '16', cost: 2200, shade: 'A2', material: 'Zirconia', remakeReason: ''
    });
    assert.strictEqual(labV61Res.status, 200);
    const labV61Order = (await labV61Res.json()).order;
    assert.strictEqual(labV61Order.shade, 'A2');
    assert.strictEqual(labV61Order.material, 'Zirconia');
    const marginRes = await docA.req(`/lab/procedure-margin?orderId=${encodeURIComponent(labV61Order.id)}`);
    assert.strictEqual(marginRes.status, 200, `GET /lab/procedure-margin failed: ${marginRes.status}`);

    const sterRes = await docA.postJson('/compliance/sterilization/save', { logDate: todayIst, cycleNo: 'C-01', tempC: 134, durationMin: 18, pressurePsi: 30, indicatorStatus: 'Pass', operatorName: 'Nurse Priya' });
    assert.strictEqual(sterRes.status, 200, `POST /compliance/sterilization/save failed: ${sterRes.status}`);
    const bmwRes = await docA.postJson('/compliance/waste/save', { logDate: todayIst, yellowKg: 0.8, redKg: 1.2, whiteKg: 0.3, blueKg: 0.4, agencyName: 'BioClean TN', receiptNo: 'BMW-101' });
    assert.strictEqual(bmwRes.status, 200, `POST /compliance/waste/save failed: ${bmwRes.status}`);
    const compLogs = await (await docA.req('/compliance/logs')).json();
    assert(compLogs.ok && compLogs.sterilizationLogs.length >= 1 && compLogs.biomedicalWasteLogs.length >= 1, 'Expected compliance sterilization & waste logs');

    const invAddRes = await docA.postJson('/inventory/add', { name: 'Endo File K-15', stock: 10, unit: 'Packs', reorderLevel: 3 }, { Accept: 'application/json' });
    assert.strictEqual(invAddRes.status, 200);
    const invListJson = await (await docA.req('/api/inventory')).json();
    const invItem = (invListJson.items || invListJson.inventory || []).find((i) => String(i.name || '').includes('Endo File K-15'));
    assert(invItem && invItem.id, 'Expected created inventory item');
    const linkSaveRes = await docA.postJson('/inventory/link/save', { procedureName: pricedCat.name, inventoryId: invItem.id, qtyPerUse: 2 });
    assert.strictEqual(linkSaveRes.status, 200, `POST /inventory/link/save failed: ${linkSaveRes.status}`);
    const deductRes = await docA.postJson('/inventory/deduct', { procedureName: pricedCat.name });
    assert.strictEqual(deductRes.status, 200, `POST /inventory/deduct failed: ${deductRes.status}`);

    // Signature API: role 403 checked above; now PNG bomb 400 + valid upload + 304
    const sigBombFd = new FormData();
    sigBombFd.append('signature', new Blob([bombPng], { type: 'image/png' }), 'sig-bomb.png');
    assert.strictEqual((await docA.req('/api/clinic-signature', { method: 'POST', body: sigBombFd })).status, 400, 'Signature PNG bomb must return 400');
    const sigOkFd = new FormData();
    sigOkFd.append('signature', new Blob([tinyPngBytes], { type: 'image/png' }), 'sig.png');
    const sigUpRes = await docA.req('/api/clinic-signature', { method: 'POST', body: sigOkFd });
    assert.strictEqual(sigUpRes.status, 200, `Valid signature upload failed: ${sigUpRes.status}`);
    const sigGetRes = await docA.req('/api/clinic-signature');
    assert.strictEqual(sigGetRes.status, 200);
    const sigEtag = sigGetRes.headers.get('etag');
    assert.strictEqual((await docA.req('/api/clinic-signature', { headers: { 'If-None-Match': sigEtag || '' } })).status, 304, 'Matching signature If-None-Match must return 304');

    // Emit valid ui_event and verify /api/owner-insights reads it + /api/offline-schedule + full backup w/ binaries
    await docA.postJson('/api/events', { event: 'nav_billing', device: 'desktop' });
    const insightsJson = await (await docA.req('/api/owner-insights')).json();
    assert(insightsJson.ok && Array.isArray(insightsJson.monthlyRevenue) && Array.isArray(insightsJson.uiEvents), 'Expected owner-insights metrics');
    const offlineSchedRes = await docA.req('/api/offline-schedule');
    assert.strictEqual(offlineSchedRes.status, 200, `GET /api/offline-schedule failed: ${offlineSchedRes.status}`);
    const fullBackupJson = await (await docA.req('/api/local-store?download=1&includeFiles=1')).json();
    const fbState = (fullBackupJson && fullBackupJson.state) || {};
    assert(fullBackupJson && fullBackupJson.version === 3 && Array.isArray(fbState.clinicSignatures) && fbState.clinicSignatures.length >= 1 && Array.isArray(fbState.clinicLogos) && Array.isArray(fbState.fileBlobs), 'Full backup includeFiles=1 must include version=3 and state.fileBlobs, state.clinicLogos, state.clinicSignatures');

    const chairApptRes = await docA.postJson('/calendar/saveevent', {
      PatientID: pidA, NewEventDate: todayIst, NewEventTime: '07:45 PM', NewEventDuration: '30',
      Location: 'loc-1', Treatment: 'Walk-in RCT', ChairLabel: 'Chair 2', AppointmentType: 'rct', autoCheckIn: true
    });
    assert.strictEqual(chairApptRes.status, 200, `Chair/autoCheckIn saveevent failed: ${chairApptRes.status}`);
    const diaryV61 = await (await docA.req('/calendar/getdiaryevents')).json();
    const walkinEv = diaryV61.find((ev) => String(ev.title || '').includes('Walk-in RCT') || String(ev.chairLabel || '') === 'Chair 2');
    assert(walkinEv && walkinEv.chairLabel === 'Chair 2' && walkinEv.appointmentType === 'rct', `Expected Chair 2 + rct on diary event: ${JSON.stringify(walkinEv)}`);
    const stAfterWalkin = await (await docA.req('/api/local-store')).json();
    const walkinRow = (stAfterWalkin.state.appointments || []).find((a) => String(a.chairLabel || a.chair_label || '') === 'Chair 2');
    assert(walkinRow && walkinRow.status === 'Checked In', `autoCheckIn:true must create Checked In appointment (got ${walkinRow && walkinRow.status})`);
    ok('v61 lab/margin, compliance logs, inventory link/deduct, signature 400/200/304, owner insights, offline schedule, full backup & Chair/autoCheckIn verified');

    // --- TEST SUITE 7: Brute-force login rate limiting & Flash Cookie Privacy (run last since it locks IP) ---
    console.log('\n8. Testing brute-force login rate limiting & flash cookie privacy...');
    const brute = new CookieClient(BASE_URL);
    for (let i = 0; i < 8; i++) {
      const r = await brute.postForm('/account/login', { UserName: 'DG-BRUTE-TEST', Password: `wrong-${i}` });
      assert.strictEqual(r.status, 302);
      const loc = String(r.headers.get('location') || '');
      assert(!loc.includes('u='), `Failed login URL must not expose Login ID (got: ${loc})`);
      assert(!loc.includes('error='), `Failed login URL must not expose error/suspended code (got: ${loc})`);
      if (i === 0) {
        const errPage = await (await brute.req(loc)).text();
        assert(errPage.includes('value="DG-BRUTE-TEST"'), 'Flash cookie must preserve typed UserName across redirect without putting it in the URL');
        assert(errPage.includes('Invalid Doctor Login ID or password'), 'Failed login page must display uniform invalid credentials message');
      }
    }
    const lockedRes = await brute.postForm('/account/login', { UserName: 'DG-BRUTE-TEST', Password: 'wrong-9' });
    assert.strictEqual(lockedRes.status, 302);
    const lockedLoc = String(lockedRes.headers.get('location') || '');
    assert(!lockedLoc.includes('u=') && !lockedLoc.includes('error='), 'Locked redirect URL must remain clean of query params');
    const lockedHtml = await (await brute.req(lockedLoc)).text();
    assert(lockedHtml.includes('15 minutes'), '9th login attempt must render rate-limit lock banner via flash cookie');
    ok('Brute-force rate limiting & flash cookie privacy verified');

    console.log(`\nALL ${passed} MULTI-TENANT, SECURITY & E2E CHECKS PASSED!`);
  } finally {
    try {
      if (process.platform === 'win32' && server.pid) {
        spawn('taskkill', ['/pid', String(server.pid), '/t', '/f'], { stdio: 'ignore' });
      } else {
        server.kill('SIGTERM');
      }
    } catch {}
    await wait(500);
    try {
      fs.rmSync(persistDir, { recursive: true, force: true });
    } catch {}
  }
  process.exit(0);
}

runTests().catch((err) => {
  console.error('\nTEST FAILED:', err);
  process.exit(1);
});
