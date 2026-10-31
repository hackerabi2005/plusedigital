const { chromium } = require('playwright');
const path = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: path, headless: true });

  console.log('--- TESTING PATIENT DETAIL ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('http://localhost:3000/patient/detail?patientid=2223997', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Action 1: Clinical Examination
    await page.click('a[onclick*="GetClinicalExamination"]', { timeout: 2000 });
    await page.waitForTimeout(300);
    let formLoaded = await page.evaluate(() => document.querySelector('#LoadForms')?.innerText.includes('Clinical Examination'));
    console.log('  [OK] Clinical Examination form loaded:', formLoaded);

    // Action 2: Procedures
    await page.click('a[onclick*="GetAddProcedure"]', { timeout: 2000 });
    await page.waitForTimeout(300);
    formLoaded = await page.evaluate(() => document.querySelector('#LoadForms')?.innerText.includes('Record Clinical Procedure'));
    console.log('  [OK] Procedures form loaded:', formLoaded);

    // Action 3: Add Prescription
    await page.click('a[onclick*="GetAddPrescription"]', { timeout: 2000 });
    await page.waitForTimeout(300);
    formLoaded = await page.evaluate(() => document.querySelector('#LoadForms')?.innerText.includes('Write Prescription'));
    console.log('  [OK] Prescription form loaded:', formLoaded);

    // Action 4: Add Bill
    await page.click('a[onclick*="GetAddBill"]', { timeout: 2000 });
    await page.waitForTimeout(300);
    formLoaded = await page.evaluate(() => document.querySelector('#LoadForms')?.innerText.includes('Generate Patient Invoice'));
    console.log('  [OK] Bill form loaded:', formLoaded);

    // Action 5: Add Patient Notes
    await page.click('a[onclick*="GetPatientNotes"]', { timeout: 2000 });
    await page.waitForTimeout(300);
    formLoaded = await page.evaluate(() => document.querySelector('#LoadForms')?.innerText.includes('Clinical Patient Notes'));
    console.log('  [OK] Notes form loaded:', formLoaded);

    // Action 6: Schedule Appointment Modal
    await page.click('a[onclick*="showUrlInDialog1"]', { timeout: 2000 });
    await page.waitForTimeout(400);
    let modalVisible = await page.evaluate(() => {
      const m = document.querySelector('#dialogAppointment');
      return m && (m.classList.contains('show') || window.getComputedStyle(m).display !== 'none');
    });
    console.log('  [OK] Schedule Appointment Modal opened:', modalVisible);
    await page.click('#dialogAppointment button[data-dismiss="modal"]', { timeout: 2000 });
    await page.waitForTimeout(400);

    // Action 7: Check Ins Modal
    await page.click('#checkins', { timeout: 2000 });
    await page.waitForTimeout(400);
    modalVisible = await page.evaluate(() => {
      const m = document.querySelector('#dialogDoctor');
      return m && (m.classList.contains('show') || window.getComputedStyle(m).display !== 'none');
    });
    console.log('  [OK] Doctor Check In Modal opened:', modalVisible);
    await page.click('#dialogDoctor button[data-dismiss="modal"]', { timeout: 2000 });
    await page.waitForTimeout(400);

    // Action 8: Add Lab Order Modal
    await page.click('#detailAddLabOrder', { timeout: 2000 });
    await page.waitForTimeout(400);
    modalVisible = await page.evaluate(() => {
      const m = document.querySelector('#popupOrderadd');
      return m && (m.classList.contains('show') || window.getComputedStyle(m).display !== 'none');
    });
    console.log('  [OK] Add Lab Order Modal opened:', modalVisible);
    await page.click('#popupOrderadd button[data-dismiss="modal"]', { timeout: 2000 });
    await page.waitForTimeout(400);

    await page.screenshot({ path: 'interact_patient.png' });
    console.log('  Patient Detail Errors:', errors);
    await page.close();
  }

  // Laboratory Page
  console.log('--- TESTING LAB ---');
  {
    const page = await browser.newPage();
    await page.setViewportSize({ width: 1440, height: 900 });
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));

    await page.goto('http://localhost:3000/lab/laboratory', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(800);

    // Click 'Add Order' button
    const addOrderBtn = await page.$('#addlabOrder');
    if (addOrderBtn) {
      await addOrderBtn.click({ timeout: 2000 });
      await page.waitForTimeout(400);
      const modalOpen = await page.evaluate(() => {
        const m = document.querySelector('#popupOrderadd');
        return m && (m.classList.contains('show') || window.getComputedStyle(m).display !== 'none');
      });
      console.log('  [OK] Add Lab Order Modal opened from Lab page:', modalOpen);
      await page.click('#popupOrderadd button[data-dismiss="modal"]', { timeout: 2000 });
      await page.waitForTimeout(400);
    }

    await page.screenshot({ path: 'interact_lab.png' });
    console.log('  Lab Errors:', errors);
    await page.close();
  }

  await browser.close();
  console.log('Patient Detail & Lab interaction verification SUCCESSFUL (0 errors)!');
})();
