const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage();
  await page.goto('http://localhost:3000/home/appointmentlist');
  await page.waitForTimeout(1000);

  // Trigger modal
  await page.evaluate(() => {
    window.$('#dialogDoctor').modal('show');
  });
  await page.waitForTimeout(500);

  const isVisible = await page.evaluate(() => window.$('#dialogDoctor').is(':visible'));
  console.log('Modal visible:', isVisible);

  const initialFocus = await page.evaluate(() => document.activeElement ? `${document.activeElement.tagName}#${document.activeElement.id}` : 'none');
  console.log('Initial focus when modal opens:', initialFocus);

  // Press tab 15 times
  const tabPath = [];
  for (let i = 0; i < 15; i++) {
    await page.keyboard.press('Tab');
    const step = await page.evaluate(() => {
      const el = document.activeElement;
      if (!el) return null;
      const inModal = window.$('#dialogDoctor').has(el).length > 0 || el.id === 'dialogDoctor';
      return {
        tag: el.tagName,
        id: el.id,
        className: el.className,
        inModal
      };
    });
    tabPath.push(step);
  }

  const leakedCount = tabPath.filter(t => !t.inModal).length;
  console.log('Tabs inside modal:', tabPath.filter(t => t.inModal).length);
  console.log('Tabs leaked outside modal into background:', leakedCount);
  console.log('Sample leaked elements:', tabPath.filter(t => !t.inModal).slice(0, 3));

  // Test Escape key
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const visibleAfterEscape = await page.evaluate(() => window.$('#dialogDoctor').is(':visible'));
  console.log('Modal visible after Escape key:', visibleAfterEscape);

  await browser.close();
})().catch(console.error);
