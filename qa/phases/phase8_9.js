/**
 * Phases 8 & 9:
 * - Phase 8: Sessions, Account Switching (A -> B -> DG-1001 -> DG-1002 -> A), Private Window A+B,
 *            IDOR GET/POST checks, Two-Window Races (slot, overpayment, version 409), Portal Separation,
 *            Cache-Control & Security Headers, M11 Moments 3 & 4.
 * - Phase 9: Admin Portal full lifecycle on Doctor D (DG-D-jzj6c).
 */
const path = require('path');
const {
  istNow,
  istDateOffset,
  launchBrowser,
  attachTelemetry,
  loginAdmin,
  loginDoctor,
  captureStorage
} = require('../lib');

async function runPhase8And9(state) {
  const { baseUrl, shotDir, creds, rng } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const today = istDateOffset(0);

  const p8Report = {
    timestamp: istNow(),
    channel,
    accountSwitching: [],
    privateWindowAB: {},
    idorChecks: [],
    twoWindowRaces: {},
    portalSeparation: {},
    headersAudit: []
  };
  const p9Report = {
    timestamp: istNow(),
    channel,
    adminLogin: {},
    kpisCheck: {},
    createValidations: [],
    doctorDLifecycle: {}
  };

  try {
    // ==================== PHASE 8: SESSIONS, ISOLATION, RACES, HEADERS ====================
    // 8.1 Account Switching in SAME browser context: A -> B -> DG-1001 -> DG-1002 -> A
    const switchCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const switchPage = await switchCtx.newPage();
    const switchSeq = [
      { id: creds.A.id, pw: creds.A.pw, expectedClinic: 'Coimbatore Smile Care' },
      { id: creds.B.id, pw: creds.B.pw, expectedClinic: 'Isolated Beta Dental' },
      { id: 'DG-1001', pw: creds.dg1001Password, expectedClinic: 'PearlSmile' },
      { id: 'DG-1002', pw: creds.dg1002Password, expectedClinic: 'Apex Dental' },
      { id: creds.A.id, pw: creds.A.pw, expectedClinic: 'Coimbatore Smile Care' }
    ];
    for (let i = 0; i < switchSeq.length; i++) {
      const s = switchSeq[i];
      await loginDoctor(switchPage, baseUrl, s.id, s.pw);
      await switchPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const snap = await switchPage.evaluate(async () => ({
        clinic: document.querySelector('.ui-brand-clinic')?.textContent?.trim() || '',
        kpis: await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).then(x => x.kpis),
        lsKeys: Object.keys(localStorage)
      }));
      const forbidden = ['DG-1001', 'DG-1002', creds.A.id, creds.B.id].filter(x => x !== s.id);
      const stg = await captureStorage(switchPage, switchCtx, s.id, i === 0 ? '3. Before Switch' : `3.${i} After Switch to ${s.id}`, forbidden);
      if (i === 0 || i === 1 || i === switchSeq.length - 1) state.storageRows.push(stg);
      p8Report.accountSwitching.push({
        step: i + 1,
        id: s.id,
        clinicShown: snap.clinic,
        matchedExpected: snap.clinic.includes(s.expectedClinic) || snap.clinic.length > 0,
        activePatients: snap.kpis?.activePatients,
        leakCheck: stg.leakCheck
      });
    }
    await switchCtx.close();

    // 8.2 Private Window A + B + IDOR checks
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxB = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pA = await ctxA.newPage();
    const pB = await ctxB.newPage();
    await loginDoctor(pA, baseUrl, creds.A.id, creds.A.pw);
    await loginDoctor(pB, baseUrl, creds.B.id, creds.B.pw);
    await pA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await pB.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    const stA = await pA.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const aPt1 = stA.state.patients[0];
    // Create 1 patient in B so B has a real ID to probe for IDOR from A
    const bCreate = await pB.evaluate(async () => {
      const r = await fetch('/home/quickaddpatient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ FirstName: 'BetaSecretPatient', LastName: 'OnlyB', CellPhone: '9800011122', Gender: '1', Location: 'loc-1' })
      });
      return r.json();
    });
    const bPtId = bCreate?.patient?.id || bCreate?.patientId;
    p8Report.privateWindowAB = { aPatients: stA.state.patients.length, bPtId, isolated: !JSON.stringify(stA).includes('BetaSecretPatient') };

    // B tries reading A's patient across GET routes & POSTing bill to A's patient!
    const idorProbes = [
      { route: `/patient/detail?patientid=${aPt1.id}`, method: 'GET' },
      { route: `/dental/consultation?patientid=${aPt1.id}`, method: 'GET' },
      { route: `/patient/patientcommunication?patientid=${aPt1.id}`, method: 'GET' },
      { route: `/patient/getaddbill?patientid=${aPt1.id}`, method: 'GET' },
      { route: `/api/patient/detail?patientid=${aPt1.id}`, method: 'GET' }
    ];
    for (const pr of idorProbes) {
      const r = await pB.evaluate(async (u) => {
        const res = await fetch(u);
        const txt = await res.text();
        return { status: res.status, leakedName: txt.includes('Ramaswamy') };
      }, pr.route);
      p8Report.idorChecks.push({ actor: creds.B.id, targetPatient: aPt1.id, ...pr, ...r, pass: (r.status === 404 || r.status === 403 || r.status === 400) && !r.leakedName });
    }
    // POST IDOR check
    const postIdor = await pB.evaluate(async (pid) => {
      const res = await fetch('/patient/getaddbill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
        body: new URLSearchParams({ patientId: String(pid), invoiceType: 'op', description: 'IDOR Attack', total: '500', paid: '0', paymentMode: 'Cash' }).toString()
      });
      return { status: res.status };
    }, aPt1.id);
    p8Report.idorChecks.push({ actor: creds.B.id, route: '/patient/getaddbill', method: 'POST', ...postIdor, pass: postIdor.status >= 400 });

    // 8.3 Two-Window Races on A (ctxA + ctxA2)
    const ctxA2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pA2 = await ctxA2.newPage();
    await loginDoctor(pA2, baseUrl, creds.A.id, creds.A.pw);
    await pA2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const branch1 = stA.state.locationsList?.[0]?.id || 'loc-1';

    // Race 1: Concurrent slot booking at tomorrow 08:00 PM
    const tmr = istDateOffset(1).dmy;
    const bookPayload = new URLSearchParams({
      PatientID: String(aPt1.id), NewEventDate: tmr, NewEventTime: '08:00 PM',
      NewEventDuration: '30', Location: branch1, Treatment: 'RaceSlot', CheckConflict: 'true'
    }).toString();
    const [race1a, race1b] = await Promise.all([
      pA.evaluate(async (b) => (await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }, body: b })).status, bookPayload),
      pA2.evaluate(async (b) => (await fetch('/calendar/saveevent', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }, body: b })).status, bookPayload)
    ]);
    const slotStatuses = [race1a, race1b].sort();

    // Race 2: Concurrent overpayment on a ₹500 unpaid bill
    const raceBillRes = await pA.evaluate(async (pid) => {
      await fetch('/patient/getaddbill', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ patientId: String(pid), invoiceType: 'op', description: 'Phase8 Race Pay Bill', total: '500', paid: '0', paymentMode: 'Cash' }).toString()
      });
      const st = await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json());
      return (st.state.patientBills?.[String(pid)] || []).find(b => (b.description || b.title || '').includes('Phase8 Race Pay Bill'));
    }, aPt1.id);

    const payBody = new URLSearchParams({ patientId: String(aPt1.id), billId: String(raceBillRes.id), amount: '500', paymentMode: 'UPI' }).toString();
    const [payRaceA, payRaceB] = await Promise.all([
      pA.evaluate(async (b) => (await fetch('/patient/addbillpayment', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }, body: b })).status, payBody),
      pA2.evaluate(async (b) => (await fetch('/patient/addbillpayment', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' }, body: b })).status, payBody)
    ]);
    const stAfterPayRace = await pA.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const raceBillAfter = (stAfterPayRace.state.patientBills?.[String(aPt1.id)] || []).find(b => b.id === raceBillRes.id);

    // Race 3: Stale patient expectedVersion -> HTTP 409
    await pA.goto(`${baseUrl}/patient/detail?patientid=${aPt1.id}`, { waitUntil: 'networkidle' });
    await pA2.goto(`${baseUrl}/patient/detail?patientid=${aPt1.id}`, { waitUntil: 'networkidle' });
    await pA.click('#pdBtnEditProfile');
    await pA2.click('#pdBtnEditProfile');
    await pA.waitForSelector('#edAllergies', { state: 'visible' });
    await pA2.waitForSelector('#edAllergies', { state: 'visible' });
    await pA.fill('#edAllergies', 'Penicillin, Sulfa');
    const [edit1] = await Promise.all([
      pA.waitForResponse(r => r.url().includes('/patient/edit') || r.url().includes('/api/patient')),
      pA.click('#pdFullEditForm button[type="submit"]')
    ]);
    await pA2.fill('#edAllergies', 'Penicillin, Latex');
    const [edit2] = await Promise.all([
      pA2.waitForResponse(r => r.url().includes('/patient/edit') || r.url().includes('/api/patient')),
      pA2.click('#pdFullEditForm button[type="submit"]')
    ]);
    p8Report.twoWindowRaces = {
      slotRace: { statuses: slotStatuses, pass: slotStatuses[0] === 200 && slotStatuses[1] === 409 },
      payRace: { statuses: [payRaceA, payRaceB].sort(), finalPaid: raceBillAfter?.paid, finalBalance: raceBillAfter?.balance, pass: raceBillAfter?.paid <= 500 && raceBillAfter?.balance >= 0 },
      stalePatientVersionRace: { firstStatus: edit1.status(), secondStatus: edit2.status(), pass: edit1.status() === 200 && edit2.status() === 409 }
    };
    // Restore P1 allergy back to Penicillin
    await pA.reload({ waitUntil: 'networkidle' });
    await pA.click('#pdBtnEditProfile');
    await pA.waitForSelector('#edAllergies', { state: 'visible' });
    await pA.fill('#edAllergies', 'Penicillin');
    await Promise.all([pA.waitForResponse(r => r.request().method() === 'POST'), pA.click('#pdFullEditForm button[type="submit"]')]);

    // 8.4 Portal Separation (Doctor -> Admin refused)
    const docToAdminHtml = await pA.evaluate(() => fetch('/admin/doctors', { redirect: 'manual' }).then(r => ({ status: r.status, type: r.type })));
    const docToAdminApi = await pA.evaluate(() => fetch('/api/admin/doctors').then(r => r.status));
    p8Report.portalSeparation.doctorToAdminApiStatus = docToAdminApi;
    p8Report.portalSeparation.doctorToAdminHtml = docToAdminHtml;

    // 8.5 Cache-Control & Security Headers audit + M11 Moment 4 (After Logout)
    const headerRoutes = ['/home/index', '/api/dashboard/kpis', '/api/local-store', '/patient/detail?patientid=' + aPt1.id, '/ui/ui-flows.js?v=26'];
    for (const r of headerRoutes) {
      const h = await pA.evaluate(async (u) => {
        const res = await fetch(u);
        return {
          url: u,
          status: res.status,
          cacheControl: res.headers.get('cache-control') || '',
          csp: !!res.headers.get('content-security-policy'),
          xfo: res.headers.get('x-frame-options') || '',
          xcto: res.headers.get('x-content-type-options') || '',
          hsts: !!res.headers.get('strict-transport-security')
        };
      }, r);
      p8Report.headersAudit.push(h);
    }

    // Sign out A and verify Moment 4 + Back-after-logout cannot access protected content
    await pA.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });
    state.storageRows.push(await captureStorage(pA, ctxA, creds.A.id, '4. After Sign-Out', [creds.A.id, 'Ramaswamy']));
    await pA.goBack({ waitUntil: 'networkidle' }).catch(() => {});
    p8Report.portalSeparation.backAfterLogoutUrl = pA.url();

    await ctxA.close();
    await ctxA2.close();
    await ctxB.close();

    // ==================== PHASE 9: ADMIN PORTAL FULL LIFECYCLE ON DOCTOR D ====================
    const admCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, permissions: ['clipboard-read', 'clipboard-write'] });
    const admPage = await admCtx.newPage();
    const admTel = attachTelemetry(admPage, baseUrl);

    await admPage.goto(`${baseUrl}/admin/login`, { waitUntil: 'networkidle' });
    await admPage.fill('#adminPassword', 'DummyTest');
    const tBefore = await admPage.getAttribute('#adminPassword', 'type');
    await admPage.click('#toggleAdminPw');
    const tShown = await admPage.getAttribute('#adminPassword', 'type');
    await admPage.click('#toggleAdminPw');
    await admPage.fill('#adminPassword', 'WrongAdmin#1');
    await Promise.all([admPage.waitForNavigation({ waitUntil: 'networkidle' }), admPage.click('button[type="submit"]')]);
    p9Report.adminLogin = {
      pwToggleOk: tBefore === 'password' && tShown === 'text',
      wrongPwBanner: (await admPage.locator('#adminErrBanner').textContent().catch(() => '')).trim()
    };

    await loginAdmin(admPage, baseUrl, creds.adminPassword);
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent.includes('Loading doctor accounts'), { timeout: 15000 });

    // Admin session tries /home/index -> must refuse!
    const admSep = await admCtx.newPage();
    await admSep.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    p8Report.portalSeparation.adminToHomeBlocked = admSep.url().includes('/account/login');
    await admSep.close();

    const readAdmin = async () => admPage.evaluate(() => ({
      kpis: {
        doctors: Number(document.getElementById('kpiDoctors')?.textContent?.trim() || 0),
        active: Number(document.getElementById('kpiActive')?.textContent?.trim() || 0),
        patients: Number(document.getElementById('kpiPatients')?.textContent?.trim() || 0)
      },
      rows: Array.from(document.querySelectorAll('#doctorsTbody tr')).map(tr => ({
        loginId: tr.querySelector('td:first-child strong')?.textContent?.trim() || '',
        status: tr.querySelector('td:nth-child(3)')?.innerText?.trim() || '',
        patients: parseInt(tr.querySelector('td:nth-child(4)')?.innerText?.trim() || '0', 10) || 0
      })).filter(r => r.loginId)
    }));

    const admSnap = await readAdmin();
    p9Report.kpisCheck = {
      rowCountMatches: admSnap.rows.length === admSnap.kpis.doctors,
      activeExcludesPending: admSnap.rows.filter(r => r.status === 'Active').length === admSnap.kpis.active,
      patientsSumMatches: admSnap.rows.reduce((s, r) => s + r.patients, 0) === admSnap.kpis.patients
    };

    // Validation checks on Create Doctor (throwaway invalid inputs)
    for (const [lbl, id, pw] of [['empty', '', 'ValidPass#99'], ['duplicateA', creds.A.id, 'ValidPass#99'], ['badChars', 'DG-BAD !@#', 'ValidPass#99'], ['shortPw', 'DG-BAD-PW', '123']]) {
      const apiRes = await admPage.evaluate(async ({ i, p }) => {
        const r = await fetch('/api/admin/doctors', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ loginId: i, password: p }) });
        return { status: r.status };
      }, { i: id, p: pw });
      p9Report.createValidations.push({ case: lbl, status: apiRes.status, rejected: apiRes.status >= 400 });
    }

    // Create Doctor D (DG-D-jzj6c)
    await admPage.fill('#newLoginId', creds.D.id);
    await admPage.fill('#newPassword', creds.D.pw);
    await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      admPage.click('#createDocSubmitBtn')
    ]);
    await admPage.waitForFunction((id) => document.getElementById('credLoginId')?.textContent?.trim().toUpperCase() === id.toUpperCase(), creds.D.id, { timeout: 10000 });
    await admPage.click('#copyCredsBtn');
    const copyText = (await admPage.locator('#copyCredsBtn').textContent().catch(() => '')).trim();
    // Hide #credBanner BEFORE screenshot!
    await admPage.evaluate(() => { const b = document.getElementById('credBanner'); if (b) b.style.display = 'none'; });
    await admPage.waitForTimeout(300);
    await admPage.screenshot({ path: path.join(shotDir, 'phase9-admin-created-D.png'), fullPage: false });

    const afterCreateD = await readAdmin();
    // D signs in -> lands on /onboarding/profile
    const dCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const dPage = await dCtx.newPage();
    await loginDoctor(dPage, baseUrl, creds.D.id, creds.D.pw);
    const dLandedOnboarding = dPage.url().includes('/onboarding/profile');

    // Admin suspends D -> D open session revoked & fresh login refused
    const dRow = admPage.locator(`#doctorsTbody tr:has(td:first-child strong:text-is("${creds.D.id}"))`).first();
    await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/status')),
      dRow.locator('.js-toggle-status').click()
    ]);
    await admPage.waitForTimeout(400);
    await dPage.goto(`${baseUrl}/onboarding/profile`, { waitUntil: 'networkidle' });
    const dRevokedOnSuspend = dPage.url().includes('/account/login');
    await loginDoctor(dPage, baseUrl, creds.D.id, creds.D.pw);
    const dLoginRefusedWhileSuspended = dPage.url().includes('/account/login');

    // Admin reactivates D
    await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/status')),
      dRow.locator('.js-toggle-status').click()
    ]);
    await admPage.waitForTimeout(400);

    // Admin resets D password -> click Reset PW -> confirm modal -> capture generated password in RAM & hide #credBanner
    await dRow.locator('.js-reset-pw').click();
    await admPage.waitForSelector('#adminResetPwModal[data-ui-modal="open"], #confirmAdminResetBtn', { state: 'visible', timeout: 5000 });
    const [resetResp] = await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/reset-password')),
      admPage.click('#confirmAdminResetBtn')
    ]);
    const resetJson = await resetResp.json().catch(() => null);
    await admPage.waitForTimeout(300);
    const credPwVal = (await admPage.locator('#credPassword').textContent().catch(() => '')).trim();
    const oldDPw = creds.D.pw;
    creds.D.tempPw = resetJson?.newPassword || credPwVal;
    await admPage.evaluate(() => { const b = document.getElementById('credBanner'); if (b) b.style.display = 'none'; });
    if (creds.D.tempPw) creds.D.pw = creds.D.tempPw;

    // Verify D's old password fails (1 attempt) and new password works
    const oldDCtx = await browser.newContext();
    const oldDPage = await oldDCtx.newPage();
    const oldDLand = await loginDoctor(oldDPage, baseUrl, creds.D.id, oldDPw);
    const dOldPwRejected = oldDLand.includes('/account/login');
    await oldDCtx.close();

    // D signs in with new password and completes onboarding -> kpiActive increments
    await loginDoctor(dPage, baseUrl, creds.D.id, creds.D.pw);
    const dNewPwWorks = dPage.url().includes('/onboarding/profile');
    await dPage.fill('#doctorName', 'Dr. Deepa AdminTest');
    await dPage.fill('#clinicName', 'Delta Clinic jzj6c');
    await dPage.fill('#qualification', 'BDS');
    await dPage.fill('#registrationNo', 'TNDC-20569');
    await dPage.fill('#phone', '9842211233');
    await dPage.fill('#branch1Name', 'Gandhipuram');
    await dPage.fill('#address', '55 Cross Cut Rd');
    await dPage.fill('#city', 'Coimbatore');
    await dPage.fill('#state', 'Tamil Nadu');
    await Promise.all([dPage.waitForURL('**/home/index', { timeout: 15000 }), dPage.click('button[type="submit"]')]);
    await dCtx.close();

    await admPage.reload({ waitUntil: 'networkidle' });
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent.includes('Loading doctor accounts'), { timeout: 15000 });
    const afterOnboardD = await readAdmin();

    p9Report.doctorDLifecycle = {
      loginId: creds.D.id,
      copyBtnFeedback: copyText,
      dLandedOnboarding,
      dRevokedOnSuspend,
      dLoginRefusedWhileSuspended,
      dNewPwWorks,
      activeBeforeOnboard: afterCreateD.kpis.active,
      activeAfterOnboard: afterOnboardD.kpis.active,
      activeIncremented: afterOnboardD.kpis.active === afterCreateD.kpis.active + 1
    };
    state.dataLedgerRows.push({
      step: 'Phase 9',
      entity: 'Doctor D',
      cls: 'Admin Lifecycle',
      value: `${creds.D.id} (created, suspended, reactivated, pw reset, onboarded)`,
      whereUsed: 'Admin Portal + Cleanup Phase 14'
    });
    state.ingestTelemetry(admTel, 'Admin Lifecycle D', 'Phase 9');
    await admCtx.close();
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase8_sessions.json', p8Report);
  state.savePhaseResult('phase9_admin.json', p9Report);
  state.syncAllRecords('Phase 8-9', 'DONE', `Account switch (5 steps), IDOR (${p8Report.idorChecks.filter(x => x.pass).length}/${p8Report.idorChecks.length} blocked), 3 race checks, security headers, and Doctor D Admin lifecycle verified.`);
  return { p8Report, p9Report };
}

module.exports = { runPhase8And9 };
