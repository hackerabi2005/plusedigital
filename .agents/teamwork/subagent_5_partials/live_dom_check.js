const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });

  console.log('Testing live rendered DOM of pages hosting partials:');

  // 1. Home page with todayappointments, todaycheckins, dayscroll, recentactivity
  await page.goto('http://localhost:3000/home/index', { waitUntil: 'networkidle' });
  const homeData = await page.evaluate(() => {
    return {
      dayScroll: !!document.querySelector('.DayScrollItem'),
      dayScrollCount: document.querySelectorAll('.DayScrollItem').length,
      recentActivity: !!document.querySelector('#recentActivityTable'),
      recentActivityHeight: document.querySelector('#recentActivityTable') ? window.getComputedStyle(document.querySelector('#recentActivityTable')).height : null,
      todayAppt: !!document.querySelector('.heading_todayappointment'),
      todayCheckin: !!document.querySelector('#todayCheckin')
    };
  });
  console.log('Home Page Partials Live Render:', homeData);

  // 2. Dental consultation with dc_section1, dc_section6
  await page.goto('http://localhost:3000/dental/consultation?patientid=2223997', { waitUntil: 'networkidle' });
  const dentalData = await page.evaluate(() => {
    const teeth = document.querySelectorAll('.tooth');
    const btnSelect = document.querySelectorAll('.btn-select-circle');
    const textareas = [
      document.querySelector('#consultationNotes'),
      document.querySelector('#consultationadvice'),
      document.querySelector('#consultationonexamination')
    ].filter(Boolean);

    return {
      teethCount: teeth.length,
      btnSelectCount: btnSelect.length,
      textareaZIndexes: textareas.map(t => ({
        id: t.id,
        zIndex: window.getComputedStyle(t).zIndex,
        position: window.getComputedStyle(t).position
      }))
    };
  });
  console.log('Dental Consultation Partials Live Render:', dentalData);

  // 3. Patient detail with pd_PatientDetailsAccordions, pd_divid, etc.
  await page.goto('http://localhost:3000/patient/detail?patientid=2223997', { waitUntil: 'networkidle' });
  const patientData = await page.evaluate(() => {
    return {
      accordions: !!document.querySelector('#patientDetailsAccordions'),
      duplicateIdsDesktopActionButtons: document.querySelectorAll('#desktopActionButtons').length,
      duplicateIdsConsentModal: document.querySelectorAll('#consentModal').length,
      editBtnClasses: Array.from(document.querySelectorAll('[class*="edit-btn:hover"]')).length
    };
  });
  console.log('Patient Detail Partials Live Render:', patientData);

  // 4. Lab with lab_divlab, lab_divlaborder
  await page.goto('http://localhost:3000/lab/laboratory', { waitUntil: 'networkidle' });
  const labData = await page.evaluate(() => {
    return {
      ordertable: !!document.querySelector('#ordertable'),
      popuporderedit: document.querySelectorAll('#popuporderedit').length,
      pLab: document.querySelectorAll('#pLab').length
    };
  });
  console.log('Laboratory Partials Live Render:', labData);

  await browser.close();
})();
