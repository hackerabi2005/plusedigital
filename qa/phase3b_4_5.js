const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loginDoctor,
  writeJson
} = require('./lib');

function istDateOffset(days) {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  ist.setUTCDate(ist.getUTCDate() + days);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ist.getUTCFullYear();
  return { dmy: `${dd}/${mm}/${yyyy}`, iso: `${yyyy}-${mm}-${dd}` };
}

async function getKpis(page) {
  return page.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
}
async function getStore(page) {
  return page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
}
async function readDomKpis(page) {
  return page.evaluate(() => {
    const out = {};
    document.querySelectorAll('[data-kpi]').forEach(el => {
      out[el.getAttribute('data-kpi')] = el.textContent.trim();
    });
    return out;
  });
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
  const page2 = await ctx.newPage(); // Second tab for real-time sync checks!
  const tel = attachTelemetry(page, baseUrl);

  const report = {
    timestamp: istNow(),
    channel,
    loginId,
    seedAppointments: {},
    earlierFindings: {},
    phase4ClinicDay: {},
    phase5Modules: {},
    bugsFound: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    const st0 = await getStore(page);
    const pts = st0.state.patients || [];
    const findPt = (s) => pts.find(p => (`${p.firstName || ''} ${p.lastName || ''} ${p.fullName || ''}`).includes(s));
    const p1 = findPt('Ramaswamy') || pts[0];
    const p2 = findPt('Maria') || pts[1];
    const p3 = findPt('அருண்') || pts[2];
    const p4 = findPt('Aarav') || pts[3];
    const p5 = findPt('Bold') || pts[4];
    const p6 = findPt('LongNameAlpha') || pts[5];
    const loc1 = 'loc-1';
    const loc2 = 'loc-2';

    const dYest = istDateOffset(-1);
    const dToday = istDateOffset(0);
    const dTom = istDateOffset(1);
    const dNextW = istDateOffset(7);
    const dLastM = istDateOffset(-30);
    const dNextM = istDateOffset(30);

    // --- 0. SEED 12 APPOINTMENTS across both branches & all statuses ---
    const saveEvent = async (payload) => page.evaluate(async (body) => {
      const r = await fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(body)
      });
      const text = await r.text();
      let json = null;
      try { json = JSON.parse(text); } catch {}
      return { status: r.status, json, text: text.slice(0, 200) };
    }, payload);

    const existingAppts = st0.state.appointments || [];
    const plan = [
      { pt: p1, date: dYest.dmy, time: '10:00 AM', loc: loc1, tr: 'FT Yesterday Completed', status: 'Completed' },
      { pt: p1, date: dToday.dmy, time: '11:00 AM', loc: loc1, tr: 'FT Today CheckIn', status: 'Checked In' },
      { pt: p2, date: dToday.dmy, time: '02:00 PM', loc: loc2, tr: 'FT Today Confirmed', status: 'Confirmed' },
      { pt: p3, date: dToday.dmy, time: '04:00 PM', loc: loc1, tr: 'FT Today Completed', status: 'Completed' },
      { pt: p4, date: dToday.dmy, time: '06:00 PM', loc: loc2, tr: 'FT Today Cancelled', status: 'Cancelled' },
      { pt: p5, date: dToday.dmy, time: '07:00 PM', loc: loc1, tr: 'FT Today NoShow', status: 'No-Show' },
      { pt: p1, date: dTom.dmy, time: '10:00 AM', loc: loc1, tr: 'FT Tomorrow 1', status: 'Confirmed' },
      { pt: p2, date: dTom.dmy, time: '03:00 PM', loc: loc2, tr: 'FT Tomorrow 2', status: 'Confirmed' },
      { pt: p3, date: dNextW.dmy, time: '11:00 AM', loc: loc1, tr: 'FT NextWeek 1', status: 'Confirmed' },
      { pt: p4, date: dNextW.dmy, time: '05:00 PM', loc: loc2, tr: 'FT NextWeek 2', status: 'Confirmed' },
      { pt: p2, date: dLastM.dmy, time: '11:30 AM', loc: loc1, tr: 'FT LastMonth Completed', status: 'Completed' },
      { pt: p5, date: dNextM.dmy, time: '10:30 AM', loc: loc2, tr: 'FT NextMonth Confirmed', status: 'Confirmed' }
    ];

    const createdAppts = [];
    for (const a of plan) {
      const existing = existingAppts.find(x => (x.treatment || '').includes(a.tr));
      let apptId = existing?.id;
      if (!apptId) {
        const res = await saveEvent({
          PatientID: a.pt.id,
          NewEventDate: a.date,
          NewEventTime: a.time,
          NewEventDuration: '30',
          Location: a.loc,
          Treatment: a.tr,
          CheckConflict: true
        });
        apptId = res.json?.appointment?.id || res.json?.event?.id || res.json?.id;
        createdAppts.push({ tr: a.tr, status: res.status, apptId, target: a.status });
      } else {
        createdAppts.push({ tr: a.tr, status: 200, apptId, target: a.status, reused: true });
      }
      if (apptId) {
        if (a.status === 'Checked In') {
          await page.evaluate(async ({ ptId, apptId }) => {
            await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(ptId)}&appointmentId=${encodeURIComponent(apptId)}`, { method: 'POST' });
          }, { ptId: a.pt.id, apptId });
        } else if (['Completed', 'Cancelled', 'No-Show'].includes(a.status)) {
          await page.evaluate(async ({ apptId, st }) => {
            await fetch('/home/appointmentstatus', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ id: apptId, status: st })
            });
          }, { apptId, st: a.status });
        }
      }
    }

    // Conflict check on same slot (Today 02:00 PM loc-2)
    const doubleBookRes = await saveEvent({
      PatientID: p3.id, NewEventDate: dToday.dmy, NewEventTime: '02:00 PM',
      NewEventDuration: '30', Location: loc2, Treatment: 'FT Conflict Check', CheckConflict: true
    });
    report.seedAppointments = {
      count: createdAppts.filter(x => x.apptId).length,
      items: createdAppts,
      doubleBookStatus: doubleBookRes.status,
      doubleBookMsg: doubleBookRes.json?.error || doubleBookRes.text
    };

    // ==================== PHASE 3B: E-01 THROUGH E-13 ====================
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    // E-02: Check Ins badge right on first load WITHOUT clicking Check Ins tab!
    const badgeBeforeClick = (await page.locator('.todayCheckInCount').textContent().catch(() => '')).trim();
    const kpiNow = await getKpis(page);
    report.earlierFindings['E-02'] = {
      badgeOnFirstLoad: badgeBeforeClick,
      apiCheckinsCount: kpiNow.kpis.checkinsCount,
      verdict: Number(badgeBeforeClick) === kpiNow.kpis.checkinsCount && Number(badgeBeforeClick) >= 1 ? 'FIXED' : 'NOT FIXED'
    };

    // E-01: Dashboard KPI strip updates live without reload + normal reload + Back + Tab2
    const kpiBeforeWalkin = await readDomKpis(page);
    const walkinPhone = `987654${String(Math.floor(1000 + Math.random() * 8999))}`;
    const walkinName = `FT Walkin KPI ${walkinPhone.slice(-4)}`;
    const tWalk = Date.now();
    await page.fill('#firstName2', walkinName);
    await page.fill('#cellPhone2', walkinPhone);
    await page.selectOption('#Lname2', loc1);
    await page.click('#btnSave');
    await page.waitForFunction((prev) => {
      const el = document.querySelector('[data-kpi="activePatients"]');
      return el && Number(el.textContent.trim()) === prev + 1;
    }, Number(kpiBeforeWalkin.activePatients), { timeout: 6000 }).catch(() => {});
    const e01PatientMs = Date.now() - tWalk;
    const kpiAfterWalkinNoReload = await readDomKpis(page);
    // Check Tab 2 sync
    await page2.bringToFront();
    await page2.waitForTimeout(800);
    const tab2AfterWalkin = await readDomKpis(page2);
    await page.bringToFront();
    // Normal reload (F5)
    await page.reload({ waitUntil: 'networkidle' });
    const kpiAfterReload = await readDomKpis(page);

    // Also test booking today + taking a payment for E-01 sibling paths
    const stAfterWalkin = await getStore(page);
    const walkinPt = stAfterWalkin.state.patients.find(p => (`${p.firstName} ${p.lastName}`).includes(walkinName)) || stAfterWalkin.state.patients[0];

    // E-10: Click a free appointment slot on Dashboard!
    const freeSlots = await page.evaluate(() =>
      Array.from(document.querySelectorAll('.ui-slot-pill, .slot-open, [data-slot-time], .js-open-slot, button[data-time]')).map(el => ({
        text: el.textContent.trim(),
        tag: el.tagName,
        time: el.getAttribute('data-slot-time') || el.getAttribute('data-time') || '',
        clickable: el.tagName === 'BUTTON' || el.tagName === 'A' || el.getAttribute('role') === 'button' || !!el.onclick
      }))
    );
    let e10OpenedModal = false;
    let e10PrefilledTime = '';
    const openSlotBtn = page.locator('[data-slot-time], .js-open-slot, button.ui-slot-open, .ui-slot-grid button:not([disabled])').first();
    if (await openSlotBtn.count()) {
      await openSlotBtn.click();
      await page.waitForSelector('#uiQuickBookBackdrop', { timeout: 5000 }).catch(() => {});
      e10OpenedModal = await page.locator('#uiQuickBookBackdrop').count() > 0;
      e10PrefilledTime = await page.locator('#uiQuickBookModalBody input[name="NewEventTime"], #qbTime, #uiQbTimeInput').first().inputValue().catch(() => '');
      // Test off-hours warning (06:00 AM) and past slot today in Quick Book modal!
      const timeInp = page.locator('#uiQuickBookModalBody input[name="NewEventTime"], #qbTime').first();
      if (await timeInp.count()) {
        await timeInp.fill('06:00 AM');
        await timeInp.dispatchEvent('change');
        await page.waitForTimeout(300);
        report.phase4ClinicDay.offHours0600Warning = (await page.locator('#uiQuickBookConflict').innerText().catch(() => '')).trim();
      }
      // Close modal
      await page.keyboard.press('Escape');
      await page.waitForTimeout(250);
    }
    report.earlierFindings['E-10'] = {
      freeSlotCount: freeSlots.length,
      openedQuickBookOnClick: e10OpenedModal,
      prefilledTime: e10PrefilledTime,
      verdict: e10OpenedModal ? 'FIXED' : 'NOT FIXED'
    };

    // E-03: Book a brand-new appointment for walkinPt today -> verify Confirmed (NOT Checked In) on Dashboard, Appt List, Patient Detail!
    const tBook = Date.now();
    const newApptRes = await saveEvent({
      PatientID: walkinPt.id,
      NewEventDate: dToday.dmy,
      NewEventTime: '05:30 PM',
      NewEventDuration: '30',
      Location: loc1,
      Treatment: `FT E03 Confirmed ${walkinPhone.slice(-4)}`,
      CheckConflict: false
    });
    const newApptId = newApptRes.json?.appointment?.id || newApptRes.json?.id;
    await page.reload({ waitUntil: 'networkidle' });
    const dashTodayStatus = await page.evaluate((name) => {
      const rows = Array.from(document.querySelectorAll('#todayAppointment tr, #todayAppointment .ui-sched-row, #todayAppointment li, #todayAppointment div'));
      const hit = rows.find(r => (r.innerText || '').includes(name));
      return hit ? hit.innerText.replace(/\s+/g, ' ').trim() : '';
    }, walkinName);
    await page.goto(`${baseUrl}/patient/detail?patientid=${walkinPt.id}`, { waitUntil: 'networkidle' });
    const pdStatusText = await page.evaluate(() => (document.body.innerText || '').match(/(Confirmed|Checked In|Completed|Cancelled)/gi) || []);
    const pdCheckinBtnText = (await page.locator('#checkins').innerText().catch(() => '')).trim();
    // Wait 5s and reload to confirm it does NOT flip to Checked In by itself
    await page.waitForTimeout(3000);
    await page.reload({ waitUntil: 'networkidle' });
    const stCheckE03 = await getStore(page);
    const e03ApptObj = (stCheckE03.state.appointments || []).find(a => String(a.id) === String(newApptId));
    report.earlierFindings['E-03'] = {
      apptId: newApptId,
      dashTodayStatus,
      pdCheckinBtnText,
      pdStatusesFound: [...new Set(pdStatusText)],
      storedStatusAfterReload: e03ApptObj?.status,
      verdict: e03ApptObj?.status === 'Confirmed' && !dashTodayStatus.includes('Checked In') ? 'FIXED' : 'NOT FIXED'
    };

    // E-06: Completed, Cancelled, and No-Show appointments must NOT offer Check In or Cancel!
    await page.goto(`${baseUrl}/home/appointmentlist`, { waitUntil: 'networkidle' });
    const e06ApptList = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('tbody tr')).map(tr => {
        const txt = tr.innerText.replace(/\s+/g, ' ').trim();
        const btns = Array.from(tr.querySelectorAll('button')).map(b => b.innerText.trim());
        return { txt, btns };
      });
    });
    const badTerminalRows = e06ApptList.filter(r =>
      /\b(Completed|Cancelled|No-Show|No Show)\b/i.test(r.txt) &&
      r.btns.some(b => /check in|cancel/i.test(b))
    );
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const e06DashRows = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('#todayAppointment .ui-sched-row, #todayAppointment li, #todayAppointment tr')).map(el => ({
        txt: el.innerText.replace(/\s+/g, ' ').trim(),
        btns: Array.from(el.querySelectorAll('button')).map(b => b.innerText.trim())
      }));
    });
    const badDashTerminal = e06DashRows.filter(r =>
      /\b(Completed|Cancelled|No-Show|No Show)\b/i.test(r.txt) &&
      r.btns.some(b => /check in|cancel/i.test(b))
    );
    report.earlierFindings['E-06'] = {
      apptListRows: e06ApptList.length,
      badApptListTerminalRows: badTerminalRows,
      badDashTerminalRows: badDashTerminal,
      verdict: (badTerminalRows.length === 0 && badDashTerminal.length === 0) ? 'FIXED' : 'NOT FIXED'
    };

    // E-04 & Phase 4.12: Deactivate P2 (who has future appt + Invoice B ₹12,34,567.50 / ₹1,00,000 paid / ₹11,34,567.50 due!),
    // check Slow 3G first paint of deactivated patient page, check Dashboard/Reports/Patient Connect rule, then Reactivate!
    const kpiBeforeDeact = await getKpis(page);
    await page.goto(`${baseUrl}/patient/detail?patientid=${p2.id}`, { waitUntil: 'networkidle' });
    const btnBeforeDeact = (await page.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();
    await page.click('#btnDeactivatePatientAction');
    await page.waitForTimeout(300);
    // Confirm dialog if present
    const confirmDeact = page.locator('.ui-modal-backdrop.is-open button.btn-danger, .ui-modal-backdrop.is-open button:has-text("Deactivate"), .ui-modal-backdrop.is-open .ui-btn-danger').first();
    if (await confirmDeact.count()) await confirmDeact.click();
    await page.waitForTimeout(700);
    const btnAfterDeact = (await page.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();
    const kpiWhileDeact = await getKpis(page);

    // Check Patient Connect recipient count while P2 is deactivated
    await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
    const pcRecipientsWhileDeact = (await page.locator('#pcRecipientCount, #pcAudienceBadge').first().innerText().catch(() => '')).trim();

    // Reopen deactivated P2 page under Slow 3G and inspect button text at domcontentloaded!
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8
    });
    await page.goto(`${baseUrl}/patient/detail?patientid=${p2.id}`, { waitUntil: 'domcontentloaded' });
    const e04FirstPaintBtn = (await page.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();
    await page.screenshot({ path: path.join(shotDir, 'e04-deactivated-slow3g-fp.png'), fullPage: false });
    await page.waitForLoadState('networkidle');
    const e04FinalBtn = (await page.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();

    // Check E-11 on Slow 3G right here too (Patient Connect & Clinic Posters)!
    await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'domcontentloaded' });
    const e11PcFp = await page.evaluate(() => ({
      recipients: document.getElementById('pcRecipientCount')?.textContent?.trim(),
      cost: document.getElementById('pcCostEstimate')?.textContent?.trim(),
      preview: document.getElementById('pcMessagePreview')?.textContent?.trim(),
      hasSamplePatient: /Sample\s+Patient/i.test(document.body.innerText || ''),
      addCreditDisabled: !!document.getElementById('pcAddCreditBtn')?.disabled,
      addCreditHidden: document.getElementById('pcAddCreditBtn') ? getComputedStyle(document.getElementById('pcAddCreditBtn')).display === 'none' : true,
      walletFormHidden: document.getElementById('pcWalletForm') ? getComputedStyle(document.getElementById('pcWalletForm')).display === 'none' : true
    }));
    await page.screenshot({ path: path.join(shotDir, 'e11-pc-slow3g-fp.png'), fullPage: false });
    await page.waitForLoadState('networkidle');
    const e11PcFinal = await page.evaluate(() => ({
      recipients: document.getElementById('pcRecipientCount')?.textContent?.trim(),
      cost: document.getElementById('pcCostEstimate')?.textContent?.trim(),
      preview: document.getElementById('pcMessagePreview')?.textContent?.trim(),
      sendBtnText: document.getElementById('pcSendNowBtn')?.textContent?.trim(),
      sendBtnDisabled: !!document.getElementById('pcSendNowBtn')?.disabled,
      addCreditDisabled: !!document.getElementById('pcAddCreditBtn')?.disabled,
      addCreditVisible: document.getElementById('pcAddCreditBtn') ? getComputedStyle(document.getElementById('pcAddCreditBtn')).display !== 'none' : false
    }));

    await page.goto(`${baseUrl}/social/index`, { waitUntil: 'domcontentloaded' });
    const e11SocialFp = await page.evaluate(() => ({
      blankCards: Array.from(document.querySelectorAll('#socialPosterGrid .card')).filter(c => !c.querySelector('img, svg') && c.innerText.trim().length < 5).length,
      totalCards: document.querySelectorAll('#socialPosterGrid .card, #socialPosterGrid img').length
    }));
    await page.screenshot({ path: path.join(shotDir, 'e11-social-slow3g-fp.png'), fullPage: false });
    await page.waitForLoadState('networkidle');
    const e11SocialFinal = await page.evaluate(() => ({
      imgs: document.querySelectorAll('#socialPosterGrid img').length,
      brokenImgs: Array.from(document.querySelectorAll('#socialPosterGrid img')).filter(i => !i.complete || i.naturalWidth === 0).length
    }));

    // Disable Slow 3G
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1
    });

    // Reactivate P2!
    await page.goto(`${baseUrl}/patient/detail?patientid=${p2.id}`, { waitUntil: 'networkidle' });
    await page.click('#btnDeactivatePatientAction');
    await page.waitForTimeout(300);
    const confirmReact = page.locator('.ui-modal-backdrop.is-open button.btn-primary, .ui-modal-backdrop.is-open button:has-text("Reactivate")').first();
    if (await confirmReact.count()) await confirmReact.click();
    await page.waitForTimeout(700);
    const kpiAfterReact = await getKpis(page);

    report.earlierFindings['E-04'] = {
      btnBeforeDeact, btnAfterDeact, e04FirstPaintBtn, e04FinalBtn,
      verdict: !/deactivate/i.test(e04FirstPaintBtn) && /reactivate/i.test(e04FinalBtn) ? 'FIXED' : 'NOT FIXED'
    };
    report.earlierFindings['E-11'] = {
      pcFirstPaint: e11PcFp, pcFinal: e11PcFinal, socialFirstPaint: e11SocialFp, socialFinal: e11SocialFinal,
      verdict: (!e11PcFp.hasSamplePatient && e11SocialFp.blankCards === 0 && e11SocialFinal.brokenImgs === 0) ? 'FIXED' : 'PARTIALLY FIXED'
    };
    report.earlierFindings['E-12'] = {
      addCreditDisabled: e11PcFinal.addCreditDisabled,
      addCreditVisible: e11PcFinal.addCreditVisible,
      sendBtnText: e11PcFinal.sendBtnText,
      sendBtnDisabled: e11PcFinal.sendBtnDisabled,
      verdict: (e11PcFinal.addCreditDisabled || !e11PcFinal.addCreditVisible) ? 'FIXED' : 'NOT FIXED'
    };

    // E-07 & E-08: Create test invoice on walkinPt, take partial payment, edit payment, delete payment, void invoice with reason!
    await page.goto(`${baseUrl}/patient/detail?patientid=${walkinPt.id}`, { waitUntil: 'networkidle' });
    const kpiBeforeInv = await getKpis(page);
    await page.locator('button:has-text("Add Bill"), a:has-text("Add Bill"), button:has-text("Invoices"), [data-url*="getaddbill"]').first().click();
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    await page.fill('#uiAddBillForm_op input[name="description"]', 'FT E07 Void & Edit Test');
    await page.fill('#uiAddBillForm_op input[name="total"]', '1000');
    await page.fill('#uiAddBillForm_op input[name="paid"]', '400');
    await page.click('#uiAddBillForm_op button[type="submit"]');
    await page.waitForTimeout(700);

    // Check E-08: Does invoice card show Total, Paid, AND Balance?
    const cardTextE08 = (await page.locator('[data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const kpiAfterCreateInv = await getKpis(page);

    // Edit payment from 400 -> 600
    let editPayOk = false;
    if (await page.locator('.js-bill-edit-pay').count()) {
      await page.locator('.js-bill-edit-pay').first().click();
      await page.waitForTimeout(300);
      const epAmt = page.locator('.js-ep-amt, input[name="editAmount"], .js-bill-inline-editor input[type="number"]').first();
      if (await epAmt.count()) {
        await epAmt.fill('600');
        await Promise.all([
          page.waitForResponse(r => r.url().includes('/patient/') && r.request().method() === 'POST', { timeout: 10000 }).catch(() => null),
          page.locator('.js-ep-save').first().click()
        ]);
        await page.waitForSelector('.js-bill-void', { state: 'visible', timeout: 8000 });
        await page.waitForTimeout(500);
        editPayOk = true;
      }
    }
    const kpiAfterEditPay = await getKpis(page);

    // Void the invoice with a reason!
    let voidOk = false;
    let voidCardText = '';
    if (await page.locator('.js-bill-void').count()) {
      await page.locator('.js-bill-void').first().click();
      await page.waitForSelector('.js-vb-confirm, .js-void-confirm', { state: 'visible', timeout: 6000 });
      const voidReasonInp = page.locator('.js-bill-inline-editor input[type="text"], .js-bill-inline-editor textarea, .js-void-reason').first();
      if (await voidReasonInp.count()) await voidReasonInp.fill('FT QA wrong amount entry');
      const voidConfirm = page.locator('.js-vb-confirm, .js-void-confirm').first();
      if (await voidConfirm.count()) {
        await Promise.all([
          page.waitForResponse(r => r.url().includes('/patient/') && r.request().method() === 'POST', { timeout: 10000 }).catch(() => null),
          voidConfirm.click()
        ]);
        await page.waitForTimeout(800);
        voidOk = true;
      }
      voidCardText = (await page.locator('[data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    }
    const kpiAfterVoid = await getKpis(page);
    const payFormOnVoided = await page.locator('[data-bill-card] .js-bill-pay-row').count();

    report.earlierFindings['E-07'] = {
      deactivatedExcludedMoney: {
        beforeCollected: kpiBeforeDeact.kpis.totalCollected,
        whileDeactCollected: kpiWhileDeact.kpis.totalCollected,
        whileDeactPending: kpiWhileDeact.kpis.totalPending,
        afterReactCollected: kpiAfterReact.kpis.totalCollected,
        pcRecipientsWhileDeact
      },
      editPayOk,
      collectedBeforeInv: kpiBeforeInv.kpis.totalCollected,
      collectedAfterCreate400: kpiAfterCreateInv.kpis.totalCollected,
      collectedAfterEdit600: kpiAfterEditPay.kpis.totalCollected,
      collectedAfterVoid: kpiAfterVoid.kpis.totalCollected,
      pendingBeforeInv: kpiBeforeInv.kpis.totalPending,
      pendingAfterVoid: kpiAfterVoid.kpis.totalPending,
      voidOk,
      voidCardText,
      payFormHiddenOnVoided: payFormOnVoided === 0,
      verdict: (voidOk && kpiAfterVoid.kpis.totalCollected === kpiBeforeInv.kpis.totalCollected && kpiAfterVoid.kpis.totalPending === kpiBeforeInv.kpis.totalPending && payFormOnVoided === 0 && kpiWhileDeact.kpis.totalCollected < kpiBeforeDeact.kpis.totalCollected) ? 'FIXED' : 'PARTIALLY FIXED'
    };
    report.earlierFindings['E-08'] = {
      cardText: cardTextE08,
      hasTotalPaidBalance: /Total:.*₹1,000.*Paid:.*₹400.*Balance:.*₹600/i.test(cardTextE08),
      verdict: /Total:.*Paid:.*Balance:/i.test(cardTextE08) ? 'FIXED' : 'NOT FIXED'
    };

    // E-01 final verdict
    report.earlierFindings['E-01'] = {
      kpiBeforeWalkin,
      kpiAfterWalkinNoReload,
      e01PatientMs,
      tab2AfterWalkin,
      kpiAfterReload,
      verdict: (Number(kpiAfterWalkinNoReload.activePatients) === Number(kpiBeforeWalkin.activePatients) + 1 && e01PatientMs < 3000) ? 'FIXED' : 'NOT FIXED'
    };

    // E-05 & E-09: 15-day activity chart accuracy + clipping/overlap on sidebar toggle!
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const chartCheck = await page.evaluate(async () => {
      const act = await fetch('/api/dashboard/activity?locationId=all', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      const canvas = document.querySelector('#activityChart, canvas');
      const wrap = canvas ? canvas.closest('.card, .card-body, div') : null;
      const cRect = canvas ? canvas.getBoundingClientRect() : null;
      const wRect = wrap ? wrap.getBoundingClientRect() : null;
      const hasWatermark = !!document.querySelector('.canvasjs-chart-credit, a[href*="canvasjs"], a[href*="highcharts"]');
      const chartTitle = wrap ? (wrap.querySelector('.cardHeadingText, h2, h3, h5, .small')?.textContent?.trim() || '') : '';
      return {
        actOk: !!(act && act.ok),
        actKeys: act ? Object.keys(act) : [],
        todayTotalInChart: act?.series ? act.series[act.series.length - 1] : (act?.days ? act.days[act.days.length - 1] : null),
        clippedRight: (cRect && wRect) ? (cRect.right > wRect.right + 2) : false,
        hasWatermark,
        chartTitle,
        canvasWidthBefore: cRect ? Math.round(cRect.width) : 0
      };
    });
    // Toggle sidebar if toggle button exists & re-check clipping
    const sbToggle = page.locator('#sidebarToggle, .ui-sidebar-toggle, button[aria-label*="sidebar" i], button[aria-label*="menu" i]').first();
    let canvasWidthAfterToggle = chartCheck.canvasWidthBefore;
    let clippedAfterToggle = false;
    if (await sbToggle.count() && await sbToggle.isVisible()) {
      await sbToggle.click();
      await page.waitForTimeout(450);
      const afterT = await page.evaluate(() => {
        const canvas = document.querySelector('#activityChart, canvas');
        const wrap = canvas ? canvas.closest('.card, .card-body, div') : null;
        const cRect = canvas ? canvas.getBoundingClientRect() : null;
        const wRect = wrap ? wrap.getBoundingClientRect() : null;
        return { w: cRect ? Math.round(cRect.width) : 0, clipped: (cRect && wRect) ? (cRect.right > wRect.right + 2) : false };
      });
      canvasWidthAfterToggle = afterT.w;
      clippedAfterToggle = afterT.clipped;
      await page.screenshot({ path: path.join(shotDir, 'e09-chart-sidebar-toggled.png'), fullPage: false });
      await sbToggle.click();
      await page.waitForTimeout(300);
    }
    report.earlierFindings['E-05'] = {
      activityApi: chartCheck.todayTotalInChart,
      chartTitle: chartCheck.chartTitle,
      verdict: chartCheck.actOk ? 'FIXED' : 'NEEDS RECHECK'
    };
    report.earlierFindings['E-09'] = {
      clippedRight: chartCheck.clippedRight,
      clippedAfterToggle,
      hasWatermark: chartCheck.hasWatermark,
      canvasWidthBefore: chartCheck.canvasWidthBefore,
      canvasWidthAfterToggle,
      verdict: (!chartCheck.clippedRight && !clippedAfterToggle && !chartCheck.hasWatermark) ? 'FIXED' : 'NOT FIXED'
    };

    // E-13: /home/profile sidebar highlight count + Clinic Address populated!
    await page.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
    const e13Check = await page.evaluate(() => {
      const highlighted = Array.from(document.querySelectorAll('aside a, nav a, .ui-sidebar a')).filter(a =>
        a.classList.contains('active') || a.classList.contains('is-active') || a.getAttribute('aria-current') === 'page'
      ).map(a => ({ text: a.innerText.trim(), href: a.getAttribute('href') }));
      const addrInp = document.querySelector('input[name="address"], textarea[name="address"], #profAddress, #address');
      return {
        highlighted,
        addressValue: addrInp ? addrInp.value : null,
        hasAddressText: (document.body.innerText || '').includes('RS Puram')
      };
    });
    await page.screenshot({ path: path.join(shotDir, 'e13-profile-page.png'), fullPage: false });
    report.earlierFindings['E-13'] = {
      ...e13Check,
      verdict: (e13Check.highlighted.length <= 1 && (e13Check.addressValue || e13Check.hasAddressText)) ? 'FIXED' : 'NOT FIXED'
    };

    // ==================== PHASE 4: CLINIC DAY REMAINING FLOWS ====================
    // 4.5 Tooth chart numbering + Print preview check on P1 Consultation
    await page.goto(`${baseUrl}/dental/consultation?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    const toothInfo = await page.evaluate(() => {
      const txt = document.body.innerText || '';
      return {
        mentionsFDI: /\bFDI\b/i.test(txt),
        hasTeethButtons: document.querySelectorAll('[data-tooth], .tooth-btn, .odontogram').length
      };
    });
    await page.click('#tab5'); // Preview & Print
    await page.waitForTimeout(700);
    const previewInfo = await page.evaluate(() => {
      const t = document.getElementById('section5')?.innerText || '';
      return {
        hasDoctor: t.includes('Dr. QA Tester'),
        hasClinic: t.includes('QA Dental Clinic'),
        hasQual: t.includes('BDS MDS'),
        hasRegNo: t.includes('TNDC-12345'),
        hasBranch: t.includes('RS Puram'),
        sample: t.slice(0, 350).replace(/\s+/g, ' ')
      };
    });
    await page.screenshot({ path: path.join(shotDir, 'phase4-consultation-preview.png'), fullPage: false });

    // 4.11 Edit patient name & phone on P3 -> verify propagation across Search, Appointments, Patient Connect
    await page.goto(`${baseUrl}/patient/detail?patientid=${p3.id}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 5000 });
    await page.fill('#edFirst', 'FT அருண்-Updated');
    await page.fill('#edMobile', '9876543288');
    await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST'),
      page.click('#pdFullEditForm button[type="submit"]')
    ]);
    await page.waitForTimeout(500);
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    const searchHasUpdated = (await page.locator('#searchTableBody').innerText()).includes('அருண்-Updated');
    await page.goto(`${baseUrl}/home/appointmentlist`, { waitUntil: 'networkidle' });
    const apptHasUpdated = (await page.locator('body').innerText()).includes('அருண்-Updated');
    // Restore P3 original name/phone
    await page.goto(`${baseUrl}/patient/detail?patientid=${p3.id}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 5000 });
    await page.fill('#edFirst', 'FT அருண்');
    await page.fill('#edMobile', '9876543213');
    await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST'),
      page.click('#pdFullEditForm button[type="submit"]')
    ]);

    // 4.13 Branch switch filtering + reload persistence
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const allBranchKpi = await readDomKpis(page);
    await page.selectOption('#dashboardBranchFilter', 'loc-2');
    await page.waitForTimeout(800);
    const loc2Kpi = await readDomKpis(page);
    await page.reload({ waitUntil: 'networkidle' });
    const locAfterReload = await page.inputValue('#dashboardBranchFilter');
    const loc2KpiAfterReload = await readDomKpis(page);
    await page.selectOption('#dashboardBranchFilter', 'all');
    await page.waitForTimeout(600);

    // 4.14 Edit doctor profile -> verify propagation to topbar, <title>, posters -> revert!
    await page.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
    const clinicInp = page.locator('input[name="clinicName"], #clinicName').first();
    let profileProp = { tested: false };
    if (await clinicInp.count()) {
      await clinicInp.fill('QA Dental Studio Edited');
      await Promise.all([
        page.waitForResponse(r => r.request().method() === 'POST'),
        page.locator('form button[type="submit"]').first().click()
      ]);
      await page.waitForTimeout(1000);
      await page.waitForLoadState('networkidle');
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const editedTitle = await page.title();
      const editedTopbar = (await page.locator('.ui-brand-clinic, header').first().innerText().catch(() => '')).trim();
      const posterSvg = await page.evaluate(() => fetch('/social/image?id=1', { cache: 'no-store' }).then(r => r.text()));
      profileProp = {
        tested: true,
        titleUpdated: editedTitle.includes('QA Dental Studio Edited'),
        topbarUpdated: editedTopbar.includes('QA Dental Studio Edited'),
        posterSvgUpdated: posterSvg.includes('QA Dental Studio Edited')
      };
      // Revert clinic name!
      await page.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
      await page.locator('input[name="clinicName"], #clinicName').first().fill('QA Dental Clinic');
      await Promise.all([
        page.waitForResponse(r => r.request().method() === 'POST'),
        page.locator('form button[type="submit"]').first().click()
      ]);
      await page.waitForTimeout(1200);
      await page.waitForLoadState('networkidle');
    }

    report.phase4ClinicDay = {
      ...report.phase4ClinicDay,
      toothInfo,
      previewInfo,
      editPatientPropagation: { searchHasUpdated, apptHasUpdated },
      branchSwitch: { allBranchKpi, loc2Kpi, locAfterReload, loc2KpiAfterReload, persistedAcrossReload: locAfterReload === 'loc-2' },
      profileProp
    };

    // ==================== PHASE 5: MODULE SWEEP ====================
    // 5B. Patients search: partial, Tamil, phone, no-result, pagination
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    await page.fill('#firstName', 'அருண்');
    await page.waitForTimeout(350);
    const tamilSearchHits = await page.locator('#searchTableBody tr').count();
    await page.fill('#firstName', 'ZZZZ_NO_MATCH_999');
    await page.waitForTimeout(350);
    const noResultText = (await page.locator('#searchTableBody').innerText().catch(() => '')).trim();
    await page.click('#btnResetSearch');
    await page.waitForTimeout(350);
    const totalRowsPage1 = await page.locator('#searchTableBody tr').count();
    const pageInfoText = (await page.locator('#searchTable_info').innerText().catch(() => '')).trim();

    // 5F. Reports: all modules, end < start error check, Billing vs Dashboard parity, CSV export!
    await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    await page.selectOption('#reportModuleSelect', 'billing');
    await page.waitForTimeout(700);
    const repBillingText = (await page.locator('#otherModuleReportSection').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    // Test end < start date validation
    await page.fill('#modFromDate', '2026-12-20');
    await page.fill('#modToDate', '2026-12-01');
    await page.click('#modDateApplyBtn');
    await page.waitForTimeout(400);
    const repDateErr = (await page.locator('#modDateErr').innerText().catch(() => '')).trim();
    await page.click('#modDateClearBtn');
    await page.waitForTimeout(400);
    const csvBilling = await page.evaluate(() => fetch('/report/export.csv?module=billing', { cache: 'no-store' }).then(r => r.text()));

    // 5G. Patient Connect Tamil SMS segment counter + Send coming-soon truthfulness
    await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
    await page.fill('#pcMessageInput', 'வணக்கம் {{patient_name}}, உங்கள் பல் பரிசோதனை நினைவூட்டல் - QA Dental Clinic');
    await page.waitForTimeout(300);
    const pcTamilCounter = (await page.locator('#pcCharCounter').innerText().catch(() => '')).trim();
    const pcPreviewAfterTamil = (await page.locator('#pcMessagePreview').innerText().catch(() => '')).trim();

    // 5H. Clinic Posters count & SVG content
    await page.goto(`${baseUrl}/social/index`, { waitUntil: 'networkidle' });
    const socialSummary = await page.evaluate(() => ({
      countBadge: document.getElementById('socialCountBadge')?.textContent?.trim(),
      imgs: document.querySelectorAll('#socialPosterGrid img').length,
      brokenImgs: Array.from(document.querySelectorAll('#socialPosterGrid img')).filter(i => !i.complete || i.naturalWidth === 0).length
    }));

    // 5I. Settings subpages crawl & check
    const settingsRoutes = ['/home/settings', '/home/locations', '/home/fees', '/home/appointmenttiming', '/home/procedure', '/home/medicalconditions', '/home/remedies', '/home/usage'];
    const settingsResults = [];
    for (const sr of settingsRoutes) {
      const r = await page.goto(`${baseUrl}${sr}`, { waitUntil: 'networkidle' });
      const census = await controlCensus(page);
      settingsResults.push({ route: sr, status: r.status(), title: census.title, controls: census.total });
    }

    // 5J. Lab, Videos, Support, FAQ, Patient Communication
    await page.goto(`${baseUrl}/lab/laboratory`, { waitUntil: 'networkidle' });
    const labCensus = await controlCensus(page);
    await page.click('#openAddLabBtn');
    await page.waitForSelector('#newLabName', { state: 'visible', timeout: 5000 });
    await page.fill('#newLabName', 'FT Coimbatore Crown Lab');
    await page.fill('#newLabPhone', '9876500111');
    await page.fill('#newLabCity', 'Coimbatore');
    await page.click('#addLabForm button[type="submit"]');
    await page.waitForTimeout(600);
    const labBodyText = (await page.locator('#labPartnersBody').innerText().catch(() => '')).trim();

    await page.goto(`${baseUrl}/home/videos`, { waitUntil: 'networkidle' });
    await page.click('#openAddVideoBtn');
    await page.waitForSelector('#editVideoTitle', { state: 'visible', timeout: 5000 });
    await page.fill('#editVideoTitle', 'FT Bad URL Test');
    await page.fill('#editVideoEmbedUrl', 'https://evil.example.com/bad');
    await page.click('#saveVideoSubmitBtn');
    await page.waitForTimeout(400);
    const videoBadUrlErr = (await page.locator('#editVideoError').innerText().catch(() => '')).trim();
    await page.fill('#editVideoTitle', 'FT Root Canal Guide');
    await page.fill('#editVideoEmbedUrl', 'https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    await page.click('#saveVideoSubmitBtn');
    await page.waitForTimeout(600);
    const videoSaved = (await page.locator('#youtubevideo').innerText()).includes('FT Root Canal Guide');

    await page.goto(`${baseUrl}/home/support`, { waitUntil: 'networkidle' });
    await page.fill('#supportSubject', 'FT Chair #2 Compressor Check');
    await page.fill('#supportMessage', 'Routine pressure check logged during QA.');
    await page.click('#supportLogForm button[type="submit"]');
    await page.waitForTimeout(500);
    const supportSaved = (await page.locator('#ticketHistoryBody').innerText()).includes('FT Chair #2');

    await page.goto(`${baseUrl}/patient/patientcommunication?PatientID=${p1.id}`, { waitUntil: 'networkidle' });
    const pCommCensus = await controlCensus(page);

    // 5K. ProfileView Backup Export check (verify no passwords/secrets)
    const exportBackup = await page.evaluate(() => fetch('/api/local-store/export', { cache: 'no-store' }).then(r => r.text()));
    const exportHasSecret = /password|hash|salt|secret/i.test(exportBackup);

    // Final reconciliation: Dashboard vs Reports vs Store
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const finalKpis = await getKpis(page);

    report.phase5Modules = {
      patientsSearch: { tamilSearchHits, noResultText: noResultText.slice(0, 80), totalRowsPage1, pageInfoText },
      reports: { billingSample: repBillingText.slice(0, 350), repDateErr, csvLines: csvBilling.trim().split('\n').length },
      patientConnect: { pcTamilCounter, pcPreviewAfterTamil: pcPreviewAfterTamil.slice(0, 140) },
      socialSummary,
      settingsResults,
      lab: { controls: labCensus.total, partnerAdded: labBodyText.includes('FT Coimbatore Crown Lab') },
      videos: { videoBadUrlErr, videoSaved },
      support: { supportSaved },
      patientCommunication: { title: pCommCensus.title, controls: pCommCensus.total },
      backupExportClean: { bytes: exportBackup.length, containsPasswordOrSecretWord: exportHasSecret },
      finalKpis: finalKpis.kpis
    };
  } finally {
    report.consoleErrors = tel.consoleErrors;
    report.pageErrors = tel.pageErrors;
    report.failedRequests = tel.failedRequests;
    report.endpoints = tel.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase3b_4_5.json'), report);
  console.log('PHASE 3B/4/5 SUMMARY:', JSON.stringify({
    seedAppointments: report.seedAppointments,
    earlierFindings: Object.fromEntries(Object.entries(report.earlierFindings).map(([k, v]) => [k, v.verdict])),
    phase4ClinicDay: report.phase4ClinicDay,
    phase5Modules: report.phase5Modules,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length,
    failedRequests: report.failedRequests.filter(f => f.status !== 409)
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
