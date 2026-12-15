const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  writeJson
} = require('./lib');

function istTodayDmy() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  return `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}/${ist.getUTCFullYear()}`;
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const loginId = process.env.QA_LOGIN_1 || 'DG-FT1F';
  const password = process.env.QA_PASSWORD_1;
  if (!password) throw new Error('QA_PASSWORD_1 required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();

  const report = {
    timestamp: istNow(),
    channel,
    loginId,
    phase8: {
      responsive: [],
      accessibility: [],
      offlineSave: {},
      twoTabSync: {},
      idlePolling: {},
      istTimezoneShift: [],
      speedTable: []
    },
    phase9: {
      wrongOrder: {},
      rapidNav: {},
      twoTabRace: {},
      impatientDoubleClick: {}
    },
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);

  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const st = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const pts = st.state.patients || [];
    const p1 = pts.find(p => (`${p.firstName} ${p.lastName}`).includes('Ramaswamy')) || pts[0];
    const p4 = pts.find(p => (`${p.firstName} ${p.lastName}`).includes('Aarav')) || pts[3];

    // 8.1 & 8.9 Responsive + Speed Table
    const screens = [
      '/home/index',
      '/home/search',
      '/calendar/index',
      '/home/appointmentlist',
      `/patient/detail?patientid=${p1.id}`,
      `/dental/consultation?patientid=${p1.id}`,
      '/report/reports',
      '/patientconnect/index',
      '/social/index',
      '/lab/laboratory',
      '/home/videos',
      '/home/settings',
      '/home/profile',
      '/home/profileview'
    ];
    const viewports = [
      { name: '375x812', width: 375, height: 812 },
      { name: '768x1024', width: 768, height: 1024 },
      { name: '812x375-land', width: 812, height: 375 },
      { name: '1280x720', width: 1280, height: 720 },
      { name: '1920x1080', width: 1920, height: 1080 }
    ];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      const routeSubset = (vp.name === '375x812' || vp.name === '768x1024')
        ? screens
        : ['/home/index', `/patient/detail?patientid=${p1.id}`, '/report/reports', '/home/profile'];
      for (const route of routeSubset) {
        const t0 = Date.now();
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        const loadMs = Date.now() - t0;
        const metrics = await page.evaluate(() => {
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth);
          const smallTargets = Array.from(document.querySelectorAll('button, a[href], input, select')).filter(el => {
            const r = el.getBoundingClientRect();
            const s = getComputedStyle(el);
            return r.width > 0 && r.height > 0 && s.display !== 'none' && s.visibility !== 'hidden' && (r.height < 30 || r.width < 30);
          }).slice(0, 8).map(el => ({
            tag: el.tagName,
            text: (el.innerText || el.getAttribute('aria-label') || el.id || '').trim().slice(0, 30),
            w: Math.round(el.getBoundingClientRect().width),
            h: Math.round(el.getBoundingClientRect().height)
          }));
          return { overflowPx, smallTargetsCount: smallTargets.length, smallTargets };
        });
        report.phase8.responsive.push({ viewport: vp.name, route, loadMs, ...metrics });
        if (vp.name === '1280x720') {
          report.phase8.speedTable.push({ route, normalMs: loadMs });
        }
        if (metrics.overflowPx > 0 || (vp.name === '375x812' && route === '/home/index')) {
          const safe = route.replace(/[^a-z0-9]+/gi, '_').slice(0, 30);
          await page.screenshot({ path: path.join(shotDir, `phase8-${vp.name}-${safe}.png`), fullPage: false });
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 720 });

    // 8.2 Accessibility audit (labels, icon-only button names, 200% zoom overflow)
    for (const route of ['/home/index', `/patient/detail?patientid=${p1.id}`, '/report/reports', '/home/profile']) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      const a11y = await page.evaluate(() => {
        const unlabeledInputs = Array.from(document.querySelectorAll('input:not([type=hidden]), select, textarea')).filter(el => {
          const r = el.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const id = el.id;
          const hasLabel = (id && !!document.querySelector(`label[for="${CSS.escape(id)}"]`)) || !!el.closest('label') || !!el.getAttribute('aria-label') || !!el.getAttribute('aria-labelledby');
          return !hasLabel;
        }).map(el => ({ id: el.id, name: el.name, type: el.type }));

        const unnamedButtons = Array.from(document.querySelectorAll('button')).filter(b => {
          const r = b.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) return false;
          const txt = (b.innerText || '').trim();
          return !txt && !b.getAttribute('aria-label') && !b.getAttribute('title');
        }).map(b => ({ id: b.id, cls: b.className }));

        return { unlabeledInputs, unnamedButtons };
      });
      report.phase8.accessibility.push({ route, ...a11y });
    }

    // 8.3 Offline Save test on Quick Add (typed data preserved + friendly error + online save succeeds once!)
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await page.fill('#firstName2', 'FT Offline Recovery Test');
    await page.fill('#cellPhone2', '9876543298');
    await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
    await page.click('#btnSave');
    await page.waitForTimeout(800);
    const offlineErr = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();
    const keptNameOffline = await page.inputValue('#firstName2');
    const keptPhoneOffline = await page.inputValue('#cellPhone2');
    await page.screenshot({ path: path.join(shotDir, 'phase8-offline-save.png'), fullPage: false });
    // Restore online and save!
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    const [onlineResp] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST', { timeout: 10000 }).catch(() => null),
      page.click('#btnSave')
    ]);
    await page.waitForTimeout(600);
    const stAfterOff = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const offMatches = (stAfterOff.state.patients || []).filter(p => (`${p.firstName} ${p.lastName}`).includes('Offline Recovery Test'));
    report.phase8.offlineSave = {
      offlineErr,
      keptNameOffline,
      keptPhoneOffline,
      onlineStatus: onlineResp ? onlineResp.status() : null,
      recordsCreated: offMatches.length
    };

    // 8.4 & 8.5 Two-Tab Real-Time Sync + Idle Polling (35s foreground & 35s hidden-tab check -> scaled to req/min) + Form Text Survival
    const pageB = await ctx.newPage();
    await pageB.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    // Type half a form in Tab A, measure idle requests over 32s in foreground
    await page.fill('#firstName2', 'HalfTypedPatientStaySafe');
    let fgReqs = 0;
    const fgListener = (req) => { if (req.url().startsWith(baseUrl)) fgReqs++; };
    page.on('request', fgListener);
    await page.waitForTimeout(32000);
    page.off('request', fgListener);
    const halfTypedAfter32s = await page.inputValue('#firstName2');

    // Switch focus to pageB so page becomes hidden-ish, measure requests on page for 32s
    await pageB.bringToFront();
    let bgReqs = 0;
    const bgListener = (req) => { if (req.url().startsWith(baseUrl)) bgReqs++; };
    page.on('request', bgListener);
    await page.waitForTimeout(32000);
    page.off('request', bgListener);

    // Real-time sync timing: create a bill on P1 in Tab B, measure how fast Tab A's Dashboard KPI updates when Tab A regains focus / BroadcastChannel!
    const kpiBeforeSync = await page.locator('[data-kpi="totalCollected"]').textContent();
    await pageB.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await pageB.locator('button:has-text("Add Bill"), a:has-text("Add Bill"), [data-url*="getaddbill"]').first().click();
    await pageB.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    await pageB.fill('#uiAddBillForm_op input[name="description"]', 'FT TwoTab Sync Bill');
    await pageB.fill('#uiAddBillForm_op input[name="total"]', '100');
    await pageB.fill('#uiAddBillForm_op input[name="paid"]', '100');
    const tSync0 = Date.now();
    await pageB.click('#uiAddBillForm_op button[type="submit"]');
    await pageB.waitForTimeout(600);
    await page.bringToFront();
    await page.waitForFunction((prev) => {
      const el = document.querySelector('[data-kpi="totalCollected"]');
      return el && el.textContent.trim() !== prev;
    }, kpiBeforeSync, { timeout: 10000 }).catch(() => {});
    const syncMs = Date.now() - tSync0;
    const kpiAfterSync = await page.locator('[data-kpi="totalCollected"]').textContent();
    await pageB.close();

    report.phase8.idlePolling = {
      fgRequestsIn32s: fgReqs,
      fgReqPerMinEst: Math.round((fgReqs / 32) * 60),
      bgRequestsIn32s: bgReqs,
      halfTypedAfter32s,
      textSurvivedPoll: halfTypedAfter32s === 'HalfTypedPatientStaySafe'
    };
    report.phase8.twoTabSync = { kpiBeforeSync, kpiAfterSync, syncMs, synced: kpiBeforeSync !== kpiAfterSync };

    // 8.7 IST Timezone Shift Check (America/Los_Angeles & Pacific/Auckland)
    for (const tz of ['America/Los_Angeles', 'Pacific/Auckland']) {
      const tzCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, timezoneId: tz });
      const tzPage = await tzCtx.newPage();
      await loginDoctor(tzPage, baseUrl, loginId, password);
      await tzPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const tzApi = await tzPage.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
      const tzDomDate = await tzPage.evaluate(() => document.body.innerText.match(/\d{2}\s+[A-Z][a-z]{2}\s+2026/g) || []);
      report.phase8.istTimezoneShift.push({
        tz,
        apiToday: tzApi.today,
        apiTodayDisplay: tzApi.todayDisplay,
        matchesIST: tzApi.today === istTodayDmy(),
        domDatesSample: [...new Set(tzDomDate)].slice(0, 4)
      });
      await tzCtx.close();
    }

    // ==================== PHASE 9: EXPLORATORY CHAOS ====================
    // 9.3 Wrong order: check-in a Cancelled appointment, pay a voided invoice, book for a deactivated patient
    const stNow = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const cancelledAppt = (stNow.state.appointments || []).find(a => /cancel/i.test(a.status || ''));
    let checkinCancelledRes = null;
    if (cancelledAppt) {
      checkinCancelledRes = await page.evaluate(async ({ ptId, apptId }) => {
        const r = await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(ptId)}&appointmentId=${encodeURIComponent(apptId)}`, { method: 'POST' });
        return { status: r.status, body: (await r.text()).slice(0, 180) };
      }, { ptId: cancelledAppt.patientId, apptId: cancelledAppt.id });
    }
    // Find a voided bill (created during Phase 3B E-07!) and try paying it via API
    const voidedBill = Object.values(stNow.state.patientBills || {}).flat().find(b => /void/i.test(b.status || ''));
    let payVoidedRes = null;
    if (voidedBill) {
      payVoidedRes = await page.evaluate(async (billId) => {
        const r = await fetch('/patient/addbillpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId, amount: 100, mode: 'Cash' })
        });
        return { status: r.status, body: (await r.text()).slice(0, 180) };
      }, voidedBill.id);
    }
    report.phase9.wrongOrder = { checkinCancelledRes, payVoidedRes };

    // 9.5 Rapid navigation (20 clicks across sidebar links) + check duplicate KPI strips
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const navHrefs = ['/home/search', '/calendar/index', '/home/appointmentlist', '/report/reports', '/home/index'];
    for (let i = 0; i < 20; i++) {
      const target = navHrefs[i % navHrefs.length];
      await page.goto(`${baseUrl}${target}`, { waitUntil: 'domcontentloaded' });
    }
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const widgetCounts = await page.evaluate(() => ({
      kpiStrips: document.querySelectorAll('#dentagramDashboardKpis, .ui-kpi-strip').length,
      charts: document.querySelectorAll('canvas').length,
      scheduleCards: document.querySelectorAll('#todayPatients').length
    }));
    report.phase9.rapidNav = { clicks: 20, widgetCounts };

    // 9.6 Two-tab simultaneous race: pay full remaining balance of Invoice D (₹2,500 on P4) from 2 tabs simultaneously!
    const p4Bills = (stNow.state.patientBills || {})[p4.id] || [];
    const invD = p4Bills.find(b => Number(b.balance) >= 2000 && !/void/i.test(b.status || ''));
    if (invD) {
      const raceRes = await page.evaluate(async ({ billId, bal }) => {
        const req = () => fetch('/patient/addbillpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId, amount: bal, mode: 'Cash' })
        }).then(async r => ({ status: r.status, body: (await r.text()).slice(0, 160) }));
        const [r1, r2] = await Promise.all([req(), req()]);
        return { r1, r2 };
      }, { billId: invD.id, bal: invD.balance });
      const kpiPostRace = await page.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
      report.phase9.twoTabRace.paymentRace = {
        ...raceRes,
        exactlyOneSucceeded: ([raceRes.r1.status, raceRes.r2.status].filter(s => s === 200).length === 1),
        todayNeverExceedsTotal: kpiPostRace.kpis.todayCollected <= kpiPostRace.kpis.totalCollected
      };
    }

    // Two-tab simultaneous slot booking race (Tomorrow 04:00 PM loc-1)
    const tomDmy = (() => {
      const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
      ist.setUTCDate(ist.getUTCDate() + 1);
      return `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}/${ist.getUTCFullYear()}`;
    })();
    const slotRace = await page.evaluate(async ({ ptId1, ptId2, dateDmy }) => {
      const book = (pid) => fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          PatientID: pid, NewEventDate: dateDmy, NewEventTime: '04:00 PM',
          NewEventDuration: '30', Location: 'loc-1', Treatment: 'FT Race Slot', CheckConflict: true
        })
      }).then(async r => ({ status: r.status, body: (await r.text()).slice(0, 150) }));
      const [r1, r2] = await Promise.all([book(ptId1), book(ptId2)]);
      return { r1, r2 };
    }, { ptId1: p1.id, ptId2: p4.id, dateDmy: tomDmy });
    report.phase9.twoTabRace.slotRace = slotRace;
  } finally {
    report.consoleErrors = tel.consoleErrors;
    report.pageErrors = tel.pageErrors;
    report.failedRequests = tel.failedRequests;
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase8_9.json'), report);
  console.log('PHASE 8 & 9 SUMMARY:', JSON.stringify({
    overflows: report.phase8.responsive.filter(r => r.overflowPx > 0),
    a11yIssues: report.phase8.accessibility.filter(a => a.unlabeledInputs.length || a.unnamedButtons.length),
    offlineSave: report.phase8.offlineSave,
    idlePolling: report.phase8.idlePolling,
    twoTabSync: report.phase8.twoTabSync,
    istTimezoneShift: report.phase8.istTimezoneShift,
    speedTable: report.phase8.speedTable,
    phase9: report.phase9,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
