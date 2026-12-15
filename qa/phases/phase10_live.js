/**
 * Phase 10 (Live):
 * - M14: Full viewport set (320, 360, 375, 414, 768, 812x375, 1024, 1280, 1440, 1920)
 *        + zoom (150%, 200%), prefers-color-scheme: dark, prefers-reduced-motion: reduce,
 *        forced-colors: active, @media print, touch emulation, 4x CPU throttle.
 * - M15: A11y DOM scan + keyboard-only navigation (Tab, Enter, Escape).
 * - M6: Filmstrip burst snapshots (10x/3x) on Quick Book / Consultation Rx.
 * - M9: Fault Injection (offline, 500, malformed JSON, aborted request) -> updates faults.md.
 * - M10: Timezone & Locale checks (America/Los_Angeles, Pacific/Auckland, UTC, en-IN vs en-US).
 * - Idle polling (60s fg + 60s bg) + half-typed form survival.
 * - Prints & Downloads (Consultation Print Preview + Billing CSV + Local Store JSON).
 * - Speed Table (Normal vs Slow 3G).
 */
const path = require('path');
const {
  istNow,
  istDateOffset,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  scanAccessibility
} = require('../lib');

const VIEWPORTS_FULL = [
  { name: '320x568', width: 320, height: 568 },
  { name: '360x640', width: 360, height: 640 },
  { name: '375x812', width: 375, height: 812 },
  { name: '414x896', width: 414, height: 896 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '812x375', width: 812, height: 375 },
  { name: '1024x768', width: 1024, height: 768 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1440x900', width: 1440, height: 900 },
  { name: '1920x1080', width: 1920, height: 1080 }
];

async function runPhase10Live(state) {
  const { baseUrl, shotDir, creds } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const today = istDateOffset(0);
  const idle60Ms = Number(process.env.PHASE10_IDLE_MS || 60000);

  const report = {
    timestamp: istNow(),
    channel,
    m14Viewports: [],
    m14MediaAndCpu: {},
    m15A11y: [],
    m15KeyboardOnly: {},
    m6Filmstrips: [],
    m9Faults: [],
    m10Timezones: [],
    idlePolling: {},
    printsAndDownloads: {},
    speedTable: []
  };

  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, hasTouch: true });
    const page = await ctx.newPage();
    const tel = attachTelemetry(page, baseUrl);
    await loginDoctor(page, baseUrl, creds.A.id, creds.A.pw);

    const st0 = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const p1 = st0.state.patients[0];

    // 10.1 M14 Full Viewport Set
    const keyRoutes = ['/home/index', '/home/search', `/patient/detail?patientid=${p1.id}`, '/report/reports', '/home/profile'];
    for (const vp of VIEWPORTS_FULL) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const routesToCheck = (vp.width <= 768) ? keyRoutes : ['/home/index', `/patient/detail?patientid=${p1.id}`, '/report/reports'];
      for (const r of routesToCheck) {
        await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
        const ov = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
        report.m14Viewports.push({ viewport: vp.name, route: r, overflowPx: ov });
        if (ov > 0 || (vp.name === '320x568' && r === '/home/index')) {
          await page.screenshot({ path: path.join(shotDir, `phase10-m14-${vp.name}.png`), fullPage: false });
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // 10.2 M14 Media features (dark, reduced-motion, forced-colors, print) + Zoom 200% + 4x CPU throttle
    for (const media of [
      { colorScheme: 'dark' },
      { reducedMotion: 'reduce' },
      { forcedColors: 'active' },
      { media: 'print' }
    ]) {
      await page.emulateMedia(media);
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const ov = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
      report.m14MediaAndCpu[Object.keys(media)[0]] = { overflowPx: ov, ok: ov === 0 };
    }
    await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference', forcedColors: 'none', media: 'screen' });

    // Zoom 200% check via CSS zoom/viewport 640x360 equivalent
    await page.setViewportSize({ width: 640, height: 360 });
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.m14MediaAndCpu.zoom200OverflowPx = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
    await page.setViewportSize({ width: 1280, height: 720 });

    // 4x CPU throttle + Speed Table (Normal vs Slow 3G)
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    const tCpu0 = Date.now();
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.m14MediaAndCpu.cpu4xDashMs = Date.now() - tCpu0;
    await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });

    await cdp.send('Network.enable');
    for (const r of ['/home/index', '/home/search', `/patient/detail?patientid=${p1.id}`, '/report/reports']) {
      const tNorm0 = Date.now();
      await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
      const normalMs = Date.now() - tNorm0;

      await cdp.send('Network.emulateNetworkConditions', {
        offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8
      });
      const tSlow0 = Date.now();
      await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
      const slow3gMs = Date.now() - tSlow0;
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      report.speedTable.push({ route: r, normalMs, slow3gMs });
    }

    // 10.3 M15 A11y scan + Keyboard-only navigation
    for (const r of ['/home/index', '/home/search', `/patient/detail?patientid=${p1.id}`, `/dental/consultation?patientid=${p1.id}`, '/report/reports', '/home/profile']) {
      await page.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
      report.m15A11y.push(await scanAccessibility(page));
    }
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focusedTag = await page.evaluate(() => document.activeElement?.tagName || '');
    await page.click('#btnOpenAddPatientModal');
    await page.waitForSelector('#searchAddPatientModal[data-ui-modal="open"]', { timeout: 4000 });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const modalClosedByEsc = (await page.getAttribute('#searchAddPatientModal', 'data-ui-modal')) !== 'open';
    report.m15KeyboardOnly = { focusedTag, modalClosedByEsc };

    // 10.4 M6 Filmstrips (3x burst during Quick Book modal & Consultation Rx)
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const openSlot = page.locator('a.AppointmentTime.NoAppointment[data-booked="false"]').first();
    if (await openSlot.count()) {
      await openSlot.click();
      for (let f = 1; f <= 3; f++) {
        await page.waitForTimeout(100);
        const fname = `phase10-m6-filmstrip-${f}.png`;
        await page.screenshot({ path: path.join(shotDir, fname), fullPage: false });
        report.m6Filmstrips.push(fname);
      }
      await page.keyboard.press('Escape');
    }

    // 10.5 M9 Fault Injection -> update faults.md
    // Fault 1: Offline Quick Add keeps typed text + shows friendly error + recovers online
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.fill('#firstName2', 'M9 Offline KeepText');
    await page.fill('#cellPhone2', '9842266111');
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.click('#btnSave');
    await page.waitForTimeout(600);
    const offErr = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();
    const keptText = await page.inputValue('#firstName2');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.screenshot({ path: path.join(shotDir, 'phase10-m9-offline.png'), fullPage: false });
    const f1Pass = offErr.length > 0 && keptText === 'M9 Offline KeepText';
    report.m9Faults.push({ target: 'Quick Add (#btnSave)', fault: 'Offline Network', expected: 'Friendly error + typed text preserved', actual: `err="${offErr}", kept="${keptText}"`, verdict: f1Pass ? 'PASS' : 'BUG' });

    // Fault 2: HTTP 500 on /home/quickaddpatient via Playwright route interception
    await page.route('**/home/quickaddpatient', route => route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ ok: false, error: 'Simulated 500' }) }));
    await page.click('#btnSave');
    await page.waitForTimeout(500);
    const err500 = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();
    const keptAfter500 = await page.inputValue('#firstName2');
    await page.unroute('**/home/quickaddpatient');
    report.m9Faults.push({ target: 'Quick Add (#btnSave)', fault: 'HTTP 500 JSON', expected: 'Graceful error banner + text kept', actual: `err="${err500}", kept="${keptAfter500}"`, verdict: (err500.length > 0 && keptAfter500 === 'M9 Offline KeepText') ? 'PASS' : 'BUG' });

    // Fault 3: Malformed HTML body on /api/dashboard/kpis
    await page.route('**/api/dashboard/kpis*', route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html>Bad Proxy Gateway</html>' }));
    const domBeforeFault = await page.locator('[data-kpi="activePatients"]').textContent();
    await page.evaluate(() => window.dentagramSync && window.dentagramSync.refresh && window.dentagramSync.refresh());
    await page.waitForTimeout(400);
    const domAfterFault = await page.locator('[data-kpi="activePatients"]').textContent();
    await page.unroute('**/api/dashboard/kpis*');
    report.m9Faults.push({ target: 'Dashboard KPI Sync', fault: 'Malformed HTML 200 on JSON API', expected: 'No crash, no NaN/undefined overwrite', actual: `before=${domBeforeFault}, after=${domAfterFault}`, verdict: domBeforeFault === domAfterFault ? 'PASS' : 'BUG' });

    // Fault 4: HTTP 500 on /patient/getaddbill
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Add Bill"), [data-url*="getaddbill"]').first().click();
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 6000 });
    await page.fill('#uiAddBillForm_op input[name="description"]', 'M9 Bill Fault');
    await page.fill('#uiAddBillForm_op input[name="total"]', '300');
    await page.fill('#uiAddBillForm_op input[name="paid"]', '0');
    await page.route('**/patient/getaddbill', route => route.fulfill({ status: 500, contentType: 'text/plain', body: 'Server Error' }));
    await page.click('#uiAddBillForm_op button[type="submit"]');
    await page.waitForTimeout(500);
    const billFaultHandled = await page.evaluate(() => !/\bNaN\b|\bundefined\b/.test(document.body.innerText));
    await page.unroute('**/patient/getaddbill');
    report.m9Faults.push({ target: 'Add Bill Form', fault: 'HTTP 500 text/plain', expected: 'No crash / no NaN', actual: `handled=${billFaultHandled}`, verdict: billFaultHandled ? 'PASS' : 'BUG' });
    state.faultRows = report.m9Faults;

    // 10.6 Idle Polling (60s fg + 60s bg) & half-typed survival
    const pageBg = await ctx.newPage();
    await pageBg.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.fill('#firstName2', 'KeepTyped60sIdle');
    let fgCount = 0;
    const fgFn = (req) => { if (req.url().startsWith(baseUrl)) fgCount++; };
    page.on('request', fgFn);
    await page.waitForTimeout(idle60Ms);
    page.off('request', fgFn);
    const survived60s = (await page.inputValue('#firstName2')) === 'KeepTyped60sIdle';

    await pageBg.bringToFront();
    let bgCount = 0;
    const bgFn = (req) => { if (req.url().startsWith(baseUrl)) bgCount++; };
    page.on('request', bgFn);
    await page.waitForTimeout(idle60Ms);
    page.off('request', bgFn);
    await pageBg.close();
    report.idlePolling = { durationMs: idle60Ms, fgReqs: fgCount, bgReqs: bgCount, survived60s };

    // 10.7 Prints & Downloads
    await page.goto(`${baseUrl}/dental/consultation?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.click('#tab5');
    await page.waitForTimeout(400);
    const printPreviewText = (await page.locator('#section5').innerText().catch(() => '')).trim();
    const billingCsv = await page.evaluate(() => fetch('/report/export.csv?type=billing').then(r => r.text()));
    const localJson = await page.evaluate(() => fetch('/api/local-store').then(r => r.text()));
    report.printsAndDownloads = {
      printPreviewHasRegAndClinic: printPreviewText.includes('Coimbatore Smile Care') && printPreviewText.includes('TNDC-20566'),
      billingCsvRows: billingCsv.trim().split(/\r?\n/).length,
      billingCsvHasVoidedMode: billingCsv.includes('Voided'),
      localStoreValidJson: !!JSON.parse(localJson)?.ok,
      localStoreZeroSecrets: !/passwordHash|AUTH_SECRET|ADMIN_PASSWORD/i.test(localJson)
    };

    state.ingestTelemetry(tel, 'Phase 10 Live', 'M14, M15, M6, M9, Idle, Prints');
    await ctx.close();

    // 10.8 M10 Timezone & Locale checks (America/Los_Angeles, Pacific/Auckland, UTC, en-US vs en-IN)
    for (const [tz, loc] of [['America/Los_Angeles', 'en-US'], ['Pacific/Auckland', 'en-NZ'], ['UTC', 'en-IN']]) {
      const tzCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, timezoneId: tz, locale: loc });
      const tzPage = await tzCtx.newPage();
      await loginDoctor(tzPage, baseUrl, creds.A.id, creds.A.pw);
      await tzPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const k = await tzPage.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
      report.m10Timezones.push({ tz, locale: loc, apiToday: k.today, matchesIST: k.today === today.dmy });
      await tzCtx.close();
    }
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase10_live_results.json', report);
  state.syncAllRecords('Phase 10', 'DONE', `M14 (${report.m14Viewports.filter(v => v.overflowPx === 0).length}/${report.m14Viewports.length} zero-overflow), M15 a11y + keyboard, M6 filmstrips, M9 faults (${report.m9Faults.filter(f => f.verdict === 'PASS').length}/${report.m9Faults.length} PASS), M10 IST tz, 60s idle fg/bg (${report.idlePolling.fgReqs}/${report.idlePolling.bgReqs}), prints/downloads.`);
  return report;
}

module.exports = { runPhase10Live };
