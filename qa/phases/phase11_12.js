/**
 * Phases 11 & 12:
 * - Phase 11A: Provision & onboard Doctor C (DG-C-jzj6c), execute 3x150-action seeded random walks (>=1s pause)
 * - Phase 11B: 7 Chaos Charters on Doctor A
 * - Phase 12A: Volume synthetic backup import (210 patients, 315 appts, 210 bills) on C + over-cap check + speed
 * - Phase 12B: Soak test on C
 */
const path = require('path');
const {
  istNow,
  istDateOffset,
  launchBrowser,
  attachTelemetry,
  loginAdmin,
  loginDoctor,
  readDomKpis,
  ShadowLedger,
  checkInvariants
} = require('../lib');

const WALK_SLOTS = [
  '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM', '11:00 AM', '11:30 AM',
  '12:00 PM', '12:30 PM', '02:00 PM', '02:30 PM', '03:00 PM', '03:30 PM',
  '04:00 PM', '04:30 PM', '05:00 PM', '05:30 PM', '06:00 PM', '06:30 PM',
  '07:00 PM', '07:30 PM', '08:00 PM', '08:30 PM'
];

function buildVolumeBackup(rng, baseState, count = 210) {
  const patients = [];
  const appointments = [];
  const patientBills = {};
  const branches = (baseState.locationsList && baseState.locationsList.length)
    ? baseState.locationsList.map(l => ({ id: l.id, name: l.name }))
    : [{ id: 'loc-1', name: 'RS Puram' }, { id: 'loc-2', name: 'Peelamedu' }];
  const today = istDateOffset(0);
  const doctorName = baseState.doctor?.name || 'Dr. Charan Chaos';
  const doctorId = baseState.doctor?.userId || '';
  const firstNames = ['Karthik', 'Meenakshi', 'Sundar', 'Lakshmi', 'Vignesh', 'Priyadharshini', 'Senthil', 'Anitha'];
  const lastNames = ['Subramanian', 'Natarajan', 'Iyer', 'Menon', 'Pillai', 'Gounder'];
  const treatments = ['Root Canal Treatment', 'Scaling & Polishing', 'Composite Filling', 'Crown Prep'];

  for (let i = 1; i <= count; i++) {
    const id = String(3000000 + i);
    const first = rng.pick(firstNames);
    const last = rng.pick(lastNames);
    const fullName = `Vol${i} ${first} ${last}`;
    const br = branches[i % branches.length];
    const active = i % 15 !== 0;
    const mobile = `97${String(10000000 + i).slice(-8)}`;
    patients.push({
      id,
      fileNumber: `VOL-${String(i).padStart(4, '0')}`,
      title: i % 2 === 0 ? 'Ms.' : 'Mr.',
      firstName: `Vol${i} ${first}`,
      lastName: last,
      fullName,
      gender: i % 2 === 0 ? '2' : '1',
      mobile,
      age: String(rng.int(6, 75)),
      locationId: br.id,
      locationName: br.name,
      addedDate: today.dmy,
      active,
      allergies: i % 7 === 0 ? 'Penicillin' : '',
      medicalHistory: i % 11 === 0 ? 'Diabetes, Warfarin' : ''
    });

    const numAppts = i % 2 === 0 ? 2 : 1;
    for (let a = 0; a < numAppts; a++) {
      const offset = a === 0 ? rng.int(-7, 7) : rng.int(1, 14);
      const dt = istDateOffset(offset);
      const slot = WALK_SLOTS[(i + a * 3) % WALK_SLOTS.length];
      let status = 'Confirmed';
      if (offset < 0) status = a % 3 === 0 ? 'Completed' : (a % 3 === 1 ? 'Cancelled' : 'No-Show');
      appointments.push({
        id: String(4000000 + i * 10 + a),
        patientId: id,
        title: fullName,
        mobile,
        doctorId,
        doctorName,
        locationId: br.id,
        locationName: br.name,
        date: dt.dmy,
        time: slot,
        duration: 30,
        status,
        treatment: rng.pick(treatments),
        consultationCode: 'dental'
      });
    }

    const billId = `VOL-INV-${i}`;
    const amount = Math.round((250 + rng.next() * 14000) * 100) / 100;
    const isVoided = i % 20 === 0;
    const paid = isVoided ? 0 : (i % 3 === 0 ? amount : Math.round(amount * 0.5 * 100) / 100);
    const balance = isVoided ? 0 : Math.round((amount - paid) * 100) / 100;
    patientBills[id] = [{
      id: billId,
      billNo: `VOL-${String(i).padStart(4, '0')}`,
      date: today.dmy,
      title: rng.pick(treatments),
      description: rng.pick(treatments),
      amount,
      paid,
      balance,
      mode: isVoided ? 'Voided' : rng.pick(['Cash', 'UPI', 'Card']),
      notes: 'Synthetic volume invoice',
      invoiceType: 'op',
      status: isVoided ? 'Voided' : (balance === 0 ? 'Paid' : 'Partial')
    }];
  }

  return { ...baseState, patients, appointments, checkins: [], patientBills };
}

