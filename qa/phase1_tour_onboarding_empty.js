const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  writeJson
} = require('./lib');

const FORBIDDEN_LEFTOVER_RE = /\b(Priya\s+Nair|PearlSmile|Karthik\s+Rao|Apex\s+Dental|lorem\s+ipsum|TODO\b)/i;

async function checkTextHygiene(page) {
  return page.evaluate(() => {
    const text = (document.body && document.body.innerText) || '';
    const badTokens = [];
    if (/\bNaN\b/.test(text)) badTokens.push('NaN');
    if (/\bundefined\b/.test(text)) badTokens.push('undefined');
    if (/\bnull\b/.test(text)) badTokens.push('null');
    if (/Priya\s+Nair|PearlSmile|Karthik\s+Rao|Apex\s+Dental|lorem\s+ipsum/i.test(text)) {
      const m = text.match(/Priya\s+Nair|PearlSmile|Karthik\s+Rao|Apex\s+Dental|lorem\s+ipsum/gi);
      badTokens.push('LEFTOVER:' + [...new Set(m)].join(','));
    }
    if (/\bPulse\b/.test(text)) {
      const idx = text.search(/\bPulse\b/);
      badTokens.push('PULSE_MENTION:' + text.slice(Math.max(0, idx - 25), idx + 35).replace(/\s+/g, ' '));
    }
    if (/Sample\s+Patient/i.test(text)) badTokens.push('Sample Patient');
    return { textLen: text.length, badTokens, sample: text.slice(0, 300).replace(/\s+/g, ' ') };
  });
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const loginId = process.env.QA_LOGIN_1 || 'DG-FT1F';
  const password = process.env.QA_PASSWORD_1;
  if (!password) throw new Error('QA_PASSWORD_1 env var is required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);

  const report = {
    timestamp: istNow(),
    channel,
    loginId,
    signedOut: {},
    onboarding: {},
    discoveredNavLinks: [],
    emptyScreens: [],
    slow3gFirstPaint: [],
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    // 1. Signed-out tour
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    report.signedOut.rootLanding = { url: page.url(), title: await page.title() };

    await page.goto(`${baseUrl}/nonexistent-qa-route-404`, { waitUntil: 'networkidle' });
    report.signedOut.notFoundSignedOut = {
      url: page.url(),
      title: await page.title(),
      hygiene: await checkTextHygiene(page)
    };

    // Deep links while signed out
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.signedOut.deepHomeRedirect = page.url();

    await page.goto(`${baseUrl}/patient/detail?patientid=1`, { waitUntil: 'networkidle' });
    report.signedOut.deepPatientRedirect = page.url();

    // Login page controls & validation
    await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    report.signedOut.loginCensus = await controlCensus(page);
    report.signedOut.loginHygiene = await checkTextHygiene(page);

    // Show/hide password toggle
    await page.fill('#Password', 'DummyTest123');
    const pwBefore = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwAfterShow = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwAfterHide = await page.getAttribute('#Password', 'type');
    report.signedOut.pwToggle = { pwBefore, pwAfterShow, pwAfterHide };

    // Forgot password modal open + Esc close
    await page.click('#openForgotBtn');
    const forgotOpen = await page.getAttribute('#forgotModalBackdrop', 'data-ui-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const forgotAfterEsc = await page.getAttribute('#forgotModalBackdrop', 'data-ui-modal');
    report.signedOut.forgotModal = { forgotOpen, forgotAfterEsc };

    // Empty fields validation
    await page.fill('#UserName', '');
    await page.fill('#Password', '');
    await page.click('button[type="submit"]');
    report.signedOut.emptyErr = await page.locator('#loginErrorBanner').textContent();

    // Spaces-only validation
    await page.fill('#UserName', '   ');
    await page.fill('#Password', '   ');
    await page.click('button[type="submit"]');
    report.signedOut.spacesErr = await page.locator('#loginErrorBanner').textContent();

    // Unknown ID (DG-9999) — 1 attempt
    await page.fill('#UserName', 'DG-9999');
    await page.fill('#Password', 'WrongPass#9999');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.keyboard.press('Enter')
    ]);
    report.signedOut.unknownIdUrl = page.url();
    report.signedOut.unknownIdErr = (await page.locator('#loginErrorBanner').textContent()).trim();
    report.signedOut.unknownIdPrefill = await page.inputValue('#UserName');

    // Wrong password for real ID (DG-FT1F) — ONLY 1 attempt!
    await page.fill('#UserName', loginId);
    await page.fill('#Password', 'WrongPass#1111');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);
    report.signedOut.wrongPwUrl = page.url();
    report.signedOut.wrongPwErr = (await page.locator('#loginErrorBanner').textContent()).trim();
    report.signedOut.wrongPwPrefill = await page.inputValue('#UserName');
    report.signedOut.identicalErrorMessages = report.signedOut.unknownIdErr === report.signedOut.wrongPwErr;
    report.signedOut.noQueryLeak = !report.signedOut.wrongPwUrl.includes('?error=') && !report.signedOut.wrongPwUrl.includes('?u=');

    // 2. First login -> onboarding
    await page.fill('#UserName', loginId);
    await page.fill('#Password', password);
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.keyboard.press('Enter')
    ]);
    report.onboarding.firstLandUrl = page.url();
    report.onboarding.census = await controlCensus(page);
    report.onboarding.hygiene = await checkTextHygiene(page);
    await page.screenshot({ path: path.join(shotDir, 'phase1-onboarding.png'), fullPage: true });

    // Try bypassing onboarding by typing /home/index
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.onboarding.bypassAttemptUrl = page.url();

    // Test mismatched optional password validation
    await page.fill('#doctorName', 'Dr. QA Tester');
    await page.fill('#clinicName', 'QA Dental Clinic');
    await page.fill('#qualification', 'BDS MDS');
    await page.fill('#registrationNo', 'TNDC-12345');
    await page.selectOption('#specialization', 'Endodontics');
    await page.fill('#phone', '+91 98765 43210');
    await page.fill('#email', 'qa1@example.com');
    await page.fill('#branch1Name', 'RS Puram');
    await page.fill('#branch2Name', 'Peelamedu');
    await page.fill('#city', 'Coimbatore');
    await page.fill('#state', 'Tamil Nadu');
    await page.fill('#address', '42 DB Road, RS Puram, Coimbatore');
    await page.click('details summary');
    await page.fill('#newPassword', 'Mismatch1#2026');
    await page.fill('#confirmPassword', 'Mismatch2#2026');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);
    report.onboarding.mismatchResult = {
      url: page.url(),
      alertText: await page.locator('.alert').first().textContent().catch(() => null),
      keptDoctorName: await page.inputValue('#doctorName').catch(() => null),
      keptClinicName: await page.inputValue('#clinicName').catch(() => null),
      keptPhone: await page.inputValue('#phone').catch(() => null),
      keptBranch1: await page.inputValue('#branch1Name').catch(() => null),
      keptBranch2: await page.inputValue('#branch2Name').catch(() => null),
      keptAddress: await page.inputValue('#address').catch(() => null),
      detailsOpenAfterError: await page.evaluate(() => document.querySelector('details')?.open || false)
    };
    await page.screenshot({ path: path.join(shotDir, 'phase1-onboarding-mismatch.png'), fullPage: true });

    // Now submit valid onboarding (password fields inside closed <details> are empty)
    await page.fill('#doctorName', 'Dr. QA Tester');
    await page.fill('#clinicName', 'QA Dental Clinic');
    await page.fill('#qualification', 'BDS MDS');
    await page.fill('#registrationNo', 'TNDC-12345');
    await page.selectOption('#specialization', 'Endodontics');
    await page.fill('#phone', '+91 98765 43210');
    await page.fill('#email', 'qa1@example.com');
    await page.fill('#branch1Name', 'RS Puram');
    await page.fill('#branch2Name', 'Peelamedu');
    await page.fill('#city', 'Coimbatore');
    await page.fill('#state', 'Tamil Nadu');
    await page.fill('#address', '42 DB Road, RS Puram, Coimbatore');
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);
    report.onboarding.afterSaveUrl = page.url();
    report.onboarding.afterSaveTitle = await page.title();

    // 3. Discover ALL nav links from Dashboard
    report.discoveredNavLinks = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('a[href]'))
        .map(a => ({ text: (a.innerText || a.getAttribute('aria-label') || '').replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') }))
        .filter(x => x.href && x.href.startsWith('/') && !x.href.includes('logoff') && !x.href.includes('logout'));
    });

    const uniqueRoutes = [...new Set([
      '/home/index',
      '/home/search',
      '/calendar/index',
      '/home/appointmentlist',
      '/report/index',
      '/patientconnect/index',
      '/social/index',
      '/lab/orders',
      '/home/videos',
      '/home/settings',
      '/home/profile',
      '/account/changepassword',
      '/nonexistent-qa-route-404',
      ...report.discoveredNavLinks.map(l => l.href.split('#')[0])
    ])].filter(r => r && r.startsWith('/') && !r.includes('logoff') && !r.includes('logout') && !r.includes('/admin') && !r.includes('patientid='));

    for (const route of uniqueRoutes) {
      const errStart = tel.consoleErrors.length;
      const failStart = tel.failedRequests.length;
      const t0 = Date.now();
      const resp = await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      const loadMs = Date.now() - t0;
      await page.waitForTimeout(400);
      const census = await controlCensus(page);
      const hygiene = await checkTextHygiene(page);
      const extra = await page.evaluate(() => {
        const activeNavs = Array.from(document.querySelectorAll('.ui-sidebar a.active, .ui-sidebar .is-active, .ui-nav a.is-active, nav a[aria-current="page"]'))
          .map(a => ({ text: a.innerText.replace(/\s+/g, ' ').trim(), href: a.getAttribute('href') }));
        const kpis = Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim());
        const wordmarkOk = !!document.querySelector('img[alt="Dentagram"]');
        return { activeNavs, kpis, wordmarkOk };
      });
      const safeName = route.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
      await page.screenshot({ path: path.join(shotDir, `phase1-empty-${safeName}.png`), fullPage: false });
      report.emptyScreens.push({
        route,
        finalUrl: page.url(),
        status: resp ? resp.status() : 0,
        loadMs,
        title: census.title,
        controls: census.total,
        visibleControls: census.visible,
        assets: census.assets,
        hygiene,
        ...extra,
        consoleErrors: tel.consoleErrors.slice(errStart),
        failedRequests: tel.failedRequests.slice(failStart)
      });
    }

    // 4. Slow 3G first-paint checks on key screens
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 400,
      downloadThroughput: (400 * 1024) / 8,
      uploadThroughput: (400 * 1024) / 8
    });

    for (const route of ['/home/index', '/patientconnect/index', '/social/index', '/report/index', '/home/profile']) {
      const safeName = route.replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
      const t0 = Date.now();
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
      const dclMs = Date.now() - t0;
      const fpCheck = await page.evaluate(() => {
        const txt = (document.body && document.body.innerText) || '';
        return {
          hasSamplePatient: /Sample\s+Patient/i.test(txt),
          hasRecipientsZeroFlash: /Recipients:\s*0\s*·\s*Est\.\s*Cost:\s*₹0/i.test(txt),
          blankPosterBoxes: document.querySelectorAll('.poster-skeleton, .skeleton-box, .ui-skeleton').length,
          kpiTexts: Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim())
        };
      });
      await page.screenshot({ path: path.join(shotDir, `phase1-slow3g-fp-${safeName}.png`), fullPage: false });
      await page.waitForLoadState('networkidle');
      const fullMs = Date.now() - t0;
      report.slow3gFirstPaint.push({ route, dclMs, fullMs, fpCheck });
    }
  } finally {
    report.consoleErrors = tel.consoleErrors;
    report.consoleWarnings = tel.consoleWarnings;
    report.pageErrors = tel.pageErrors;
    report.failedRequests = tel.failedRequests;
    report.endpoints = tel.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase1_results.json'), report);
  console.log('PHASE 1 SUMMARY:', JSON.stringify({
    signedOut: report.signedOut,
    onboarding: report.onboarding,
    emptyScreensCount: report.emptyScreens.length,
    screensWithBadTokens: report.emptyScreens.filter(s => s.hygiene.badTokens.length).map(s => ({ route: s.route, badTokens: s.hygiene.badTokens })),
    screensWithMultiActiveNav: report.emptyScreens.filter(s => s.activeNavs.length > 1).map(s => ({ route: s.route, activeNavs: s.activeNavs })),
    slow3gFirstPaint: report.slow3gFirstPaint,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length,
    failedRequests: report.failedRequests.filter(f => !f.url.includes('nonexistent-qa-route-404'))
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
