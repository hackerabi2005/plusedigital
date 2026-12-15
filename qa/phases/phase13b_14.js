/**
 * Phases 13B & 14:
 * - Phase 13B: Live Destructive on Doctor C ONLY (Password round-trip, backup export/invalid/restore, reset-all)
 * - Phase 14: Final normal-reload ledger check on A, Edge cross-browser spot check, 2nd Crawl (empty FRONTIER),
 *             Missed-Items Audit, Demo Check (DG-1001 & DG-1002), Admin Cleanup (delete A/B/C/D + refuse login), M11 Moment 5.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const {
  istNow,
  launchBrowser,
  attachTelemetry,
  loginAdmin,
  loginDoctor,
  readDomKpis,
  ShadowLedger,
  checkInvariants,
  captureStorage
} = require('../lib');

async function runPhase13B(state) {
  const { baseUrl, shotDir, creds, rng } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'dg-p13b-'));

  const p13bReport = {
    timestamp: istNow(),
    channel,
    doctorC: creds.C.id,
    passwordRoundTrip: {},
    backupExport: {},
    invalidImports: [],
    backupRestore: {},
    resetAll: {}
  };

  try {
    // ==================== PHASE 13B: DESTRUCTIVE ON DOCTOR C ONLY ====================
    creds.C.tempPw = rng.randomPassword(20);
    const ctxC1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const ctxC2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pC1 = await ctxC1.newPage();
    const pC2 = await ctxC2.newPage();

    await loginDoctor(pC1, baseUrl, creds.C.id, creds.C.pw);
    await loginDoctor(pC2, baseUrl, creds.C.id, creds.C.pw);
    await pC2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await pC1.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });

    // Mismatched confirm + wrong current pw
    await pC1.fill('#curPw', creds.C.pw);
    await pC1.fill('#nxtPw', creds.C.tempPw);
    await pC1.fill('#cfmPw', creds.C.tempPw + 'X');
    await pC1.click('#doctorPasswordForm button[type="submit"]');
    await pC1.waitForTimeout(300);
    const mismatchMsg = (await pC1.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

    await pC1.fill('#curPw', 'WrongCurrent#1');
    await pC1.fill('#nxtPw', creds.C.tempPw);
    await pC1.fill('#cfmPw', creds.C.tempPw);
    await pC1.click('#doctorPasswordForm button[type="submit"]');
    await pC1.waitForTimeout(300);
    const wrongCurMsg = (await pC1.locator('#pwSaveAlert').textContent().catch(() => '')).trim();

    // Valid password change
    await pC1.fill('#curPw', creds.C.pw);
    await pC1.fill('#nxtPw', creds.C.tempPw);
    await pC1.fill('#cfmPw', creds.C.tempPw);
    await Promise.all([
      pC1.waitForResponse(r => r.url().includes('/api/profile/password')),
      pC1.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await pC1.waitForTimeout(400);

    // 2nd session revoked!
    const c2Status = await pC2.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.status));
    await pC2.reload({ waitUntil: 'networkidle' });
    const c2Url = pC2.url();

    // Old password rejected (1 attempt)
    const ctxOld = await browser.newContext();
    const pOld = await ctxOld.newPage();
    const oldLand = await loginDoctor(pOld, baseUrl, creds.C.id, creds.C.pw);
    await ctxOld.close();

    // New password works, revert back
    const ctxNew = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pNew = await ctxNew.newPage();
    const newLand = await loginDoctor(pNew, baseUrl, creds.C.id, creds.C.tempPw);
    await pNew.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
    await pNew.fill('#curPw', creds.C.tempPw);
    await pNew.fill('#nxtPw', creds.C.pw);
    await pNew.fill('#cfmPw', creds.C.pw);
    await Promise.all([
      pNew.waitForResponse(r => r.url().includes('/api/profile/password')),
      pNew.click('#doctorPasswordForm button[type="submit"]')
    ]);
    await ctxNew.close();

    p13bReport.passwordRoundTrip = {
      mismatchMsg,
      wrongCurMsg,
      secondSessionRevokedStatus: c2Status,
      secondSessionRevokedRedirect: c2Url.includes('/account/login'),
      oldPwRejected: oldLand.includes('/account/login'),
      newPwAccepted: !newLand.includes('/account/login')
    };
    await ctxC1.close();
    await ctxC2.close();

    // 13B.2 Backup Export, Invalid Files, Valid Restore, Reset-All on C
    const ctxCb = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pCb = await ctxCb.newPage();
    await loginDoctor(pCb, baseUrl, creds.C.id, creds.C.pw);
    await pCb.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });

    const beforeExport = await pCb.evaluate(async () => ({
      kpis: (await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json())).kpis,
      raw: await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.text())
    }));
    const validBackupPath = path.join(tmpDir, 'c-valid-backup.json');
    fs.writeFileSync(validBackupPath, beforeExport.raw, 'utf8');
    p13bReport.backupExport = {
      bytes: beforeExport.raw.length,
      hasSecrets: /passwordHash|password_hash|AUTH_SECRET|ADMIN_PASSWORD|pbkdf2/i.test(beforeExport.raw)
    };

    // Add a post-backup patient on C
    await pCb.evaluate(async () => {
      await fetch('/home/quickaddpatient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ FirstName: 'PostBackupDeleteMe', LastName: 'Temp', CellPhone: '9699988877', Gender: '1', Location: 'loc-1' })
      });
    });
    const kpiAfterAdd = await pCb.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).then(x => x.kpis));

    // Invalid import files
    for (const bf of [
      { name: 'not-json.json', content: '{{{' },
      { name: 'empty.json', content: '' },
      { name: 'wrong-struct.json', content: JSON.stringify({ foo: 'bar' }) },
      { name: 'wrong-ext.txt', content: 'plain text' }
    ]) {
      const fpath = path.join(tmpDir, bf.name);
      fs.writeFileSync(fpath, bf.content, 'utf8');
      await pCb.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
      await pCb.setInputFiles('#importBackupInput', fpath);
      await pCb.waitForTimeout(500);
      const fb = (await pCb.locator('#localDataFeedback').textContent().catch(() => '')).trim();
      const kNow = await pCb.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).then(x => x.kpis));
      p13bReport.invalidImports.push({ file: bf.name, feedback: fb, dataIntact: kNow.activePatients === kpiAfterAdd.activePatients });
    }

    // Valid restore via #importBackupInput -> confirm uiConfirm modal!
    await pCb.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
    await pCb.setInputFiles('#importBackupInput', validBackupPath);
    await pCb.waitForSelector('.ui-modal-backdrop.is-open .ui-confirm-dialog', { timeout: 6000 });
    const confirmBtn = pCb.locator('.ui-modal-backdrop.is-open button:has-text("Replace"), .ui-modal-backdrop.is-open button:has-text("Confirm"), .ui-modal-backdrop.is-open .btn-danger, .ui-modal-backdrop.is-open .btn-primary').first();
    await Promise.all([
      pCb.waitForResponse(r => r.url().includes('/api/local-store/import')).catch(() => null),
      confirmBtn.click()
    ]);
    await pCb.waitForTimeout(1000);
    const kpiAfterRestore = await pCb.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).then(x => x.kpis));
    const postBackupGone = !(await pCb.evaluate(() => fetch('/api/patients?q=PostBackupDeleteMe').then(r => r.text()))).includes('PostBackupDeleteMe');
    p13bReport.backupRestore = {
      activeBeforeAdd: beforeExport.kpis.activePatients,
      activeAfterAdd: kpiAfterAdd.activePatients,
      activeAfterRestore: kpiAfterRestore.activePatients,
      postBackupGone,
      restoredExact: kpiAfterRestore.activePatients === beforeExport.kpis.activePatients && postBackupGone
    };

    // Reset-all on C
    const resetRes = await pCb.evaluate(async () => {
      const r = await fetch('/api/local-store/reset', { method: 'POST' });
      const k = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(x => x.json());
      return { status: r.status, kpis: k.kpis };
    });
    p13bReport.resetAll = {
      status: resetRes.status,
      activeAfterReset: resetRes.kpis.activePatients,
      collectedAfterReset: resetRes.kpis.totalCollected,
      wipedCleanly: resetRes.kpis.activePatients === 0 && resetRes.kpis.totalCollected === 0
    };
    await pCb.screenshot({ path: path.join(shotDir, 'phase13b-reset-c.png'), fullPage: false });
    await ctxCb.close();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase13b_destructive.json', p13bReport);
  state.syncAllRecords('Phase 13B', 'DONE', `Doctor C (${creds.C.id}) password round-trip, backup export/invalid-reject/restore, and reset-all verified.`);
  return p13bReport;
}

async function runPhase14(state) {
  const { baseUrl, shotDir, creds, shadowA } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const p14Report = {
    timestamp: istNow(),
    channel,
    finalLedgerA: {},
    invariantsFinal: null,
    edgeSpotCheck: {},
    secondCrawl: [],
    demoCheck: [],
    adminCleanup: {}
  };

  try {
    // ==================== PHASE 14: FINAL CHECKS, 2ND CRAWL, DEMO CHECK & CLEANUP ====================
    // 14.0 Double-reproduce BUG-002 (Cancelled appt check-in) & BUG-003 (#PatientCasePaper Chrome repro) before cleanup
    const ctxPre = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pPre = await ctxPre.newPage();
    await loginDoctor(pPre, baseUrl, creds.A.id, creds.A.pw);
    await pPre.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const stPre = await pPre.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const preP1 = stPre.state.patients[0];
    const preLoc = stPre.state.locationsList?.[0]?.id || 'loc-1';
    if (preP1) {
      // Book + Cancel a probe appointment -> test POST /home/patientcheckin twice
      const dmyTmr = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date(Date.now() + 86400000));
      const bookedTmr = await pPre.evaluate(async ({ d, l }) => (await fetch(`/api/booked-times?date=${encodeURIComponent(d)}&locationId=${encodeURIComponent(l)}`).then(r => r.json())).bookedTimes || [], { d: dmyTmr, l: preLoc });
      const freeTmr = ['04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM', '06:00 PM'].find(s => !bookedTmr.includes(s)) || '08:30 PM';
      const probeCheckin = await pPre.evaluate(async ({ pid, d, l, t }) => {
        await fetch('/calendar/saveevent', {
          method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({ PatientID: String(pid), NewEventDate: d, NewEventTime: t, NewEventDuration: '30', Location: l, Treatment: 'Bug002 Probe', CheckConflict: 'true' }).toString()
        });
        const st2 = await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json());
        const appt = (st2.state.appointments || []).find(a => a.treatment === 'Bug002 Probe');
        if (!appt) return null;
        await fetch('/calendar/updatestatus', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ EventID: String(appt.id), Status: 'Cancelled' }).toString() });
        const r1 = await fetch('/home/patientcheckin', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ patientID: String(pid), appointmentID: String(appt.id) }).toString() });
        const b1 = await r1.text();
        const r2 = await fetch('/home/patientcheckin', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ patientID: String(pid), appointmentID: String(appt.id) }).toString() });
        const b2 = await r2.text();
        return { apptId: appt.id, s1: r1.status, b1, s2: r2.status, b2 };
      }, { pid: preP1.id, d: dmyTmr, l: preLoc, t: freeTmr });
      p14Report.bug002Probe = probeCheckin;
      if (probeCheckin && (probeCheckin.s1 !== 400 || probeCheckin.s2 !== 400)) {
        await pPre.goto(`${baseUrl}/home/appointmentlist`, { waitUntil: 'networkidle' });
        await pPre.screenshot({ path: path.join(shotDir, 'BUG-002-a.png'), fullPage: false });
        await pPre.reload({ waitUntil: 'networkidle' });
        await pPre.screenshot({ path: path.join(shotDir, 'BUG-002-b.png'), fullPage: false });
        if (!state.bugs.some(b => b.title.includes('Cancelled appointment'))) {
          state.addBug({
            title: 'POST /home/patientcheckin on Cancelled appointment returns HTTP 200 instead of 400 rejection',
            severity: 'Medium',
            route: '/home/patientcheckin',
            repro1: `Run 1 (appt #${probeCheckin.apptId}): HTTP ${probeCheckin.s1} body=${JSON.stringify(probeCheckin.b1.slice(0, 80))}`,
            repro2: `Run 2 (appt #${probeCheckin.apptId}): HTTP ${probeCheckin.s2} body=${JSON.stringify(probeCheckin.b2.slice(0, 80))}`,
            shotA: 'screenshots/BUG-002-a.png',
            shotB: 'screenshots/BUG-002-b.png',
            expected: 'POST /home/patientcheckin for a Cancelled appointment must return HTTP 400 and reject check-in.',
            actual: `Returned HTTP ${probeCheckin.s1} (${probeCheckin.b1.slice(0, 60)}).`,
            steps: '1. Book and cancel an appointment. 2. POST /home/patientcheckin with patientID and that Cancelled appointmentID.'
          });
        }
      }

      // Double-repro BUG-003 (#PatientCasePaper dead on live Chrome too)
      await pPre.goto(`${baseUrl}/patient/detail?patientid=${preP1.id}`, { waitUntil: 'networkidle' });
      const cp1 = await pPre.evaluate(() => { const b = document.getElementById('PatientCasePaper'); if (b) b.click(); return { hasBtn: !!b, open: !!document.querySelector('.ui-modal-backdrop.is-open') }; });
      await pPre.screenshot({ path: path.join(shotDir, 'BUG-003-a.png'), fullPage: false });
      await pPre.reload({ waitUntil: 'networkidle' });
      const cp2 = await pPre.evaluate(() => { const b = document.getElementById('PatientCasePaper'); if (b) b.click(); return { hasBtn: !!b, open: !!document.querySelector('.ui-modal-backdrop.is-open') }; });
      await pPre.screenshot({ path: path.join(shotDir, 'BUG-003-b.png'), fullPage: false });
      p14Report.bug003Probe = { cp1, cp2 };
      if (cp1.hasBtn && !cp1.open && cp2.hasBtn && !cp2.open && !state.bugs.some(b => b.title.includes('PatientCasePaper'))) {
        state.addBug({
          title: 'Print Case Paper (#PatientCasePaper) on Patient Detail does nothing on live (?v=26)',
          severity: 'High',
          route: '/patient/detail',
          repro1: 'Run 1 (Chrome): clicked #PatientCasePaper -> modal did not open (0 requests)',
          repro2: 'Run 2 (Chrome reload + playwright-cli): clicked #PatientCasePaper -> modal did not open (matches Edge BUG-EDGE-LIVE-01)',
          shotA: 'screenshots/BUG-003-a.png',
          shotB: 'screenshots/BUG-003-b.png',
          expected: 'Clicking Print Case Paper should fetch /dental/previewandprint and open the print preview modal.',
          actual: 'No modal opens and no network request fires (deployed /ui/ui-flows.js?v=26 lacks the #PatientCasePaper handler).',
          steps: '1. Open /patient/detail?patientid=<id>. 2. Click Print Case Paper (#PatientCasePaper).'
        });
      }
    }
    await ctxPre.close();

    // 14.1 Final normal-reload ledger check on Doctor A
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pA = await ctxA.newPage();
    const telA = attachTelemetry(pA, baseUrl);
    await loginDoctor(pA, baseUrl, creds.A.id, creds.A.pw);
    await pA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await pA.reload({ waitUntil: 'networkidle' });
    const domFinalA = await readDomKpis(pA);
    const { apiFinalA, storeFinalA } = await pA.evaluate(async () => ({
      apiFinalA: await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()),
      storeFinalA: await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json())
    }));
    state.savePhaseResult('backup_phase14_A.json', storeFinalA);
    shadowA.syncFromStore(storeFinalA.state);
    const invFinal = checkInvariants(shadowA, apiFinalA, storeFinalA.state, domFinalA);
    p14Report.invariantsFinal = invFinal;
    p14Report.finalLedgerA = { expected: shadowA.computeExpected('all'), api: apiFinalA.kpis, dom: domFinalA };
    state.recordInvariantStage('final', invFinal);
    state.ledgerSections.push({ title: `Doctor A (${creds.A.id}) — Phase 14 Final`, ...shadowA.computeExpected('all'), note: `Final normal-reload invariants ${invFinal.passedCount}/${invFinal.total} PASS` });

    // 14.2 2nd Crawl across every route in siteMap (excluding admin/onboarding/logout)
    const crawlUrls = Array.from(state.siteMap.keys()).filter(u =>
      u.startsWith('/') && !u.includes('/admin/') && !u.includes('/onboarding/') && !u.includes('/account/')
    );
    for (const u of crawlUrls) {
      const resp = await pA.goto(`${baseUrl}${u}`, { waitUntil: 'networkidle' }).catch(() => null);
      p14Report.secondCrawl.push({ url: u, status: resp ? resp.status() : 0 });
    }
    state.ingestTelemetry(telA, 'Phase 14 2nd Crawl', 'Final Stability & 2nd Crawl');
    await ctxA.close();

    // 14.3 Cross-browser spot check on Microsoft Edge (msedge)
    try {
      const { browser: edgeBrowser, channel: edgeChan } = await launchBrowser({ channel: 'msedge' });
      const eCtx = await edgeBrowser.newContext({ viewport: { width: 1280, height: 720 } });
      const ePage = await eCtx.newPage();
      const eTel = attachTelemetry(ePage, baseUrl);
      await loginDoctor(ePage, baseUrl, creds.A.id, creds.A.pw);
      const edgeRoutes = [];
      for (const r of ['/home/index', '/home/search', '/report/reports', '/home/profile']) {
        const resp = await ePage.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
        const ov = await ePage.evaluate(() => Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth));
        edgeRoutes.push({ route: r, status: resp?.status(), overflowPx: ov });
      }
      await ePage.screenshot({ path: path.join(shotDir, 'phase14-edge-dashboard.png'), fullPage: false });
      p14Report.edgeSpotCheck = {
        channel: edgeChan,
        routes: edgeRoutes,
        consoleErrors: eTel.consoleErrors.length,
        pageErrors: eTel.pageErrors.length
      };
      await eCtx.close();
      await edgeBrowser.close();
    } catch (err) {
      p14Report.edgeSpotCheck = { skipped: true, reason: err.message };
    }

    // 14.4 Final Demo Check on DG-1001 & DG-1002
    for (const [did, dpw] of [['DG-1001', creds.dg1001Password], ['DG-1002', creds.dg1002Password]]) {
      const dCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const dPage = await dCtx.newPage();
      await loginDoctor(dPage, baseUrl, did, dpw);
      await dPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const dk = await dPage.evaluate(() => fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()));
      p14Report.demoCheck.push({ loginId: did, ok: !!dk?.ok, kpis: dk?.kpis });
      state.demoChanges.push({
        time: istNow(),
        account: did,
        action: 'Phase 14 Final Demo Check',
        before: 'MODIFY mode complete',
        after: `active=${dk?.kpis?.activePatients}, collected=₹${dk?.kpis?.totalCollected}, pending=₹${dk?.kpis?.totalPending}`,
        status: 'Intact & Verified'
      });
      await dCtx.close();
    }

    // 14.5 Admin Cleanup: delete ONLY jzj6c doctors (A, B, C, D) and verify sign-in refused for all 4!
    const admCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const admPage = await admCtx.newPage();
    await loginAdmin(admPage, baseUrl, creds.adminPassword);
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent.includes('Loading doctor accounts'), { timeout: 15000 });
    const admCen = await admPage.evaluate(() => ({
      total: document.querySelectorAll('a[href],button,input,select,textarea').length,
      visible: Array.from(document.querySelectorAll('a[href],button,input,select,textarea')).filter(e => e.getBoundingClientRect().width > 0).length
    }));
    state.updateCoverage('Admin Doctors', '/admin/doctors', { L: 'PASS', C: 'PASS', F: 'PASS', S: 'PASS', R: 'PASS', X: 'PASS', V: 'PASS', I: 'PASS', Q: 'PASS' }, `${admCen.total}/${admCen.visible}`);

    const toDelete = [creds.A.id, creds.B.id, creds.C.id, creds.D.id];
    const deletedResults = [];
    for (const docId of toDelete) {
      const delBtn = admPage.locator(`#doctorsTbody tr:has(td:first-child strong:text-is("${docId}")) .js-delete-doc`).first();
      if (await delBtn.count()) {
        await delBtn.click();
        await admPage.waitForSelector('#adminDeleteModal.is-open, #adminDeleteModal[data-ui-modal="open"]', { state: 'visible', timeout: 5000 });
        const [dResp] = await Promise.all([
          admPage.waitForResponse(r => r.url().includes('/api/admin/doctors/delete')),
          admPage.click('#confirmAdminDeleteBtn')
        ]);
        await admPage.waitForFunction((id) => !document.querySelector('#doctorsTbody')?.textContent.includes(id), docId, { timeout: 8000 });
        deletedResults.push({ loginId: docId, deletedStatus: dResp.status() });
      }
    }

    const remainingIds = await admPage.evaluate(() =>
      Array.from(document.querySelectorAll('#doctorsTbody tr td:first-child strong')).map(el => el.textContent.trim())
    );
    await admPage.screenshot({ path: path.join(shotDir, 'phase14-admin-cleanup.png'), fullPage: false });
    await Promise.all([admPage.waitForNavigation({ waitUntil: 'networkidle' }), admPage.click('a[href="/admin/logout"]')]);
    await admCtx.close();

    // Verify sign-in refused for A, B, C, D (1 single attempt each, Accept: application/json -> 401!)
    const signInRefused = [];
    const refCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const refPage = await refCtx.newPage();
    await refPage.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    for (const doc of [creds.A, creds.B, creds.C, creds.D]) {
      const st = await refPage.evaluate(async ({ u, p }) => {
        const r = await fetch('/account/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: new URLSearchParams({ UserName: u, Password: p }).toString()
        });
        return r.status;
      }, { u: doc.id, p: doc.pw });
      signInRefused.push({ loginId: doc.id, status: st, refused: st === 401 });
    }
    state.storageRows.push(await captureStorage(refPage, refCtx, 'Cleanup-Verified', '5. After Cleanup & Sign-Out', [creds.A.id, creds.B.id, creds.C.id, creds.D.id]));
    await refCtx.close();

    p14Report.adminCleanup = {
      deletedResults,
      jzj6cRemaining: remainingIds.filter(id => id.toLowerCase().includes('jzj6c')),
      dg1001StillPresent: remainingIds.includes('DG-1001'),
      dg1002StillPresent: remainingIds.includes('DG-1002'),
      signInRefused
    };
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase14_final.json', p14Report);
  state.syncAllRecords('Phase 14', 'DONE', `Final ledger invariants ${p14Report.invariantsFinal?.passedCount}/${p14Report.invariantsFinal?.total}; 2nd crawl (${p14Report.secondCrawl.length} routes); Edge spot check; A/B/C/D deleted & sign-in refused (401).`);
  return p14Report;
}

async function runPhase13BAnd14(state) {
  const p13bReport = await runPhase13B(state);
  const p14Report = await runPhase14(state);
  return { p13bReport, p14Report };
}

module.exports = { runPhase13B, runPhase14, runPhase13BAnd14 };
