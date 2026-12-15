const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loginAdmin,
  loginDoctor,
  writeJson
} = require('./lib');

const TARGET_DELETE_IDS = new Set([
  'DG-FT1F', 'DG-FT2E',
  'DG-FT1E', 'DG-FT2D',
  'DG-FT1D', 'DG-FT2C',
  'DG-FT1C', 'DG-FT2B',
  'DG-FT1B', 'DG-FT1', 'DG-FT2'
]);

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const adminPw = process.env.ADMIN_PASSWORD;
  const legId = process.env.LEGACY_LOGIN || 'DG-1001';
  const legPw = process.env.LEGACY_PASSWORD;
  if (!adminPw || !legPw) throw new Error('ADMIN_PASSWORD and LEGACY_PASSWORD env vars are required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();
  const report = {
    timestamp: istNow(),
    channel,
    baseUrl,
    adminCleanup: { deleted: [], skippedNotPresent: [], initialCount: 0, finalCount: 0, finalKpis: {}, remainingIds: [] },
    liveChecks: {},
    consoleErrors: [],
    pageErrors: []
  };

  try {
    // 1. Admin Portal Cleanup + BUG-014 Live Check
    const admCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const admPage = await admCtx.newPage();
    const admTel = attachTelemetry(admPage, baseUrl);
    await loginAdmin(admPage, baseUrl, adminPw);
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent?.includes('Loading'));

    // Fetch doctor list via API so we delete accurately by ID
    const listBefore = await admPage.evaluate(() => fetch('/api/admin/doctors', { cache: 'no-store' }).then(r => r.json()));
    const docsBefore = listBefore.doctors || [];
    report.adminCleanup.initialCount = docsBefore.length;

    const existingMap = new Map(docsBefore.map(d => [String(d.loginId || '').toUpperCase(), d]));
    for (const loginId of TARGET_DELETE_IDS) {
      const doc = existingMap.get(loginId);
      if (!doc) {
        report.adminCleanup.skippedNotPresent.push(loginId);
        continue;
      }
      const delRes = await admPage.evaluate(async (id) => {
        const r = await fetch('/api/admin/doctors/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id })
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      }, doc.id);
      if (!delRes.json?.ok) throw new Error(`Failed deleting ${loginId}: ${JSON.stringify(delRes)}`);
      report.adminCleanup.deleted.push(loginId);
    }

    // BUG-014 Live Check: POST /api/admin/doctors with "DG-BAD !#$" -> HTTP 400
    report.liveChecks.bug014AdminInvalidId = await admPage.evaluate(async () => {
      const r = await fetch('/api/admin/doctors', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ loginId: 'DG-BAD !#$', password: 'TempPassword#2026' })
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    });

    // Reload Admin Portal to read fresh final KPIs & remaining rows
    await admPage.reload({ waitUntil: 'networkidle' });
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent?.includes('Loading'));
    const afterAdmin = await admPage.evaluate(() => ({
      kpis: {
        doctors: document.getElementById('kpiDoctors')?.textContent?.trim(),
        active: document.getElementById('kpiActive')?.textContent?.trim(),
        patients: document.getElementById('kpiPatients')?.textContent?.trim(),
        collected: document.getElementById('kpiCollected')?.textContent?.trim()
      },
      remainingIds: Array.from(document.querySelectorAll('#doctorsTbody tr td:first-child strong')).map(el => el.textContent.trim())
    }));
    report.adminCleanup.finalCount = afterAdmin.remainingIds.length;
    report.adminCleanup.finalKpis = afterAdmin.kpis;
    report.adminCleanup.remainingIds = afterAdmin.remainingIds;

    await admPage.click('a[href="/admin/logout"]');
    await admCtx.close();

    // 2. Live ?v=26 Smoke Verification on /account/login & DG-1001
    const docCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await docCtx.newPage();
    const tel = attachTelemetry(page, baseUrl);

    await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    const loginCensus = await controlCensus(page);
    report.liveChecks.loginAssets = loginCensus.assets;
    report.liveChecks.loginAssetsV26 = loginCensus.assets.every(a => a.includes('?v=26'));

    // Check Tamil font Cache-Control header directly
    const fontResp = await page.request.get(`${baseUrl}/Content/ui/fonts/NotoSansTamil-Variable.ttf`);
    report.liveChecks.bug016TamilFont = {
      status: fontResp.status(),
      cacheControl: fontResp.headers()['cache-control'] || '',
      immutable: /immutable/i.test(fontResp.headers()['cache-control'] || '')
    };

    // Sign in as DG-1001
    await loginDoctor(page, baseUrl, legId, legPw);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);

    const dashCensus = await controlCensus(page);
    report.liveChecks.dashAssetsV26 = dashCensus.assets.every(a => a.includes('?v=26'));

    const kpisBefore = await page.evaluate(async () => {
      const api = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json());
      return {
        api: api.kpis,
        today: api.today,
        cells: Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim()),
        checkinBadge: (document.getElementById('tabTodayCheckin')?.innerText || '').replace(/\s+/g, ' ').trim()
      };
    });
    report.liveChecks.bug004Dg1001CheckInsZero = {
      kpis: kpisBefore.api,
      cells: kpisBefore.cells,
      checkinBadge: kpisBefore.checkinBadge,
      passed: kpisBefore.api.checkinsCount === 0 && /Check Ins\s*0\b/.test(kpisBefore.checkinBadge)
    };
    await page.screenshot({ path: path.join(shotDir, 'live-v26-dg1001-dashboard-clean.png'), fullPage: false });

    // BUG-005 Live Check: Mr. Arjun (2224001) legacy invoice #INV-057593 has Edit/Delete payment buttons!
    await page.goto(`${baseUrl}/patient/detail?patientid=2224001`, { waitUntil: 'networkidle' });
    await page.waitForSelector('.js-pd-open-bills', { state: 'visible', timeout: 8000 });
    await page.click('.js-pd-open-bills');
    await page.waitForSelector('[data-bill-card]', { state: 'visible', timeout: 8000 });
    await page.waitForTimeout(400);
    const arjunCheck = await page.evaluate(() => {
      const c = document.querySelector('[data-bill-card]');
      return {
        text: c?.innerText?.replace(/\s+/g, ' ').trim() || '',
        editPayBtns: c ? c.querySelectorAll('.js-bill-edit-pay').length : 0,
        delPayBtns: c ? c.querySelectorAll('.js-bill-del-pay').length : 0
      };
    });
    report.liveChecks.bug005LegacyPayments = {
      ...arjunCheck,
      passed: arjunCheck.editPayBtns >= 1 && arjunCheck.delPayBtns >= 1
    };
    await page.screenshot({ path: path.join(shotDir, 'live-v26-arjun-legacy-payments-fixed.png'), fullPage: false });

    // BUG-001 Live Check: POST /api/local-store/import with {} -> HTTP 400 AND DG-1001 untouched!
    const importRes = await page.evaluate(async () => {
      const r = await fetch('/api/local-store/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}'
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    });
    const kpisAfterImportProbe = await page.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).then(d => d.kpis));
    report.liveChecks.bug001ImportEmptyBlocked = {
      ...importRes,
      dataIntact: kpisAfterImportProbe.activePatients === kpisBefore.api.activePatients && kpisAfterImportProbe.totalCollected === kpisBefore.api.totalCollected,
      passed: importRes.status === 400 && kpisAfterImportProbe.activePatients === kpisBefore.api.activePatients
    };

    // BUG-007 Live Check: POST /patient/getaddbill with total=0.001 -> HTTP 400
    report.liveChecks.bug007TinyBill400 = await page.evaluate(async () => {
      const fd = new URLSearchParams();
      fd.set('patientId', '2224001');
      fd.set('description', 'Tiny probe');
      fd.set('total', '0.001');
      fd.set('paid', '0');
      const r = await fetch('/patient/getaddbill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: fd.toString()
      });
      return { status: r.status, body: (await r.text()).slice(0, 180) };
    });

    // BUG-012 Live Check: POST /calendar/saveevent with 31/02/2026 -> HTTP 400
    report.liveChecks.bug012InvalidDate400 = await page.evaluate(async () => {
      const fd = new URLSearchParams();
      fd.set('PatientId', '2224001');
      fd.set('StartDate', '31/02/2026');
      fd.set('StartTime', '10:00 AM');
      fd.set('Duration', '30');
      fd.set('LocationId', 'loc-1');
      const r = await fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: fd.toString()
      });
      return { status: r.status, body: (await r.text()).slice(0, 180) };
    });

    // BUG-016 Live Check: GET /patient/getaddbill?patientid=999999 -> HTTP 404
    const foreignBillResp = await page.evaluate(async () => {
      const r = await fetch('/patient/getaddbill?patientid=999999');
      return { status: r.status };
    });
    report.liveChecks.bug016ForeignBill404 = foreignBillResp;

    // Filter out expected 400/404 browser console resource logs caused by our explicit negative API probes above
    report.consoleErrors = tel.consoleErrors.filter(e => !/status of 40[04]/.test(e.text));
    report.pageErrors = tel.pageErrors;
    await docCtx.close();
  } finally {
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'live_v26_verify.json'), report);
  console.log('=== LIVE ?v=26 CLEANUP & VERIFICATION ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
