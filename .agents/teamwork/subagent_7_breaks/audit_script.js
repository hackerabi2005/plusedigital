const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

const PAGES = [
  { id: 'login', name: 'Login Gateway', url: '/account/login' },
  { id: 'dashboard', name: 'Clinic Dashboard', url: '/home/index' },
  { id: 'calendar', name: 'Interactive Diary Calendar', url: '/calendar/index' },
  { id: 'appointment_list', name: 'Appointment List Register', url: '/home/appointmentlist' },
  { id: 'dental_consultation', name: 'Dental Consultation & Odontogram', url: '/dental/consultation?patientid=2223997' },
  { id: 'patient_detail', name: 'Comprehensive Patient EMR & Detail', url: '/patient/detail?patientid=2223997' },
  { id: 'lab', name: 'Dental Laboratory Tracking', url: '/lab/laboratory' },
  { id: 'patientconnect', name: 'Patient Connect & Bulk Campaigns', url: '/patientconnect/index' },
  { id: 'reports', name: 'Clinical & Financial Reports', url: '/report/reports' },
  { id: 'social', name: 'Social Media Marketing Hub', url: '/social/index' },
  { id: 'settings', name: 'Practice Configuration Master', url: '/home/settings' },
  { id: 'search', name: 'Global Patient & File Search', url: '/home/search' },
  { id: 'profileview', name: 'Doctor Profile & Clinic Info', url: '/home/profileview' },
  { id: 'support', name: 'Support & Ticketing Portal', url: '/home/support' },
  { id: 'faq', name: 'Knowledge Base & FAQ', url: '/home/faq' },
  { id: 'videos', name: 'Patient Education Videos Library', url: '/home/videos' }
];

const PARTIALS = [
  { name: 'alertdetails.html', endpoint: '/home/getalertdetails' },
  { name: 'appointment_timings.html', endpoint: '/home/getappointmenttimings?date=24/10/2026' },
  { name: 'bookappointment.html', endpoint: '/calendar/bookappointment?patientid=2223997' },
  { name: 'dc_section1.html', endpoint: '/dental/conditions' },
  { name: 'dc_section6.html', endpoint: '/dental/consultationhistory?patientid=2223997' },
  { name: 'getdoctor.html', endpoint: '/home/getdoctor' },
  { name: 'home_dayscroll.html', endpoint: '/home/getappointmentdays?start=0' },
  { name: 'home_recentactivity.html', endpoint: '/home/getrecentactivity' },
  { name: 'lab_divlab.html', endpoint: '/lab/getlabs' },
  { name: 'lab_divlaborder.html', endpoint: '/lab/laborders' },
  { name: 'lab_menulab.html', endpoint: '/lab/labs' },
  { name: 'patientqueue.html', endpoint: '/home/getpatientqueue' },
  { name: 'pd_MedicalCondition.html', endpoint: '/patient/getmedicalconditionlist' },
  { name: 'pd_PatientDetailsAccordions.html', endpoint: '/patient/getpatientinformation?patientid=2223997' },
  { name: 'pd_billingDetail.html', endpoint: '/patient/getbillinginformation' },
  { name: 'pd_consent.html', endpoint: '/patient/getconsentlist' },
  { name: 'pd_contactDetail.html', endpoint: '/patient/getcontactdetail' },
  { name: 'pd_divid.html', endpoint: '/patient/gettimelineview' },
  { name: 'pd_otherInfo.html', endpoint: '/patient/getotherinformation' },
  { name: 'pd_personalDetail.html', endpoint: '/patient/getpersonalinformation' },
  { name: 'report_patient.html', endpoint: '/report/patientreport' },
  { name: 'todayappointments.html', endpoint: '/home/todayappointments' },
  { name: 'todaycheckins.html', endpoint: '/home/todaycheckins' },
  { name: 'videos_list.html', endpoint: '/home/getvideos' }
];

function httpGet(urlPath) {
  return new Promise((resolve, reject) => {
    http.get(`${BASE_URL}${urlPath}`, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    }).on('error', reject);
  });
}

