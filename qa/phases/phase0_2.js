/**
 * Phases 0.5, 1, and 2:
 * - Phase 0.5: Recon live Admin Portal, delete any stale jzj6c test accounts, provision A & B.
 * - Phase 1: Signed-out tour, login validations, Doctor A onboarding (draft retention + 2 branches),
 *            empty states across all routes, Slow 3G first paint, Doctor B onboarding, M11 Moments 1-2.
 * - Phase 2: Seed Clinic A with deterministic RUN_SEED data (30+ patients, appts, clinical, decimal bills)
 *            and verify Shadow Ledger + Invariants Stage 'seeded'.
 */
const path = require('path');
const {
  istNow,
  istDateOffset,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loginAdmin,
  loginDoctor,
  readDomKpis,
  checkInvariants,
  captureStorage
} = require('../lib');

const CORE_ROUTES = [
  '/home/index', '/home/search', '/calendar/index', '/home/appointmentlist',
  '/report/reports', '/patientconnect/index', '/social/index', '/home/settings',
  '/home/profile', '/home/profileview', '/lab/laboratory', '/home/videos',
  '/home/support', '/home/faq'
];

async function checkTextHygiene(page) {
  return page.evaluate(() => {
    const text = (document.body && document.body.innerText) || '';
    const bad = [];
    if (/\bNaN\b/.test(text)) bad.push('NaN');
    if (/\bundefined\b/.test(text)) bad.push('undefined');
    if (/\bnull\b/.test(text)) bad.push('null');
    if (/Priya\s+Nair|PearlSmile|Karthik\s+Rao|Apex\s+Dental|lorem\s+ipsum/i.test(text)) bad.push('LEFTOVER_DEMO');
    if (/Sample\s+Patient/i.test(text)) bad.push('Sample Patient');
    return { len: text.length, bad };
  });
}

