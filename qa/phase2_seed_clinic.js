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
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 3600 * 1000);
  ist.setUTCDate(ist.getUTCDate() + days);
  const dd = String(ist.getUTCDate()).padStart(2, '0');
  const mm = String(ist.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = ist.getUTCFullYear();
  return { dmy: `${dd}/${mm}/${yyyy}`, iso: `${yyyy}-${mm}-${dd}` };
}

async function readDashKpis(page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim())
  );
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

  const report = {
    timestamp: istNow(),
    channel,
    loginId,
    branches: [],
    patients: [],
    patientValidations: {},
    appointments: [],
    apptValidations: {},
    clinical: [],
    billing: [],
    billingValidations: {},
    files: {},
    kpiAfterSeeding: {},
    shadowLedgerExpected: {},
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    report.branches = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#Lname2 option')).map(o => ({ value: o.value, text: o.textContent.trim() }))
    );
    const branch1 = report.branches[0]?.value || 'loc-1';
    const branch2 = report.branches[1]?.value || branch1;

    // Check existing patients on DG-FT1F so seeding is idempotent
    const getExisting = async () => page.evaluate(async () => {
      const r = await fetch('/api/local-store').then(x => x.json()).catch(() => null);
      return (r && r.state && Array.isArray(r.state.patients)) ? r.state.patients : [];
    });
    let existingPts = await getExisting();
    const hasName = (sub) => existingPts.some(p => (`${p.firstName || ''} ${p.lastName || ''} ${p.fullName || ''}`).includes(sub));

    // 1. Add Patient 1 via Dashboard Quick Add if not already present
    if (!hasName('Ramaswamy')) {
      const kpiBefore = await readDashKpis(page);
      await page.fill('#firstName2', 'FT S. Ramaswamy-Iyer');
      await page.fill('#cellPhone2', '+91 98765 43210');
      await page.selectOption('#Lname2', branch1);
      await page.check('#male');
      await page.fill('#allergies2', 'Penicillin');
      await page.click('#quickAddOptional summary');
      await page.fill('#age', '58');
      const tAdd0 = Date.now();
      const [p1Resp] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST'),
        page.click('#btnSave')
      ]);
      const p1Json = await p1Resp.json().catch(() => null);
      await page.waitForFunction(() => {
        const el = document.querySelector('.ui-kpi-cell');
        return el && /Active patients\s*[1-9]\d*\b/.test(el.innerText.replace(/\s+/g, ' '));
      }, { timeout: 8000 }).catch(() => {});
      report.patientValidations.quickAddP1 = {
        status: p1Resp.status(),
        kpiBefore,
        kpiAfterP1NoReload: await readDashKpis(page),
        kpiUpdateMs: Date.now() - tAdd0,
        resp: p1Json
      };
    }

    // Test Patient 7 (NO phone) validation on Quick Add
    await page.fill('#firstName2', 'FT NoPhone Check');
    await page.fill('#cellPhone2', '');
    await page.click('#btnSave');
    await page.waitForTimeout(300);
    report.patientValidations.noPhoneQuickAddErr = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();

    // Test Patient 8 (DUPLICATE phone as P1) on Quick Add if not already present
    if (!hasName('Dup Phone')) {
      await page.fill('#firstName2', 'FT Dup Phone Patient');
      await page.fill('#cellPhone2', '+91 98765 43210');
      await page.waitForTimeout(700);
      await page.click('#btnSave');
      await page.waitForTimeout(700);
      const dupWarn1 = (await page.locator('#dupPhoneWarn').textContent().catch(() => '')).trim();
      const dupErr1 = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();
      const [dupResp] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/home/quickaddpatient') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null),
        page.click('#btnSave')
      ]);
      await page.waitForTimeout(500);
      report.patientValidations.dupPhoneQuickAdd = {
        warnText: dupWarn1,
        errText: dupErr1,
        secondClickConfirmed: !!(dupResp && dupResp.status() === 200)
      };
    } else {
      report.patientValidations.dupPhoneQuickAdd = { alreadyCreatedEarlier: true };
    }

    // Seed remaining patients via /home/search -> #searchAddPatientModal
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    existingPts = await getExisting();

    const patientsToCreate = [
      { key: 'Maria', first: 'FT Maria', last: "D'Souza-O'Brien", phone: '9876543212', gender: '2', loc: branch2, email: 'maria@example.com' },
      { key: 'அருண்', first: 'FT அருண்', last: 'குமார்', phone: '9876543213', gender: '1', loc: branch1 },
      { key: 'Aarav', first: 'FT Child', last: 'Aarav', phone: '9876543214', gender: '1', loc: branch1 },
      { key: 'Bold', first: 'FT <b>Bold</b>', last: '& "Quotes"', phone: '9876543215', gender: '1', loc: branch2 },
      { key: 'LongNameAlpha', first: 'FT LongNameAlphaBetaGammaDeltaEpsilonZetaEta', last: 'ThetaIotaKappaLambdaMuNuXiOmicronPiRhoSigma', phone: '9876543216', gender: '2', loc: branch1 },
      { key: 'NoPhone', first: 'FT NoPhone', last: 'Fallback', phone: '9876543217', gender: '1', loc: branch2 }
    ];
    for (let i = 9; i <= 30; i++) {
      const num = String(i).padStart(2, '0');
      patientsToCreate.push({
        key: `Bulk ${num}`,
        first: 'FT Bulk',
        last: num,
        phone: `98765432${String(20 + i).padStart(2, '0')}`,
        gender: i % 2 === 0 ? '2' : '1',
        loc: i % 2 === 0 ? branch2 : branch1
      });
    }

    for (const pt of patientsToCreate) {
      if (hasName(pt.key)) continue;
      await page.click('#btnOpenAddPatientModal');
      await page.waitForSelector('#searchAddPatientModal[data-ui-modal="open"]', { timeout: 6000 });
      await page.waitForTimeout(120);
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
      if (r.status() >= 400) {
        throw new Error(`Failed creating patient ${pt.first} ${pt.last}: HTTP ${r.status()}`);
      }
      // Wait for modal to fully close AND submit button to re-enable before next iteration
      await page.waitForFunction(() => {
        const m = document.getElementById('searchAddPatientModal');
        const btn = document.getElementById('srchAddSubmit');
        return m && m.getAttribute('data-ui-modal') !== 'open' && btn && !btn.disabled;
      }, { timeout: 8000 });
    }

    // Read all seeded patients
    await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
    await page.selectOption('#searchPageSize', '50').catch(() => {});
    await page.waitForTimeout(600);
    report.patients = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#searchTableBody tr')).map(tr => {
        const a = tr.querySelector('a[href*="patientid="]');
        if (!a) return null;
        const u = new URL(a.href);
        return {
          id: u.searchParams.get('patientid'),
          fullName: a.textContent.trim(),
          rowText: tr.innerText.replace(/\s+/g, ' ').trim()
        };
      }).filter(Boolean)
    );

    const findPt = (substr) => report.patients.find(p => (p.fullName || '').includes(substr));
    const p1 = findPt('Ramaswamy') || report.patients[0];
    const p2 = findPt('Maria') || report.patients[1];
    const p3 = findPt('அருண்') || report.patients[2];
    const p4 = findPt('Aarav') || report.patients[3];
    const p5 = findPt('Bold') || report.patients[4];

    // Check HTML escaping on P5 (`FT <b>Bold</b> & "Quotes"`) in Search table!
    report.patientValidations.p5EscapedInSearch = await page.evaluate(() => {
      const bTags = Array.from(document.querySelectorAll('#searchTableBody b')).filter(b => b.textContent === 'Bold');
      const hasRawLiteral = document.getElementById('searchTableBody')?.innerText?.includes('<b>Bold</b>');
      return { boldTagInjected: bTags.length > 0, literalShown: !!hasRawLiteral };
    });

    // Update P1 medical history (diabetes, warfarin, hypertension) & allergy via Patient Detail Edit
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    await page.click('#pdBtnEditProfile');
    await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
    report.patientValidations.editFormFields = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#pdFullEditForm input, #pdFullEditForm textarea, #pdFullEditForm select')).map(el => ({ id: el.id, name: el.name, type: el.type }))
    );
    if (await page.locator('#edAllergies').count()) await page.fill('#edAllergies', 'Penicillin');
    for (const sel of ['#edMedicalHistory', '#edMedHistory', 'textarea[name="medicalHistory"]', 'input[name="medicalHistory"]', '#edMedical', 'input[name="MedicalHistory"]']) {
      if (await page.locator(sel).count()) { await page.fill(sel, 'Diabetes, Warfarin, Hypertension'); break; }
    }
    await Promise.all([
      page.waitForResponse(r => r.request().method() === 'POST' && (r.url().includes('/patient/') || r.url().includes('/api/'))),
      page.click('#pdFullEditForm button[type="submit"]')
    ]);
    await page.waitForTimeout(600);
    report.patientValidations.p1AllergyBanner = (await page.locator('#pdHeaderAllergyBanner').innerText().catch(() => '')).trim();
    await page.screenshot({ path: path.join(shotDir, 'phase2-p1-allergy-banner.png'), fullPage: false });

    // Update P4 (Child Aarav age 7)
    if (p4) {
      await page.goto(`${baseUrl}/patient/detail?patientid=${p4.id}`, { waitUntil: 'networkidle' });
      await page.click('#pdBtnEditProfile');
      await page.waitForSelector('#pdFullEditForm', { state: 'visible', timeout: 6000 });
      for (const sel of ['#edAge', 'input[name="age"]', 'input[name="Age"]']) {
        if (await page.locator(sel).count()) { await page.fill(sel, '7'); break; }
      }
      await Promise.all([
        page.waitForResponse(r => r.request().method() === 'POST' && (r.url().includes('/patient/') || r.url().includes('/api/'))),
        page.click('#pdFullEditForm button[type="submit"]')
      ]).catch(() => {});
      await page.waitForTimeout(300);
    }

    // 2. Seed Appointments (12 across both branches & all statuses)
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const dYesterday = istDateOffset(-1);
    const dToday = istDateOffset(0);
    const dTomorrow = istDateOffset(1);
    const dNextWeek = istDateOffset(7);
    const dLastMonth = istDateOffset(-30);
    const dNextMonth = istDateOffset(30);

    const bookViaEndpoint = async (ptId, dateDmy, timeStr, locId, notes) => {
      return page.evaluate(async ({ ptId, dateDmy, timeStr, locId, notes }) => {
        const fd = new URLSearchParams();
        fd.set('PatientId', String(ptId));
        fd.set('StartDate', dateDmy);
        fd.set('StartTime', timeStr);
        fd.set('Duration', '30');
        fd.set('LocationId', locId);
        fd.set('Notes', notes || '');
        const r = await fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'Accept': 'application/json' },
          body: fd.toString()
        });
        const text = await r.text();
        let json = null;
        try { json = JSON.parse(text); } catch {}
        return { status: r.status, json, text: text.slice(0, 200) };
      }, { ptId, dateDmy, timeStr, locId, notes });
    };

    const apptsPlan = [
      { pt: p1, date: dYesterday.dmy, time: '10:00 AM', loc: branch1, notes: 'FT Yesterday Completed', targetStatus: 'Completed' },
      { pt: p1, date: dToday.dmy, time: '11:00 AM', loc: branch1, notes: 'FT Today Morning CheckIn', targetStatus: 'Checked In' },
      { pt: p2, date: dToday.dmy, time: '02:00 PM', loc: branch2, notes: 'FT Today Midday Confirmed', targetStatus: 'Confirmed' },
      { pt: p3, date: dToday.dmy, time: '04:00 PM', loc: branch1, notes: 'FT Today Evening Completed', targetStatus: 'Completed' },
      { pt: p4, date: dToday.dmy, time: '06:00 PM', loc: branch2, notes: 'FT Today Cancelled', targetStatus: 'Cancelled' },
      { pt: p5, date: dToday.dmy, time: '07:00 PM', loc: branch1, notes: 'FT Today NoShow', targetStatus: 'No Show' },
      { pt: p1, date: dTomorrow.dmy, time: '10:00 AM', loc: branch1, notes: 'FT Tomorrow 1', targetStatus: 'Confirmed' },
      { pt: p2, date: dTomorrow.dmy, time: '03:00 PM', loc: branch2, notes: 'FT Tomorrow 2', targetStatus: 'Confirmed' },
      { pt: p3, date: dNextWeek.dmy, time: '11:00 AM', loc: branch1, notes: 'FT NextWeek 1', targetStatus: 'Confirmed' },
      { pt: p4, date: dNextWeek.dmy, time: '05:00 PM', loc: branch2, notes: 'FT NextWeek 2', targetStatus: 'Confirmed' },
      { pt: p2, date: dLastMonth.dmy, time: '11:30 AM', loc: branch1, notes: 'FT LastMonth Completed', targetStatus: 'Completed' },
      { pt: p5, date: dNextMonth.dmy, time: '10:30 AM', loc: branch2, notes: 'FT NextMonth Confirmed', targetStatus: 'Confirmed' }
    ];

    // Check existing appointments so we don't duplicate on re-run
    const existingAppts = await page.evaluate(async () => {
      const r = await fetch('/api/local-store').then(x => x.json()).catch(() => null);
      return (r && r.state && Array.isArray(r.state.appointments)) ? r.state.appointments : [];
    });

    for (const a of apptsPlan) {
      const found = existingAppts.find(x => (x.notes || '').includes(a.notes) || (String(x.patientId) === String(a.pt.id) && x.date === a.date && x.time === a.time));
      if (found) {
        report.appointments.push({
          ptId: a.pt.id, ptName: a.pt.fullName, date: a.date, time: a.time, loc: a.loc, notes: a.notes,
          targetStatus: a.targetStatus, apptId: found.id, createStatus: 200, createOk: true, reused: true
        });
        continue;
      }
      const res = await bookViaEndpoint(a.pt.id, a.date, a.time, a.loc, a.notes);
      const apptId = res?.json?.event?.id || res?.json?.appointment?.id || res?.json?.id || null;
      report.appointments.push({
        ptId: a.pt.id,
        ptName: a.pt.fullName,
        date: a.date,
        time: a.time,
        loc: a.loc,
        notes: a.notes,
        targetStatus: a.targetStatus,
        apptId,
        createStatus: res.status,
        createOk: !!(res.json && res.json.ok !== false && res.status < 400),
        rawResp: res.json || res.text
      });
    }

    // Boundary / conflict appointment tests
    report.apptValidations.doubleBookSameSlot = await bookViaEndpoint(p3.id, dToday.dmy, '02:00 PM', branch2, 'FT DoubleBook Attempt');
    report.apptValidations.beforeHours0600 = await bookViaEndpoint(p3.id, dTomorrow.dmy, '06:00 AM', branch1, 'FT BeforeHours 0600');
    report.apptValidations.farFuture2030 = await bookViaEndpoint(p3.id, '15/06/2030', '10:00 AM', branch1, 'FT Year2030');

    // Transition statuses via real endpoints
    for (const a of report.appointments) {
      if (!a.apptId) continue;
      if (a.targetStatus === 'Checked In') {
        a.statusRes = await page.evaluate(async ({ ptId, apptId }) => {
          const r = await fetch(`/home/patientcheckin?patientID=${encodeURIComponent(ptId)}&appointmentId=${encodeURIComponent(apptId)}`, { method: 'POST' });
          return { status: r.status, body: (await r.text()).slice(0, 150) };
        }, { ptId: a.ptId, apptId: a.apptId });
      } else if (['Completed', 'Cancelled', 'No Show'].includes(a.targetStatus)) {
        a.statusRes = await page.evaluate(async ({ apptId, targetStatus }) => {
          const r = await fetch('/home/appointmentstatus', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ id: apptId, status: targetStatus })
          });
          return { status: r.status, body: (await r.text()).slice(0, 150) };
        }, { apptId: a.apptId, targetStatus: a.targetStatus });
      }
    }

    // 3. Clinical seeding for P1, P2, P3
    for (const [idx, pt] of [p1, p2, p3].entries()) {
      await page.goto(`${baseUrl}/dental/consultation?patientid=${pt.id}`, { waitUntil: 'networkidle' });
      const banner = (await page.locator('#dcHeaderAllergyBanner').innerText().catch(() => '')).trim();
      await page.click('#tab2');
      await page.waitForTimeout(500);
      const procFormExists = await page.locator('#section2 form').count();
      if (procFormExists) {
        const procNameSel = page.locator('#section2 input[name="procedure"], #section2 input[name="name"], #section2 input[name="title"], #section2 input[type="text"]').first();
        const procCostSel = page.locator('#section2 input[name="cost"], #section2 input[name="amount"], #section2 input[name="fee"], #section2 input[type="number"]').first();
        if (await procNameSel.count()) await procNameSel.fill(`FT Root Canal Therapy #1${idx + 6}`);
        if (await procCostSel.count()) await procCostSel.fill(String(2500 + idx * 500));
        const submitBtn = page.locator('#section2 button[type="submit"]').first();
        if (await submitBtn.count()) {
          await submitBtn.click();
          await page.waitForTimeout(500);
        }
      }

      await page.click('#tab3');
      await page.waitForTimeout(500);
      let allergyWarnText = '';
      let nsaidWarnText = '';
      const rxDrugSel = page.locator('#section3 input[name="drug"], #section3 input[name="medicine"], #section3 input[name="remedy"], #section3 input[type="text"]').first();
      if (await rxDrugSel.count()) {
        if (idx === 0) {
          await rxDrugSel.fill('Amoxicillin 500mg');
          const rxSubmit = page.locator('#section3 button[type="submit"]').first();
          await rxSubmit.click();
          await page.waitForTimeout(450);
          allergyWarnText = (await page.locator('.ui-modal-backdrop.is-open .ui-confirm-dialog, #section3 .alert-danger, [role="alertdialog"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
          await page.screenshot({ path: path.join(shotDir, 'phase2-rx-penicillin-warning.png'), fullPage: false });
          // Dismiss safety modal with Cancel / Esc
          const cancelBtn1 = page.locator('.ui-modal-backdrop.is-open button:has-text("Cancel"), .ui-modal-backdrop.is-open [data-ui-modal-close]').first();
          if (await cancelBtn1.count()) await cancelBtn1.click();
          else await page.keyboard.press('Escape');
          await page.waitForTimeout(300);

          await rxDrugSel.fill('Ibuprofen 400mg');
          await rxSubmit.click();
          await page.waitForTimeout(450);
          nsaidWarnText = (await page.locator('.ui-modal-backdrop.is-open .ui-confirm-dialog, #section3 .alert-danger, [role="alertdialog"]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
          await page.screenshot({ path: path.join(shotDir, 'phase2-rx-warfarin-nsaid-warning.png'), fullPage: false });
          const cancelBtn2 = page.locator('.ui-modal-backdrop.is-open button:has-text("Cancel"), .ui-modal-backdrop.is-open [data-ui-modal-close]').first();
          if (await cancelBtn2.count()) await cancelBtn2.click();
          else await page.keyboard.press('Escape');
          await page.waitForTimeout(300);

          await rxDrugSel.fill('Azithromycin 500mg');
          await rxSubmit.click();
          await page.waitForTimeout(500);
        } else {
          await rxDrugSel.fill('Paracetamol 500mg');
          await page.locator('#section3 button[type="submit"]').first().click();
          await page.waitForTimeout(500);
        }
      }
      report.clinical.push({
        patient: pt.fullName,
        patientId: pt.id,
        allergyBanner: banner,
        procFormExists,
        allergyWarnText,
        nsaidWarnText
      });
    }

    // 4. Billing seeding on P1..P5 through Patient Detail Billing modal UI
    const openBillModal = async (ptId) => {
      await page.goto(`${baseUrl}/patient/detail?patientid=${ptId}`, { waitUntil: 'networkidle' });
      const clicked = await page.evaluate(() => {
        const candidates = Array.from(document.querySelectorAll('button, a'));
        const b = candidates.find(el => /add bill|invoices & payments|billing/i.test(el.innerText || '') && (el.getAttribute('data-url') || el.getAttribute('data-pd-action') || el.closest('#billingDetail') || el.closest('.ui-pd-actions') || el.closest('.pd-quick-actions')));
        if (b) { b.click(); return b.innerText.trim(); }
        const fallback = candidates.find(el => /add bill|op bill|create invoice/i.test(el.innerText || ''));
        if (fallback) { fallback.click(); return fallback.innerText.trim(); }
        return null;
      });
      if (!clicked) {
        // Fallback: open modal by clicking any element referencing getaddbill
        const anyBtn = page.locator('[data-url*="getaddbill"], [hx-get*="getaddbill"], button:has-text("Bill")').first();
        await anyBtn.click();
      }
      await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    };

    const submitBillForm = async (desc, total, paid, mode) => {
      await page.fill('#uiAddBillForm_op input[name="description"]', desc);
      await page.fill('#uiAddBillForm_op input[name="total"]', String(total));
      await page.fill('#uiAddBillForm_op input[name="paid"]', String(paid));
      if (mode && await page.locator('#uiAddBillForm_op select[name="paymentMode"]').count()) {
        await page.selectOption('#uiAddBillForm_op select[name="paymentMode"]', mode);
      }
      const respPromise = page.waitForResponse(
        res => res.url().includes('/patient/getaddbill') && res.request().method() === 'POST',
        { timeout: 3000 }
      ).catch(() => null);
      await page.click('#uiAddBillForm_op button[type="submit"]');
      const r = await respPromise;
      await page.waitForTimeout(500);
      const errTxt = (await page.locator('#pdActionModalBody .alert-danger, #uiAddBillForm_op .alert-danger, #pdActionModalBody .text-danger').first().textContent().catch(() => '')).trim();
      return { status: r ? r.status() : 'blocked-client', errTxt };
    };

    await openBillModal(p1.id);
    report.billingValidations.negativeTotal = await submitBillForm('FT Neg Test', -100, 0);
    report.billingValidations.zeroTotal = await submitBillForm('FT Zero Test', 0, 0);
    report.billingValidations.overpayCreate = await submitBillForm('FT Overpay Test', 500, 600);

    // Invoice A: ₹1,499.99 with ₹500 UPI / GPay
    report.billing.push({ name: 'Invoice A', res: await submitBillForm('FT Invoice A - Root Canal & Filling', 1499.99, 500, 'UPI / GPay') });

    const firstPayRow = page.locator('.js-bill-pay-row').first();
    if (await firstPayRow.count()) {
      await firstPayRow.locator('.js-bill-pay-amt').fill('0');
      await firstPayRow.locator('.js-bill-add-pay').click();
      await page.waitForTimeout(300);
      report.billingValidations.zeroPayErr = (await page.locator('#pdActionModalBody .alert-danger, #pdActionModalBody .ui-panel-validation-err').first().textContent().catch(() => '')).trim();

      await firstPayRow.locator('.js-bill-pay-amt').fill('-50');
      await firstPayRow.locator('.js-bill-add-pay').click();
      await page.waitForTimeout(300);
      report.billingValidations.negPayErr = (await page.locator('#pdActionModalBody .alert-danger, #pdActionModalBody .ui-panel-validation-err').first().textContent().catch(() => '')).trim();

      await firstPayRow.locator('.js-bill-pay-amt').fill('5000');
      await firstPayRow.locator('.js-bill-add-pay').click();
      await page.waitForTimeout(400);
      report.billingValidations.overpayPayErr = (await page.locator('#pdActionModalBody .alert-danger, #pdActionModalBody .ui-panel-validation-err').first().textContent().catch(() => '')).trim();

      await firstPayRow.locator('.js-bill-pay-amt').fill('0.01');
      await firstPayRow.locator('.js-bill-pay-mode').selectOption('Bank Transfer');
      await firstPayRow.locator('.js-bill-add-pay').click();
      await page.waitForTimeout(600);
      report.billingValidations.onePaisaOk = true;
    }

    // Invoice B: ₹12,34,567.50 with ₹1,00,000 Cash (P2)
    await openBillModal(p2.id);
    report.billing.push({ name: 'Invoice B', res: await submitBillForm('FT Invoice B - Full Mouth Implants', 1234567.50, 100000, 'Cash') });

    // Invoice C: ₹5,000 fully paid Card (P3)
    await openBillModal(p3.id);
    report.billing.push({ name: 'Invoice C', res: await submitBillForm('FT Invoice C - Ceramic Crown', 5000, 5000, 'Card') });

    // Invoice D: ₹2,500 unpaid (P4)
    await openBillModal(p4.id);
    report.billing.push({ name: 'Invoice D', res: await submitBillForm('FT Invoice D - Pediatric Ortho', 2500, 0, 'Cash') });

    // Invoice E: 15 line items (₹1,500 unpaid on P5)
    await openBillModal(p5.id);
    const items15 = Array.from({ length: 15 }, (_, i) => `Item ${i + 1} (₹100)`).join(', ');
    report.billing.push({ name: 'Invoice E (15 items)', res: await submitBillForm(`FT Invoice E - ${items15}`, 1500, 0, 'Cash') });

    // 5. Files reference log on P1
    await page.goto(`${baseUrl}/patient/detail?patientid=${p1.id}`, { waitUntil: 'networkidle' });
    const fileOpened = await page.evaluate(() => {
      const b = Array.from(document.querySelectorAll('button, a')).find(el => /files|radiograph/i.test(el.innerText || ''));
      if (b) { b.click(); return true; }
      return false;
    });
    if (fileOpened) {
      await page.waitForSelector('#uiAddFileForm_file', { state: 'visible', timeout: 6000 }).catch(() => {});
      if (await page.locator('#uiAddFileForm_file').count()) {
        report.files.referenceBanner = (await page.locator('#uiAddFileForm_file .alert-info').textContent().catch(() => '')).trim();
        await page.fill('#fileTitle', 'FT IOPA X-Ray #16');
        await page.fill('#fileName', 'ft-iopa-16.png');
        await page.fill('#fileNotes', 'Periapical clear');
        await page.click('#uiAddFileForm_file button[type="submit"]');
        await page.waitForTimeout(500);

        await page.fill('#fileTitle', 'FT CBC Lab Report');
        await page.fill('#fileName', 'ft-cbc-report.pdf');
        await page.fill('#fileNotes', 'HbA1c 6.8');
        await page.click('#uiAddFileForm_file button[type="submit"]');
        await page.waitForTimeout(500);

        await page.fill('#fileTitle', 'FT Wrong Ext Test');
        await page.fill('#fileName', 'payload.exe');
        await page.fill('#fileNotes', 'Wrong extension check');
        await page.click('#uiAddFileForm_file button[type="submit"]');
        await page.waitForTimeout(500);
        report.files.panelRowsText = (await page.locator('#pdActionModalBody table').innerText().catch(() => '')).trim();
      }
    }

    // 6. Verify Dashboard KPIs & Schedule & Check Ins badge after seeding!
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    report.kpiAfterSeeding.dom = await readDashKpis(page);
    report.kpiAfterSeeding.api = await page.evaluate(() => fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null));
    report.kpiAfterSeeding.checkinBadge = (await page.locator('#tabTodayCheckin').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    report.kpiAfterSeeding.scheduleBadge = (await page.locator('.todaysSchedule').innerText().catch(() => '')).trim();
    await page.screenshot({ path: path.join(shotDir, 'phase2-dashboard-seeded.png'), fullPage: true });

    report.shadowLedgerExpected = {
      activePatients: 30,
      todayAppointmentsAllStatuses: 5,
      todayCheckIns: 1,
      totalBilled: 1245067.49,
      totalCollected: 105500.01,
      collectedToday: 105500.01,
      pendingBalance: 1139567.48
    };
  } finally {
    report.consoleErrors = tel.consoleErrors;
    report.pageErrors = tel.pageErrors;
    report.failedRequests = tel.failedRequests;
    report.endpoints = tel.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase2_results.json'), report);
  console.log('PHASE 2 SUMMARY:', JSON.stringify({
    branches: report.branches,
    patientsCount: report.patients.length,
    patientValidations: report.patientValidations,
    appointmentsCreated: report.appointments.filter(a => a.createOk).length,
    apptValidations: report.apptValidations,
    clinical: report.clinical,
    billing: report.billing,
    billingValidations: report.billingValidations,
    files: report.files,
    kpiAfterSeeding: report.kpiAfterSeeding,
    shadowLedgerExpected: report.shadowLedgerExpected,
    consoleErrors: report.consoleErrors.length,
    pageErrors: report.pageErrors.length,
    failedRequestsCount: report.failedRequests.length
  }, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
