const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  loginAdmin,
  loginDoctor,
  writeJson
} = require('./lib');

async function getDashAndReports(page, baseUrl) {
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(500);
  const dash = await page.evaluate(async () => {
    const kpiApi = await fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null);
    const cells = Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim());
    return { cells, kpis: kpiApi?.kpis || null };
  });

  await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
  // Click Billing & Financial module tab/button
  const billingRep = await page.evaluate(async () => {
    const btns = Array.from(document.querySelectorAll('button, a, [data-module]'));
    const bBtn = btns.find(el => /Billing\s*&\s*Financial/i.test(el.innerText || ''));
    if (bBtn) bBtn.click();
    return !!bBtn;
  });
  await page.waitForTimeout(700);
  const reportText = await page.evaluate(() => {
    const genBtn = Array.from(document.querySelectorAll('button')).find(b => /Generate Report/i.test(b.innerText || ''));
    if (genBtn) genBtn.click();
    return null;
  });
  await page.waitForTimeout(700);
  const reportsBilling = await page.evaluate(() => {
    const main = document.querySelector('main, .content-wrapper') || document.body;
    const summaryCards = Array.from(main.querySelectorAll('.ui-kpi-cell, .card, .alert, .badge')).map(e => e.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 12);
    const rows = Array.from(main.querySelectorAll('table tbody tr')).map(tr => tr.innerText.replace(/\s+/g, ' ').trim());
    return { summaryCards, rowsCount: rows.length, rows: rows.slice(0, 15) };
  });
  return { dash, billingTabFound: billingRep, reportsBilling };
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const adminPw = process.env.ADMIN_PASSWORD;
  const legId = process.env.LEGACY_LOGIN || 'DG-1001';
  const legPw = process.env.LEGACY_PASSWORD;
  const empId = process.env.EMPTY_LOGIN || 'DG-1002';
  const empPw = process.env.EMPTY_PASSWORD;
  if (!adminPw || !legPw || !empPw) throw new Error('Missing required env vars');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();

  const report = {
    timestamp: istNow(),
    channel,
    adminBugReproAndCleanup: {},
    dg1001: { steps: [] },
    dg1002: { steps: [] }
  };

  try {
    // =========================================================================
    // PART 1: Admin Portal Bug Repro (2nd time) + Clean up stray sanitized row
    // =========================================================================
    const admCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const admPage = await admCtx.newPage();
    await loginAdmin(admPage, baseUrl, adminPw);
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent?.includes('Loading'));

    // Find any stray DG-FT3* or DG-XXX* rows created during Phase 7 validation test
    const strayRows = await admPage.evaluate(() =>
      Array.from(document.querySelectorAll('#doctorsTbody tr'))
        .map(tr => tr.querySelector('td:first-child strong')?.textContent?.trim() || '')
        .filter(id => /^DG-FT3/i.test(id) || /^DG-X{5,}/i.test(id))
    );
    report.adminBugReproAndCleanup.strayFound = strayRows;

    // Delete any stray rows from Phase 7 validation test (ONLY DG-FT3* / DG-X*!)
    for (const sid of strayRows) {
      const row = admPage.locator(`#doctorsTbody tr:has(td:first-child strong:text-is("${sid}"))`).first();
      if (await row.count()) {
        await row.locator('.js-delete-doc').click();
        await admPage.waitForSelector('#confirmAdminDeleteBtn', { state: 'visible' });
        await Promise.all([
          admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/delete')),
          admPage.click('#confirmAdminDeleteBtn')
        ]);
        await admPage.waitForTimeout(500);
      }
    }

    // 2nd Reproduction of Admin Bug:
    // (a) Trigger 409 duplicate error -> #adminAlert shows red error
    // (b) Create a valid throwaway DG-FT3R (with special chars "DG-FT3R !#$") -> succeeds AND leaves red #adminAlert stale!
    await admPage.fill('#newLoginId', 'DG-FT1F');
    await admPage.fill('#newPassword', 'TempValid#2026');
    await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      admPage.click('#createDocSubmitBtn')
    ]);
    await admPage.waitForTimeout(300);
    const errBefore = (await admPage.locator('#adminAlert').innerText()).trim();

    await admPage.fill('#newLoginId', 'DG-FT3R !#$');
    await admPage.fill('#newPassword', 'TempValid#2026');
    const [spResp] = await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      admPage.click('#createDocSubmitBtn')
    ]);
    const spJson = await spResp.json().catch(() => null);
    await admPage.waitForTimeout(400);
    const errStillVisibleAfterSuccess = await admPage.evaluate(() => {
      const a = document.getElementById('adminAlert');
      return { visible: a && !a.classList.contains('d-none'), text: a?.textContent?.trim() || '', cls: a?.className || '' };
    });
    // Hide credBanner password before taking bug screenshot!
    await admPage.evaluate(() => { const p = document.getElementById('credPassword'); if (p) p.textContent = '[REDACTED]'; });
    await admPage.screenshot({ path: path.join(shotDir, 'BUG-admin-stale-alert-and-special-id.png'), fullPage: false });

    // Clean up DG-FT3R immediately!
    const createdSanitizedId = spJson?.doctor?.loginId || '';
    if (createdSanitizedId && /^DG-FT3R/i.test(createdSanitizedId)) {
      const row = admPage.locator(`#doctorsTbody tr:has(td:first-child strong:text-is("${createdSanitizedId}"))`).first();
      if (await row.count()) {
        await row.locator('.js-delete-doc').click();
        await admPage.waitForSelector('#confirmAdminDeleteBtn', { state: 'visible' });
        await Promise.all([
          admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/delete')),
          admPage.click('#confirmAdminDeleteBtn')
        ]);
        await admPage.waitForTimeout(500);
      }
    }
    const finalAdminCount = await admPage.locator('#kpiDoctors').textContent();
    report.adminBugReproAndCleanup.repro2 = {
      errBefore,
      submittedSpecialId: 'DG-FT3R !#$',
      returnedStatus: spResp.status(),
      createdSanitizedId,
      errStillVisibleAfterSuccess,
      cleanedUp: true,
      finalAdminCount
    };
    await admPage.click('a[href="/admin/logout"]');
    await admCtx.close();

    // =========================================================================
    // PART 2: DG-1001 Legacy Audit + MODIFY Mode Flows
    // =========================================================================
    const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p1 = await ctx1.newPage();
    const tel1 = attachTelemetry(p1, baseUrl);
    await loginDoctor(p1, baseUrl, legId, legPw);

    // 2.1 Check Baseline Dashboard vs Billing Report consistency
    report.dg1001.baselineDashAndReports = await getDashAndReports(p1, baseUrl);

    // 2.2 Inspect OLD patient Mr. Arjun (2224001) Billing modal -> check legacy payment Edit/Delete availability & Print!
    await p1.goto(`${baseUrl}/patient/detail?patientid=2224001`, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.js-pd-open-bills', { state: 'visible', timeout: 8000 });
    await p1.click('.js-pd-open-bills');
    await p1.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    await p1.waitForTimeout(400);
    report.dg1001.arjunLegacyBillModal = await p1.evaluate(() => {
      const body = document.getElementById('pdActionModalBody');
      const cards = Array.from(body.querySelectorAll('[data-bill-card]')).map(c => ({
        billId: c.getAttribute('data-bill-card'),
        text: c.innerText.replace(/\s+/g, ' ').trim(),
        editPayBtns: c.querySelectorAll('.js-bill-edit-pay').length,
        delPayBtns: c.querySelectorAll('.js-bill-del-pay').length,
        editBillBtns: c.querySelectorAll('.js-bill-edit').length,
        voidBillBtns: c.querySelectorAll('.js-bill-void').length
      }));
      return { cards };
    });
    await p1.screenshot({ path: path.join(shotDir, 'BUG-legacy-bill-no-payment-rows.png'), fullPage: false });
    await p1.keyboard.press('Escape');
    await p1.waitForTimeout(250);

    // 2.3 MODIFY (a): Add 3 FT records on top of DG-1001 old data (idempotent lookup if already created)
    await p1.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    let existingFtPt = await p1.evaluate(async () => {
      const r = await fetch('/api/local-store').then(x => x.json()).catch(() => null);
      const pts = r?.state?.patients || [];
      return pts.find(p => (p.fullName || p.firstName || '').includes('FT Legacy Add1')) || null;
    });
    let ftPtId = existingFtPt ? String(existingFtPt.id) : '';
    if (!ftPtId) {
      await p1.fill('#firstName2', 'FT Legacy Add1');
      await p1.fill('#cellPhone2', '9876591001');
      const [addPtResp] = await Promise.all([
        p1.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST'),
        p1.click('#btnSave')
      ]);
      const addPtJson = await addPtResp.json().catch(() => null);
      await p1.waitForTimeout(600);
      ftPtId = String(addPtJson?.patientId || addPtJson?.patient?.id || addPtJson?.id || '');
      if (!ftPtId) {
        ftPtId = await p1.evaluate(async () => {
          const r = await fetch('/api/local-store').then(x => x.json()).catch(() => null);
          const pts = r?.state?.patients || [];
          const f = pts.find(p => (p.fullName || p.firstName || '').includes('FT Legacy Add1'));
          return f ? String(f.id) : '';
        });
      }
      const kpiAfterFtPt = await p1.evaluate(() => Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim()));
      report.dg1001.steps.push({ step: 'add_ft_patient', ftPtId, status: addPtResp.status(), kpiAfterFtPtNoReload: kpiAfterFtPt });
    } else {
      const kpiNow = await p1.evaluate(() => Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim()));
      report.dg1001.steps.push({ step: 'add_ft_patient', ftPtId, reused: true, kpiNow });
    }

    // Book FT appointment today (03:00 PM) for FT Legacy Add1 (if not already present)
    const todayDmy = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.today));
    const hasFtAppt = await p1.evaluate(async ({ ptId, todayDmy }) => {
      const r = await fetch('/api/local-store').then(x => x.json()).catch(() => null);
      return (r?.state?.appointments || []).some(a => String(a.patientId) === String(ptId) && (a.date === todayDmy || (a.notes || '').includes('FT Legacy Appt')));
    }, { ptId: ftPtId, todayDmy });
    let apptCreate = { reused: true };
    if (!hasFtAppt) {
      apptCreate = await p1.evaluate(async ({ ptId, todayDmy }) => {
        const fd = new URLSearchParams();
        fd.set('PatientId', ptId);
        fd.set('StartDate', todayDmy);
        fd.set('StartTime', '03:00 PM');
        fd.set('Duration', '30');
        fd.set('LocationId', 'loc-1');
        fd.set('Notes', 'FT Legacy Appt Today');
        const r = await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }, body: fd.toString() });
        return { status: r.status, json: await r.json().catch(() => null) };
      }, { ptId: ftPtId, todayDmy });
    }
    await p1.reload({ waitUntil: 'networkidle' });
    const kpiAfterFtAppt = await p1.evaluate(() => Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim()));
    report.dg1001.steps.push({ step: 'book_ft_appt_today', apptId: apptCreate.json?.event?.id || apptCreate.json?.id || 'reused', kpiAfterFtAppt });

    // Create FT invoice ₹1,200 with partial ₹400 UPI on FT Legacy Add1 (idempotent if already created)
    await p1.goto(`${baseUrl}/patient/detail?patientid=${ftPtId}`, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.js-pd-open-bills', { state: 'visible', timeout: 8000 });
    await p1.click('.js-pd-open-bills');
    await p1.waitForSelector('#uiAddBillForm_op', { state: 'visible' });
    const hasFtBill = await p1.locator('[data-bill-card]:has-text("FT Legacy Invoice")').count();
    if (!hasFtBill) {
      await p1.fill('#uiAddBillForm_op input[name="description"]', 'FT Legacy Invoice');
      await p1.fill('#uiAddBillForm_op input[name="total"]', '1200');
      await p1.fill('#uiAddBillForm_op input[name="paid"]', '400');
      await Promise.all([
        p1.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'POST'),
        p1.click('#uiAddBillForm_op button[type="submit"]')
      ]);
      await p1.waitForTimeout(500);
    }
    const ftBillCardText = (await p1.locator('[data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const afterAdd3DashRep = await getDashAndReports(p1, baseUrl);
    report.dg1001.steps.push({ step: 'add_ft_invoice_1200_paid_400', ftBillCardText, dashAfter: afterAdd3DashRep.dash, reportsRows: afterAdd3DashRep.reportsBilling.rowsCount });

    // 2.4 MODIFY (b): Fixed flows on OLD records
    // (i) Edit Mr. Arjun (2224001) phone 9876543210 -> 9876543299 -> verify -> RESTORE 9876543210
    await p1.goto(`${baseUrl}/patient/detail?patientid=2224001`, { waitUntil: 'networkidle' });
    await p1.click('#pdBtnEditProfile');
    await p1.waitForSelector('#pdFullEditForm', { state: 'visible' });
    const phoneSel = '#pdFullEditForm input[name="cellPhone"], #pdFullEditForm input[name="mobile"], #edMobile, #edPhone';
    const origArjunPhone = await p1.locator(phoneSel).first().inputValue();
    await p1.locator(phoneSel).first().fill('9876543299');
    await Promise.all([
      p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/patient/')),
      p1.click('#pdFullEditForm button[type="submit"]')
    ]);
    await p1.waitForTimeout(400);
    const arjunEditedCheck = await p1.evaluate(() => document.body.innerText.includes('9876543299'));
    // Restore original phone!
    await p1.click('#pdBtnEditProfile');
    await p1.waitForSelector('#pdFullEditForm', { state: 'visible' });
    await p1.locator(phoneSel).first().fill(origArjunPhone);
    await Promise.all([
      p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/patient/')),
      p1.click('#pdFullEditForm button[type="submit"]')
    ]);
    await p1.waitForTimeout(400);
    const arjunRestoredCheck = await p1.evaluate((ph) => document.body.innerText.includes(ph), origArjunPhone);
    report.dg1001.steps.push({ step: 'edit_and_restore_old_patient_phone', origArjunPhone, arjunEditedCheck, arjunRestoredCheck });

    // (ii) Check in & Complete open old appointment 900106 (Mr. Arjun, 10/12/2026)
    const oldCheckinRes = await p1.evaluate(async () => {
      const r1 = await fetch('/home/patientcheckin?patientID=2224001&appointmentId=900106', { method: 'POST' });
      const r2 = await fetch('/home/appointmentstatus', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: '900106', status: 'Completed' })
      });
      return { checkinStatus: r1.status, completeStatus: r2.status };
    });
    report.dg1001.steps.push({ step: 'checkin_and_complete_old_appt_900106', ...oldCheckinRes });

    // (iii) Deactivate & Reactivate old patient Mr. QA_LiveCheck (2224005: ₹1,000 bill, ₹400 paid, ₹600 due)
    // Check Dashboard KPIs BEFORE, WHILE DEACTIVATED, and AFTER REACTIVATED!
    await p1.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const kpiBeforeDeact = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));
    await p1.goto(`${baseUrl}/patient/detail?patientid=2224005`, { waitUntil: 'networkidle' });
    await p1.click('#btnDeactivatePatientAction');
    await p1.waitForTimeout(300);
    // Confirm modal if shown
    const confirmDeact = p1.locator('.ui-modal-backdrop.is-open button.btn-danger, .ui-modal-backdrop.is-open button:has-text("Deactivate"), .ui-modal-backdrop.is-open button:has-text("Confirm")').first();
    if (await confirmDeact.count()) {
      await Promise.all([
        p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/patient/')),
        confirmDeact.click()
      ]);
    }
    await p1.waitForTimeout(600);
    const btnTextWhileDeact = (await p1.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();
    const kpiWhileDeact = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));
    // Reopen deactivated patient page to check E-04 no flash of "Deactivate Patient"!
    await p1.goto(`${baseUrl}/patient/detail?patientid=2224005`, { waitUntil: 'domcontentloaded' });
    const btnTextFirstPaint = (await p1.locator('#btnDeactivatePatientAction').innerText().catch(() => '')).trim();
    await p1.waitForLoadState('networkidle');
    // Reactivate!
    await p1.click('#btnDeactivatePatientAction');
    await p1.waitForTimeout(300);
    const confirmReact = p1.locator('.ui-modal-backdrop.is-open button:has-text("Reactivate"), .ui-modal-backdrop.is-open button:has-text("Confirm"), .ui-modal-backdrop.is-open button.btn-primary').first();
    if (await confirmReact.count()) {
      await Promise.all([
        p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('/patient/')),
        confirmReact.click()
      ]);
    }
    await p1.waitForTimeout(600);
    const kpiAfterReact = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));
    report.dg1001.steps.push({
      step: 'deactivate_reactivate_old_patient_2224005',
      kpiBeforeDeact,
      kpiWhileDeact,
      kpiAfterReact,
      btnTextWhileDeact,
      btnTextFirstPaint,
      deactivatedMoneyExcludedFromDash: (kpiWhileDeact.totalCollected < kpiBeforeDeact.totalCollected)
    });

    // (iv) LAST: Payment edit, delete, and void on FT Legacy Add1 invoice!
    await p1.goto(`${baseUrl}/patient/detail?patientid=${ftPtId}`, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.js-pd-open-bills', { state: 'visible', timeout: 8000 });
    await p1.click('.js-pd-open-bills');
    await p1.waitForSelector('[data-bill-card]', { state: 'visible' });

    // Edit payment ₹400 -> ₹500
    await p1.locator('.js-bill-edit-pay').first().click();
    await p1.waitForSelector('.js-ep-amt', { state: 'visible' });
    await p1.locator('.js-ep-amt').fill('500');
    await Promise.all([
      p1.waitForResponse(r => r.url().includes('/patient/editpayment') || (r.request().method() === 'POST' && r.url().includes('pay'))),
      p1.locator('.js-ep-save').click()
    ]);
    await p1.waitForTimeout(500);
    const kpiAfterEditPay = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));

    // Delete payment ₹500 (click Delete + confirm in top-most confirm modal!)
    await p1.locator('.js-bill-del-pay').first().click();
    await p1.waitForTimeout(350);
    const topConfirm = p1.locator('.ui-modal-backdrop.is-open .ui-confirm-dialog-actions button.btn-danger, .ui-modal-backdrop.is-open .ui-confirm-dialog-actions button:has-text("Delete"), .ui-modal-backdrop.is-open .ui-confirm-dialog-actions button:has-text("Confirm")').last();
    if (await topConfirm.count()) {
      await Promise.all([
        p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('pay')).catch(() => null),
        topConfirm.click()
      ]);
    }
    await p1.waitForTimeout(500);
    const kpiAfterDelPay = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));

    // Void FT Legacy Invoice with audit reason
    await p1.locator('.js-bill-void').first().click();
    await p1.waitForTimeout(300);
    const voidReasonInp = p1.locator('.js-vb-reason, input[name="reason"], input[placeholder*="reason" i]').first();
    if (await voidReasonInp.count()) await voidReasonInp.fill('FT QA legacy void verification');
    const voidSaveBtn = p1.locator('.js-vb-save, button:has-text("Confirm Void"), button:has-text("Void Invoice")').first();
    await Promise.all([
      p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('void')),
      voidSaveBtn.click()
    ]);
    await p1.waitForTimeout(500);
    const voidedCardCheck = await p1.evaluate(() => {
      const c = document.querySelector('[data-bill-card]');
      return {
        text: c?.innerText?.replace(/\s+/g, ' ').trim() || '',
        hasPayForm: !!c?.querySelector('.js-bill-pay-row'),
        hasVoidBtn: !!c?.querySelector('.js-bill-void')
      };
    });
    const kpiAfterVoidFt = await p1.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).then(d => d.kpis));
    report.dg1001.steps.push({
      step: 'edit_delete_payment_and_void_ft_invoice',
      kpiAfterEditPay,
      kpiAfterDelPay,
      kpiAfterVoidFt,
      voidedCardCheck
    });

    // (v) Also test Void on OLD unpaid invoice INV-854732 (Mr. QA Test Patient 2224004, ₹1,500 unpaid) LAST per Phase 3A.4(b)
    await p1.goto(`${baseUrl}/patient/detail?patientid=2224004`, { waitUntil: 'networkidle' });
    await p1.waitForSelector('.js-pd-open-bills', { state: 'visible', timeout: 8000 });
    await p1.click('.js-pd-open-bills');
    await p1.waitForSelector('[data-bill-card="1796875854732-8dd55b01"]', { state: 'visible' });
    const oldBillCard = p1.locator('[data-bill-card="1796875854732-8dd55b01"]');
    await oldBillCard.locator('.js-bill-void').click();
    await p1.waitForTimeout(300);
    await oldBillCard.locator('input').first().fill('FT QA old invoice void check');
    await Promise.all([
      p1.waitForResponse(r => r.request().method() === 'POST' && r.url().includes('void')),
      oldBillCard.locator('.js-vb-save, button:has-text("Confirm Void"), button:has-text("Void")').last().click()
    ]);
    await p1.waitForTimeout(600);
    report.dg1001.finalDashAndReports = await getDashAndReports(p1, baseUrl);
    report.dg1001.consoleErrors = tel1.consoleErrors;
    report.dg1001.pageErrors = tel1.pageErrors;
    await ctx1.close();

    // =========================================================================
    // PART 3: DG-1002 Audit + MODIFY Mode (add 1 FT patient)
    // =========================================================================
    const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const p2 = await ctx2.newPage();
    const tel2 = attachTelemetry(p2, baseUrl);
    await loginDoctor(p2, baseUrl, empId, empPw);

    report.dg1002.baselineDashAndReports = await getDashAndReports(p2, baseUrl);
    await p2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await p2.fill('#firstName2', 'FT Apex CountCheck');
    await p2.fill('#cellPhone2', '9876592001');
    const [r2] = await Promise.all([
      p2.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST'),
      p2.click('#btnSave')
    ]);
    const r2Json = await r2.json().catch(() => null);
    await p2.waitForTimeout(600);
    const dg1002NoReload = await p2.evaluate(() => Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim()));
    report.dg1002.addedPatient = { id: r2Json?.patient?.id || r2Json?.id, kpiNoReload: dg1002NoReload };
    report.dg1002.finalDashAndReports = await getDashAndReports(p2, baseUrl);
    report.dg1002.consoleErrors = tel2.consoleErrors;
    report.dg1002.pageErrors = tel2.pageErrors;
    await ctx2.close();
  } finally {
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase3a_legacy.json'), report);
  console.log('=== PHASE 3A MODIFY & P7 CLEANUP SUMMARY ===');
  console.log(JSON.stringify(report, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