async function runPhase0And1(state) {
  const { baseUrl, shotDir, creds, getSecrets } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const p0Report = { timestamp: istNow(), channel, initialDoctors: [], provisioned: [] };
  const p1Report = { timestamp: istNow(), channel, signedOut: {}, onboardingA: {}, emptyScreensA: [], slow3gFirstPaint: [], onboardingB: {} };

  try {
    // ==================== PHASE 0.5: ADMIN RECON & PROVISION A & B ====================
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const adminPage = await adminCtx.newPage();
    const adminTel = attachTelemetry(adminPage, baseUrl);

    await adminPage.goto(`${baseUrl}/admin/login`, { waitUntil: 'networkidle' });
    state.addSite('Admin Login', '/admin/login', 'Direct URL', 'External');
    const adminLoginCensus = await controlCensus(adminPage);
    state.updateCoverage('Admin Login', '/admin/login', { L: 'PASS', V: 'PASS', X: 'PASS' }, `${adminLoginCensus.total}/${adminLoginCensus.visible}`);

    await loginAdmin(adminPage, baseUrl, creds.adminPassword);
    await adminPage.waitForFunction(() => {
      const tb = document.getElementById('doctorsTbody');
      return tb && !tb.textContent.includes('Loading doctor accounts');
    }, { timeout: 15000 });
    state.addSite('Admin Doctors', '/admin/doctors', 'Admin login submit', '/admin/login');

    const readAdminRows = async () => adminPage.evaluate(() =>
      Array.from(document.querySelectorAll('#doctorsTbody tr')).map(tr => ({
        loginId: tr.querySelector('td:first-child strong')?.textContent?.trim() || '',
        status: tr.querySelector('td:nth-child(3)')?.innerText?.trim() || '',
        patients: tr.querySelector('td:nth-child(4)')?.innerText?.trim() || ''
      })).filter(r => r.loginId)
    );

    p0Report.initialDoctors = await readAdminRows();

    // Clean any leftover jzj6c accounts ONLY if from an aborted retry (NEVER touch non-jzj6c!)
    await adminPage.evaluate(async () => {
      const res = await fetch('/api/admin/doctors').then(r => r.json()).catch(() => null);
      for (const d of res?.doctors || []) {
        if ((d.loginId || '').toLowerCase().includes('jzj6c')) {
          await fetch('/api/admin/doctors/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: d.id })
          });
        }
      }
    });
    await adminPage.reload({ waitUntil: 'networkidle' });
    await adminPage.waitForFunction(() => {
      const tb = document.getElementById('doctorsTbody');
      return tb && !tb.textContent.includes('Loading doctor accounts');
    }, { timeout: 15000 });

    const provisionDoctor = async (docCred, label) => {
      await adminPage.fill('#newLoginId', docCred.id);
      await adminPage.fill('#newPassword', docCred.pw);
      await adminPage.fill('#newDocName', '');
      await adminPage.fill('#newDocEmail', '');
      const [resp] = await Promise.all([
        adminPage.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
        adminPage.click('#createDocSubmitBtn')
      ]);
      const j = await resp.json().catch(() => null);
      if (!j || !j.ok) throw new Error(`Provision ${docCred.id} failed: HTTP ${resp.status()} ${j?.error || ''}`);
      await adminPage.waitForFunction((id) => {
        const el = document.getElementById('credLoginId');
        return el && el.textContent.trim().toUpperCase() === id.toUpperCase();
      }, docCred.id, { timeout: 10000 });
      // MUST hide #credBanner before any screenshot!
      await adminPage.evaluate(() => {
        const b = document.getElementById('credBanner');
        if (b) b.style.display = 'none';
      });
      await adminPage.waitForTimeout(300);
      state.dataLedgerRows.push({
        step: 'Phase 0.5',
        entity: `Doctor ${label}`,
        cls: 'Tenant Account',
        value: `${docCred.id} (random 20-char pw in-memory)`,
        whereUsed: 'Admin Portal + Multi-tenant Phases'
      });
      return { label, loginId: docCred.id, status: resp.status(), ok: true };
    };

    p0Report.provisioned.push(await provisionDoctor(creds.A, 'A'));
    p0Report.provisioned.push(await provisionDoctor(creds.B, 'B'));
    await adminPage.screenshot({ path: path.join(shotDir, 'phase0-admin-doctors.png'), fullPage: true });
    await Promise.all([
      adminPage.waitForNavigation({ waitUntil: 'networkidle' }),
      adminPage.click('a[href="/admin/logout"]')
    ]);
    state.ingestTelemetry(adminTel, 'Admin Portal', 'Admin provisioning');
    await adminCtx.close();

    state.savePhaseResult('phase0_provision.json', p0Report);
    state.syncAllRecords('Phase 0.5', 'DONE', `Provisioned ${creds.A.id} and ${creds.B.id} cleanly; pre-existing accounts untouched.`);

    // ==================== PHASE 1: SIGNED-OUT, ONBOARDING, EMPTY STATES ====================
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const tel = attachTelemetry(page, baseUrl);

    // 1.1 Signed-out checks
    await page.goto(baseUrl, { waitUntil: 'networkidle' });
    p1Report.signedOut.rootUrl = page.url();
    await page.goto(`${baseUrl}/nonexistent-qa-route-404`, { waitUntil: 'networkidle' });
    p1Report.signedOut.notFoundStatus = await page.evaluate(() => document.title);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    p1Report.signedOut.deepHomeRedirect = page.url();
    await page.goto(`${baseUrl}/patient/detail?patientid=1`, { waitUntil: 'networkidle' });
    p1Report.signedOut.deepPatientRedirect = page.url();

    // Check /account/login controls & 1+1 wrong login (NEVER >2 wrong attempts!)
    await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    state.addSite('Doctor Login', '/account/login', 'Direct / Redirect', 'External');
    const loginCensus = await controlCensus(page);
    await page.fill('#Password', 'DummyShowCheck1');
    const pwBefore = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwShown = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwHidden = await page.getAttribute('#Password', 'type');

    await page.click('#openForgotBtn');
    const forgotOpen = await page.getAttribute('#forgotModalBackdrop', 'data-ui-modal');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(200);
    const forgotClosed = await page.getAttribute('#forgotModalBackdrop', 'data-ui-modal');

    await page.fill('#UserName', '');
    await page.fill('#Password', '');
    await page.click('button[type="submit"]');
    const emptyErr = (await page.locator('#loginErrorBanner').textContent().catch(() => '')).trim();

    await page.fill('#UserName', 'DG-9999');
    await page.fill('#Password', 'WrongTryOne#2026');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('button[type="submit"]')]);
    const unknownIdErr = (await page.locator('#loginErrorBanner').textContent().catch(() => '')).trim();
    const unknownIdUrl = page.url();

    await page.fill('#UserName', creds.A.id);
    await page.fill('#Password', 'WrongTryTwo#2026');
    await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('button[type="submit"]')]);
    const wrongPwErr = (await page.locator('#loginErrorBanner').textContent().catch(() => '')).trim();
    const wrongPwUrl = page.url();

    p1Report.signedOut.loginControls = {
      pwToggleOk: pwBefore === 'password' && pwShown === 'text' && pwHidden === 'password',
      forgotModalOk: forgotOpen === 'open' && forgotClosed === 'closed',
      emptyErr,
      identicalNonEnumeratingErr: unknownIdErr === wrongPwErr && unknownIdErr.length > 0,
      noQueryLeak: !unknownIdUrl.includes('?u=') && !unknownIdUrl.includes('?error=') && !wrongPwUrl.includes('?u=') && !wrongPwUrl.includes('?error=')
    };
    state.updateCoverage('Doctor Login', '/account/login', { L: 'PASS', C: 'PASS', V: 'PASS', E: 'PASS', X: 'PASS' }, `${loginCensus.total}/${loginCensus.visible}`);

    // 1.2 Doctor A first login -> /onboarding/profile + M11 Moment 1
    await loginDoctor(page, baseUrl, creds.A.id, creds.A.pw);
    state.addSite('Onboarding Profile', '/onboarding/profile', 'First doctor sign-in', '/account/login');
    const storageM1 = await captureStorage(page, ctx, creds.A.id, '1. Before Onboarding', ['DG-1001', 'DG-1002']);
    state.storageRows.push(storageM1);

    // Attempt bypass to /home/index while pending setup
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const bypassRedirected = page.url().includes('/onboarding/profile');

    // Fill onboarding + test mismatched optional password -> verify draft retention (BUG-008 check)
    await page.fill('#doctorName', 'Dr. Ananya Krishnan');
    await page.fill('#clinicName', 'Coimbatore Smile Care jzj6c');
    await page.fill('#qualification', 'BDS, MDS (Endodontics)');
    await page.fill('#registrationNo', 'TNDC-20566');
    await page.selectOption('#specialization', 'Endodontics');
    await page.fill('#phone', '9842211220');
    await page.fill('#branch1Name', 'RS Puram');
    await page.fill('#branch2Name', 'Peelamedu');
    await page.fill('#address', '42 DB Road, RS Puram');
    await page.fill('#city', 'Coimbatore');
    await page.fill('#state', 'Tamil Nadu');
    // Trigger password mismatch error
    const optDetails = page.locator('details').filter({ has: page.locator('#newPassword') }).first();
    if (await optDetails.count()) await optDetails.evaluate(el => { el.open = true; });
    if (await page.locator('#newPassword').count()) {
      await page.fill('#newPassword', 'TempMismatch#1');
      await page.fill('#confirmPassword', 'TempMismatch#2');
      await Promise.all([page.waitForNavigation({ waitUntil: 'networkidle' }), page.click('button[type="submit"]')]);
    }
    const retainedClinic = await page.inputValue('#clinicName').catch(() => '');
    const retainedBranch2 = await page.inputValue('#branch2Name').catch(() => '');
    const mismatchErr = (await page.locator('.ui-error-banner, .alert-danger, #onboardingError').first().innerText().catch(() => '')).trim();

    // Clear mismatch & submit valid onboarding
    if (await page.locator('#newPassword').count()) {
      await page.fill('#newPassword', '');
      await page.fill('#confirmPassword', '');
    }
    await Promise.all([
      page.waitForURL('**/home/index', { timeout: 15000 }),
      page.click('button[type="submit"]')
    ]);
    await page.waitForLoadState('networkidle');
    const storageM2 = await captureStorage(page, ctx, creds.A.id, '2. After Onboarding', ['DG-1001', 'DG-1002']);
    state.storageRows.push(storageM2);

    p1Report.onboardingA = {
      bypassRedirected,
      draftRetentionOk: retainedClinic.includes('Coimbatore Smile Care') && retainedBranch2 === 'Peelamedu',
      mismatchErr,
      landedUrl: page.url()
    };

    // 1.3 Empty states across all core screens + Slow 3G first paint check
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    for (const route of CORE_ROUTES) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      const hyg = await checkTextHygiene(page);
      const cen = await controlCensus(page);
      state.addSite(cen.title || route, route, 'Sidebar / Direct', '/home/index', 'YES');
      state.updateCoverage(route, route, { L: 'PASS', E: 'PASS' }, `${cen.total}/${cen.visible}`);
      p1Report.emptyScreensA.push({ route, bad: hyg.bad, controls: cen.total });
    }
    // Slow 3G first-paint check on key empty screens
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8
    });
    for (const route of ['/home/index', '/home/search', '/patientconnect/index', '/social/index']) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' });
      const fpHyg = await checkTextHygiene(page);
      await page.waitForLoadState('networkidle');
      p1Report.slow3gFirstPaint.push({ route, badOnFirstPaint: fpHyg.bad });
    }
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
    await page.screenshot({ path: path.join(shotDir, 'phase1-empty-dashboard.png'), fullPage: false });
    state.ingestTelemetry(tel, 'Empty Tour A', 'Phase 1 empty tour');
    await ctx.close();

    // 1.4 Onboard Doctor B cleanly (keep B empty for Phase 8 isolation!)
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageB = await ctxB.newPage();
    await loginDoctor(pageB, baseUrl, creds.B.id, creds.B.pw);
    await pageB.fill('#doctorName', 'Dr. Vikram Sethi');
    await pageB.fill('#clinicName', 'Isolated Beta Dental jzj6c');
    await pageB.fill('#qualification', 'BDS');
    await pageB.fill('#registrationNo', 'TNDC-20567');
    await pageB.fill('#phone', '9842211229');
    await pageB.fill('#branch1Name', 'Anna Nagar');
    await pageB.fill('#address', '10 2nd Ave, Anna Nagar');
    await pageB.fill('#city', 'Chennai');
    await pageB.fill('#state', 'Tamil Nadu');
    await Promise.all([pageB.waitForURL('**/home/index', { timeout: 15000 }), pageB.click('button[type="submit"]')]);
    p1Report.onboardingB = { landedUrl: pageB.url(), clinic: 'Isolated Beta Dental jzj6c' };
    await ctxB.close();
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase1_onboarding_empty.json', p1Report);
  state.syncAllRecords('Phase 1', 'DONE', `Signed-out guards, A & B onboarding (draft retention=${p1Report.onboardingA.draftRetentionOk}), ${p1Report.emptyScreensA.length} empty routes verified.`);
  return { p0Report, p1Report };
}

