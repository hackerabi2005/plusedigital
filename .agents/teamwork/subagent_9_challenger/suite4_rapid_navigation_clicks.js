const { chromium } = require('playwright');
const fs = require('fs');

const CHROME_PATH = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

(async () => {
  console.log('=== SUITE 4: RAPID NAVIGATION & HIGH-FREQUENCY CLICK STRESS TEST ===\n');

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  const page = await browser.newPage();
  await page.setViewportSize({ width: 1280, height: 800 });

  const consoleErrors = [];
  const pageErrors = [];
  const requestFailures = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push({ text: msg.text(), location: msg.location() });
    }
  });

  page.on('pageerror', err => {
    pageErrors.push(err.message);
  });

  page.on('requestfailed', req => {
    requestFailures.push({ url: req.url(), failure: req.failure() ? req.failure().errorText : 'failed' });
  });

  const clickMetrics = [];

  // =========================================================================
  // Test 1: Rapid Page Navigation Blitz (16 Routes in rapid sequence)
  // =========================================================================
  console.log('--- TEST 1: RAPID NAVIGATION BLITZ ---');
  const routes = [
    '/home/index',
    '/calendar/index',
    '/dental/consultation?patientid=2223997',
    '/patient/detail?patientid=2223997',
    '/home/appointmentlist',
    '/lab/laboratory',
    '/patientconnect/index',
    '/report/reports',
    '/social/index',
    '/home/videos',
    '/home/settings',
    '/home/search',
    '/home/profileview',
    '/home/support',
    '/home/faq',
    '/home/index'
  ];

  const navStart = Date.now();
  for (const r of routes) {
    const t0 = Date.now();
    try {
      await page.goto(BASE_URL + r, { waitUntil: 'domcontentloaded', timeout: 5000 });
      const elapsed = Date.now() - t0;
      console.log(`  Navigated to ${r.padEnd(45)} in ${elapsed}ms`);
    } catch (e) {
      console.log(`  [FAIL] Failed navigation to ${r}: ${e.message}`);
    }
  }
  const totalNavElapsed = Date.now() - navStart;
  console.log(`  Rapid navigation cycle finished in ${totalNavElapsed}ms`);

  // =========================================================================
  // Test 2: Dashboard Day Scroller High-Frequency Rapid Clicking
  // =========================================================================
  console.log('\n--- TEST 2: DASHBOARD DAY SCROLLER RAPID CLICK BLITZ ---');
  await page.goto(BASE_URL + '/home/index', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  const rightArrow = await page.$('.dayScrollRight');
  if (rightArrow) {
    console.log('  Triggering 25 high-frequency rapid clicks on day scroller right arrow...');
    const t0 = Date.now();
    for (let i = 0; i < 25; i++) {
      await rightArrow.click({ delay: 10 }).catch(() => {});
    }
    const elapsed = Date.now() - t0;
    console.log(`  25 clicks completed in ${elapsed}ms (${(25 / (elapsed / 1000)).toFixed(1)} clicks/sec)`);
    clickMetrics.push({ target: 'DayScrollRight', count: 25, elapsedMs: elapsed });
  } else {
    console.log('  [WARN] .dayScrollRight not found');
  }

  // Rapidly click all visible day chips
  const dayChips = await page.$$('.DayScrollItem');
  console.log(`  Found ${dayChips.length} day scroller chips. Clicking each rapidly in succession...`);
  for (let i = 0; i < Math.min(dayChips.length, 7); i++) {
    await dayChips[i].click({ timeout: 500, force: true }).catch(() => {});
    await page.waitForTimeout(30);
  }

  // =========================================================================
  // Test 3: Dashboard Appointment Slot Rapid Popover / Collapse Blitz
  // =========================================================================
  console.log('\n--- TEST 3: APPOINTMENT COLLAPSE & SLOT RAPID CLICKS ---');
  const collapseIcons = await page.$$('.CollapseIcon');
  console.log(`  Found ${collapseIcons.length} collapse icons. Rapid toggling...`);
  for (let i = 0; i < Math.min(collapseIcons.length, 6); i++) {
    for (let k = 0; k < 2; k++) {
      await collapseIcons[i].click({ timeout: 500, force: true, delay: 10 }).catch(() => {});
    }
  }

  const apptSlots = await page.$$('.AppointmentTime');
  console.log(`  Found ${apptSlots.length} appointment timing slots. Rapid clicking slots...`);
  for (let i = 0; i < Math.min(apptSlots.length, 10); i++) {
    await apptSlots[i].click({ timeout: 500, force: true }).catch(() => {});
  }

  // =========================================================================
  // Test 4: Dental Consultation Tab Blitz (30 rapid tab switches)
  // =========================================================================
  console.log('\n--- TEST 4: DENTAL CONSULTATION TAB SWITCHING BLITZ ---');
  await page.goto(BASE_URL + '/dental/consultation?patientid=2223997', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);

  const tabs = ['#tab1', '#tab2', '#tab3', '#tab4', '#tab5', '#tab6'];
  const tabStart = Date.now();
  console.log('  Executing 30 rapid tab switch clicks across tabs 1-6...');
  for (let cycle = 0; cycle < 5; cycle++) {
    for (const t of tabs) {
      await page.click(t, { timeout: 500, force: true }).catch(() => {});
      await page.waitForTimeout(20);
    }
  }
  const tabElapsed = Date.now() - tabStart;
  console.log(`  30 tab clicks completed in ${tabElapsed}ms`);
  clickMetrics.push({ target: 'DentalConsultationTabs', count: 30, elapsedMs: tabElapsed });

  // Verify whether active tab pane matches the last clicked tab (#tab6)
  const isSection6Active = await page.evaluate(() => {
    const s6 = document.querySelector('#section6');
    return s6 ? s6.classList.contains('active') : false;
  });
  console.log(`  Active tab after rapid blitz is #section6: ${isSection6Active}`);

  // =========================================================================
  // Test 5: Patient Detail Accordions Rapid Blitz
  // =========================================================================
  console.log('\n--- TEST 5: PATIENT DETAIL ACCORDIONS RAPID BLITZ ---');
  await page.goto(BASE_URL + '/patient/detail?patientid=2223997', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(400);

  const accordions = await page.$$('.card-header, [data-toggle="collapse"]');
  console.log(`  Found ${accordions.length} accordion headers/toggles. Rapid clicking...`);
  for (let i = 0; i < Math.min(accordions.length, 8); i++) {
    await accordions[i].click({ timeout: 500, force: true }).catch(() => {});
    await page.waitForTimeout(30);
  }

  // =========================================================================
  // Test 6: Sidebar Toggle Rapid Blitz
  // =========================================================================
  console.log('\n--- TEST 6: SIDEBAR TOGGLE RAPID BLITZ ---');
  const sidebarToggle = await page.$('.sidebar-toggle, [data-toggle="offcanvas"]');
  if (sidebarToggle) {
    console.log('  Executing 20 rapid clicks on sidebar toggle...');
    const t0 = Date.now();
    for (let i = 0; i < 20; i++) {
      await sidebarToggle.click({ timeout: 500, force: true, delay: 10 }).catch(() => {});
    }
    const elapsed = Date.now() - t0;
    console.log(`  20 sidebar toggle clicks completed in ${elapsed}ms`);
    clickMetrics.push({ target: 'SidebarToggle', count: 20, elapsedMs: elapsed });
  }

  await browser.close();

  console.log('\n--- RAPID INTERACTION & NAVIGATION SUMMARY ---');
  console.log(`Total Page Errors (unhandled JS exceptions): ${pageErrors.length}`);
  console.log(`Total Console Errors: ${consoleErrors.length}`);
  console.log(`Total Failed Requests (404/500/failed): ${requestFailures.length}`);

  if (pageErrors.length > 0) {
    console.log('  Page Errors encountered:');
    pageErrors.forEach((e, idx) => console.log(`    ${idx + 1}. ${e}`));
  }

  if (consoleErrors.length > 0) {
    console.log('  Console Errors sample (up to 5):');
    consoleErrors.slice(0, 5).forEach((e, idx) => console.log(`    ${idx + 1}. ${e.text}`));
  }

  if (requestFailures.length > 0) {
    console.log('  Failed Requests sample (up to 5):');
    requestFailures.slice(0, 5).forEach((f, idx) => console.log(`    ${idx + 1}. ${f.url} -> ${f.failure}`));
  }

  fs.writeFileSync(__dirname + '/suite4_interaction_results.json', JSON.stringify({
    routesChecked: routes.length,
    totalNavElapsed,
    clickMetrics,
    pageErrors,
    consoleErrorsCount: consoleErrors.length,
    consoleErrorsSample: consoleErrors.slice(0, 10),
    requestFailuresCount: requestFailures.length,
    requestFailuresSample: requestFailures.slice(0, 10)
  }, null, 2));

  console.log('\nSuite 4 complete. Results saved.');
})();
