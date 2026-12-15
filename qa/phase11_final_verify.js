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

function istDateOffset(days) {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  ist.setUTCDate(ist.getUTCDate() + days);
  return `${String(ist.getUTCDate()).padStart(2, '0')}/${String(ist.getUTCMonth() + 1).padStart(2, '0')}/${ist.getUTCFullYear()}`;
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const loginId = process.env.QA_LOGIN_1 || 'DG-FT1F';
  const password = process.env.QA_PASSWORD_1;
  if (!password) throw new Error('QA_PASSWORD_1 required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);

  const out = {
    timestamp: istNow(),
    channel,
    loginId,
    realPaymentRace: {},
    payVoidedReal: {},
    checkinTerminalRepro2: {},
    slotRaceRepro2: {},
    bookDeactivated: {},
    keyboardAndZoom: {},
    phase11Stability: {},
    phase11SecondCrawl: [],
    phase11ShadowLedgerReconcile: {},
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    const st0 = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const pts = st0.state.patients || [];
    const p1 = pts.find(p => (`${p.firstName} ${p.lastName}`).includes('Ramaswamy')) || pts[0];
    const p4 = pts.find(p => (`${p.firstName} ${p.lastName}`).includes('Aarav')) || pts[3];
    const allBills = Object.entries(st0.state.patientBills || {}).flatMap(([pid, bs]) => bs.map(b => ({ ...b, pid })));

    // 1. Real Payment Race on Invoice D (POST /patient/addpayment)
    const invD = allBills.find(b => b.pid === String(p4.id) && Number(b.balance) >= 2000 && !/void/i.test(b.status || ''));
    if (invD) {
      const raceRes = await page.evaluate(async ({ pid, billId, bal }) => {
        const req = () => fetch('/patient/addpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ patientId: pid, billId, amount: bal, mode: 'Cash', notes: 'FT Race Pay' })
        }).then(async r => ({ status: r.status, body: (await r.text()).slice(0, 180) }));
        const [r1, r2] = await Promise.all([req(), req()]);
        return { r1, r2 };
      }, { pid: invD.pid, billId: invD.id, bal: invD.balance });
      const kPost = await page.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
      out.realPaymentRace = {
        billId: invD.id,
        balance: invD.balance,
        ...raceRes,
        exactlyOneSucceeded: [raceRes.r1.status, raceRes.r2.status].filter(s => s === 200).length === 1,
        todayLeTotal: kPost.kpis.todayCollected <= kPost.kpis.totalCollected
      };
    }

    // 2. Try paying a Voided invoice via real POST /patient/addpayment
    const voidedBill = allBills.find(b => /void/i.test(b.status || ''));
    if (voidedBill) {
      out.payVoidedReal = await page.evaluate(async ({ pid, billId }) => {
        const r = await fetch('/patient/addpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ patientId: pid, billId, amount: 100, mode: 'Cash' })
        });
        return { status: r.status, body: (await r.text()).slice(0, 180) };
      }, { pid: voidedBill.pid, billId: voidedBill.id });
    }

    // 3. Repro #2: Check in Cancelled & Completed appointments via POST /home/patientcheckin
    const cancelledAppt = (st0.state.appointments || []).find(a => /cancel/i.test(a.status || ''));
    const completedAppt = (st0.state.appointments || []).find(a => /complet/i.test(a.status || '') && a.date === istDateOffset(0));
    if (cancelledAppt) {
      out.checkinTerminalRepro2.cancelled = await page.evaluate(async ({ ptId, apptId }) => {
        const r = await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(ptId)}&appointmentId=${encodeURIComponent(apptId)}`, { method: 'POST' });
        return { apptId, status: r.status, body: (await r.text()).slice(0, 120) };
      }, { ptId: cancelledAppt.patientId, apptId: cancelledAppt.id });
    }
    if (completedAppt) {
      out.checkinTerminalRepro2.completed = await page.evaluate(async ({ ptId, apptId }) => {
        const r = await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(ptId)}&appointmentId=${encodeURIComponent(apptId)}`, { method: 'POST' });
        return { apptId, status: r.status, body: (await r.text()).slice(0, 120) };
      }, { ptId: completedAppt.patientId, apptId: completedAppt.id });
    }
    // Check Dashboard Check Ins tab after terminal check-ins!
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.click('#tabTodayCheckin');
    await page.waitForTimeout(500);
    out.checkinTerminalRepro2.checkinsTabText = (await page.locator('#todayCheckin').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    await page.screenshot({ path: path.join(shotDir, 'BUG-terminal-appt-checkin.png'), fullPage: false });

    // 4. Repro #2: Simultaneous two-tab slot booking race (Tomorrow 04:30 PM loc-1)
    const tomDmy = istDateOffset(1);
    const slotRace2 = await page.evaluate(async ({ pt1, pt2, dateDmy }) => {
      const book = (pid) => fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          PatientID: pid, NewEventDate: dateDmy, NewEventTime: '04:30 PM',
          NewEventDuration: '30', Location: 'loc-1', Treatment: 'FT Slot Race Repro2', CheckConflict: true
        })
      }).then(async r => ({ status: r.status, body: (await r.text()).slice(0, 150) }));
      const [r1, r2] = await Promise.all([book(pt1), book(pt2)]);
      return { r1, r2 };
    }, { pt1: p1.id, pt2: p4.id, dateDmy: tomDmy });
    out.slotRaceRepro2 = {
      ...slotRace2,
      bothSucceeded: slotRace2.r1.status === 200 && slotRace2.r2.status === 200
    };

    // 5. Book appointment for a deactivated patient check
    const inactivePt = pts.find(p => p.active === false);
    if (inactivePt) {
      out.bookDeactivated = await page.evaluate(async ({ pid, dateDmy }) => {
        const r = await fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            PatientID: pid, NewEventDate: dateDmy, NewEventTime: '05:15 PM',
            NewEventDuration: '30', Location: 'loc-1', Treatment: 'FT Deactivated Book Test'
          })
        });
        return { patientId: pid, status: r.status, body: (await r.text()).slice(0, 150) };
      }, { pid: inactivePt.id, dateDmy: tomDmy });
    }

    // 6. Keyboard & 200% zoom check on Dashboard
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const focusedTag = await page.evaluate(() => ({ tag: document.activeElement?.tagName, text: (document.activeElement?.innerText || '').trim().slice(0, 40) }));
    // Test 200% zoom via 640x360 CSS viewport (equivalent to 200% zoom on 1280x720)
    await page.setViewportSize({ width: 640, height: 360 });
    await page.waitForTimeout(200);
    const zoom200Overflow = await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
    await page.setViewportSize({ width: 1280, height: 720 });
    out.keyboardAndZoom = { focusedTag, zoom200OverflowPx: zoom200Overflow };

    // 7. Phase 11 Stability Check: Create bill (Cash mode!), verify Cash mode persists in Report, Void it!
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Add Bill"), a:has-text("Add Bill"), [data-url*="getaddbill"]').first().click();
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    await page.fill('#billDesc', 'FT Phase11 Stability Cash Bill');
    await page.selectOption('#billMode', 'Cash');
    await page.fill('#billTotal', '500');
    await page.fill('#billPaid', '200');
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'POST'),
      page.click('#uiAddBillForm_op button[type="submit"]')
    ]);
    await page.waitForTimeout(600);
    // Check mode in Reports!
    await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    await page.selectOption('#reportModuleSelect', 'billing');
    await page.waitForTimeout(500);
    const cashRow = await page.evaluate(() => {
      const trs = Array.from(document.querySelectorAll('#otherModuleReportSection tbody tr'));
      const found = trs.find(tr => tr.innerText.includes('FT Phase11 Stability Cash Bill'));
      return found ? Array.from(found.querySelectorAll('td')).map(td => td.innerText.replace(/\s+/g, ' ').trim()) : null;
    });
    // Now void that stability bill via Patient Detail UI
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.locator('button:has-text("Add Bill"), a:has-text("Add Bill"), [data-url*="getaddbill"]').first().click();
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    const voidCard = page.locator('[data-bill-card]:has-text("FT Phase11 Stability Cash Bill")').first();
    let voidedCleanly = false;
    if (await voidCard.count()) {
      await voidCard.locator('.js-bill-void').click();
      await page.waitForTimeout(300);
      const reasonInp = voidCard.locator('input[type="text"], textarea').first();
      if (await reasonInp.count()) await reasonInp.fill('FT Phase11 cleanup void');
      const confirmVoidBtn = voidCard.locator('button:has-text("Confirm Void"), button:has-text("Void Invoice"), .js-void-confirm').first();
      if (await confirmVoidBtn.count()) {
        await confirmVoidBtn.click();
        await page.waitForTimeout(600);
        voidedCleanly = (await voidCard.innerText()).includes('Voided');
      }
    }
    out.phase11Stability = { cashRowInReport: cashRow, cashModePreserved: !!(cashRow && cashRow[6] === 'Cash'), voidedCleanly };

    // 8. Phase 11 Second Crawl + Shadow Ledger Final Reconciliation on DG-FT1F
    const crawlRoutes = [
      '/home/index', '/home/search', '/calendar/index', '/home/appointmentlist',
      '/lab/laboratory', '/patientconnect/index', '/report/reports', '/home/videos',
      '/social/index', '/home/settings', '/home/profile', '/home/profileview',
      '/home/support', '/home/faq'
    ];
    for (const rt of crawlRoutes) {
      const err0 = tel.consoleErrors.length;
      const r = await page.goto(`${baseUrl}${rt}`, { waitUntil: 'networkidle' });
      out.phase11SecondCrawl.push({
        route: rt,
        status: r?.status(),
        title: await page.title(),
        newConsoleErrors: tel.consoleErrors.length - err0
      });
    }

    // Reconcile Dashboard KPIs vs Billing Report vs Hand-computed /api/local-store!
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.reload({ waitUntil: 'networkidle' });
    const dashKpiApi = await page.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
    const dashKpiDom = await page.evaluate(() => ({
      activePatients: document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim(),
      todayAppointments: document.querySelector('[data-kpi="todayAppointments"]')?.textContent?.trim(),
      totalCollected: document.querySelector('[data-kpi="totalCollected"]')?.textContent?.trim(),
      todayCollected: document.querySelector('[data-kpi="todayCollected"]')?.textContent?.trim(),
      totalPending: document.querySelector('[data-kpi="totalPending"]')?.textContent?.trim()
    }));
    const finalStore = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const hand = (() => {
      const st = finalStore.state;
      const activePts = (st.patients || []).filter(p => p.active !== false).length;
      const inactivePts = (st.patients || []).filter(p => p.active === false).length;
      const todayDmy = istDateOffset(0);
      const todayAppts = (st.appointments || []).filter(a => a.date === todayDmy).length;
      const nonVoidBills = Object.values(st.patientBills || {}).flat().filter(b => String(b.status || '').toLowerCase() !== 'voided');
      const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
      const totalBilled = round2(nonVoidBills.reduce((s, b) => s + Number(b.amount || 0), 0));
      const totalCollected = round2(nonVoidBills.reduce((s, b) => s + Number(b.paid || 0), 0));
      const totalPending = round2(nonVoidBills.reduce((s, b) => s + Number(b.balance || 0), 0));
      return { activePts, inactivePts, todayAppts, nonVoidBillCount: nonVoidBills.length, totalBilled, totalCollected, totalPending };
    })();

    await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    await page.selectOption('#reportModuleSelect', 'billing');
    await page.waitForTimeout(500);
    const reportHeaderBadges = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#otherModuleReportSection .badge, #otherModuleReportSection [class*="pill"]')).slice(0, 5).map(e => e.innerText.trim())
    );

    out.phase11ShadowLedgerReconcile = {
      handComputed: hand,
      dashKpiApi: dashKpiApi.kpis,
      dashKpiDom,
      reportHeaderBadges,
      allTotalsMatchExactly:
        hand.activePts === dashKpiApi.kpis.activePatients &&
        hand.totalCollected === dashKpiApi.kpis.totalCollected &&
        hand.totalPending === dashKpiApi.kpis.totalPending &&
        hand.nonVoidBillCount === dashKpiApi.kpis.billCount
    };
  } finally {
    out.consoleErrors = tel.consoleErrors;
    out.pageErrors = tel.pageErrors;
    out.failedRequests = tel.failedRequests;
    out.endpoints = tel.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase11_final_verify.json'), out);
  console.log('PHASE 11 SUMMARY:', JSON.stringify({
    realPaymentRace: out.realPaymentRace,
    payVoidedReal: out.payVoidedReal,
    checkinTerminalRepro2: out.checkinTerminalRepro2,
    slotRaceRepro2: out.slotRaceRepro2,
    bookDeactivated: out.bookDeactivated,
    keyboardAndZoom: out.keyboardAndZoom,
    phase11Stability: out.phase11Stability,
    secondCrawlOk: out.phase11SecondCrawl.every(x => x.status === 200 && x.newConsoleErrors === 0),
    phase11ShadowLedgerReconcile: out.phase11ShadowLedgerReconcile,
    consoleErrors: out.consoleErrors.length,
    pageErrors: out.pageErrors.length
  }, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
