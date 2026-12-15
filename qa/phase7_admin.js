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

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  if (!adminPassword) throw new Error('ADMIN_PASSWORD env var required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);

  const report = {
    timestamp: istNow(),
    channel,
    loginChecks: {},
    portalSeparation: {},
    doctorsListChecks: {},
    createValidations: {},
    ft3Lifecycle: {},
    responsive: [],
    accessibility: {},
    logoutBackCheck: {},
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    // 1. Admin Login checks (empty, wrong password 1 attempt, show/hide toggle)
    await page.goto(`${baseUrl}/admin/login`, { waitUntil: 'networkidle' });
    report.loginChecks.census = await controlCensus(page);
    report.loginChecks.title = await page.title();
    report.loginChecks.wordmarkOk = await page.locator('img[alt="Dentagram"]').count() > 0;
    report.loginChecks.leftoverNames = await page.evaluate(() => /Priya\s+Nair|PearlSmile|Karthik\s+Rao|Apex\s+Dental/i.test(document.body.innerText));

    // Toggle Show/Hide password
    await page.fill('#adminPassword', 'DummyCheck123');
    const beforeType = await page.getAttribute('#adminPassword', 'type');
    await page.click('#toggleAdminPw');
    const afterShowType = await page.getAttribute('#adminPassword', 'type');
    await page.click('#toggleAdminPw');
    const afterHideType = await page.getAttribute('#adminPassword', 'type');
    report.loginChecks.pwToggle = { beforeType, afterShowType, afterHideType };

    // Empty submit (HTML5 required check)
    await page.fill('#adminPassword', '');
    const validWhenEmpty = await page.evaluate(() => document.getElementById('adminPassword').checkValidity());
    report.loginChecks.emptyBlockedByRequired = !validWhenEmpty;

    // 1 wrong password attempt
    await page.fill('#adminPassword', 'WrongAdminPass#000');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);
    report.loginChecks.wrongPwUrl = page.url();
    report.loginChecks.wrongPwBanner = (await page.locator('#adminErrBanner').textContent().catch(() => '')).trim();
    await page.screenshot({ path: path.join(shotDir, 'phase7-admin-wrong-pw.png'), fullPage: false });

    // Valid Admin Sign-In
    await loginAdmin(page, baseUrl, adminPassword);
    await page.waitForFunction(() => {
      const tb = document.getElementById('doctorsTbody');
      return tb && !tb.textContent.includes('Loading doctor accounts');
    }, { timeout: 15000 });
    report.doctorsListChecks.census = await controlCensus(page);

    // Portal separation: Admin tries opening /home/index -> must refuse / redirect to doctor login!
    const sepPage = await ctx.newPage();
    await sepPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.portalSeparation.adminToHomeUrl = sepPage.url();
    report.portalSeparation.adminBlockedFromDoctorWorkspace = sepPage.url().includes('/account/login');
    await sepPage.close();

    // Verify KPIs vs rows arithmetic & presence of DG-FT1F, DG-FT2E, DG-1001, DG-1002
    const readTableAndKpis = async () => page.evaluate(() => {
      const kpis = {
        doctors: Number(document.getElementById('kpiDoctors')?.textContent?.trim() || 0),
        active: Number(document.getElementById('kpiActive')?.textContent?.trim() || 0),
        patients: Number(document.getElementById('kpiPatients')?.textContent?.trim() || 0),
        collectedText: document.getElementById('kpiCollected')?.textContent?.trim() || ''
      };
      const rows = Array.from(document.querySelectorAll('#doctorsTbody tr')).map(tr => {
        const loginId = tr.querySelector('td:first-child strong')?.textContent?.trim() || '';
        const status = tr.querySelector('td:nth-child(3)')?.innerText?.trim() || '';
        const ptText = tr.querySelector('td:nth-child(4)')?.innerText?.trim() || '';
        const activePts = parseInt(ptText, 10) || 0;
        const collected = tr.querySelector('td:nth-child(5)')?.innerText?.trim() || '';
        const hasReset = !!tr.querySelector('.js-reset-pw');
        const hasToggle = !!tr.querySelector('.js-toggle-status');
        const hasDelete = !!tr.querySelector('.js-delete-doc');
        return { loginId, status, activePts, collected, hasReset, hasToggle, hasDelete };
      }).filter(r => r.loginId);
      return { kpis, rows };
    });

    const initialList = await readTableAndKpis();
    const expectedActive = initialList.rows.filter(r => r.status === 'Active').length;
    const expectedPatients = initialList.rows.reduce((s, r) => s + r.activePts, 0);
    const idsPresent = new Set(initialList.rows.map(r => r.loginId.toUpperCase()));
    report.doctorsListChecks.initialKpis = initialList.kpis;
    report.doctorsListChecks.rowCountMatchesKpi = initialList.rows.length === initialList.kpis.doctors;
    report.doctorsListChecks.activeMatchesKpi = expectedActive === initialList.kpis.active;
    report.doctorsListChecks.patientsMatchesKpi = expectedPatients === initialList.kpis.patients;
    report.doctorsListChecks.expectedAccountsPresent = {
      'DG-1001': idsPresent.has('DG-1001'),
      'DG-1002': idsPresent.has('DG-1002'),
      'DG-FT1F': idsPresent.has('DG-FT1F'),
      'DG-FT2E': idsPresent.has('DG-FT2E')
    };
    report.doctorsListChecks.allRowsHaveActionButtons = initialList.rows.every(r => r.hasReset && r.hasToggle && r.hasDelete);

    // Search / filter test
    await page.fill('#adminDocSearch', 'DG-1001');
    await page.waitForTimeout(200);
    const filtered1001 = (await readTableAndKpis()).rows.map(r => r.loginId);
    await page.fill('#adminDocSearch', 'NO_MATCH_XYZ_999');
    await page.waitForTimeout(200);
    const emptySearchText = (await page.locator('#doctorsTbody').innerText()).trim();
    await page.fill('#adminDocSearch', '');
    await page.waitForTimeout(200);
    report.doctorsListChecks.searchFilter = { filtered1001, emptySearchText };

    // Create Doctor form validations (NEVER hardcode real passwords — use synthetic throwaway test values!)
    const tryCreateInvalid = async (loginId, pw, label) => {
      await page.fill('#newLoginId', loginId);
      await page.fill('#newPassword', pw);
      // Bypass HTML5 client validation via API or direct submit check
      const clientValid = await page.evaluate(() => document.getElementById('createDoctorForm').checkValidity());
      if (!clientValid) {
        return { label, blockedByHtml5: true };
      }
      const [resp] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
        page.click('#createDocSubmitBtn')
      ]);
      const j = await resp.json().catch(() => null);
      await page.waitForTimeout(250);
      const alertTxt = (await page.locator('#adminAlert').textContent().catch(() => '')).trim();
      return { label, status: resp.status(), ok: !!(j && j.ok), error: j?.error || alertTxt };
    };

    report.createValidations.emptyId = await tryCreateInvalid('', 'TempValid#2026', 'emptyId');
    report.createValidations.spacesId = await tryCreateInvalid('   ', 'TempValid#2026', 'spacesId');
    report.createValidations.shortPw = await tryCreateInvalid('DG-FT3-BAD', 'short7!', 'shortPw');
    report.createValidations.duplicateFt1f = await tryCreateInvalid('DG-FT1F', 'TempValid#2026', 'duplicateDG-FT1F');
    report.createValidations.specialCharsId = await tryCreateInvalid('DG-FT3 !@#$', 'TempValid#2026', 'specialCharsId');
    report.createValidations.long60CharsId = await tryCreateInvalid('DG-' + 'X'.repeat(57), 'TempValid#2026', 'long60CharsId');
    // If long60CharsId accidentally succeeded, delete it right away!
    if (report.createValidations.long60CharsId.ok) {
      const longId = 'DG-' + 'X'.repeat(57);
      const delBtn = page.locator(`#doctorsTbody tr:has-text("${longId}") .js-delete-doc`).first();
      if (await delBtn.count()) {
        await delBtn.click();
        await page.waitForSelector('#confirmAdminDeleteBtn', { state: 'visible' });
        await page.click('#confirmAdminDeleteBtn');
        await page.waitForTimeout(600);
      }
    }

    // Test Auto password generator
    await page.fill('#newPassword', '');
    await page.click('#genPwBtn');
    const autoPw = await page.inputValue('#newPassword');
    report.createValidations.autoGenPwLen = autoPw.length;

    // Pick clean throwaway ID: DG-FT3 (or DG-FT3B if taken)
    let ft3Id = 'DG-FT3';
    if (idsPresent.has('DG-FT3')) {
      for (const sfx of ['B', 'C', 'D', 'E']) {
        if (!idsPresent.has(`DG-FT3${sfx}`)) { ft3Id = `DG-FT3${sfx}`; break; }
      }
    }
    report.ft3Lifecycle.loginId = ft3Id;

    // Create DG-FT3 with generated password
    await page.fill('#newLoginId', ft3Id);
    await page.fill('#newDocName', '');
    await page.fill('#newDocEmail', '');
    const [createResp] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      page.click('#createDocSubmitBtn')
    ]);
    const createJson = await createResp.json().catch(() => null);
    await page.waitForFunction((id) => document.getElementById('credLoginId')?.textContent?.trim().toUpperCase() === id.toUpperCase(), ft3Id, { timeout: 10000 });

    // Check Copy Credentials button feedback (NEVER log password!)
    const credUrlShown = (await page.locator('#credUrl').textContent()).trim();
    const credIdShown = (await page.locator('#credLoginId').textContent()).trim();
    const credPwPresent = (await page.locator('#credPassword').textContent()).trim().length >= 8;
    const ft3InitialPw = (await page.locator('#credPassword').textContent()).trim();
    await page.click('#copyCredsBtn');
    await page.waitForTimeout(300);
    const copyBtnTextAfter = (await page.locator('#copyCredsBtn').textContent()).trim();
    const copyAlertText = (await page.locator('#adminAlert').textContent()).trim();
    report.ft3Lifecycle.created = {
      status: createResp.status(),
      ok: !!(createJson && createJson.ok),
      credUrlShown,
      credIdShown,
      credPwPresent,
      copyBtnTextAfter,
      copyAlertText
    };

    // Hide credentials banner so no password ever appears in any screenshot!
    await page.evaluate(() => { const b = document.getElementById('credBanner'); if (b) b.style.display = 'none'; });
    await page.waitForTimeout(400);
    const afterCreateList = await readTableAndKpis();
    report.ft3Lifecycle.kpiAfterCreate = afterCreateList.kpis;
    report.ft3Lifecycle.doctorsDelta = afterCreateList.kpis.doctors - initialList.kpis.doctors;

    // Sign in as DG-FT3 in a second isolated browser context -> verify onboarding appears!
    const docCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const docPage = await docCtx.newPage();
    await loginDoctor(docPage, baseUrl, ft3Id, ft3InitialPw);
    report.ft3Lifecycle.firstSignInUrl = docPage.url();
    report.ft3Lifecycle.landedOnOnboarding = docPage.url().includes('/onboarding/profile');

    // Suspend DG-FT3 in Admin Portal while docPage is open!
    const ft3Row = page.locator(`#doctorsTbody tr:has(td:first-child strong:text-is("${ft3Id}"))`).first();
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      ft3Row.locator('.js-toggle-status').click()
    ]);
    await page.waitForTimeout(600);
    const statusAfterSuspend = (await ft3Row.locator('td:nth-child(3)').innerText()).trim();
    report.ft3Lifecycle.statusAfterSuspend = statusAfterSuspend;

    // Verify open docPage session is immediately revoked on next navigation!
    await docPage.goto(`${baseUrl}/onboarding/profile`, { waitUntil: 'networkidle' });
    report.ft3Lifecycle.afterSuspendSessionUrl = docPage.url();
    report.ft3Lifecycle.revokedWhileOpen = docPage.url().includes('/account/login');

    // Attempt sign-in while suspended -> must be refused with clear message!
    await loginDoctor(docPage, baseUrl, ft3Id, ft3InitialPw);
    report.ft3Lifecycle.signInWhileSuspendedUrl = docPage.url();
    report.ft3Lifecycle.signInWhileSuspendedErr = (await docPage.locator('#loginErrorBanner').textContent().catch(() => '')).trim();
    report.ft3Lifecycle.refusedWhileSuspended = docPage.url().includes('/account/login');

    // Reactivate DG-FT3 in Admin Portal -> verify sign-in works again!
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      ft3Row.locator('.js-toggle-status').click()
    ]);
    await page.waitForTimeout(600);
    report.ft3Lifecycle.statusAfterReactivate = (await ft3Row.locator('td:nth-child(3)').innerText()).trim();

    await loginDoctor(docPage, baseUrl, ft3Id, ft3InitialPw);
    report.ft3Lifecycle.signInAfterReactivateUrl = docPage.url();
    report.ft3Lifecycle.worksAfterReactivate = docPage.url().includes('/onboarding/profile');

    // Reset Password on DG-FT3 -> verify confirm modal Cancel first, then confirm Reset!
    await ft3Row.locator('.js-reset-pw').click();
    await page.waitForSelector('#adminResetPwModal[data-ui-modal="open"], #confirmAdminResetBtn', { state: 'visible', timeout: 5000 });
    await page.click('#cancelAdminResetBtn');
    await page.waitForTimeout(250);
    const cancelKeptSession = await docPage.goto(`${baseUrl}/onboarding/profile`, { waitUntil: 'networkidle' }).then(() => docPage.url().includes('/onboarding/profile'));

    await ft3Row.locator('.js-reset-pw').click();
    await page.waitForSelector('#confirmAdminResetBtn', { state: 'visible', timeout: 5000 });
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      page.click('#confirmAdminResetBtn')
    ]);
    await page.waitForFunction(() => document.getElementById('credBanner')?.style.display !== 'none', { timeout: 8000 });
    const resetNewPw = (await page.locator('#credPassword').textContent()).trim();
    // Immediately hide credBanner!
    await page.evaluate(() => { const b = document.getElementById('credBanner'); if (b) b.style.display = 'none'; });

    // Verify OLD password stops working and NEW password works!
    await docPage.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' }).catch(() => {});
    await loginDoctor(docPage, baseUrl, ft3Id, ft3InitialPw);
    const oldPwRefused = docPage.url().includes('/account/login');
    await loginDoctor(docPage, baseUrl, ft3Id, resetNewPw);
    const newPwWorks = docPage.url().includes('/onboarding/profile');
    report.ft3Lifecycle.resetPassword = { cancelKeptSession, newPwDifferent: resetNewPw !== ft3InitialPw, oldPwRefused, newPwWorks };

    // Delete DG-FT3 -> test Cancel first, then confirm Permanent Deletion!
    await ft3Row.locator('.js-delete-doc').click();
    await page.waitForSelector('#confirmAdminDeleteBtn', { state: 'visible', timeout: 5000 });
    await page.click('#cancelAdminDeleteBtn');
    await page.waitForTimeout(250);
    const stillExistsAfterCancel = await ft3Row.count() > 0;

    await ft3Row.locator('.js-delete-doc').click();
    await page.waitForSelector('#confirmAdminDeleteBtn', { state: 'visible', timeout: 5000 });
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/api/admin/doctors/delete') && r.request().method() === 'POST'),
      page.click('#confirmAdminDeleteBtn')
    ]);
    await page.waitForTimeout(700);
    const afterDeleteList = await readTableAndKpis();
    const goneFromTable = !afterDeleteList.rows.some(r => r.loginId.toUpperCase() === ft3Id.toUpperCase());

    await docPage.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' }).catch(() => {});
    await loginDoctor(docPage, baseUrl, ft3Id, resetNewPw);
    const deletedSignInRefused = docPage.url().includes('/account/login');
    await docCtx.close();

    report.ft3Lifecycle.deleted = {
      stillExistsAfterCancel,
      goneFromTable,
      kpiRestoredToInitial: afterDeleteList.kpis.doctors === initialList.kpis.doctors,
      deletedSignInRefused
    };

    // Responsive check on /admin/doctors at 375x812, 768x1024, 1280x720, 1920x1080
    for (const vp of [
      { name: '375x812', width: 375, height: 812 },
      { name: '768x1024', width: 768, height: 1024 },
      { name: '1280x720', width: 1280, height: 720 },
      { name: '1920x1080', width: 1920, height: 1080 }
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.waitForTimeout(200);
      const ov = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth
      }));
      report.responsive.push({ viewport: vp.name, overflowPx: Math.max(0, ov.scrollW - ov.clientW) });
      if (vp.name === '375x812') {
        await page.screenshot({ path: path.join(shotDir, 'phase7-admin-375.png'), fullPage: false });
      }
    }

    // Accessibility check (labels on inputs, button names)
    report.accessibility = await page.evaluate(() => {
      const inputs = Array.from(document.querySelectorAll('input, select, textarea')).filter(el => el.type !== 'hidden');
      const unlabeled = inputs.filter(el => {
        const id = el.id;
        const lbl = id ? document.querySelector(`label[for="${CSS.escape(id)}"]`) : null;
        return !lbl && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby');
      }).map(el => el.id || el.name || el.outerHTML.slice(0, 60));
      const unnamedBtns = Array.from(document.querySelectorAll('button')).filter(b => !(b.innerText || '').trim() && !b.getAttribute('aria-label')).length;
      return { totalInputs: inputs.length, unlabeled, unnamedBtns };
    });

    // Sign out & press Back -> must show NO doctor list!
    await page.setViewportSize({ width: 1280, height: 720 });
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('a[href="/admin/logout"]')
    ]);
    await page.goBack({ waitUntil: 'networkidle' }).catch(() => {});
    await page.waitForTimeout(400);
    report.logoutBackCheck = {
      urlAfterBack: page.url(),
      doctorRowsVisible: await page.locator('#doctorsTbody tr').count(),
      safe: page.url().includes('/admin/login') || (await page.locator('#doctorsTbody tr').count()) === 0
    };
  } finally {
    report.consoleErrors = tel.consoleErrors;
    report.pageErrors = tel.pageErrors;
    report.failedRequests = tel.failedRequests;
    report.endpoints = tel.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase7_admin.json'), report);
  console.log('=== PHASE 7 ADMIN PORTAL SUMMARY ===');
  console.log(JSON.stringify({
    loginChecks: report.loginChecks,
    portalSeparation: report.portalSeparation,
    doctorsListChecks: report.doctorsListChecks,
    createValidations: report.createValidations,
    ft3Lifecycle: report.ft3Lifecycle,
    responsive: report.responsive,
    accessibility: report.accessibility,
    logoutBackCheck: report.logoutBackCheck,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length,
    failedRequests: report.failedRequests
  }, null, 2));
}

main().catch(err => { console.error(err); process.exit(1); });