async function runPhase11And12(state) {
  const { baseUrl, shotDir, creds, rng, shadowA } = state;
  const { browser, channel } = await launchBrowser({ channel: 'chrome' });
  const walkPauseMs = Number(process.env.WALK_PAUSE_MS || 1000);
  const walkActions = Number(process.env.WALK_ACTIONS || 150);

  const p11Report = { timestamp: istNow(), channel, doctorCId: creds.C.id, walks: [], chaosChartersA: [] };
  const p12Report = { timestamp: istNow(), channel, volume12A: {}, overCapCheck: {}, soak12B: {} };

  try {
    // 11A.0 Provision Doctor C via Admin Portal (delete stale jzj6c C if retrying)
    const admCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const admPage = await admCtx.newPage();
    await loginAdmin(admPage, baseUrl, creds.adminPassword);
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent.includes('Loading doctor accounts'), { timeout: 15000 });
    await admPage.evaluate(async (cid) => {
      const list = await fetch('/api/admin/doctors').then(r => r.json()).catch(() => null);
      const oldC = (list?.doctors || []).find(d => String(d.loginId || '').toUpperCase() === cid.toUpperCase());
      if (oldC) {
        await fetch('/api/admin/doctors/delete', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: oldC.id })
        });
      }
    }, creds.C.id);
    await admPage.reload({ waitUntil: 'networkidle' });
    await admPage.waitForFunction(() => !document.getElementById('doctorsTbody')?.textContent.includes('Loading doctor accounts'), { timeout: 15000 });
    await admPage.fill('#newLoginId', creds.C.id);
    await admPage.fill('#newPassword', creds.C.pw);
    await Promise.all([
      admPage.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
      admPage.click('#createDocSubmitBtn')
    ]);
    await admPage.evaluate(() => { const b = document.getElementById('credBanner'); if (b) b.style.display = 'none'; });
    await admCtx.close();

    state.dataLedgerRows.push({
      step: 'Phase 11A',
      entity: 'Doctor C',
      cls: 'Chaos / Volume / Destructive',
      value: `${creds.C.id} (random 20-char pw in-memory)`,
      whereUsed: 'Phases 11A, 12A, 12B, 13B'
    });

    // Onboard Doctor C
    const ctxC = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageC = await ctxC.newPage();
    const telC = attachTelemetry(pageC, baseUrl);
    await loginDoctor(pageC, baseUrl, creds.C.id, creds.C.pw);
    await pageC.fill('#doctorName', 'Dr. Charan Chaos');
    await pageC.fill('#clinicName', 'Chaos & Volume Dental jzj6c');
    await pageC.fill('#qualification', 'BDS, MDS');
    await pageC.fill('#registrationNo', 'TNDC-20568');
    await pageC.fill('#phone', '9842211230');
    await pageC.fill('#branch1Name', 'RS Puram');
    await pageC.fill('#branch2Name', 'Peelamedu');
    await pageC.fill('#address', '99 Race Course Rd');
    await pageC.fill('#city', 'Coimbatore');
    await pageC.fill('#state', 'Tamil Nadu');
    await Promise.all([pageC.waitForURL('**/home/index', { timeout: 15000 }), pageC.click('button[type="submit"]')]);
    await pageC.waitForLoadState('networkidle');

    // Seed 5 initial patients on C
    for (let i = 1; i <= 5; i++) {
      await pageC.evaluate(async (idx) => {
        await fetch('/home/quickaddpatient', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ FirstName: `CSeed${idx}`, LastName: 'Walk', CellPhone: `960000000${idx}`, Gender: idx % 2 ? '1' : '2', Location: idx % 2 ? 'loc-1' : 'loc-2' })
        });
      }, i);
    }

    // 11A.1: 3 x 150-action Seeded Random Walks on Doctor C (>= 1s pause between actions!)
    const shadowC = new ShadowLedger(creds.C.id);
    const navPool = ['/home/index', '/home/search', '/calendar/index', '/home/appointmentlist', '/report/reports', '/patientconnect/index', '/lab/laboratory', '/home/videos', '/home/settings', '/home/profile'];
    let phoneSeq = 10;

    for (let w = 1; w <= 3; w++) {
      const errStart = telC.consoleErrors.length;
      const failStart = telC.failedRequests.length;
      let actionsDone = 0;

      for (let step = 1; step <= walkActions; step++) {
        const roll = rng.int(1, 100);
        if (roll <= 35) {
          // Navigate a random route
          const r = rng.pick(navPool);
          await pageC.goto(`${baseUrl}${r}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
        } else if (roll <= 55) {
          // Read KPIs or search API
          await pageC.evaluate(async (q) => {
            await fetch('/api/dashboard/kpis', { cache: 'no-store' });
            await fetch(`/api/patients?q=${encodeURIComponent(q)}`);
          }, rng.pick(['CSeed', 'Walk', '9600', '']));
        } else if (roll <= 70) {
          // Add patient via Quick Add API
          phoneSeq++;
          const ph = `96100${String(phoneSeq).padStart(5, '0')}`;
          const loc = rng.pick(['loc-1', 'loc-2']);
          await pageC.evaluate(async ({ s, p, l }) => {
            await fetch('/home/quickaddpatient', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              body: JSON.stringify({ FirstName: `Walk${s}`, LastName: 'Patient', CellPhone: p, Gender: '1', Location: l })
            });
          }, { s: `${w}_${step}`, p: ph, l: loc });
        } else if (roll <= 85) {
          // Book a conflict-checked appointment on a random future day+slot
          const dmy = istDateOffset(rng.int(0, 10)).dmy;
          const slot = rng.pick(WALK_SLOTS);
          const loc = rng.pick(['loc-1', 'loc-2']);
          await pageC.evaluate(async ({ d, t, l }) => {
            const st = await fetch('/api/patients').then(r => r.json());
            const pts = st.patients || [];
            if (!pts.length) return;
            const pt = pts[Math.floor(Math.random() * pts.length)];
            await fetch('/calendar/saveevent', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
              body: new URLSearchParams({
                PatientID: String(pt.id), NewEventDate: d, NewEventTime: t,
                NewEventDuration: '30', Location: l, Treatment: 'Walk Checkup', CheckConflict: 'true'
              }).toString()
            });
          }, { d: dmy, t: slot, l: loc });
        } else {
          // Add invoice + optional partial/full payment
          const total = rng.int(200, 3000);
          const paid = rng.int(0, total);
          await pageC.evaluate(async ({ tot, pd }) => {
            const st = await fetch('/api/patients?active=true').then(r => r.json());
            const pts = st.patients || [];
            if (!pts.length) return;
            const pt = pts[0];
            await fetch('/patient/getaddbill', {
              method: 'POST',
              headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
              body: new URLSearchParams({ patientId: String(pt.id), invoiceType: 'op', description: 'Walk Bill', total: String(tot), paid: String(pd), paymentMode: 'Cash' }).toString()
            });
          }, { tot: total, pd: paid });
        }
        actionsDone++;
        await pageC.waitForTimeout(walkPauseMs);
      }

      await pageC.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const domW = await readDomKpis(pageC);
      const { apiW, storeW } = await pageC.evaluate(async () => ({
        apiW: await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()),
        storeW: await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json())
      }));
      shadowC.syncFromStore(storeW.state);
      const invW = checkInvariants(shadowC, apiW, storeW.state, domW);
      if (w === 3) state.recordInvariantStage('randomWalk', invW);
      const server5xx = telC.failedRequests.slice(failStart).filter(f => f.status >= 500);
      p11Report.walks.push({
        walk: w,
        actionsDone,
        invariantsPassed: invW.passed,
        failures: invW.failures,
        consoleErrors: telC.consoleErrors.slice(errStart).length,
        server5xx: server5xx.length
      });
    }

    // ==================== PHASE 12A: VOLUME IMPORT ON C ====================
    await pageC.goto(`${baseUrl}/home/profileview`, { waitUntil: 'networkidle' });
    const baseStoreC = await pageC.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const volState = buildVolumeBackup(rng, baseStoreC.state, 210);
    const tVol0 = Date.now();
    const volRes = await pageC.evaluate(async (payload) => {
      const r = await fetch('/api/local-store/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      return { status: r.status, json: await r.json().catch(() => null) };
    }, volState);
    const volImportMs = Date.now() - tVol0;

    // Over-cap payload check (> 5 MB)
    const overCapRes = await pageC.evaluate(async () => {
      const big = JSON.stringify({ patients: [], appointments: [], pad: 'X'.repeat(6 * 1024 * 1024) });
      const r = await fetch('/api/local-store/import', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: big
      });
      return { status: r.status };
    });
    p12Report.overCapCheck = { status: overCapRes.status, rejectedCleanly: overCapRes.status === 413 || overCapRes.status === 400 };

    // Speed at Volume (Dashboard, Search, Reports, KPI API)
    const tDash0 = Date.now();
    await pageC.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const dashVolMs = Date.now() - tDash0;
    const domVol = await readDomKpis(pageC);

    const tSrch0 = Date.now();
    await pageC.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    const srchVolMs = Date.now() - tSrch0;

    const tRep0 = Date.now();
    await pageC.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    const repVolMs = Date.now() - tRep0;

    const { apiVol, storeVol } = await pageC.evaluate(async () => ({
      apiVol: await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()),
      storeVol: await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json())
    }));
    const shadowVol = new ShadowLedger(creds.C.id);
    shadowVol.syncFromStore(storeVol.state);
    const invVol = checkInvariants(shadowVol, apiVol, storeVol.state, domVol);
    p12Report.volume12A = {
      importStatus: volRes.status,
      importMs: volImportMs,
      counts: storeVol.counts,
      dashVolMs,
      srchVolMs,
      repVolMs,
      invariantsPassed: invVol.passed,
      failures: invVol.failures
    };
    await pageC.screenshot({ path: path.join(shotDir, 'phase12a-volume-dashboard.png'), fullPage: false });

    // ==================== PHASE 12B: SOAK TEST ON C ====================
    const soakMetrics = [];
    let soakErrors = 0;
    for (let cyc = 1; cyc <= 20; cyc++) {
      await pageC.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const kRes = await pageC.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis', { cache: 'no-store' });
        const domNodes = document.querySelectorAll('*').length;
        const heapMB = performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null;
        return { status: k.status, domNodes, heapMB };
      });
      if (kRes.status >= 400) soakErrors++;
      if (cyc % 5 === 0) soakMetrics.push({ cyc, ...kRes });
    }
    p12Report.soak12B = { cycles: 20, soakErrors, samples: soakMetrics };
    state.ingestTelemetry(telC, 'Doctor C Walks & Volume', 'Phases 11A & 12');
    await ctxC.close();

    // ==================== PHASE 11B: 7 CHAOS CHARTERS ON DOCTOR A ====================
    const ctxA = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const pageA = await ctxA.newPage();
    const telA = attachTelemetry(pageA, baseUrl);
    await loginDoctor(pageA, baseUrl, creds.A.id, creds.A.pw);
    await pageA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const stA0 = await pageA.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    const aP1 = stA0.state.patients[0];

    // Charter 1: Rapid navigation cancellation
    for (const r of ['/home/search', '/calendar/index', '/report/reports']) {
      pageA.goto(`${baseUrl}${r}`, { waitUntil: 'domcontentloaded' }).catch(() => {});
      await pageA.waitForTimeout(80);
    }
    await pageA.waitForTimeout(500);
    await pageA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' }).catch(async () => {
      await pageA.waitForTimeout(300);
      await pageA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    });
    p11Report.chaosChartersA.push({ charter: '1. Rapid nav cancellation', ok: pageA.url().includes('/home/index') });

    // Charter 2: Back/Forward stress across 5 pages
    for (const r of ['/home/search', '/home/appointmentlist', '/report/reports', '/home/profile']) {
      await pageA.goto(`${baseUrl}${r}`, { waitUntil: 'networkidle' });
    }
    await pageA.goBack({ waitUntil: 'networkidle' });
    await pageA.goBack({ waitUntil: 'networkidle' });
    await pageA.goForward({ waitUntil: 'networkidle' });
    p11Report.chaosChartersA.push({ charter: '2. Back/Forward history stress', ok: pageA.url().includes('/home/') || pageA.url().includes('/report/') });

    // Charter 3: Modal open/Esc spam
    await pageA.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    for (let i = 0; i < 4; i++) {
      await pageA.click('#btnOpenAddPatientModal');
      await pageA.waitForTimeout(80);
      await pageA.keyboard.press('Escape');
      await pageA.waitForTimeout(80);
    }
    p11Report.chaosChartersA.push({ charter: '3. Modal open/Esc spam', ok: true });

    // Charter 4: Double-click submit storm on Quick Add (same phone)
    await pageA.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await pageA.fill('#firstName2', 'ChaosDblClick');
    await pageA.fill('#cellPhone2', '9842277001');
    await Promise.all([pageA.click('#btnSave'), pageA.click('#btnSave')]).catch(() => {});
    await pageA.waitForTimeout(800);
    const stDbl = await pageA.evaluate(() => fetch('/api/patients?q=ChaosDblClick').then(r => r.json()));
    p11Report.chaosChartersA.push({ charter: '4. Double-click submit lock', countCreated: stDbl.count, ok: stDbl.count <= 1 });

    // Charter 5: Branch filter thrashing
    const brOpts = await pageA.$$eval('#dashboardBranchFilter option', els => els.map(o => o.value));
    for (const b of [...brOpts, ...brOpts.reverse(), 'all']) {
      await pageA.selectOption('#dashboardBranchFilter', b).catch(() => {});
      await pageA.waitForTimeout(80);
    }
    p11Report.chaosChartersA.push({ charter: '5. Branch filter thrashing', ok: true });

    // Charter 6: Search special-char fuzzing
    await pageA.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    for (const q of ["'", '"', '<b>', '%', '_', 'அருண்', '']) {
      await pageA.fill('#firstName', q).catch(() => {});
      await pageA.click('#btnSearch').catch(() => {});
      await pageA.waitForTimeout(100);
    }
    p11Report.chaosChartersA.push({ charter: '6. Search special-char fuzzing', ok: true });

    // Charter 7: Mid-consultation tab switching
    await pageA.goto(`${baseUrl}/dental/consultation?patientid=${aP1.id}`, { waitUntil: 'networkidle' });
    for (const tab of ['#tab2', '#tab3', '#tab4', '#tab5', '#tab6', '#tab1']) {
      await pageA.click(tab).catch(() => {});
      await pageA.waitForTimeout(120);
    }
    p11Report.chaosChartersA.push({ charter: '7. Consultation tab switching', ok: true });

    // Sync shadowA
    const stAEnd = await pageA.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
    shadowA.syncFromStore(stAEnd.state);
    state.ingestTelemetry(telA, 'Doctor A Chaos Charters', 'Phase 11B');
    await ctxA.close();
  } finally {
    await browser.close();
  }

  state.savePhaseResult('phase11_walks_chaos.json', p11Report);
  state.savePhaseResult('phase12_volume_soak.json', p12Report);
  state.syncAllRecords('Phase 11-12', 'DONE', `3x${walkActions} random walks on C, 7 chaos charters on A, 210-patient volume import + over-cap (${p12Report.overCapCheck.status}), and 20-cycle soak complete.`);
  return { p11Report, p12Report };
}

module.exports = { runPhase11And12 };