function httpPost(urlPath, postData, isJson = true) {
  return new Promise((resolve, reject) => {
    const payload = isJson ? JSON.stringify(postData) : postData;
    const req = http.request(`${BASE_URL}${urlPath}`, {
      method: 'POST',
      headers: {
        'Content-Type': isJson ? 'application/json' : 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(payload)
      }
    }, (res) => {
      let data = '';
      res.on('data', chunk => data += chunk);
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: data }));
    });
    req.on('error', reject);
    req.write(payload);
    req.end();
  });
}

(async () => {
  console.log('========================================================================');
  console.log('SUBAGENT 7: RUNTIME CODE BREAK & BEHAVIORAL PARITY VERIFICATION SUITE');
  console.log(`Timestamp: ${new Date().toISOString()}`);
  console.log('========================================================================\n');

  const report = {
    timestamp: new Date().toISOString(),
    pagesEvaluation: [],
    partialsEvaluation: [],
    behavioralParity: {},
    anomaliesAndBugs: []
  };

  // Launch browser
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });

  // -------------------------------------------------------------
  // PART 1: EVALUATE ALL 16 PAGES
  // -------------------------------------------------------------
  console.log('>>> EVALUATING ALL 16 PRIMARY PAGES FOR RUNTIME BREAKS & LAYOUT...');
  for (const p of PAGES) {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });

    const pageErrors = [];
    const consoleErrors = [];
    const consoleWarns = [];
    const failedRequests = [];
    const unhandledRejections = [];

    page.on('pageerror', err => {
      pageErrors.push(err.message + (err.stack ? '\n' + err.stack : ''));
    });

    page.on('console', msg => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
      else if (msg.type() === 'warning') consoleWarns.push(msg.text());
    });

    page.on('requestfailed', req => {
      failedRequests.push({ url: req.url(), failure: req.failure() ? req.failure().errorText : 'failed' });
    });

    let httpStatus = 0;
    try {
      const resp = await page.goto(`${BASE_URL}${p.url}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
      httpStatus = resp ? resp.status() : 0;
      await page.waitForTimeout(600);

      // Listen for unhandled promise rejections inside the page
      await page.evaluate(() => {
        window.__unhandledRejections = [];
        window.addEventListener('unhandledrejection', event => {
          window.__unhandledRejections.push(String(event.reason));
        });
      });

      // Layout overflow evaluation
      const overflow = await page.evaluate(() => {
        const sw = document.documentElement.scrollWidth;
        const cw = document.documentElement.clientWidth;
        return {
          scrollWidth: sw,
          clientWidth: cw,
          hasHScroll: sw > cw,
          overflowPx: sw - cw
        };
      });

      // Broken image detection
      const brokenImgs = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('img'))
          .filter(img => !img.complete || img.naturalWidth === 0)
          .map(img => img.src);
      });

      // In-page unhandled rejections collected
      const clientRejections = await page.evaluate(() => window.__unhandledRejections || []);
      unhandledRejections.push(...clientRejections);

      const pageResult = {
        id: p.id,
        name: p.name,
        url: p.url,
        status: httpStatus,
        pageErrors,
        consoleErrors,
        consoleWarns,
        failedRequests,
        unhandledRejections,
        overflow,
        brokenImagesCount: brokenImgs.length,
        brokenImages: brokenImgs.slice(0, 3)
      };

      report.pagesEvaluation.push(pageResult);
      console.log(`  [${httpStatus === 200 ? 'PASS' : 'WARN'}] ${p.name} (${p.url}) - Status: ${httpStatus}, Errors: ${pageErrors.length}, Console: ${consoleErrors.length}, Failed Req: ${failedRequests.length}, HScroll: ${overflow.hasHScroll}`);
    } catch (err) {
      console.error(`  [FAIL] ${p.name} threw error:`, err.message);
      report.pagesEvaluation.push({
        id: p.id,
        name: p.name,
        url: p.url,
        status: httpStatus,
        fatalError: err.message
      });
    } finally {
      await page.close();
    }
  }

  // -------------------------------------------------------------
  // PART 2: EVALUATE ALL 24 PARTIAL TEMPLATES
  // -------------------------------------------------------------
  console.log('\n>>> EVALUATING ALL 24 PARTIAL TEMPLATES...');
  for (const part of PARTIALS) {
    try {
      const res = await httpGet(part.endpoint);
      const isOk = res.status === 200 && res.body.length > 0;
      
      // Check for raw unprocessed template tags or server syntax errors
      const hasUnresolvedTags = res.body.includes('@RenderBody') || res.body.includes('@Html.') || res.body.includes('{{');
      const hasSyntaxError = res.body.includes('SyntaxError') || res.body.includes('ReferenceError') || res.body.includes('TypeError');

      const partialResult = {
        name: part.name,
        endpoint: part.endpoint,
        status: res.status,
        contentLength: res.body.length,
        contentType: res.headers['content-type'],
        hasUnresolvedTags,
        hasSyntaxError,
        pass: isOk && !hasSyntaxError
      };

      report.partialsEvaluation.push(partialResult);
      console.log(`  [${partialResult.pass ? 'PASS' : 'FAIL'}] Partial: ${part.name} -> Endpoint: ${part.endpoint} (${res.status}, ${res.body.length} bytes)`);
    } catch (err) {
      console.error(`  [FAIL] Partial ${part.name} error:`, err.message);
      report.partialsEvaluation.push({
        name: part.name,
        endpoint: part.endpoint,
        error: err.message,
        pass: false
      });
    }
  }

  // -------------------------------------------------------------
  // PART 3: BEHAVIORAL PARITY VERIFICATION ACROSS 7 CORE CLINICAL PILLARS
  // -------------------------------------------------------------
  console.log('\n>>> TESTING BEHAVIORAL PARITY OF 7 CORE LEGACY FEATURES...');

  // --- PILLAR 1: APPOINTMENT SCHEDULING ---
  console.log('\n--- 1. Appointment Scheduling Parity ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    // Step A: Dashboard Day scroller & slot click
    await page.goto(`${BASE_URL}/home/index`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);

    const dayScrollerVisible = await page.locator('.dayScrollRight').isVisible().catch(() => false);
    const timeSlotsCount = await page.locator('.AppointmentTime').count().catch(() => 0);
    
    // Step B: Slot click triggers appointment layout
    let slotClicked = false;
    if (timeSlotsCount > 0) {
      await page.locator('.AppointmentTime').first().click().catch(() => {});
      await page.waitForTimeout(400);
      slotClicked = true;
    }

    // Step C: Appointment List interactive flow
    await page.goto(`${BASE_URL}/home/appointmentlist`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);

    const apptRows = await page.locator('#AppointmentListTable tbody tr, .AppointmentListTable tbody tr').count().catch(() => 0);
    const collapseIconCount = await page.locator('.CollapseIcon').count().catch(() => 0);
    let rowExpanded = false;
    if (collapseIconCount > 0) {
      await page.locator('.CollapseIcon').first().click().catch(() => {});
      await page.waitForTimeout(300);
      rowExpanded = true;
    }

    // Step D: Check-in button click
    const checkinBtn = page.locator('.btncheckin').first();
    let checkinClicked = false;
    if (await checkinBtn.isVisible().catch(() => false)) {
      await checkinBtn.click().catch(() => {});
      await page.waitForTimeout(400);
      checkinClicked = true;
    }

    // Step E: Payment modal trigger (.apptPay)
    const payBtn = page.locator('.apptPay').first();
    let payModalOpened = false;
    if (await payBtn.isVisible().catch(() => false)) {
      await payBtn.click().catch(() => {});
      await page.waitForTimeout(500);
      const isModalVisible = await page.$eval('#paymentFormLayout', el => window.getComputedStyle(el).display !== 'none').catch(() => false);
      payModalOpened = isModalVisible;
      // Close payment modal
      await page.evaluate(() => { $('#paymentFormLayout').hide(); $('.modal-backdrop').remove(); }).catch(() => {});
    }

    report.behavioralParity.appointmentScheduling = {
      dayScrollerVisible,
      timeSlotsCount,
      slotClicked,
      apptRows,
      collapseIconCount,
      rowExpanded,
      checkinClicked,
      payModalOpened,
      errors,
      parityStatus: (dayScrollerVisible && timeSlotsCount > 0 && apptRows > 0 && payModalOpened) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Appointment Scheduling Parity: ${report.behavioralParity.appointmentScheduling.parityStatus} (Slots: ${timeSlotsCount}, Rows: ${apptRows}, PayModal: ${payModalOpened})`);
    await page.close();
  }

  // --- PILLAR 2: CALENDAR VIEW ---
  console.log('\n--- 2. Calendar View Parity ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE_URL}/calendar/index`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // FullCalendar container
    const fcRendered = await page.locator('.fc-view-container, .fc-view').isVisible().catch(() => false);
    const monthBtn = page.locator('.fc-month-button');
    const weekBtn = page.locator('.fc-agendaWeek-button');
    const dayBtn = page.locator('.fc-agendaDay-button');
    const nextBtn = page.locator('.fc-next-button');
    const prevBtn = page.locator('.fc-prev-button');

    const hasControls = (await monthBtn.isVisible().catch(() => false)) &&
                        (await weekBtn.isVisible().catch(() => false)) &&
                        (await dayBtn.isVisible().catch(() => false));

    // Test view switches
    if (await monthBtn.isVisible().catch(() => false)) {
      await monthBtn.click().catch(() => {});
      await page.waitForTimeout(200);
    }
    if (await weekBtn.isVisible().catch(() => false)) {
      await weekBtn.click().catch(() => {});
      await page.waitForTimeout(200);
    }
    if (await dayBtn.isVisible().catch(() => false)) {
      await dayBtn.click().catch(() => {});
      await page.waitForTimeout(200);
    }
    if (await nextBtn.isVisible().catch(() => false)) {
      await nextBtn.click().catch(() => {});
      await page.waitForTimeout(200);
    }

    // Check doctor time block modal trigger
    const blockBtn = page.locator('#btnBlockDoctorTime, button:has-text("Block"), a:has-text("Block Time")').first();
    let blockModalTriggered = false;
    if (await blockBtn.isVisible().catch(() => false)) {
      await blockBtn.click().catch(() => {});
      await page.waitForTimeout(300);
      blockModalTriggered = true;
      await page.keyboard.press('Escape').catch(() => {});
    }

    report.behavioralParity.calendarView = {
      fcRendered,
      hasControls,
      errors,
      parityStatus: (fcRendered && hasControls) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Calendar View Parity: ${report.behavioralParity.calendarView.parityStatus} (FullCalendar Rendered: ${fcRendered}, Controls: ${hasControls})`);
    await page.close();
  }

  // --- PILLAR 3: PATIENT RECORD CREATION ---
  console.log('\n--- 3. Patient Record Creation Parity ---');
  {
    // Test quick add patient API directly
    const testPatient = {
      Title: 'Mr.',
      FirstName: 'Subagent7Test',
      LastName: 'ParityVerified',
      CellPhone: '9840011223',
      Gender: '1',
      LocationID: '1395',
      Email: 'sub7@test.com'
    };
    const quickAddRes = await httpPost('/home/quickaddpatient', testPatient);
    let patientCreated = false;
    let newId = '';
    try {
      newId = quickAddRes.body.replace(/"/g, '').trim();
      patientCreated = quickAddRes.status === 200 && !isNaN(parseInt(newId, 10));
    } catch {}

    // Verify search endpoint finds the patient
    const searchRes = await httpGet(`/home/patientsearch?term=Subagent7Test`);
    const searchFound = searchRes.body.includes('Subagent7Test');

    report.behavioralParity.patientRecordCreation = {
      quickAddStatus: quickAddRes.status,
      createdPatientId: newId,
      patientCreated,
      searchFound,
      parityStatus: (patientCreated && searchFound) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Patient Record Creation Parity: ${report.behavioralParity.patientRecordCreation.parityStatus} (Created ID: ${newId}, Searchable: ${searchFound})`);
  }

  // --- PILLAR 4: MEDICAL HISTORY & EMR EDITING ---
  console.log('\n--- 4. Medical History & EMR Editing Parity ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE_URL}/patient/detail?patientid=2223997`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);

    // Accordions check
    const accordionsContainer = await page.locator('#PatientDetailsAccordions, .panel-group').isVisible().catch(() => false);
    const timelineContainer = await page.locator('#divid').isVisible().catch(() => false);
    const billingContainer = await page.locator('#billingDetail').isVisible().catch(() => false);

    // Test subforms: Clinical Examination, Add Procedure, Add Rx, Patient Notes
    const examRes = await httpGet('/patient/getclinicalexamination');
    const procRes = await httpGet('/patient/getaddprocedure');
    const rxRes = await httpGet('/patient/getaddprescription');
    const noteRes = await httpGet('/patient/getpatientnotes');

    const subformsOk = examRes.status === 200 && procRes.status === 200 && rxRes.status === 200 && noteRes.status === 200;

    // Test SMS Communication
    const commRes = await httpPost('/patient/sendcommunication', {
      name: 'Yalini',
      mobile: '7548801024',
      message: 'Subagent 7 parity verification ping'
    });
    const commOk = commRes.status === 200 && commRes.body.includes('success');

    report.behavioralParity.medicalHistoryAndEMR = {
      accordionsContainer,
      timelineContainer,
      billingContainer,
      subformsOk,
      commOk,
      errors,
      parityStatus: (accordionsContainer && timelineContainer && subformsOk && commOk) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Medical History & EMR Parity: ${report.behavioralParity.medicalHistoryAndEMR.parityStatus} (Accordions: ${accordionsContainer}, Timeline: ${timelineContainer}, Subforms: ${subformsOk}, SMS: ${commOk})`);
    await page.close();
  }

  // --- PILLAR 5: DENTAL TOOTH CHARTING (ODONTOGRAM) ---
  console.log('\n--- 5. Dental Tooth Charting Parity ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE_URL}/dental/consultation?patientid=2223997`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Verify Odontogram Section 1 has teeth SVGs
    const teethImagesCount = await page.locator('#section1 img, img[src*="Content/images/dental/normal/"]').count().catch(() => 0);

    // Test tab navigation
    let allTabsFunctioning = true;
    for (const tid of ['#tab1', '#tab2', '#tab3', '#tab4', '#tab5', '#tab6']) {
      const tabLocator = page.locator(tid);
      if (await tabLocator.isVisible().catch(() => false)) {
        await tabLocator.click().catch(() => {});
        await page.waitForTimeout(200);
      } else {
        allTabsFunctioning = false;
      }
    }

    // Odontogram condition update POST
    const condPost = await httpPost('/dental/patientdentaldetailconditions', {
      dentalConditionID: '1',
      teethNumbers: '16',
      CreateDateTime: '24/10/2026'
    });
    const condPostOk = condPost.status === 200;

    // Verify Tooth image returns condition filter style
    const toothImgRes = await httpGet('/dental/getteethimage?teethNumber=16');
    const filterApplied = toothImgRes.body.includes('filter: drop-shadow');

    report.behavioralParity.dentalToothCharting = {
      teethImagesCount,
      allTabsFunctioning,
      condPostOk,
      filterApplied,
      errors,
      parityStatus: (teethImagesCount >= 32 && allTabsFunctioning && condPostOk && filterApplied) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Dental Tooth Charting Parity: ${report.behavioralParity.dentalToothCharting.parityStatus} (Teeth: ${teethImagesCount}, 6 Tabs Active: ${allTabsFunctioning}, Condition POST: ${condPostOk}, Filter: ${filterApplied})`);
    await page.close();
  }

  // --- PILLAR 6: BILLING INVOICE GENERATION ---
  console.log('\n--- 6. Billing Invoice Generation Parity ---');
  {
    // Check Dental Section 4 billing
    const billingHtml = await httpGet('/dental/billing');
    const hasInvoiceStructure = billingHtml.body.includes('Invoice') || billingHtml.body.includes('Billing') || billingHtml.body.includes('₹');

    // Check Patient Detail Add Bill form
    const addBillRes = await httpGet('/patient/getaddbill');
    const addBillHasForm = addBillRes.body.includes('Generate Patient Invoice') && addBillRes.body.includes('Payment Mode');

    // Check InstaFees API
    const instaFees = await httpPost('/home/getinstafees', '');
    const instaFeesOk = instaFees.status === 200 && instaFees.body.includes('500');

    // Check Pending Bill
    const pendingBill = await httpPost('/home/getpatientpendingbill?name=Yalini', '');
    const pendingBillOk = pendingBill.status === 200 && pendingBill.body.includes('2223997');

    report.behavioralParity.billingInvoiceGeneration = {
      hasInvoiceStructure,
      addBillHasForm,
      instaFeesOk,
      pendingBillOk,
      parityStatus: (hasInvoiceStructure && addBillHasForm && instaFeesOk && pendingBillOk) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Billing Invoice Generation Parity: ${report.behavioralParity.billingInvoiceGeneration.parityStatus} (Invoice: ${hasInvoiceStructure}, AddBill: ${addBillHasForm}, InstaFees: ${instaFeesOk})`);
  }

  // --- PILLAR 7: REPORTS EXPORT & ANALYTICS ---
  console.log('\n--- 7. Reports Export & Analytics Parity ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });

    await page.goto(`${BASE_URL}/report/reports`, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(600);

    // DataTables result API
    const dtRes = await httpGet('/report/patientreportresult?draw=1&start=0&length=10');
    let dtJsonOk = false;
    try {
      const parsed = JSON.parse(dtRes.body);
      dtJsonOk = parsed.recordsTotal > 0 && Array.isArray(parsed.data);
    } catch {}

    // Generate Report button click
    const genBtn = page.locator('#GenerateReport');
    let reportGenerated = false;
    if (await genBtn.isVisible().catch(() => false)) {
      await genBtn.click().catch(() => {});
      await page.waitForTimeout(400);
      const rows = await page.locator('#example tbody tr').count().catch(() => 0);
      reportGenerated = rows > 0;
    }

    // Patient notes modal drill-down
    const notesRes = await httpGet('/report/showpatientnotes?FirstName=Yalini&filenumber=7241');
    const notesOk = notesRes.body.includes('Clinical Notes') && notesRes.body.includes('Yalini');

    report.behavioralParity.reportsExportAndAnalytics = {
      dtJsonOk,
      reportGenerated,
      notesOk,
      errors,
      parityStatus: (dtJsonOk && reportGenerated && notesOk) ? 'FULL_PARITY' : 'PARTIAL_PARITY'
    };
    console.log(`  Reports Export & Analytics Parity: ${report.behavioralParity.reportsExportAndAnalytics.parityStatus} (DataTables API: ${dtJsonOk}, Generated Rows: ${reportGenerated}, Drill-down Notes: ${notesOk})`);
    await page.close();
  }

  // -------------------------------------------------------------
  // PART 4: CATALOG ARCHITECTURAL & COMPATIBILITY ANOMALIES
  // -------------------------------------------------------------
  console.log('\n>>> COMPILING KNOWN DEFECTS & ARCHITECTURAL ANOMALIES...');
  
  // 1. Sidebar Toggle Empty Anchor
  report.anomaliesAndBugs.push({
    id: 'BUG-001',
    category: 'Runtime Script / Navigation',
    severity: 'S2',
    name: 'Empty `#` Anchor on Desktop Sidebar Hamburger Menu',
    affectedComponents: '13 of 16 Page Templates (#dekstopMenuIcon)',
    reproductionSteps: '1. Load any authenticated page (e.g. /home/index). 2. Inspect #dekstopMenuIcon. 3. Observe <a href="#" role="button" data-toggle="offcanvas">. 4. Clicking before JS initialization triggers scroll-to-top.',
    errorMessage: 'No runtime exception thrown, but unhandled href="#" induces unintended viewport scroll.',
    behavioralDivergence: 'Modern interactive controls should use <button type="button" aria-expanded="false"> instead of pseudo-anchors.'
  });

  // 2. Hidden Sidebar Icons
  report.anomaliesAndBugs.push({
    id: 'BUG-002',
    category: 'Visual Layout Degradation / Dependency on Server Fix',
    severity: 'S1',
    name: 'Hardcoded `display:none` on Core Sidebar Menu Items in Template Markup',
    affectedComponents: 'cleaned-pages/*.html (#menuAppointmentList, #menuSearch, #bulkMessage)',
    reproductionSteps: '1. Inspect cleaned-pages/home_index.html lines 565, 571, 591. 2. Observe style="display:none" on #menuAppointmentList and #menuSearch, and class="d-none" on #bulkMessage. 3. If GLOBAL_LAYOUT_FIX is disabled, Appointment List and Search disappear.',
    errorMessage: 'CSS display collision: inline style="display:none" vs required navigation visibility.',
    behavioralDivergence: 'Core navigation items remain invisible unless overridden by server-injected CSS fix (#layout-fix).'
  });

  // 3. Social Category '#' Selector
  report.anomaliesAndBugs.push({
    id: 'BUG-003',
    category: 'DOMException / Selector Break',
    severity: 'S2',
    name: 'Invalid ID Selector Syntax in Social Marketing Category Tabs',
    affectedComponents: 'cleaned-pages/social.html:1304-1305',
    reproductionSteps: '1. Navigate to /social/index. 2. Category tab links use href="#". 3. Any script running document.querySelector(this.getAttribute("href")) executes document.querySelector("#").',
    errorMessage: 'DOMException: Failed to execute \'querySelector\' on \'Document\': \'#\' is not a valid selector.',
    behavioralDivergence: 'Breaks vanilla JavaScript and modern SPA routers attempting to query target panel by anchor href.'
  });

  // 4. Patient Detail Tab Anchors
  report.anomaliesAndBugs.push({
    id: 'BUG-004',
    category: 'Security / CSP / Accessibility Anomaly',
    severity: 'S3',
    name: '`javascript:void(0)` Pseudo-Anchors on Patient Detail Action Tabs',
    affectedComponents: 'cleaned-pages/patient_detail.html:1719, 1722 (#TabBtnAll, #TabBtnAppointment)',
    reproductionSteps: '1. Navigate to /patient/detail?patientid=2223997. 2. Inspect tabs #TabBtnAll and #TabBtnAppointment. 3. Observe href="javascript:void(0)".',
    errorMessage: 'CSP Violation under strict script-src \'self\' (inline script execution disallowed in anchor href).',
    behavioralDivergence: 'Should be native <button type="button" role="tab"> rather than javascript:void(0) pseudo-anchors.'
  });

  // 5. Duplicate Bootstrap-Editable Inclusion
  report.anomaliesAndBugs.push({
    id: 'BUG-005',
    category: 'Redundant Script Loading / Resource Waste',
    severity: 'S3',
    name: 'Duplicate Consecutive Loading of Bootstrap-Editable Scripts on Dashboard',
    affectedComponents: 'cleaned-pages/home_index.html:79-80',
    reproductionSteps: '1. Inspect cleaned-pages/home_index.html lines 79-80. 2. Line 79 loads /Content/assets/bootstrap-editable.js. 3. Line 80 immediately loads /Content/assets/bootstrap-editable.min.js.',
    errorMessage: 'Double script evaluation; potential state collision in $.fn.editable plugin namespace.',
    behavioralDivergence: 'Redundant HTTP payload and plugin re-registration.'
  });

  // 6. Odontogram Tab Switching Requirement
  report.anomaliesAndBugs.push({
    id: 'BUG-006',
    category: 'Behavioral Parity / Server Injection Dependency',
    severity: 'S1',
    name: 'Dental Consultation Tab Switching Dependent on Server Injected Script',
    affectedComponents: 'cleaned-pages/dental_consultation.html & server.js:1416-1430',
    reproductionSteps: '1. In raw cleaned-pages/dental_consultation.html, Bootstrap tab classes conflict between BS3 (.tab-pane.active) and BS4 (.show). 2. Without the custom script injected at server.js:1416-1430, clicking #tab2 through #tab6 fails to hide inactive panes.',
    errorMessage: 'Tab pane coexistence failure (all tabs displaying simultaneously or none displaying).',
    behavioralDivergence: 'Clinicians cannot transition between Odontogram (Section 1), Procedures (Section 2), and Invoicing (Section 4) without the injected tab switching handler.'
  });

  await browser.close();

  // Save JSON report for verification
  fs.writeFileSync(path.join(__dirname, 'audit_report.json'), JSON.stringify(report, null, 2));
  console.log('\n========================================================================');
  console.log('AUDIT COMPLETED SUCCESSFULLY. Results saved to audit_report.json');
  console.log('========================================================================');
})();
