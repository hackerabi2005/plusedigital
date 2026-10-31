const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/dental/consultation?patientid=2223997');
  await page.waitForTimeout(1000);

  // Check the consultation section tabs: are they accessible via keyboard?
  const tabsInfo = await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.nav-tabs li a, [role="tab"], .tab-link, #tab1, #tab2, #tab3, #tab4, #tab5, #tab6'));
    return tabs.map(t => ({
      text: t.textContent.trim(),
      tag: t.tagName,
      href: t.getAttribute('href'),
      role: t.getAttribute('role'),
      tabIndex: t.getAttribute('tabindex'),
      ariaSelected: t.getAttribute('aria-selected')
    }));
  });
  console.log('Dental Consultation Tabs:', tabsInfo);

  // Check Patient Detail tabs
  await page.goto('http://localhost:3000/patient/detail?patientid=2223997');
  await page.waitForTimeout(1000);
  const patientTabs = await page.evaluate(() => {
    const tabs = Array.from(document.querySelectorAll('.nav-tabs li a, [role="tab"], #TabBtnPatientCommunication'));
    return tabs.map(t => ({
      text: t.textContent.trim(),
      id: t.id,
      tag: t.tagName,
      href: t.getAttribute('href'),
      role: t.getAttribute('role'),
      tabIndex: t.getAttribute('tabindex')
    }));
  });
  console.log('Patient Detail Tabs:', patientTabs);

  // Check duplicate ID claim from NEW_CHAT_IMPLEMENTATION_PROMPT: TabBtnPatientCommunication
  const dupIdCount = await page.evaluate(() => document.querySelectorAll('#TabBtnPatientCommunication').length);
  console.log('Duplicate #TabBtnPatientCommunication count in DOM:', dupIdCount);

  await browser.close();
})().catch(console.error);
