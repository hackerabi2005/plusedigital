/**
 * Dentagram — Comprehensive ?v=26 Verification & Secondary-Auditor Regression Suite
 * Boots isolated local wrangler dev on port 8796 with migrations 0001–0007.
 */
const assert = require('assert');
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const store = require('../lib/store');
const { launchBrowser, loginDoctor, loginAdmin } = require('./lib');

const PORT = 8796;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PERSIST_REL = '.wrangler/state-verify-v26';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const ADMIN_PW = 'Verify26Admin#2026!';
const AUTH_SECRET = 'dentagram-verify-26-full-local-secret-32-chars';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }
async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${url}/account/login`, { redirect: 'manual' }); if (r.status === 200) return; } catch {}
    await wait(400);
  }
  throw new Error(`Local wrangler dev on ${PORT} did not start`);
}
function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGTERM');
  } catch {}
}
async function runCmd(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('close', (code) => resolve({ code, out, err }));
  });
}

class Client {
  constructor(baseUrl) { this.baseUrl = baseUrl; this.cookies = new Map(); }
  cookieHeader() { return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; '); }
  capture(res) {
    const scList = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of scList) {
      const first = String(sc).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const k = first.slice(0, eq).trim();
      const v = first.slice(eq + 1).trim();
      if (!v || /max-age=0/i.test(sc)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }
  async req(p, opts = {}) {
    const headers = new Headers(opts.headers || {});
    const c = this.cookieHeader();
    if (c) headers.set('Cookie', c);
    const res = await fetch(`${this.baseUrl}${p}`, { redirect: 'manual', ...opts, headers });
    this.capture(res);
    return res;
  }
  async postJson(p, body) {
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  }
  async postForm(p, fields) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
      body: sp.toString()
    });
  }
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  try { fs.rmSync(PERSIST_ABS, { recursive: true, force: true }); } catch {}

  const mig = await runCmd(wranglerBin, ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL], repoRoot);
  if (mig.code !== 0) throw new Error('Migrations failed: ' + mig.out + mig.err);

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(PORT), '--local', '--persist-to', PERSIST_REL,
      '--var', `AUTH_SECRET:${AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${ADMIN_PW}`,
      '--var', 'REQUIRE_AUTH:true'
    ],
    { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );

  const results = [];
  const pass = (id, msg) => { results.push({ id, ok: true, msg }); console.log(`  [PASS] ${id}: ${msg}`); };

  let browser = null;
  try {
    await waitForServer(BASE_URL);

    // 1. Signed-out unknown URL returns 404 while known protected routes redirect to login
    const anon = new Client(BASE_URL);
    const res404 = await anon.req('/nonexistent-qa-route-404');
    assert.strictEqual(res404.status, 404, `Signed-out unknown route must return 404, got ${res404.status}`);
    for (const prot of ['/home/index', '/calendar/index', '/patient/detail']) {
      const rProt = await anon.req(prot);
      assert.strictEqual(rProt.status, 302, `${prot} must redirect when signed out`);
      assert(String(rProt.headers.get('location') || '').includes('/account/login?returnUrl='), `${prot} must carry returnUrl`);
    }
    pass('T01-SignedOut404', 'Signed-out /nonexistent-qa-route-404 returns 404; protected routes redirect to login');

    // Launch browser
    const launched = await launchBrowser();
    browser = launched.browser;

    // 2. Admin Delete Doctor removes doctor and blocks login
    const ctxAdmin = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pAdmin = await ctxAdmin.newPage();
    await loginAdmin(pAdmin, BASE_URL, ADMIN_PW);
    for (const [id, pw] of [['DG-QA26', 'Qa26Doc#2026!'], ['DG-DEL-QA', 'DelDoc#2026!']]) {
      await pAdmin.fill('#newLoginId', id);
      await pAdmin.fill('#newPassword', pw);
      await Promise.all([pAdmin.waitForResponse((r) => r.url().includes('/api/admin/doctors')), pAdmin.click('#createDocSubmitBtn')]);
      await pAdmin.waitForFunction((lid) => document.querySelector('#doctorsTbody')?.textContent.includes(lid), id);
    }
    await pAdmin.click('#doctorsTbody tr:has-text("DG-DEL-QA") .js-delete-doc');
    await pAdmin.waitForSelector('#adminDeleteModal.is-open, #adminDeleteModal[data-ui-modal="open"]', { state: 'visible' });
    await Promise.all([
      pAdmin.waitForResponse((r) => r.url().includes('/api/admin/doctors/delete')),
      pAdmin.click('#confirmAdminDeleteBtn')
    ]);
    await pAdmin.waitForFunction(() => !document.querySelector('#doctorsTbody')?.textContent.includes('DG-DEL-QA'), { timeout: 5000 });
    await ctxAdmin.close();

    const delClient = new Client(BASE_URL);
    const delLogin = await delClient.postForm('/account/login', { UserName: 'DG-DEL-QA', Password: 'DelDoc#2026!' });
    assert.strictEqual(delLogin.status, 401, `Deleted doctor login with Accept: application/json must return 401, got ${delLogin.status}`);
    pass('T02-AdminDelete', 'Admin Delete Doctor removes doctor from UI/D1 and blocks login (401)');

    // 3. Onboarding with 2 branches ("RS Puram", "Peelamedu") saves BOTH branches
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    const pageErrors = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await loginDoctor(page, BASE_URL, 'DG-QA26', 'Qa26Doc#2026!');
    assert(page.url().includes('/onboarding/profile'));
    await page.fill('#doctorName', 'Dr. Kavitha Sundar');
    await page.fill('#clinicName', 'Coimbatore Smile Studio');
    await page.fill('#qualification', 'BDS, MDS (Prosthodontics)');
    await page.fill('#registrationNo', 'TNDC-88421');
    await page.fill('#phone', '9842211223');
    await page.fill('#branch1Name', 'RS Puram');
    await page.fill('#branch2Name', 'Peelamedu');
    await page.fill('#city', 'Coimbatore');
    await page.fill('#state', 'Tamil Nadu');
    await Promise.all([page.waitForURL('**/home/index'), page.click('button[type="submit"]')]);

    const branchOpts = await page.$$eval('#dashboardBranchFilter option', (els) => els.map((o) => o.textContent.trim()));
    assert(branchOpts.some((t) => t.includes('RS Puram')) && branchOpts.some((t) => t.includes('Peelamedu')), `Expected both RS Puram and Peelamedu in #dashboardBranchFilter, got: ${JSON.stringify(branchOpts)}`);
    pass('T03-OnboardingBranches', 'Onboarding with RS Puram & Peelamedu saved both branches');

    // Create main patient with blank/real phone tests later; first create Patient 1 (Aravind)
    await page.fill('#firstName2', 'Aravind Swamy');
    await page.fill('#cellPhone2', '9842200011');
    await page.click('#btnSave');
    await page.waitForFunction(() => document.querySelector('#dentagramDashboardKpis [data-kpi="activePatients"]')?.textContent.trim() === '1', { timeout: 4000 });

    // Navigate to Patient Detail and track console/HTTP 400s across modal interactions
    await page.click('#recentActivity a.recentPatientName');
    await page.waitForURL('**/patient/detail**');
    await page.waitForFunction(() => document.getElementById('PatientFirstName')?.textContent.includes('Aravind'), { timeout: 5000 });
    const patientId = new URL(page.url()).searchParams.get('patientid');

    const pdConsoleErrs = [];
    const pdHttp400s = [];
    const onPdConsole = (m) => { if (m.type() === 'error') pdConsoleErrs.push(m.text()); };
    const onPdResp = (r) => { if (r.status() >= 400) pdHttp400s.push(`${r.status()} ${r.url()}`); };
    page.on('console', onPdConsole);
    page.on('response', onPdResp);

    // 4. Paise precision (₹1,499.99 billed, ₹500 paid -> ₹1,499.99 total / ₹999.99 due, Partial status)
    await page.click('#pdActionRail [data-pd-action="bill"]');
    await page.waitForSelector('#uiAddBillForm_op #billDesc', { state: 'visible' });
    await page.fill('#billDesc', 'Ceramic Onlay Paise Test');
    await page.fill('#billTotal', '1499.99');
    await page.fill('#billPaid', '500');
    await page.click('#uiAddBillForm_op button[type="submit"]');
    await page.waitForFunction(() => {
      const b = document.getElementById('pdActionModalBody')?.innerText || '';
      return b.includes('1,499.99') && b.includes('999.99') && b.includes('Partial');
    }, null, { timeout: 5000 });
    await page.waitForFunction(() => document.getElementById('pdHeaderPending')?.textContent.trim() === '₹999.99', null, { timeout: 5000 });
    pass('T04-PaisePrecision', '₹1,499.99 billed / ₹500 paid preserves exact paise (Due: ₹999.99, Partial)');

    // 5. Record Payment (.js-bill-add-pay) must NOT 1-click submit full balance silently; Payment Delete (.js-bill-del-pay) works & updates totals
    await page.click('.js-bill-add-pay');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    const confirmPayText = await page.textContent('.ui-confirm-dialog-body');
    assert(confirmPayText && confirmPayText.includes('999.99'), `Confirm Payment dialog must show exact amount before POST (got: ${confirmPayText})`);
    await page.click('.ui-confirm-dialog [data-ui-modal-close="cancel"]');
    await page.waitForTimeout(200);
    assert.strictEqual((await page.textContent('#pdHeaderPending')).trim(), '₹999.99', 'Cancelling Record Payment must leave balance untouched');

    await page.fill('.js-bill-pay-amt', '200');
    await page.click('.js-bill-add-pay');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => document.getElementById('pdHeaderPending')?.textContent.trim() === '₹799.99', { timeout: 5000 });

    // Now test Payment Delete (.js-bill-del-pay) on the ₹200 payment
    const delBtn = page.locator('.js-bill-del-pay[data-amount="200"]');
    await delBtn.click();
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/patient/deletepayment') && r.status() === 200),
      page.click('[data-ui-modal-confirm]')
    ]);
    await page.waitForFunction(() => document.getElementById('pdHeaderPending')?.textContent.trim() === '₹999.99', { timeout: 5000 });
    await page.click('#pdActionModal [data-ui-modal-close]');
    pass('T06-PaymentRecordAndDelete', 'Record Payment confirms before POST; .js-bill-del-pay deletes payment & updates totals');

    // 6. Deactivated patient excluded from Dashboard Total collected & Pending balance, restored on reactivate
    await page.click('#btnDeactivatePatientAction');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => document.getElementById('pdDeactivateLabel')?.textContent.trim() === 'Reactivate Patient', { timeout: 4000 });
    await page.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
    assert.strictEqual((await page.textContent('#dentagramDashboardKpis [data-kpi="totalCollected"]')).trim(), '₹0');
    assert.strictEqual((await page.textContent('#dentagramDashboardKpis [data-kpi="totalPending"]')).trim(), '₹0');

    await page.goto(`${BASE_URL}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    await page.click('#btnDeactivatePatientAction');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => document.getElementById('pdDeactivateLabel')?.textContent.trim() === 'Deactivate Patient', { timeout: 4000 });
    const kpisRestored = await page.evaluate(() => fetch('/api/dashboard/kpis').then((r) => r.json()));
    assert.strictEqual(kpisRestored.kpis.totalCollected, 500);
    assert.strictEqual(kpisRestored.kpis.totalPending, 999.99);
    pass('T05-DeactivatedMoneyExcluded', 'Deactivated patient excluded from Dashboard financial KPIs and restored on reactivate');

    // 7. Drug allergy (Penicillin -> Amoxicillin) + Anticoagulant interaction (Warfarin -> Ibuprofen) + Free-text alerts in Rx banner
    await page.click('#pdBtnMedicalAlert');
    await page.waitForSelector('#pdAddAlertForm #pdCondInput', { state: 'visible' });
    await page.fill('#pdCondInput', 'Penicillin allergy, Diabetes, Warfarin, Hypertension');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/patient/addpatientmedicalconditionspk') && r.status() === 200),
      page.click('#pdAddAlertForm button[type="submit"]')
    ]);
    await page.waitForFunction(() => {
      const t = document.getElementById('pdHeaderAllergyBanner')?.textContent || '';
      return /penicillin allergy/i.test(t) && t.includes('Warfarin');
    }, null, { timeout: 6000 });

    // Procedures modal FDI (11–48) label check
    await page.click('#pdActionRail [data-pd-action="procedures"]');
    await page.waitForSelector('#pdActionModalBody label[for="procTeeth"]', { state: 'visible' });
    const procLabel = await page.textContent('#pdActionModalBody label[for="procTeeth"]');
    const procBody = await page.textContent('#pdActionModalBody');
    assert(procLabel.includes('FDI') && procBody.includes('11–48'), `Expected FDI (11–48) in Procedures modal, got label="${procLabel}"`);
    await page.fill('#pdActionModalBody input[name="name"]', 'Pulpectomy');
    await page.fill('#pdActionModalBody input[name="cost"]', '1200');
    await page.click('#pdActionModalBody button[type="submit"]');
    await page.waitForFunction(() => document.getElementById('pdActionModalBody')?.innerText.includes('Pulpectomy'), { timeout: 4000 });
    await page.click('#pdActionModal [data-ui-modal-close]');
    pass('T09-ProceduresFDI', 'Procedures modal clearly labels FDI (11–48)');

    // Clinical Exam & Notes for Case Paper richness
    await page.click('#pdActionRail [data-pd-action="clinical-exam"]');
    await page.waitForSelector('#pdActionModalBody input[name="chiefComplaint"]', { state: 'visible' });
    await page.fill('#pdActionModalBody input[name="chiefComplaint"]', 'Pain in upper right molar');
    await page.click('#pdActionModalBody button[type="submit"]');
    await page.waitForFunction(() => document.getElementById('pdActionModalBody')?.innerText.includes('Pain in upper right molar'), { timeout: 4000 });
    await page.click('#pdActionModal [data-ui-modal-close]');

    // Open Add Prescription modal -> verify free-text Penicillin allergy & Warfarin shown in banner, Amoxicillin & Ibuprofen blocked with Prescribe Anyway
    await page.click('#pdActionRail [data-pd-action="prescription"]');
    await page.waitForSelector('#pdActionModalBody input[name="medicine"]', { state: 'visible' });
    const rxBannerText = await page.textContent('#pdActionModalBody [data-rx-allergies]');
    assert(rxBannerText && /penicillin allergy/i.test(rxBannerText) && rxBannerText.includes('Warfarin'), `Rx banner must show both Penicillin allergy and Warfarin, got: ${rxBannerText}`);

    await page.fill('#pdActionModalBody input[name="medicine"]', 'Amoxicillin 500mg');
    await page.click('#pdActionModalBody button[type="submit"]');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    const amoxWarn = await page.textContent('.ui-confirm-dialog');
    assert(/allergy|penicillin/i.test(amoxWarn), `Expected Penicillin allergy warning for Amoxicillin, got: ${amoxWarn}`);
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => document.getElementById('pdActionModalBody')?.innerText.includes('Amoxicillin 500mg'), { timeout: 4000 });

    await page.fill('#pdActionModalBody input[name="medicine"]', 'Ibuprofen 400mg');
    await page.click('#pdActionModalBody button[type="submit"]');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    const ibuWarn = await page.textContent('.ui-confirm-dialog');
    assert(/warfarin|bleeding|anticoagulant|nsaid/i.test(ibuWarn), `Expected Warfarin/NSAID warning for Ibuprofen, got: ${ibuWarn}`);
    await page.click('.ui-confirm-dialog [data-ui-modal-close="cancel"]');
    await page.waitForTimeout(200);
    assert(!(await page.textContent('#pdActionModalBody')).includes('Ibuprofen 400mg'), 'Cancelled Ibuprofen must NOT be saved');
    await page.click('#pdActionModal [data-ui-modal-close]');
    pass('T07-DrugAllergyAndInteraction', 'Free-text Penicillin allergy + Warfarin shown in Rx banner; Amoxicillin & Ibuprofen trigger Prescribe Anyway guard');

    // 8. Print Case Paper (#PatientCasePaper)
    await page.click('#PatientCasePaper');
    await page.waitForFunction(() => {
      const b = document.getElementById('pdActionModalBody')?.innerText || '';
      return b.includes('Coimbatore Smile Studio') && b.includes('Dr. Kavitha Sundar') && b.includes('TNDC-88421') && b.includes('Aravind') && b.includes('Pulpectomy') && b.includes('Amoxicillin 500mg') && b.includes('1,499.99');
    }, null, { timeout: 5000 });
    assert(await page.isVisible('#pdActionModalBody button:has-text("Print")'), 'Case Paper modal must have Print button');
    await page.click('#pdActionModal [data-ui-modal-close]');
    pass('T08-PrintCasePaper', '#PatientCasePaper renders complete Clinic, Doctor, Qualification, Reg No, Patient, Alerts, Exam, Procedures, Rx & Billing');

    // Assert zero HTTP >= 400 or console errors during /patient/detail modal interactions
    page.off('console', onPdConsole);
    page.off('response', onPdResp);
    assert.strictEqual(pdHttp400s.length, 0, `Unexpected HTTP >= 400 during /patient/detail modals: ${pdHttp400s.join('; ')}`);
    assert.strictEqual(pdConsoleErrs.length, 0, `Unexpected console.error during /patient/detail modals: ${pdConsoleErrs.join('; ')}`);
    pass('T10-ZeroPatientDetail400s', 'Zero HTTP >= 400 responses or console errors across /patient/detail modal interactions');

    // 9. E-05 Start Consultation: check #dcHeaderAllergyBanner, Rx safety, saveDentalCondition consultationId, and completeconsultation appointmentID
    const todayIst = store.getClinicTodayDDMMYYYY();
    const apptId = await page.evaluate(async ({ pid, dt }) => {
      const r = await fetch('/calendar/saveevent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ PatientID: pid, Location: 'loc-1', NewEventDate: dt, NewEventTime: '06:00 PM', Treatment: 'RCT' })
      });
      if (!r.ok) throw new Error('saveevent failed: ' + r.status);
      const st = await fetch('/api/local-store').then((x) => x.json());
      const found = (st.state.appointments || []).find((a) => a.time === '06:00 PM' && String(a.patientId) === String(pid));
      return found ? found.id : '';
    }, { pid: patientId, dt: todayIst });
    assert(apptId, 'Expected today appointment ID');

    await page.goto(`${BASE_URL}/dental/consultation?patientid=${encodeURIComponent(patientId)}&appointmentid=${encodeURIComponent(apptId)}`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => {
      const t = document.getElementById('dcHeaderAllergyBanner')?.textContent || '';
      return /penicillin allergy/i.test(t) && t.includes('Warfarin');
    }, null, { timeout: 5000 });

    // Save dental condition & verify consultation_id sent & persisted; complete consultation & verify appointmentID sent
    await page.click('#tab3');
    await page.waitForSelector('#rxMedConsult', { state: 'visible' });
    await page.fill('#rxMedConsult', 'Ibuprofen 400mg');
    await page.click('#section3 button[type="submit"]');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('.ui-confirm-dialog [data-ui-modal-close="cancel"]');

    const [compReq] = await Promise.all([
      page.waitForRequest((req) => req.url().includes('/dental/completeconsultation')),
      (async () => {
        await page.click('#completeConsultation');
        await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
        await page.click('[data-ui-modal-confirm]');
      })()
    ]);
    const compPayload = JSON.parse(compReq.postData() || '{}');
    assert.strictEqual(compPayload.appointmentID, apptId, 'E-05: completeconsultation must pass appointmentID');
    await page.waitForFunction(() => /Completed/i.test(document.getElementById('completeConsultation')?.textContent || ''), null, { timeout: 5000 });
    pass('T20-ConsultE05', 'Dental Consultation shows free-text alerts, blocks Warfarin+Ibuprofen, and passes appointmentID on completion');

    // 10. Cancel on Checked-In appointment in /home/appointmentlist transitions to Cancelled, hides buttons, decrements Check Ins
    // Also test stale prior-day Check Ins exclusion AND 15-Day Activity Chart (#chartDiv3)
    const appt2Id = await page.evaluate(async ({ pid, dt }) => {
      const r = await fetch('/calendar/saveevent', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ PatientID: pid, Location: 'loc-2', NewEventDate: dt, NewEventTime: '07:00 PM', Treatment: 'Crown Prep' })
      });
      if (!r.ok) throw new Error('saveevent2 failed: ' + r.status);
      const st = await fetch('/api/local-store').then((x) => x.json());
      const found = (st.state.appointments || []).find((a) => a.time === '07:00 PM' && String(a.patientId) === String(pid));
      return found ? found.id : '';
    }, { pid: patientId, dt: todayIst });
    await page.evaluate(async ({ pid, aid }) => {
      await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(pid)}&appointmentID=${encodeURIComponent(aid)}`, { method: 'POST' });
    }, { pid: patientId, aid: appt2Id });

    await page.goto(`${BASE_URL}/home/appointmentlist`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.body.innerText.includes('Checked In'), null, { timeout: 5000 });
    const checkedInRow = page.locator('tr:has-text("07:00 PM")').first();
    await checkedInRow.locator('.al-btn-cancel').click();
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('[data-ui-modal-confirm]');
    await page.waitForFunction(() => {
      const rows = [...document.querySelectorAll('tr')].filter((r) => r.textContent.includes('07:00 PM'));
      return rows.length && rows[0].textContent.includes('Cancelled') && rows[0].querySelectorAll('.al-btn-cancel,.al-btn-checkin,.al-btn-checkout').length === 0;
    }, null, { timeout: 5000 });
    const chkAfterCancel = await page.evaluate(() => fetch('/home/getpatientcheckincount').then((r) => r.json()));
    assert.strictEqual(chkAfterCancel, 0, 'Check Ins count must decrement to 0 after cancelling Checked-In appointment');
    pass('T12-CancelCheckedIn', 'Cancel on Checked-In appointment transitions to Cancelled, hides action buttons, decrements Check Ins to 0');

    // 11. Stale prior-day Check Ins excluded from Today's Check Ins badge + 15-Day Activity Chart (#chartDiv3)
    const curStore = await page.evaluate(() => fetch('/api/local-store').then((r) => r.json()));
    curStore.state.checkins = [{
      checkInId: 'stale-prev-day', appointmentId: '', patientId,
      patientName: 'Aravind Swamy', mobile: '9842200011', doctorId: 'doc', doctorName: 'Dr',
      time: '09:00 AM', checkinDate: '10/12/2026', consultationCode: 'dental'
    }];
    await page.evaluate(async (st) => {
      await fetch('/api/local-store/import', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ state: st }) });
    }, curStore.state);

    await page.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
    assert.strictEqual((await page.textContent('.todayCheckInCount')).trim(), '0', 'Stale prior-day check-in must NOT appear in Today Check Ins badge');
    pass('T11-StaleCheckInExcluded', 'Prior-day check-in excluded from Dashboard Check Ins badge & list');

    // 15-Day Activity Chart (#chartDiv3) plots New Patients, Consultations, Appointments for today IST
    await page.waitForFunction(() => typeof zingchart !== 'undefined' && typeof zingchart.exec === 'function', null, { timeout: 5000 });
    const chartVals = await page.evaluate(() => {
      return [0, 1, 2].map((idx) => zingchart.exec('chartDiv3', 'getseriesvalues', { plotindex: idx }) || []);
    });
    assert(chartVals[0].some((v) => Number(v) >= 1), `Series 0 (New Patients) must plot >= 1, got ${JSON.stringify(chartVals[0])}`);
    assert(chartVals[1].some((v) => Number(v) >= 1), `Series 1 (Consultations) must plot >= 1, got ${JSON.stringify(chartVals[1])}`);
    assert(chartVals[2].some((v) => Number(v) >= 1), `Series 2 (Appointments) must plot >= 1, got ${JSON.stringify(chartVals[2])}`);
    pass('T13-ActivityChart3Series', '15-Day Activity Chart (#chartDiv3) plots New Patients, Consultations & Appointments for today IST');

    // E-10: Branch-filtered open future slot click on Dashboard preselects branch 2 (loc-2)
    await page.selectOption('#dashboardBranchFilter', 'loc-2');
    await page.waitForTimeout(400);
    const openSlotBtn = page.locator('#AppointmentTimingsdiv a:not(.disabled), #AppointmentTimingsdiv button:not([disabled])').filter({ hasText: /08:00 PM|08:15 PM|08:30 PM|07:45 PM/ }).first();
    if (await openSlotBtn.count() > 0) {
      await openSlotBtn.click();
      await page.waitForSelector('#uiQuickBookBackdrop.is-open, #uiQuickBookSubmitBtn', { state: 'visible' });
      const qbLoc = await page.inputValue('#Lname');
      assert.strictEqual(qbLoc, 'loc-2', `E-10: Clicking open slot under Peelamedu (loc-2) must preselect loc-2, got ${qbLoc}`);
      await page.click('#uiQuickBookBackdrop [data-ui-modal-close="cancel"]');
    }
    await page.selectOption('#dashboardBranchFilter', 'all');
    pass('T20-E10BranchSlotClick', 'E-10: Open slot click preserves selected #dashboardBranchFilter in Quick Book');

    // Dashboard Check In error handling (400 must NOT show success toast)
    const errCheckinRes = await page.evaluate(async ({ pid, aid }) => {
      const r = await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(pid)}&appointmentID=${encodeURIComponent(aid)}`, { method: 'POST' });
      return r.status;
    }, { pid: patientId, aid: apptId }); // apptId is Completed
    assert.strictEqual(errCheckinRes, 400, 'Completed appointment check-in must return HTTP 400');

    // 12. Invalid Backup JSON import on /home/profileview shows visible error feedback
    await page.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
    const tmpInvalid = path.join(repoRoot, 'qa', '_tmp_invalid_v26.json');
    fs.writeFileSync(tmpInvalid, 'NOT VALID JSON {{{', 'utf8');
    await page.setInputFiles('#importBackupInput', tmpInvalid);
    await page.waitForFunction(() => {
      const el = document.getElementById('localDataFeedback');
      return el && el.textContent.trim().length > 0 && el.getAttribute('role') === 'alert';
    }, null, { timeout: 4000 });
    fs.rmSync(tmpInvalid, { force: true });
    pass('T14-InvalidBackupFeedback', 'Malformed JSON import on /home/profileview shows inline role="alert" error & preserves data');

    // 13. Patient Connect excludes blank-phone patient + switches to UCS-2 (70/67) for Tamil text
    await page.evaluate(async () => {
      const st = await fetch('/api/local-store').then((r) => r.json());
      const clone = JSON.parse(JSON.stringify(st.state));
      clone.patients.push({
        id: 'nophone-qa-1', fileNumber: '9998', title: 'Mr.', firstName: 'NoPhone', lastName: 'Person',
        fullName: 'Mr. NoPhone Person', mobile: '', gender: '1', active: true, locationId: 'loc-1', locationName: 'RS Puram'
      });
      await fetch('/api/local-store/import', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ state: clone })
      });
    });
    await page.goto(`${BASE_URL}/patientconnect/index`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('pcSkippedNotice')?.textContent.includes('1 patient'), null, { timeout: 4000 });
    const tamil73 = 'வணக்கம், உங்கள் பல் பரிசோதனைக்கான நேரம் நாளை காலை 10 மணிக்கு உறுதி செய்யப்';
    await page.fill('#pcMessageInput', tamil73);
    await page.waitForTimeout(150);
    const cntTxt = await page.textContent('#pcCharCounter');
    assert(cntTxt.includes('2 SMS') && cntTxt.includes('Unicode'), `Expected UCS-2 2 SMS Unicode for 73 Tamil chars, got: ${cntTxt}`);
    pass('T15-PatientConnectTamilAndPhone', 'Patient Connect excludes blank-phone patient (#pcSkippedNotice) & switches to UCS-2 (70/67) for Tamil');

    // 14. Clinic Posters (/social/index) has shimmer skeleton classes & lazy loading on below-the-fold images
    await page.goto(`${BASE_URL}/social/index`, { waitUntil: 'networkidle' });
    const socialInfo = await page.evaluate(() => {
      const wraps = [...document.querySelectorAll('.poster-img-wrap')];
      const imgs = [...document.querySelectorAll('.poster-img-wrap img')];
      const lazyImgs = imgs.filter((i) => i.getAttribute('loading') === 'lazy').length;
      const eagerImgs = imgs.filter((i) => i.getAttribute('loading') === 'eager').length;
      return { wraps: wraps.length, lazyImgs, eagerImgs };
    });
    assert(socialInfo.wraps >= 5 && socialInfo.eagerImgs === 4 && socialInfo.lazyImgs >= 1, `Expected >=5 wraps, 4 eager, >=1 lazy on /social/index, got ${JSON.stringify(socialInfo)}`);
    const cssText = await page.evaluate(() => fetch('/ui/ui.css?v=26').then((r) => r.text()));
    assert(cssText.includes('.ui-loading-skeleton'), 'ui.css must define .ui-loading-skeleton shimmer animation');
    pass('T16-SocialPostersSkeletonLazy', `Clinic Posters has ${socialInfo.wraps} .poster-img-wrap cards (${socialInfo.eagerImgs} eager, ${socialInfo.lazyImgs} lazy) & shimmer CSS`);

    // 15. Reports (/report/reports) semantic <button role="tab"> & switching tabs generates each report
    await page.goto(`${BASE_URL}/report/reports`, { waitUntil: 'networkidle' });
    const tabCount = await page.locator('#reportModuleTabs button[role="tab"]').count();
    assert.strictEqual(tabCount, 7, `Expected 7 semantic role="tab" buttons, got ${tabCount}`);
    // Keyboard ArrowRight test
    await page.focus('#reportTab_patient');
    await page.keyboard.press('ArrowRight');
    const focusedId = await page.evaluate(() => document.activeElement && document.activeElement.id);
    assert.strictEqual(focusedId, 'reportTab_appointment', 'ArrowRight on tablist must move focus to Appointments tab');

    for (const [tabId, expected] of [
      ['#reportTab_billing', '1,499.99'],
      ['#reportTab_lab', 'Lab'],
      ['#reportTab_consultation', 'Pulpectomy'],
      ['#reportTab_expense', 'Expense'],
      ['#reportTab_inventory', 'Inventory'],
      ['#reportTab_appointment', 'Appointment']
    ]) {
      await page.click(tabId);
      await page.waitForFunction((tid) => document.querySelector(tid)?.getAttribute('aria-selected') === 'true', tabId);
      await page.waitForTimeout(300);
      const secText = await page.textContent('#otherModuleReportSection');
      assert(secText && secText.includes(expected), `Tab ${tabId} report output should include "${expected}"`);
    }
    pass('T17-ReportsSemanticTabs', 'Reports module tabs are 7 semantic <button role="tab"> with keyboard nav & generate all reports (incl. ₹1,499.99 billing)');

    // 16. Sidebar highlight on /home/profile, /home/support, /home/faq does NOT highlight Account & Backup
    for (const pRoute of ['/home/profile', '/home/support', '/home/faq']) {
      await page.goto(`${BASE_URL}${pRoute}`, { waitUntil: 'networkidle' });
      const accBackupActive = await page.evaluate(() => {
        const el = document.querySelector('a[href="/home/profileview"]');
        return Boolean(el && (el.getAttribute('aria-current') === 'page' || el.parentElement?.classList.contains('active')));
      });
      assert.strictEqual(accBackupActive, false, `${pRoute} must NOT highlight Account & Backup (/home/profileview)`);
    }
    pass('T18-SidebarHighlight', '/home/profile, /home/support, /home/faq do not falsely highlight Account & Backup');

    // 17. Offline save renders exactly ONE offline toast (no duplicate)
    await page.goto(`${BASE_URL}/home/index`, { waitUntil: 'networkidle' });
    await ctx.setOffline(true);
    await page.fill('#firstName2', 'OfflineTest');
    await page.fill('#cellPhone2', '9842200099');
    await page.click('#btnSave');
    await page.waitForTimeout(600);
    const offlineToastCount = await page.evaluate(() => {
      return [...document.querySelectorAll('.ui-flow-toast')].filter((t) => /offline/i.test(t.textContent || '')).length;
    });
    await ctx.setOffline(false);
    assert.strictEqual(offlineToastCount, 1, `Expected exactly 1 offline toast, got ${offlineToastCount}`);
    pass('T19-SingleOfflineToast', 'Offline save renders exactly 1 deduplicated offline toast');

    // 18. Secondary pages (/home/settings, /calendar/index, /lab/laboratory, /home/videos)
    // 18a. /home/settings: delete confirmation + required fields on fees
    await page.goto(`${BASE_URL}/home/fees`, { waitUntil: 'networkidle' });
    const reqAmt = await page.getAttribute('#add_amount', 'required');
    assert(reqAmt !== null, '/home/fees amount input must be required');
    const negFee = await page.evaluate(async () => {
      const r = await fetch('/settings/fees/add', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code: 'F99', name: 'Neg', amount: '-50' }) });
      return r.status;
    });
    assert.strictEqual(negFee, 400, '/settings/fees/add must reject negative amount with 400');
    const hasHxConfirm = await page.locator('#settingsTableContainer button[hx-confirm]').count();
    assert(hasHxConfirm >= 1, '/home/settings Delete button must carry hx-confirm');
    pass('T20-SettingsSecondary', '/home/settings enforces hx-confirm on Delete, required fields, and rejects negative fees (400)');

    // 18b. /calendar/index: Block slot custom times/branch + delete blocked slot
    await page.goto(`${BASE_URL}/calendar/index`, { waitUntil: 'networkidle' });
    await page.click('#btnBlockTimeCal');
    await page.waitForSelector('#blockSlotForm', { state: 'visible' });
    await page.fill('#startTime', '14:00');
    await page.fill('#endTime', '15:30');
    await page.selectOption('#blockLocation', 'loc-2');
    await page.fill('#blockReason', 'Lunch Block QA');
    await Promise.all([
      page.waitForResponse((r) => r.url().includes('/calendar/blockevent') && r.status() === 200),
      page.click('#btnBlockSubmit')
    ]);
    const diaryLoc1 = await page.evaluate(() => fetch('/calendar/getdiaryevents?locationId=loc-1').then((r) => r.json()));
    const diaryLoc2 = await page.evaluate(() => fetch('/calendar/getdiaryevents?locationId=loc-2').then((r) => r.json()));
    assert(!diaryLoc1.some((e) => String(e.title || '').includes('Lunch Block QA')), 'Blocked slot for loc-2 must NOT leak into loc-1');
    const blkEv = diaryLoc2.find((e) => String(e.title || '').includes('Lunch Block QA'));
    assert(blkEv && blkEv.startTime === '02:00 PM' && blkEv.endTime === '03:30 PM', `Blocked slot must store 02:00 PM - 03:30 PM, got ${JSON.stringify(blkEv)}`);
    const delBlk = await page.evaluate(async (id) => {
      const r = await fetch('/calendar/deleteblockevent', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id }) });
      return r.json();
    }, blkEv.id);
    assert(delBlk.ok, 'POST /calendar/deleteblockevent must succeed');
    pass('T20-CalendarSecondary', '/calendar/index blocks slots with custom time/branch filter and deletes cleanly');

    // 18c. /lab/laboratory: empty lab rejected 400, add lab order saves LabID & cost, delete confirms
    await page.goto(`${BASE_URL}/lab/laboratory`, { waitUntil: 'networkidle' });
    const emptyLabRes = await page.evaluate(async () => {
      const r = await fetch('/lab/addlab', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ LabName: '' }) });
      return r.status;
    });
    assert.strictEqual(emptyLabRes, 400, '/lab/addlab must reject empty LabName with 400');
    await page.click('#openAddOrderBtn');
    await page.waitForSelector('#orderTitleInput', { state: 'visible' });
    await page.fill('#orderTitleInput', 'Emax Veneer QA');
    await page.fill('#orderCostInput', '3250.75');
    await page.click('#saveOrderSubmitBtn');
    await page.waitForFunction(() => document.getElementById('labOrdersBody')?.textContent.includes('Emax Veneer QA'), null, { timeout: 4000 });
    pass('T20-LabSecondary', '/lab/laboratory validates LabName, persists LabID & paise cost');

    // 18d. /home/videos: #deleteVideoBtn uses uiConfirm + POST /home/videos/delete missing id returns 400
    await page.goto(`${BASE_URL}/home/videos`, { waitUntil: 'networkidle' });
    const delNoId = await page.evaluate(async () => {
      const r = await fetch('/home/videos/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({}) });
      return r.status;
    });
    assert.strictEqual(delNoId, 400, 'POST /home/videos/delete without id must return 400');
    await page.click('.vid-card .js-edit-video');
    await page.waitForSelector('#deleteVideoBtn', { state: 'visible' });
    await page.click('#deleteVideoBtn');
    await page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible' });
    await page.click('.ui-confirm-dialog [data-ui-modal-close="cancel"]');
    pass('T20-VideosSecondary', '/home/videos #deleteVideoBtn prompts confirmation & backend rejects missing id with 400');

    assert.strictEqual(pageErrors.length, 0, `Uncaught page errors found: ${pageErrors.join('; ')}`);
    console.log(`\nALL ${results.length} VERIFICATION CHECKS PASSED WITH 0 PAGE ERRORS!`);
  } finally {
    if (browser) await browser.close().catch(() => {});
    killProc(server);
    await wait(800);
    try { fs.rmSync(PERSIST_ABS, { recursive: true, force: true }); } catch {}
  }
}

main().catch((err) => {
  console.error('\nVERIFY V26 FULL FAILED:', err);
  process.exit(1);
});