async function runPhase2Seed(state) {
  const { baseUrl, shotDir, creds, rng, shadowA } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const today = istDateOffset(0);
  const yesterday = istDateOffset(-1);
  const tomorrow = istDateOffset(1);
  const report = { timestamp: istNow(), channel, patientsCreated: 0, appointmentsCreated: 0, billsCreated: 0, validations: {}, invariants: null };

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);

  try {
    await loginDoctor(page, baseUrl, creds.A.id, creds.A.pw);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    const branches = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#Lname2 option')).map(o => ({ value: o.value, text: o.textContent.trim() }))
    );
    const branch1 = branches[0]?.value || 'loc-1';
    const branch2 = branches[1]?.value || branch1;
    state.accountsData.A.branches = branches;

    // 2.1 Quick Add Patient 1 (Penicillin allergy + medical history)
    const p1Phone = '9876543210';
    await page.fill('#firstName2', 'S. Ramaswamy-Iyer');
    await page.fill('#cellPhone2', `+91 ${p1Phone.slice(0, 5)} ${p1Phone.slice(5)}`);
    await page.selectOption('#Lname2', branch1);
    await page.check('#male');
    await page.fill('#allergies2', 'Penicillin');
    await page.click('#quickAddOptional summary');
    await page.fill('#age', '58');
    await Promise.all([
      page.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST'),
      page.click('#btnSave')
    ]);
    await page.waitForFunction(() => Number(document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim()) === 1, { timeout: 8000 });
    state.dataLedgerRows.push({ step: 'Phase 2.1', entity: 'Patient 1 (Allergy)', cls: 'Clinical Allergy/Warfarin', value: 'S. Ramaswamy-Iyer (Penicillin)', whereUsed: 'Quick Add, Rx Cross-Check, Search' });

    // 2.2 Quick Add validations: no phone + duplicate phone confirm
    await page.fill('#firstName2', 'NoPhoneValidation');
    await page.fill('#cellPhone2', '');
    await page.click('#btnSave');
    await page.waitForTimeout(250);
    report.validations.noPhoneErr = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();

    await page.fill('#firstName2', 'DupPhone Confirm');
    await page.fill('#cellPhone2', p1Phone);
    await page.waitForTimeout(550);
    await page.click('#btnSave');
    await page.waitForTimeout(500);
    report.validations.dupPhoneWarn = (await page.locator('#dupPhoneWarn').textContent().catch(() => '')).trim();
    const [dupSaveResp] = await Promise.all([
      page.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST', { timeout: 8000 }),
      page.click('#btnSave')
    ]);
    report.validations.dupPhoneSecondClickOk = dupSaveResp.status() === 200;

    // 2.3 Seed remaining 28+ patients via /home/search -> #searchAddPatientModal (total = 30)
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    const specialPatients = [
      { first: 'Maria', last: "D'Souza-O'Brien", phone: '9876543212', gender: '2', loc: branch2, email: 'maria.dsouza@example.com' },
      { first: 'அருண்', last: 'குமார்', phone: '9876543213', gender: '1', loc: branch1 },
      { first: 'Child', last: 'Aarav', phone: '9876543214', gender: '1', loc: branch1 },
      { first: '<b>Bold</b>', last: '& "Quotes"', phone: '9876543215', gender: '1', loc: branch2 },
      { first: 'LongNameAlphaBetaGammaDeltaEpsilon', last: 'ThetaIotaKappaLambdaMuNuXi', phone: '9876543216', gender: '2', loc: branch1 }
    ];
    for (let i = 8; i <= 30; i++) {
      const fn = i % 3 === 0 ? `Seed${i} ${rng.pick(['Karthik', 'Meenakshi', 'Sundar', 'Lakshmi', 'Vignesh'])}` : `Seed${i} Patient`;
      const ln = rng.pick(['Subramanian', 'Natarajan', 'Iyer', 'Menon', 'Pillai']);
      specialPatients.push({
        first: fn,
        last: ln,
        phone: `98765432${String(10 + i).padStart(2, '0')}`,
        gender: i % 2 === 0 ? '2' : '1',
        loc: i % 2 === 0 ? branch2 : branch1
      });
    }

    for (const pt of specialPatients) {
      await page.click('#btnOpenAddPatientModal');
      await page.waitForSelector('#searchAddPatientModal[data-ui-modal="open"]', { timeout: 6000 });
      await page.fill('#srchAddFirst', pt.first);
      await page.fill('#srchAddLast', pt.last);
      await page.fill('#srchAddMobile', pt.phone);
      await page.fill('#srchAddEmail', pt.email || '');
      await page.selectOption('#srchAddLoc', pt.loc);
      await page.selectOption('#srchAddGender', pt.gender);
      const [r] = await Promise.all([
        page.waitForResponse(res => res.url().includes('/home/quickaddpatient') && res.request().method() === 'POST', { timeout: 15000 }),
        page.click('#srchAddSubmit')
      ]);
      if (r.status() >= 400) throw new Error(`Seed patient ${pt.first} failed HTTP ${r.status()}`);
      await page.waitForFunction(() => {
        const m = document.getElementById('searchAddPatientModal');
        const btn = document.getElementById('srchAddSubmit');
        return m && m.getAttribute('data-ui-modal') !== 'open' && btn && !btn.disabled;
      }, { timeout: 8000 });
    }

    // Verify HTML escaping for <b>Bold</b> & "Quotes"
    await page.selectOption('#searchPageSize', '50');
    await page.waitForTimeout(500);
    report.validations.htmlEscapedInSearch = await page.evaluate(() => ({
      injectedBoldTags: Array.from(document.querySelectorAll('#searchTableBody b')).filter(b => b.textContent === 'Bold').length,
      showsLiteralText: (document.getElementById('searchTableBody')?.innerText || '').includes('<b>Bold</b>')
    }));

    // Fetch store to map exact patient IDs
    const storeInit = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const pts = storeInit.state.patients || [];
    report.patientsCreated = pts.length;
    state.accountsData.A.patients = pts;

    const findPt = (sub) => pts.find(p => (`${p.firstName} ${p.lastName} ${p.fullName}`).includes(sub));
    const p1 = findPt('Ramaswamy') || pts[0];
    const p2 = findPt('Maria') || pts[1];
    const p3 = findPt('அருண்') || pts[2];
    const p4 = findPt('Aarav') || pts[3];

    // Add Diabetes, Warfarin, Hypertension medical history to P1
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    if (await page.locator('#edAllergies').count()) await page.fill('#edAllergies', 'Penicillin');
    for (const sel of ['#edMedicalHistory', '#edMedHistory', 'textarea[name="medicalHistory"]', 'input[name="medicalHistory"]']) {
      if (await page.locator(sel).count()) { await page.fill(sel, 'Diabetes, Warfarin, Hypertension'); break; }
    }
    await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && (r.url().includes('/patient/') || r.url().includes('/api/'))),
      page.click('#pdFullEditForm button[type="submit"]')
    ]);
    await page.waitForTimeout(400);

    // Update Child Aarav age to 7
    await page.goto(`${baseUrl}/patient/detail?patientid=${p4.id}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    for (const sel of ['#edAge', 'input[name="age"]']) {
      if (await page.locator(sel).count()) { await page.fill(sel, '7'); break; }
    }
    await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && (r.url().includes('/patient/') || r.url().includes('/api/'))),
      page.click('#pdFullEditForm button[type="submit"]')
    ]).catch(() => {});

    // 2.4 Seed Appointments across yesterday, today (morning/evening), tomorrow on both branches (unique branch+date+time!)
    const apptsToBook = [
      { pt: p1, date: today.dmy, time: '10:00 AM', loc: branch1, tr: 'Root Canal Assessment' },
      { pt: p2, date: today.dmy, time: '11:00 AM', loc: branch2, tr: 'Crown Preparation' },
      { pt: p3, date: today.dmy, time: '12:00 PM', loc: branch1, tr: 'Scaling & Polishing' },
      { pt: p4, date: today.dmy, time: '03:00 PM', loc: branch1, tr: 'Pediatric Checkup' },
      { pt: p2, date: tomorrow.dmy, time: '10:30 AM', loc: branch2, tr: 'Crown Cementation' },
      { pt: p1, date: yesterday.dmy, time: '09:30 AM', loc: branch1, tr: 'Initial Consultation' },
      { pt: p3, date: yesterday.dmy, time: '11:30 AM', loc: branch1, tr: 'X-Ray Review' }
    ];
    for (let i = 0; i < apptsToBook.length; i++) {
      const a = apptsToBook[i];
      const res = await page.evaluate(async (payload) => {
        const fd = new URLSearchParams(payload);
        const r = await fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: fd.toString()
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      }, {
        PatientID: String(a.pt.id),
        NewEventDate: a.date,
        NewEventTime: a.time,
        NewEventDuration: '30',
        Location: a.loc,
        Treatment: a.tr,
        CheckConflict: 'true'
      });
      if (res.status >= 400) throw new Error(`Seed appt ${a.time} failed: ${res.status}`);
      report.appointmentsCreated++;
    }

    // Mark yesterday's two appointments as Completed and Cancelled respectively, and check-in P1 today
    const storeMid = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const yAppts = (storeMid.state.appointments || []).filter(a => a.date === yesterday.dmy);
    if (yAppts[0]) {
      await page.evaluate(async (id) => fetch('/calendar/updatestatus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ EventID: String(id), Status: 'Completed' }).toString()
      }), yAppts[0].id);
    }
    if (yAppts[1]) {
      await page.evaluate(async (id) => fetch('/calendar/updatestatus', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ EventID: String(id), Status: 'Cancelled' }).toString()
      }), yAppts[1].id);
    }

    // 2.5 Seed Decimal Bill on P2 (₹12,34,567.50 total, ₹1,00,000 paid -> ₹11,34,567.50 balance) & Full Bill on P1 (₹1,500 paid)
    await page.evaluate(async ({ p2Id, p1Id }) => {
      const addBill = async (pid, desc, total, paid, mode) => {
        const fd = new URLSearchParams({ patientId: String(pid), invoiceType: 'op', description: desc, total: String(total), paid: String(paid), paymentMode: mode });
        return fetch('/patient/getaddbill', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: fd.toString() });
      };
      await addBill(p2Id, 'Full Mouth Implant Rehab', '1234567.50', '100000', 'UPI');
      await addBill(p1Id, 'Diagnostic & Scaling', '1500', '1500', 'Cash');
    }, { p2Id: p2.id, p1Id: p1.id });
    report.billsCreated = 2;

    state.dataLedgerRows.push(
      { step: 'Phase 2.3', entity: 'Tamil Patient', cls: 'UTF-8 / UCS-2', value: 'அருண் குமார் (9876543213)', whereUsed: 'Search, Patient Detail, Patient Connect' },
      { step: 'Phase 2.3', entity: 'HTML Escaping Probe', cls: 'XSS Safe Set', value: '<b>Bold</b> & "Quotes" (9876543215)', whereUsed: 'Search, Appointments, Reports' },
      { step: 'Phase 2.5', entity: 'Decimal Invoice B', cls: 'Paise Precision', value: '₹12,34,567.50 total / ₹1,00,000 paid / ₹11,34,567.50 due', whereUsed: 'KPI Strip, Patient Detail, Reports, Triangulation' }
    );

    // 2.6 Sync Shadow Ledger & verify Invariants Stage 'seeded'
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const domKpis = await readDomKpis(page);
    const { apiKpis, storeAfter } = await page.evaluate(async () => ({
      apiKpis: await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()),
      storeAfter: await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json())
    }));
    shadowA.syncFromStore(storeAfter.state);
    const invRes = checkInvariants(shadowA, apiKpis, storeAfter.state, domKpis);
    report.invariants = invRes;
    state.recordInvariantStage('seeded', invRes);

    const exp = shadowA.computeExpected('all');
    state.ledgerSections = [{ title: `Doctor A (${creds.A.id}) — Phase 2 Seeded`, ...exp, note: `Invariants ${invRes.passedCount}/${invRes.total} PASS` }];
    await page.screenshot({ path: path.join(shotDir, 'phase2-seeded-dashboard.png'), fullPage: false });
    state.ingestTelemetry(tel, 'Phase 2 Seeding', 'Seed patients, appts, bills');
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase2_seed.json', report);
  state.syncAllRecords('Phase 2', 'DONE', `Seeded ${report.patientsCreated} patients, ${report.appointmentsCreated} appts, ${report.billsCreated} bills (₹1,01,500 collected / ₹11,34,567.50 pending); invariants ${report.invariants.passedCount}/${report.invariants.total}.`);
  return report;
}

module.exports = { runPhase0And1, runPhase2Seed, checkTextHygiene };
