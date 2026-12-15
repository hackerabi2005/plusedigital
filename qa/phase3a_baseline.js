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

async function auditAccountBaseline(browser, baseUrl, loginId, password, tag) {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);
  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');

  const out = {
    loginId,
    timestamp: istNow(),
    dashboard: {},
    storeSnapshot: null,
    handArithmetic: {},
    reports: {},
    patientConnect: {},
    patientsDetailCheck: [],
    crossDoctorLeakage: [],
    consoleErrors: [],
    pageErrors: [],
    failedRequests: []
  };

  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(700);
    await page.screenshot({ path: path.join(shotDir, `phase3a-${tag}-baseline-dash.png`), fullPage: true });

    // Read Dashboard DOM + KPI API + local-store full state
    out.dashboard = await page.evaluate(async () => {
      const kpisApi = await fetch('/api/dashboard/kpis').then(r => r.json()).catch(() => null);
      const actApi = await fetch('/api/dashboard/activity').then(r => r.json()).catch(() => null);
      const cells = Array.from(document.querySelectorAll('.ui-kpi-cell')).map(c => c.innerText.replace(/\s+/g, ' ').trim());
      const checkinBadge = (document.querySelector('#tabTodayCheckin')?.innerText || '').replace(/\s+/g, ' ').trim();
      const scheduleBadge = (document.querySelector('.todaysSchedule')?.innerText || '').trim();
      const scheduleRows = Array.from(document.querySelectorAll('#todayAppointment tr, #todayAppointment .ui-appt-row, #todayAppointment li, #todayAppointment .card')).map(e => e.innerText.replace(/\s+/g, ' ').trim());
      return {
        title: document.title,
        brandClinic: document.querySelector('.ui-brand-clinic')?.textContent?.trim() || '',
        cells,
        checkinBadge,
        scheduleBadge,
        scheduleText: (document.getElementById('todayAppointment')?.innerText || '').replace(/\s+/g, ' ').trim().slice(0, 600),
        scheduleRowsCount: scheduleRows.length,
        kpisApi: kpisApi ? { today: kpisApi.today, kpis: kpisApi.kpis } : null,
        actApi
      };
    });

    // Click Check Ins tab to compare badge vs rows
    await page.click('#tabTodayCheckin');
    await page.waitForTimeout(500);
    out.dashboard.checkinsTabText = (await page.locator('#todayCheckin').innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 600);

    // Fetch full store snapshot (read-only)
    const storeResp = await page.evaluate(() => fetch('/api/local-store').then(r => r.json()).catch(() => null));
    const st = storeResp?.state || {};
    out.storeSnapshot = {
      profile: st.profile || st.doctor || null,
      locations: st.locations || [],
      patients: (st.patients || []).map(p => ({
        id: p.id,
        fullName: p.fullName || `${p.firstName || ''} ${p.lastName || ''}`.trim(),
        mobile: p.cellPhone || p.mobile || '',
        active: p.active !== false && p.active !== 0,
        locationId: p.locationId || p.location || '',
        allergies: p.allergies || '',
        medicalHistory: p.medicalHistory || ''
      })),
      appointments: (st.appointments || []).map(a => ({
        id: a.id,
        patientId: a.patientId,
        patientName: a.patientName || '',
        date: a.date || a.startDate,
        time: a.time || a.startTime,
        status: a.status,
        locationId: a.locationId || ''
      })),
      checkins: st.checkins || [],
      patientBills: st.patientBills || {},
      patientFiles: st.patientFiles || {},
      patientPrescriptions: st.patientPrescriptions || {},
      patientConsultations: st.patientConsultations || {}
    };

    // Hand arithmetic over all bills (comparing active patients vs inactive patients, active bills vs voided bills)
    const ptMap = new Map(out.storeSnapshot.patients.map(p => [String(p.id), p]));
    const round2 = (n) => Math.round((Number(n || 0) + Number.EPSILON) * 100) / 100;
    const todayDmy = out.dashboard.kpisApi?.today || '';

    let allActiveBillsTotal = 0, allActiveBillsPaid = 0, allActiveBillsDue = 0;
    let activePtsBillsTotal = 0, activePtsBillsPaid = 0, activePtsBillsDue = 0;
    let inactivePtsBillsTotal = 0, inactivePtsBillsPaid = 0, inactivePtsBillsDue = 0;
    let voidedBillsCount = 0, voidedBillsAmount = 0;
    const billSummaryList = [];

    for (const [pid, bills] of Object.entries(out.storeSnapshot.patientBills || {})) {
      const pt = ptMap.get(String(pid));
      const ptActive = pt ? pt.active : true;
      for (const b of (Array.isArray(bills) ? bills : [])) {
        const isVoid = String(b.status || '').toLowerCase() === 'voided';
        const amt = Number(b.amount || 0);
        const paid = Number(b.paid || 0);
        const bal = Number(b.balance ?? Math.max(0, amt - paid));
        const paySum = round2((b.payments || []).reduce((s, py) => s + Number(py.amount || 0), 0));
        billSummaryList.push({
          patientId: pid,
          patientName: pt?.fullName || '(unknown)',
          patientActive: ptActive,
          billId: b.id,
          billNo: b.billNo || '',
          title: b.title || b.description || '',
          date: b.date,
          amount: amt,
          paid,
          balance: bal,
          paymentsSum: paySum,
          paymentsCount: (b.payments || []).length,
          status: b.status || ''
        });
        if (isVoid) {
          voidedBillsCount++;
          voidedBillsAmount = round2(voidedBillsAmount + amt);
        } else {
          allActiveBillsTotal = round2(allActiveBillsTotal + amt);
          allActiveBillsPaid = round2(allActiveBillsPaid + paid);
          allActiveBillsDue = round2(allActiveBillsDue + bal);
          if (ptActive) {
            activePtsBillsTotal = round2(activePtsBillsTotal + amt);
            activePtsBillsPaid = round2(activePtsBillsPaid + paid);
            activePtsBillsDue = round2(activePtsBillsDue + bal);
          } else {
            inactivePtsBillsTotal = round2(inactivePtsBillsTotal + amt);
            inactivePtsBillsPaid = round2(inactivePtsBillsPaid + paid);
            inactivePtsBillsDue = round2(inactivePtsBillsDue + bal);
          }
        }
      }
    }

    const activePtsCount = out.storeSnapshot.patients.filter(p => p.active).length;
    const inactivePtsCount = out.storeSnapshot.patients.filter(p => !p.active).length;
    out.handArithmetic = {
      activePatientsCount: activePtsCount,
      inactivePatientsCount: inactivePtsCount,
      totalPatientsCount: out.storeSnapshot.patients.length,
      allNonVoidedBills: { total: allActiveBillsTotal, paid: allActiveBillsPaid, due: allActiveBillsDue },
      activePatientsOnlyBills: { total: activePtsBillsTotal, paid: activePtsBillsPaid, due: activePtsBillsDue },
      inactivePatientsOnlyBills: { total: inactivePtsBillsTotal, paid: inactivePtsBillsPaid, due: inactivePtsBillsDue },
      voidedBills: { count: voidedBillsCount, amount: voidedBillsAmount },
      todayDateIst: todayDmy,
      bills: billSummaryList
    };

    // Check Reports (/report/reports) — Billing module & Patient module
    await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(shotDir, `phase3a-${tag}-baseline-reports.png`), fullPage: false });
    out.reports.initialText = (await page.locator('main, .content-wrapper, body').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 1200);
    // Switch to Billing report if select/tab exists
    const modSel = page.locator('#reportModule, select[name="module"], select#module').first();
    if (await modSel.count()) {
      const opts = await modSel.evaluate(s => Array.from(s.options).map(o => ({ val: o.value, text: o.textContent.trim() })));
      out.reports.modules = opts;
      const billOpt = opts.find(o => /bill/i.test(o.text) || /bill/i.test(o.val));
      if (billOpt) {
        await modSel.selectOption(billOpt.val);
        await page.waitForTimeout(600);
        out.reports.billingReportText = (await page.locator('main, #reportResult, table').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 1500);
      }
    }

    // Check Patient Connect
    await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);
    out.patientConnect.text = (await page.locator('main, body').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 900);

    // Check Profile page
    await page.goto(`${baseUrl}/home/profile`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(400);
    out.profilePageText = (await page.locator('main, body').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim().slice(0, 900);

    // Inspect first 3 patients (including any inactive patient) on Patient Detail!
    const samplePts = [
      ...out.storeSnapshot.patients.filter(p => !p.active).slice(0, 2),
      ...out.storeSnapshot.patients.filter(p => p.active).slice(0, 2)
    ];
    for (const sp of samplePts) {
      await page.goto(`${baseUrl}/patient/detail?patientid=${sp.id}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      const pdInfo = await page.evaluate(() => {
        const txt = document.body.innerText || '';
        return {
          title: document.title,
          deactBtnText: document.getElementById('btnDeactivatePatientAction')?.innerText?.trim() || '',
          billingText: document.getElementById('billingDetail')?.innerText?.replace(/\s+/g, ' ').trim().slice(0, 500) || '',
          hasNaN: /\bNaN\b/.test(txt),
          hasUndefined: /\bundefined\b/.test(txt),
          hasNull: /\bnull\b/.test(txt)
        };
      });
      out.patientsDetailCheck.push({ id: sp.id, name: sp.fullName, active: sp.active, ...pdInfo });
    }

    // Cross-doctor name leakage check
    const bodyAll = (out.dashboard.scheduleText + ' ' + out.reports.initialText + ' ' + out.patientConnect.text + ' ' + out.profilePageText);
    if (loginId === 'DG-1001' && /Karthik\s+Rao|Apex\s+Dental|QA\s+Dental\s+Clinic|Dr\.\s*QA\s*Tester/i.test(bodyAll)) {
      out.crossDoctorLeakage.push('Found foreign clinic/doctor name on DG-1001');
    }
    if (loginId === 'DG-1002' && /Priya\s+Nair|PearlSmile|QA\s+Dental\s+Clinic|Dr\.\s*QA\s*Tester/i.test(bodyAll)) {
      out.crossDoctorLeakage.push('Found foreign clinic/doctor name on DG-1002');
    }
  } finally {
    out.consoleErrors = tel.consoleErrors;
    out.pageErrors = tel.pageErrors;
    out.failedRequests = tel.failedRequests;
    await ctx.close();
  }
  return out;
}

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const legId = process.env.LEGACY_LOGIN || 'DG-1001';
  const legPw = process.env.LEGACY_PASSWORD;
  const empId = process.env.EMPTY_LOGIN || 'DG-1002';
  const empPw = process.env.EMPTY_PASSWORD;
  if (!legPw || !empPw) throw new Error('LEGACY_PASSWORD and EMPTY_PASSWORD required');

  const { browser, channel } = await launchBrowser();
  try {
    const dg1001 = await auditAccountBaseline(browser, baseUrl, legId, legPw, 'dg1001');
    const dg1002 = await auditAccountBaseline(browser, baseUrl, empId, empPw, 'dg1002');
    const result = { timestamp: istNow(), channel, dg1001, dg1002 };
    writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase3a_baseline.json'), result);
    console.log('=== PHASE 3A BASELINE SUMMARY ===');
    console.log(JSON.stringify({
      dg1001: {
        dashCells: dg1001.dashboard.cells,
        kpisApi: dg1001.dashboard.kpisApi,
        checkinBadge: dg1001.dashboard.checkinBadge,
        hand: {
          activePts: dg1001.handArithmetic.activePatientsCount,
          inactivePts: dg1001.handArithmetic.inactivePatientsCount,
          allNonVoided: dg1001.handArithmetic.allNonVoidedBills,
          activePtsOnly: dg1001.handArithmetic.activePatientsOnlyBills,
          inactivePtsOnly: dg1001.handArithmetic.inactivePatientsOnlyBills,
          voided: dg1001.handArithmetic.voidedBills
        },
        bills: dg1001.handArithmetic.bills,
        patientsDetailCheck: dg1001.patientsDetailCheck,
        leakage: dg1001.crossDoctorLeakage,
        errs: dg1001.consoleErrors.length + dg1001.pageErrors.length
      },
      dg1002: {
        dashCells: dg1002.dashboard.cells,
        kpisApi: dg1002.dashboard.kpisApi,
        checkinBadge: dg1002.dashboard.checkinBadge,
        hand: {
          activePts: dg1002.handArithmetic.activePatientsCount,
          inactivePts: dg1002.handArithmetic.inactivePatientsCount,
          allNonVoided: dg1002.handArithmetic.allNonVoidedBills,
          activePtsOnly: dg1002.handArithmetic.activePatientsOnlyBills,
          inactivePtsOnly: dg1002.handArithmetic.inactivePatientsOnlyBills,
          voided: dg1002.handArithmetic.voidedBills
        },
        patientsCount: dg1002.storeSnapshot.patients.length,
        leakage: dg1002.crossDoctorLeakage,
        errs: dg1002.consoleErrors.length + dg1002.pageErrors.length
      }
    }, null, 2));
  } finally {
    await browser.close();
  }
}

main().catch(err => { console.error(err); process.exit(1); });
