const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 900 } });
  await page.goto('http://localhost:3000/patientconnect/index', { waitUntil: 'networkidle' });
  await page.waitForTimeout(300);

  const info = await page.evaluate(() => {
    const inputs = Array.from(document.querySelectorAll('input, textarea'));
    return inputs.map(i => ({
      tag: i.tagName,
      id: i.id,
      className: i.className,
      placeholder: i.placeholder,
      rect: i.getBoundingClientRect(),
      styleDisplay: window.getComputedStyle(i).display,
      stylePos: window.getComputedStyle(i).position,
      parentClass: i.parentElement ? i.parentElement.className : ''
    }));
  });

  const creditEl = await page.evaluate(() => {
    const el = Array.from(document.querySelectorAll('*')).find(e => e.textContent.includes('Your SMS Credits') && e.children.length === 0);
    return el ? { text: el.textContent, rect: el.getBoundingClientRect() } : null;
  });

  console.log('Credit element:', creditEl);
  console.log('Inputs found:');
  info.filter(i => i.placeholder && i.placeholder.includes('Search')).forEach(i => console.log(i));

  await browser.close();
})();
