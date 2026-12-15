/**
 * Phase 10A — 2nd Reproduction of Confirmed Bugs + Real SaveEvent Hostile Dates/CSV Check
 * Isolated local wrangler dev on port 8797 (NEVER live).
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  loginDoctor,
  ensureDir,
  writeJson
} = require('./lib');

const PORT = 8797;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PERSIST_REL = '.wrangler/state-qa-10a-repro';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const LOCAL_ADMIN_PW = 'LocAdmin10A#2026!';
const LOCAL_AUTH_SECRET = 'dentagram-phase10a-local-secret-key-min-32-chars';
const DOC_ID = 'DG-LOCR';
const DOC_PW = 'LocDocR#2026!';

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }
async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try { const r = await fetch(`${url}/account/login`, { redirect: 'manual' }); if (r.status === 200) return; } catch {}
    await wait(400);
  }
  throw new Error('Local wrangler dev did not start');
}
function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    else proc.kill('SIGTERM');
  } catch {}
}
async function runCmd(cmd, args, cwd) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => resolve({ code, out: out.slice(-1000), err: err.slice(-1000) }));
  });
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  ensureDir(shotDir);
  fs.rmSync(PERSIST_ABS, { recursive: true, force: true });

  const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  const migRes = await runCmd(wranglerBin, ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL], repoRoot);
  if (migRes.code !== 0) throw new Error('Migrations failed: ' + migRes.out + migRes.err);

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(PORT), '--local', '--persist-to', PERSIST_REL,
      '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PW}`,
      '--var', 'REQUIRE_AUTH:true'
    ],
    { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );

  const out = {
    timestamp: istNow(),
    bug10a01_uiImportWipe: {},
    bug10a02_tinyAmount500: {},
    hostileDatesAndApptCsv: {},
    dialogsFired: []
  };

  let browser = null;
  try {
    await waitForServer(BASE_URL);

    // Provision + onboard local doctor via browser
    const launched = await launchBrowser();
    browser = launched.browser;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('dialog', async d => {
      out.dialogsFired.push({ url: page.url(), msg: d.message() });
      await d.dismiss().catch(() => {});
    });

    // Provision via admin login
    await page.goto(`${BASE_URL}/admin/login`, { waitUntil: 'networkidle' });
    await page.fill('#adminPassword', LOCAL_ADMIN_PW);
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('button[type="submit"]')]);
    await page.evaluate(async ({ id, pw }) => {
      await fetch('/api/admin/doctors', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: id, password: pw, email: 'locr@example.com' })
      });
    }, { id: DOC_ID, pw: DOC_PW });
    await page.goto(`${BASE_URL}/admin/logout`, { waitUntil: 'networkidle' });

    // Login & onboard DOC_ID
    await loginDoctor(page, BASE_URL, DOC_ID, DOC_PW);
    await page.fill('#doctorName', 'Dr. Repro Local');
    await page.fill('#clinicName', 'Repro Local Dental');
    await page.fill('#phone', '9876540001');
    await page.fill('#branch1Name', 'RS Puram');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('button[type="submit"]')]);

    // Seed 2 patients + 1 valid bill
    const seed = await page.evaluate(async () => {
      await fetch('/home/quickaddpatient', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ FirstName: 'FT Repro', LastName: 'One', CellPhone: '9555555501', Location: 'loc-1', Gender: '1' })
      });
      await fetch('/home/quickaddpatient', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ FirstName: 'FT Repro', LastName: 'Two', CellPhone: '9555555502', Location: 'loc-1', Gender: '2' })
      });
      const st = await fetch('/api/local-store').then(r => r.json());
      const p1 = String(st.state.patients[0].id);
      const bRes = await fetch('/patient/getaddbill', {
        method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: new URLSearchParams({ patientId: p1, description: 'Valid Root Canal', total: '2000', paid: '500', paymentMode: 'Cash' }).toString()
      }).then(r => r.json());
      return { p1, billId: bRes?.bill?.id || '' };
    });

    // =========================================================================
    // 1. REPRODUCE BUG-10A-02 TWICE (0.001 on getaddbill, addpayment, editbill + UI modal)
    // =========================================================================
    const tinyChecks = await page.evaluate(async ({ p1, billId }) => {
      const tryGetAddBill = async () => {
        const r = await fetch('/patient/getaddbill', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: new URLSearchParams({ patientId: p1, description: 'Tiny 0.001 Bill', total: '0.001', paid: '0', paymentMode: 'Cash' }).toString()
        });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      };
      const tryAddPay = async () => {
        const r = await fetch('/patient/addpayment', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId, amount: 0.001, mode: 'Cash' })
        });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      };
      const tryEditBill = async () => {
        const r = await fetch('/patient/editbill', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId, title: 'Tiny Edit', amount: 0.001 })
        });
        return { status: r.status, body: (await r.text()).slice(0, 200) };
      };
      return {
        getAddBill_repro1: await tryGetAddBill(),
        getAddBill_repro2: await tryGetAddBill(),
        addPayment_0001: await tryAddPay(),
        editBill_0001: await tryEditBill()
      };
    }, seed);

    // Also test via Patient Detail UI modal!
    await page.goto(`${BASE_URL}/patient/detail?patientid=${seed.p1}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button, a')).find(el => /add bill|invoices/i.test(el.innerText || ''));
      if (b) b.click();
    });
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 6000 });
    await page.fill('#uiAddBillForm_op input[name="description"]', 'FT Tiny 0.001 UI');
    await page.fill('#uiAddBillForm_op input[name="total"]', '0.001');
    await page.fill('#uiAddBillForm_op input[name="paid"]', '0');
    const [uiTinyResp] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'POST', { timeout: 5000 }).catch(() => null),
      page.click('#uiAddBillForm_op button[type="submit"]')
    ]);
    await page.waitForTimeout(500);
    const uiTinyMsg = (await page.locator('#pdActionModalBody .alert, #pdActionModalBody .ui-error-banner, #pdActionModalBody .text-danger').first().textContent().catch(() => '')).trim();
    await page.screenshot({ path: path.join(shotDir, 'BUG-10A-02-tiny-0001-bill.png'), fullPage: false });
    out.bug10a02_tinyAmount500 = { ...tinyChecks, uiHttpStatus: uiTinyResp ? uiTinyResp.status() : 'blocked-client', uiMsg: uiTinyMsg };

    // =========================================================================
    // 2. HOSTILE DATES & XSS/CSV ON REAL /calendar/saveevent + export.csv?module=appointments
    // =========================================================================
    const apptChecks = await page.evaluate(async ({ p1 }) => {
      const send = async (dateStr, timeStr, treatment) => {
        const fd = new URLSearchParams({
          PatientID: p1,
          NewEventDate: dateStr,
          NewEventTime: timeStr,
          NewEventDuration: '30',
          Location: 'loc-1',
          Treatment: treatment
        });
        const r = await fetch('/calendar/saveevent', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: fd.toString()
        });
        return { status: r.status, body: (await r.text()).slice(0, 220) };
      };
      return {
        xssCsvAppt: await send('12/12/2026', '11:00 AM', '=HYPERLINK("http://example.com","click") <script>alert(1)</script> "><img src=x onerror=alert(1)>'),
        feb31: await send('31/02/2026', '10:00 AM', 'Feb 31 Test'),
        yr1900: await send('01/01/1900', '10:00 AM', 'Year 1900 Test'),
        yr2100: await send('01/01/2100', '10:00 AM', 'Year 2100 Test'),
        am3: await send('12/12/2026', '03:00 AM', '3 AM Off-Hours Test')
      };
    }, seed);

    // Check /report/export.csv?module=appointments
    const apptCsv = await page.evaluate(async () => {
      const r = await fetch('/report/export.csv?module=appointments');
      return { status: r.status, text: await r.text() };
    });
    // Render calendar & appointmentlist to confirm 0 dialogs / XSS
    await page.goto(`${BASE_URL}/home/appointmentlist`, { waitUntil: 'networkidle' });
    await page.goto(`${BASE_URL}/calendar/index`, { waitUntil: 'networkidle' });
    out.hostileDatesAndApptCsv = {
      apptChecks,
      apptCsvStatus: apptCsv.status,
      apptCsvLines: apptCsv.text.split(/\r?\n/).filter(Boolean).slice(0, 10)
    };

    // =========================================================================
    // 3. REPRODUCE BUG-10A-01 VIA REAL UI ON /home/profileview (BEFORE & AFTER SCREENSHOTS!)
    // =========================================================================
    await page.goto(`${BASE_URL}/home/profileview`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => document.getElementById('metricPatients')?.textContent?.trim() === '2', { timeout: 6000 });
    const metricsBefore = await page.evaluate(() => ({
      patients: document.getElementById('metricPatients')?.textContent?.trim(),
      appointments: document.getElementById('metricAppointments')?.textContent?.trim()
    }));
    await page.screenshot({ path: path.join(shotDir, 'BUG-10A-01-before.png'), fullPage: false });

    const badJsonPath = path.join(DEFAULT_REPORT_DIR, 'results', 'tmp_wrong_struct.json');
    fs.writeFileSync(badJsonPath, JSON.stringify({ foo: 'bar', notABackup: true }), 'utf8');
    const [impUiResp] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/local-store/import')),
      page.setInputFiles('#importBackupInput', badJsonPath)
    ]);
    await page.waitForTimeout(600);
    fs.rmSync(badJsonPath, { force: true });

    const metricsAfter = await page.evaluate(() => ({
      patients: document.getElementById('metricPatients')?.textContent?.trim(),
      appointments: document.getElementById('metricAppointments')?.textContent?.trim(),
      feedback: document.getElementById('localDataFeedback')?.textContent?.trim()
    }));
    const kpisAfter = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()));
    await page.screenshot({ path: path.join(shotDir, 'BUG-10A-01-after.png'), fullPage: false });

    out.bug10a01_uiImportWipe = {
      metricsBefore,
      httpStatus: impUiResp.status(),
      metricsAfter,
      kpisAfter: kpisAfter.kpis,
      wipedClinicData: metricsBefore.patients === '2' && metricsAfter.patients === '0' && kpisAfter.kpis.totalCollected === 0
    };

    await ctx.close();
  } finally {
    if (browser) await browser.close().catch(() => {});
    killProc(server);
    await wait(800);
    fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase10a_repro_extra.json'), out);
  console.log('PHASE 10A REPRO & EXTRA:', JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
