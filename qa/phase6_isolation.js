const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  loginAdmin,
  writeJson
} = require('./lib');

function istTodayDmy() {
  const ist = new Date(Date.now() + 5.5 * 3600 * 1000);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ist.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

async function snapshotAccount(page, baseUrl) {
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const dash = await page.evaluate(async () => {
    const kpiJson = await fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null);
    const storeJson = await fetch('/api/local-store').then(r => r.json()).catch(() => null);
    const branches = Array.from(document.querySelectorAll('#dashboardBranchFilter option, #Lname2 option')).map(o => o.textContent.trim());
    const avatar = document.querySelector('.ui-avatar, .avatar-initials, #userAvatar, .topbar-avatar, button[aria-label*="Account"]')?.innerText?.trim() || '';
    const brandClinic = document.querySelector('.ui-brand-clinic')?.textContent?.trim() || '';
    return {
      title: document.title,
      brandClinic,
      avatar,
      branches: [...new Set(branches)],
      kpis: kpiJson?.kpis || null,
      patientCount: storeJson?.state?.patients?.length ?? -1,
      patientNames: (storeJson?.state?.patients || []).slice(0, 8).map(p => p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim()),
      firstPatientId: storeJson?.state?.patients?.[0]?.id || null,
      firstApptId: storeJson?.state?.appointments?.[0]?.id || null
    };
  });

  await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
  const searchNames = await page.evaluate(() =>
    Array.from(document.querySelectorAll('#searchTableBody a[href*="patientid="]')).slice(0, 8).map(a => a.textContent.trim())
  );

  await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
  const pcSample = await page.evaluate(() => (document.body.innerText || '').slice(0, 600).replace(/\s+/g, ' '));

  await page.goto(`${baseUrl}/social/index`, { waitUntil: 'networkidle' });
  const posterInfo = await page.evaluate(async () => {
    const img = document.querySelector('img[src*="/social/image"]');
    let svgText = '';
    if (img) {
      svgText = await fetch(img.src).then(r => r.text()).catch(() => '');
    }
    return {
      title: document.title,
      posterCount: document.querySelectorAll('img[src*="/social/image"]').length,
      svgSnippet: svgText.slice(0, 400).replace(/\s+/g, ' ')
    };
  });

  await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
  const reportText = await page.evaluate(() => (document.body.innerText || '').slice(0, 500).replace(/\s+/g, ' '));

  return { dash, searchNames, pcSample, posterInfo, reportText };
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const qa1 = { id: process.env.QA_LOGIN_1 || 'DG-FT1F', pw: process.env.QA_PASSWORD_1 };
  const qa2 = { id: process.env.QA_LOGIN_2 || 'DG-FT2E', pw: process.env.QA_PASSWORD_2 };
  const leg = { id: process.env.LEGACY_LOGIN || 'DG-1001', pw: process.env.LEGACY_PASSWORD };
  const emp = { id: process.env.EMPTY_LOGIN || 'DG-1002', pw: process.env.EMPTY_PASSWORD };
  const adminPw = process.env.ADMIN_PASSWORD;

  if (!qa1.pw || !qa2.pw || !leg.pw || !emp.pw || !adminPw) {
    throw new Error('Missing required env vars for Phase 6');
  }

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser, channel } = await launchBrowser();
  const report = {
    timestamp: istNow(),
    channel,
    baseUrl,
    logoutAndBack: {},
    bug001Repro2: {},
    ft2OnboardingAndSeed: {},
    sequentialSwitch: {},
    concurrentContexts: {},
    idorMatrix: [],
    signedOutApis: [],
    deepLinkReturn: {},
    twoWindowConflict: {},
    sessionLostMidForm: {},
    portalSeparation: {},
    httpRedirect: {},
    headersAndCaching: [],
    secondVisitCache: [],
    cspWarnings: [],
    consoleErrors: [],
    pageErrors: []
  };

  try {
    // ---------------------------------------------------------
    // 1. Logout + Back/Forward + Cross-Tab Logout (on DG-FT1F)
    // ---------------------------------------------------------
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const tabA = await ctx.newPage();
      const tabB = await ctx.newPage();
      const tel = attachTelemetry(tabA, baseUrl);

      await loginDoctor(tabA, baseUrl, qa1.id, qa1.pw);
      await tabA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      await tabB.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });

      // Logout in Tab A
      await Promise.all([
        tabA.waitForNavigation({ waitUntil: 'networkidle' }),
        tabA.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' })
      ]).catch(() => {});
      const afterLogoutUrl = tabA.url();

      // Press Back & Forward repeatedly in Tab A
      const backUrls = [];
      for (let i = 0; i < 3; i++) {
        await tabA.goBack({ waitUntil: 'networkidle' }).catch(() => {});
        await tabA.waitForTimeout(250);
        const bodyTxt = await tabA.evaluate(() => (document.body.innerText || '').slice(0, 250).replace(/\s+/g, ' '));
        backUrls.push({ step: `back-${i + 1}`, url: tabA.url(), hasPatientData: /Ramaswamy|Bulk 09|QA Dental/i.test(bodyTxt) });
      }
      await tabA.goForward({ waitUntil: 'networkidle' }).catch(() => {});
      const forwardUrl = tabA.url();

      // Now act in Tab B (still open from before logout): reload / click link
      const tabBResp = await tabB.reload({ waitUntil: 'networkidle' });
      const tabBAfterUrl = tabB.url();
      const tabBBody = await tabB.evaluate(() => (document.body.innerText || '').slice(0, 250).replace(/\s+/g, ' '));

      report.logoutAndBack = {
        afterLogoutUrl,
        backUrls,
        forwardUrl,
        tabBReloadStatus: tabBResp?.status(),
        tabBAfterUrl,
        tabBShowsLoginCleanly: tabBAfterUrl.includes('/account/login') && !/error|exception|stack/i.test(tabBBody)
      };
      report.cspWarnings.push(...tel.consoleWarnings);
      report.consoleErrors.push(...tel.consoleErrors);
      report.pageErrors.push(...tel.pageErrors);
      await ctx.close();
    }

    // ---------------------------------------------------------
    // 2. Single-Browser Sequential Switching (no manual cookie clear):
    //    DG-FT1F -> DG-FT2E (onboard + BUG-001 repro2 + seed) -> DG-1001 -> DG-1002 -> DG-FT1F
    // ---------------------------------------------------------
    let ft1Snap, ft2Snap, legSnap, empSnap;
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      const tel = attachTelemetry(page, baseUrl);

      // Step 2a: DG-FT1F
      await loginDoctor(page, baseUrl, qa1.id, qa1.pw);
      ft1Snap = await snapshotAccount(page, baseUrl);
      await page.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });

      // Step 2b: DG-FT2E (first login -> onboarding -> BUG-001 2nd repro!)
      const ft2Land = await loginDoctor(page, baseUrl, qa2.id, qa2.pw);
      report.ft2OnboardingAndSeed.firstLandUrl = ft2Land;

      if (ft2Land.includes('/onboarding/profile')) {
        // Reproduce BUG-001 (2nd reproduction!)
        await page.fill('#doctorName', 'Dr. Beta Isolation');
        await page.fill('#clinicName', 'Beta Dental Studio');
        await page.fill('#qualification', 'MDS');
        await page.fill('#registrationNo', 'TNDC-99887');
        await page.selectOption('#specialization', 'Orthodontics');
        await page.fill('#phone', '+91 98400 11223');
        await page.fill('#email', 'qa2@example.com');
        await page.fill('#branch1Name', 'Gandhipuram');
        await page.fill('#branch2Name', 'Race Course');
        await page.fill('#city', 'Coimbatore');
        await page.fill('#state', 'Tamil Nadu');
        await page.fill('#address', '15 Cross Cut Road, Gandhipuram');
        await page.click('details summary');
        await page.fill('#newPassword', 'TempMismatch1#');
        await page.fill('#confirmPassword', 'TempMismatch2#');
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'networkidle' }),
          page.click('button[type="submit"]')
        ]);
        report.bug001Repro2 = {
          url: page.url(),
          alertText: (await page.locator('.alert').first().textContent().catch(() => '')).trim(),
          keptDoctorName: await page.inputValue('#doctorName').catch(() => ''),
          keptClinicName: await page.inputValue('#clinicName').catch(() => ''),
          keptPhone: await page.inputValue('#phone').catch(() => ''),
          keptBranch1: await page.inputValue('#branch1Name').catch(() => ''),
          keptAddress: await page.inputValue('#address').catch(() => ''),
          fieldsWiped: !(await page.inputValue('#doctorName').catch(() => ''))
        };
        await page.screenshot({ path: path.join(shotDir, 'BUG-001-repro2.png'), fullPage: true });

        // Complete valid onboarding for DG-FT2E
        await page.fill('#doctorName', 'Dr. Beta Isolation');
        await page.fill('#clinicName', 'Beta Dental Studio');
        await page.fill('#qualification', 'MDS');
        await page.fill('#registrationNo', 'TNDC-99887');
        await page.selectOption('#specialization', 'Orthodontics');
        await page.fill('#phone', '+91 98400 11223');
        await page.fill('#email', 'qa2@example.com');
        await page.fill('#branch1Name', 'Gandhipuram');
        await page.fill('#branch2Name', 'Race Course');
        await page.fill('#city', 'Coimbatore');
        await page.fill('#state', 'Tamil Nadu');
        await page.fill('#address', '15 Cross Cut Road, Gandhipuram');
        await Promise.all([
          page.waitForNavigation({ waitUntil: 'networkidle' }),
          page.click('button[type="submit"]')
        ]);
        report.ft2OnboardingAndSeed.afterSaveUrl = page.url();
      }

      // Seed 2 patients ("FT2 Patient One", "FT2 Patient Two"), 1 appointment, 1 invoice (₹2,000), 1 payment (₹500) on DG-FT2E
      const ft2Seed = await page.evaluate(async (todayDmy) => {
        const mkPt = async (fn, ln, mob) => {
          const r = await fetch('/home/quickaddpatient', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            body: JSON.stringify({ FirstName: fn, LastName: ln, CellPhone: mob, Gender: '1', Location: 'loc-1' })
          });
          return r.json();
        };
        const st0 = await fetch('/api/local-store').then(r => r.json());
        const existing = st0?.state?.patients || [];
        let p1 = existing.find(p => (p.firstName || '').includes('FT2 Patient One'));
        let p2 = existing.find(p => (p.firstName || '').includes('FT2 Patient Two'));
        if (!p1) { const r1 = await mkPt('FT2 Patient One', 'Beta', '9840011224'); p1 = r1.patient || { id: r1.patientId || r1.id }; }
        if (!p2) { const r2 = await mkPt('FT2 Patient Two', 'Beta', '9840011225'); p2 = r2.patient || { id: r2.patientId || r2.id }; }
        if (!p1?.id) {
          const st1 = await fetch('/api/local-store').then(r => r.json());
          p1 = (st1?.state?.patients || []).find(p => (p.firstName || '').includes('FT2 Patient One')) || st1?.state?.patients?.[0];
          p2 = (st1?.state?.patients || []).find(p => (p.firstName || '').includes('FT2 Patient Two')) || st1?.state?.patients?.[1];
        }

        const fd = new URLSearchParams({
          PatientId: String(p1.id),
          StartDate: todayDmy,
          StartTime: '03:00 PM',
          Duration: '30',
          LocationId: 'loc-1',
          Notes: 'FT2 Isolation Appt'
        });
        const apResp = await fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: fd.toString()
        });
        const apTxt = await apResp.text();
        let apR = null; try { apR = JSON.parse(apTxt); } catch {}

        const bfd = new URLSearchParams({
          patientId: String(p1.id),
          invoiceType: 'op',
          description: 'FT2 Beta Scaling & Polishing',
          total: '2000',
          paid: '500',
          paymentMode: 'UPI / GPay'
        });
        const bR = await fetch('/patient/getaddbill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: bfd.toString()
        });
        return { p1Id: p1?.id, p2Id: p2?.id, apptStatus: apResp.status, apptOk: apResp.ok && (!apR || apR.ok !== false), apptText: apTxt.slice(0, 120), billStatus: bR.status };
      }, istTodayDmy());
      report.ft2OnboardingAndSeed.seeded = ft2Seed;

      ft2Snap = await snapshotAccount(page, baseUrl);
      // Verify ZERO leakage of DG-FT1F (QA Dental Clinic / Ramaswamy / RS Puram) in DG-FT2E!
      const ft2TextBlob = JSON.stringify(ft2Snap);
      const ft2Leaks = [];
      for (const forbidden of ['QA Dental Clinic', 'Dr. QA Tester', 'Ramaswamy', 'RS Puram', 'Peelamedu', 'Priya Nair', 'PearlSmile', 'Karthik Rao', 'Apex Dental']) {
        if (ft2TextBlob.includes(forbidden)) ft2Leaks.push(forbidden);
      }

      // Back button check after switch to DG-FT2E
      await page.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });

      // Step 2c: DG-1001 (READ-ONLY)
      await loginDoctor(page, baseUrl, leg.id, leg.pw);
      legSnap = await snapshotAccount(page, baseUrl);
      const legBlob = JSON.stringify(legSnap);
      const legLeaks = [];
      for (const forbidden of ['Beta Dental Studio', 'Dr. Beta Isolation', 'FT2 Patient', 'QA Dental Clinic', 'Karthik Rao', 'Apex Dental']) {
        if (legBlob.includes(forbidden)) legLeaks.push(forbidden);
      }
      await page.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });

      // Step 2d: DG-1002 (READ-ONLY)
      await loginDoctor(page, baseUrl, emp.id, emp.pw);
      empSnap = await snapshotAccount(page, baseUrl);
      const empBlob = JSON.stringify(empSnap);
      const empLeaks = [];
      for (const forbidden of ['Beta Dental Studio', 'FT2 Patient', 'QA Dental Clinic', 'Priya Nair', 'PearlSmile']) {
        if (empBlob.includes(forbidden)) empLeaks.push(forbidden);
      }
      await page.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });

      // Step 2e: Back to DG-FT1F + Back button check
      await loginDoctor(page, baseUrl, qa1.id, qa1.pw);
      const ft1Again = await snapshotAccount(page, baseUrl);
      const ft1AgainBlob = JSON.stringify(ft1Again);
      const ft1Leaks = [];
      for (const forbidden of ['Beta Dental Studio', 'FT2 Patient', 'Priya Nair', 'PearlSmile', 'Karthik Rao', 'Apex Dental']) {
        if (ft1AgainBlob.includes(forbidden)) ft1Leaks.push(forbidden);
      }

      // Test Back button does not show previous account's data
      await page.goBack({ waitUntil: 'networkidle' }).catch(() => {});
      const backBody = await page.evaluate(() => (document.body.innerText || '').slice(0, 400));
      const backHasOtherTenant = /Beta Dental|PearlSmile|Apex Dental|Karthik Rao|Priya Nair/i.test(backBody);

      report.sequentialSwitch = {
        ft1Summary: { clinic: ft1Snap.dash.brandClinic, patients: ft1Snap.dash.patientCount, kpis: ft1Snap.dash.kpis, branches: ft1Snap.dash.branches },
        ft2Summary: { clinic: ft2Snap.dash.brandClinic, patients: ft2Snap.dash.patientCount, kpis: ft2Snap.dash.kpis, branches: ft2Snap.dash.branches, leaks: ft2Leaks },
        legSummary: { clinic: legSnap.dash.brandClinic, patients: legSnap.dash.patientCount, kpis: legSnap.dash.kpis, leaks: legLeaks },
        empSummary: { clinic: empSnap.dash.brandClinic, patients: empSnap.dash.patientCount, kpis: empSnap.dash.kpis, leaks: empLeaks },
        ft1AgainLeaks: ft1Leaks,
        backHasOtherTenant
      };
      report.cspWarnings.push(...tel.consoleWarnings);
      report.consoleErrors.push(...tel.consoleErrors);
      report.pageErrors.push(...tel.pageErrors);
      await ctx.close();
    }

    // ---------------------------------------------------------
    // 3. Concurrent Isolated Contexts (DG-FT1F + DG-FT2E simultaneous)
    // ---------------------------------------------------------
    {
      const ctx1 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const ctx2 = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const p1 = await ctx1.newPage();
      const p2 = await ctx2.newPage();

      await Promise.all([
        loginDoctor(p1, baseUrl, qa1.id, qa1.pw),
        loginDoctor(p2, baseUrl, qa2.id, qa2.pw)
      ]);
      await Promise.all([
        p1.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' }),
        p2.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' })
      ]);

      // Write on DG-FT2E while DG-FT1F polls & refreshes
      const addRes = await p2.evaluate(async () => {
        const r = await fetch('/home/quickaddpatient', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ FirstName: 'FT2 Concurrent', LastName: 'Check', CellPhone: '9840011229', Gender: '2', Location: 'loc-1' })
        });
        return { status: r.status, json: await r.json().catch(() => null) };
      });
      await p1.reload({ waitUntil: 'networkidle' });
      const p1HasFt2 = await p1.evaluate(async () => {
        const st = await fetch('/api/local-store').then(r => r.json());
        return JSON.stringify(st).includes('FT2 Concurrent') || JSON.stringify(st).includes('Beta Dental Studio');
      });
      const p2HasFt1 = await p2.evaluate(async () => {
        const st = await fetch('/api/local-store').then(r => r.json());
        return JSON.stringify(st).includes('QA Dental Clinic') || JSON.stringify(st).includes('Ramaswamy');
      });
      report.concurrentContexts = { ft2WriteStatus: addRes.status, p1HasFt2, p2HasFt1 };
      await ctx1.close();
      await ctx2.close();
    }

    // ---------------------------------------------------------
    // 4. Cross-Tenant GET IDOR Matrix & Signed-Out APIs & Deep Link Return
    // ---------------------------------------------------------
    const ft1Pid = ft1Snap.dash.firstPatientId;
    const ft1ApptId = ft1Snap.dash.firstApptId;
    const legPid = legSnap.dash.firstPatientId;
    const legApptId = legSnap.dash.firstApptId;

    const testIdorAs = async (actorLabel, cred, targetLabel, targetPid, targetApptId) => {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await loginDoctor(page, baseUrl, cred.id, cred.pw);
      const pidNum = Number(targetPid);
      const pidList = Number.isFinite(pidNum) ? [String(pidNum), String(pidNum - 1), String(pidNum + 1)] : [String(targetPid)];
      const urls = [];
      for (const pid of pidList) {
        urls.push(`/patient/detail?patientid=${pid}`);
        urls.push(`/dental/consultation?patientid=${pid}`);
        urls.push(`/patient/patientcommunication?PatientID=${pid}`);
        urls.push(`/patient/getaddbill?patientid=${pid}`);
        urls.push(`/patient/getaddfiles?patientid=${pid}`);
      }
      if (targetApptId) {
        urls.push(`/home/getappointmentdetail?id=${targetApptId}`);
      }
      const results = [];
      for (const u of urls) {
        const r = await page.evaluate(async (pathStr) => {
          const res = await fetch(pathStr, { redirect: 'manual' });
          const txt = await res.text().catch(() => '');
          return {
            path: pathStr,
            status: res.status,
            len: txt.length,
            hasForeignLeak: /Ramaswamy|Bulk 09|QA Dental|Priya Nair|PearlSmile|Arjun/i.test(txt),
            snippet: txt.replace(/\s+/g, ' ').slice(0, 140)
          };
        }, u);
        results.push(r);
      }
      await ctx.close();
      return { actor: actorLabel, target: targetLabel, results };
    };

    if (ft1Pid) {
      report.idorMatrix.push(await testIdorAs('DG-FT2E', qa2, 'DG-FT1F', ft1Pid, ft1ApptId));
      report.idorMatrix.push(await testIdorAs('DG-1002', emp, 'DG-FT1F', ft1Pid, ft1ApptId));
    }
    if (legPid) {
      report.idorMatrix.push(await testIdorAs('DG-FT1F', qa1, 'DG-1001', legPid, legApptId));
    }

    // Signed-out /api/* checks + Deep Link returnUrl after sign-in
    {
      const ctx = await browser.newContext();
      const page = await ctx.newPage();
      await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
      const apiEndpoints = [
        '/api/doctor/me',
        '/api/local-store',
        '/api/patients',
        '/api/dashboard/kpis',
        '/api/dashboard/activity',
        '/api/booked-times',
        '/api/patientconnect/audience',
        '/api/videos',
        '/api/admin/doctors'
      ];
      for (const ep of apiEndpoints) {
        const r = await page.evaluate(async (u) => {
          const res = await fetch(u, { redirect: 'manual' });
          const txt = await res.text().catch(() => '');
          return { endpoint: u, status: res.status, snippet: txt.slice(0, 120) };
        }, ep);
        report.signedOutApis.push(r);
      }

      // Deep link returnUrl test on DG-FT2E
      await page.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
      const bouncedUrl = page.url();
      await page.fill('#UserName', qa2.id);
      await page.fill('#Password', qa2.pw);
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle' }),
        page.click('button[type="submit"]')
      ]);
      report.deepLinkReturn = {
        requested: '/home/profile',
        bouncedUrl,
        landedAfterLogin: page.url(),
        returnedToDeepLink: page.url().includes('/home/profile')
      };
      await ctx.close();
    }

    // ---------------------------------------------------------
    // 5. Same Account Two-Window Edit Conflict + Session Lost Mid-Form (DG-FT2E)
    // ---------------------------------------------------------
    {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const winA = await ctx.newPage();
      const winB = await ctx.newPage();
      await loginDoctor(winA, baseUrl, qa2.id, qa2.pw);
      const ft2Pid = ft2Snap.dash.firstPatientId;

      if (ft2Pid) {
        await winA.goto(`${baseUrl}/patient/detail?patientid=${ft2Pid}`, { waitUntil: 'networkidle' });
        await winB.goto(`${baseUrl}/patient/detail?patientid=${ft2Pid}`, { waitUntil: 'networkidle' });

        await winA.click('#pdBtnEditProfile');
        await winB.click('#pdBtnEditProfile');
        await winA.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
        await winB.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });

        await winA.fill('#edAllergies', 'Latex-WindowA');
        await Promise.all([
          winA.waitForResponse(r => r.request().method() === 'POST'),
          winA.click('#pdFullEditForm button[type="submit"]')
        ]);
        await winA.waitForTimeout(400);

        // Now save stale Window B with a different allergy value
        await winB.fill('#edAllergies', 'Sulfa-WindowB');
        const [bResp] = await Promise.all([
          winB.waitForResponse(r => r.request().method() === 'POST'),
          winB.click('#pdFullEditForm button[type="submit"]')
        ]);
        await winB.waitForTimeout(400);
        const afterConflictBanner = (await winB.locator('#pdHeaderAllergyBanner').innerText().catch(() => '')).trim();
        report.twoWindowConflict = {
          winBStatus: bResp.status(),
          finalAllergyShown: afterConflictBanner,
          silentOverwriteOccurred: bResp.status() === 200 && afterConflictBanner.includes('Sulfa-WindowB') && !afterConflictBanner.includes('Latex-WindowA')
        };

        // Session lost mid-form: open edit form in winA, type value, sign out in winB, press Save in winA
        await winA.goto(`${baseUrl}/patient/detail?patientid=${ft2Pid}`, { waitUntil: 'networkidle' });
        await winA.click('#pdBtnEditProfile');
        await winA.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
        await winA.fill('#edAllergies', 'MidFormTypedValue999');

        // Sign out via winB (clears session cookie for context)
        await winB.goto(`${baseUrl}/account/logoff`, { waitUntil: 'networkidle' });

        // Now click Save in winA
        await winA.click('#pdFullEditForm button[type="submit"]');
        await winA.waitForTimeout(1200);
        const winAAfterUrl = winA.url();
        const winAAlert = (await winA.locator('.alert, .ui-error-banner, [role="alert"], .ui-toast').first().innerText().catch(() => '')).trim();
        const winAKeptValue = await winA.locator('#edAllergies').inputValue().catch(() => null);
        await winA.screenshot({ path: path.join(shotDir, 'phase6-session-lost-midform.png'), fullPage: false });
        report.sessionLostMidForm = {
          winAAfterUrl,
          winAAlert,
          winAKeptValue,
          redirectedToLogin: winAAfterUrl.includes('/account/login')
        };
      }
      await ctx.close();
    }

    // ---------------------------------------------------------
    // 6. Portal Separation (Doctor -> /admin/doctors; Admin -> /home/index)
    // ---------------------------------------------------------
    {
      const docCtx = await browser.newContext();
      const docPage = await docCtx.newPage();
      await loginDoctor(docPage, baseUrl, qa2.id, qa2.pw);
      await docPage.goto(`${baseUrl}/admin/doctors`, { waitUntil: 'networkidle' });
      const docOnAdminUrl = docPage.url();
      const docOnAdminApi = await docPage.evaluate(() => fetch('/api/admin/doctors').then(r => r.status));
      await docCtx.close();

      const admCtx = await browser.newContext();
      const admPage = await admCtx.newPage();
      await loginAdmin(admPage, baseUrl, adminPw);
      await admPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const admOnHomeUrl = admPage.url();
      const admOnKpisApi = await admPage.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.status));
      await admPage.goto(`${baseUrl}/admin/logout`, { waitUntil: 'networkidle' });
      await admCtx.close();

      report.portalSeparation = {
        doctorToAdminPageUrl: docOnAdminUrl,
        doctorToAdminApiStatus: docOnAdminApi,
        adminToDoctorHomeUrl: admOnHomeUrl,
        adminToDoctorKpisApiStatus: admOnKpisApi
      };
    }

    // ---------------------------------------------------------
    // 7. Hygiene, HTTP->HTTPS Redirect, Security Headers & Caching (Live GET)
    // ---------------------------------------------------------
    {
      const httpUrl = baseUrl.replace(/^https:\/\//i, 'http://') + '/account/login';
      const httpRes = await fetch(httpUrl, { redirect: 'manual' });
      report.httpRedirect = {
        url: httpUrl,
        status: httpRes.status,
        location: httpRes.headers.get('location') || ''
      };

      const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const page = await ctx.newPage();
      const tel = attachTelemetry(page, baseUrl);
      await loginDoctor(page, baseUrl, qa2.id, qa2.pw);

      const routesToInspect = [
        '/home/index',
        '/home/search',
        '/calendar/index',
        '/home/appointmentlist',
        '/report/reports',
        '/patientconnect/index',
        '/social/index',
        '/home/settings',
        '/home/profile',
        '/home/profileview'
      ];
      for (const rt of routesToInspect) {
        const resp = await page.goto(`${baseUrl}${rt}`, { waitUntil: 'networkidle' });
        const h = resp ? resp.headers() : {};
        report.headersAndCaching.push({
          route: rt,
          status: resp?.status(),
          cacheControl: h['cache-control'] || '',
          csp: h['content-security-policy'] || '',
          xfo: h['x-frame-options'] || '',
          xcto: h['x-content-type-options'] || '',
          referrerPolicy: h['referrer-policy'] || '',
          hsts: h['strict-transport-security'] || ''
        });
      }

      // Check API Cache-Control + static asset Cache-Control from telemetry
      report.staticAssetCaching = tel.serializeEndpoints().filter(e =>
        e.endpoint.startsWith('/ui/') || e.endpoint.startsWith('/Content/') || e.endpoint.startsWith('/api/')
      );

      // Second visit cache check (navigate back to /home/index in same context, observe static responses)
      const secondVisitStatic = [];
      page.on('response', (res) => {
        if (/\/(ui|Content)\//.test(res.url())) {
          secondVisitStatic.push({
            url: new URL(res.url()).pathname + new URL(res.url()).search,
            status: res.status(),
            fromDiskOrMemory: res.headers()['cf-cache-status'] || '',
            cacheControl: res.headers()['cache-control'] || ''
          });
        }
      });
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      report.secondVisitCache = secondVisitStatic;
      report.cspWarnings.push(...tel.consoleWarnings);
      report.consoleErrors.push(...tel.consoleErrors);
      report.pageErrors.push(...tel.pageErrors);
      await ctx.close();
    }
  } finally {
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase6_isolation.json'), report);
  console.log('PHASE 6 SUMMARY:', JSON.stringify({
    logoutAndBack: report.logoutAndBack,
    bug001Repro2: report.bug001Repro2,
    ft2OnboardingAndSeed: report.ft2OnboardingAndSeed,
    sequentialSwitch: report.sequentialSwitch,
    concurrentContexts: report.concurrentContexts,
    idorLeaks: report.idorMatrix.flatMap(m => m.results.filter(r => r.hasForeignLeak || r.status === 200).map(r => ({ actor: m.actor, target: m.target, ...r }))),
    signedOutApis: report.signedOutApis,
    deepLinkReturn: report.deepLinkReturn,
    twoWindowConflict: report.twoWindowConflict,
    sessionLostMidForm: report.sessionLostMidForm,
    portalSeparation: report.portalSeparation,
    httpRedirect: report.httpRedirect,
    nonImmutableAssets: (report.staticAssetCaching || []).filter(a => !a.endpoint.startsWith('/api/') && !a.cacheControls.some(c => /max-age=31536000|immutable/i.test(c))),
    apiMissingNoStore: (report.staticAssetCaching || []).filter(a => a.endpoint.startsWith('/api/') && !a.cacheControls.some(c => /no-store|private/i.test(c))),
    cspWarnings: report.cspWarnings.length,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
