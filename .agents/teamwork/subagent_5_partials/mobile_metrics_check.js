const { chromium } = require('playwright');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });

  console.log('--- TESTING MOBILE VIEWPORT (390px) ON HOSTED PARTIALS ---');

  // Home index mobile
  await page.goto('http://localhost:3000/home/index', { waitUntil: 'networkidle' });
  const homeMobile = await page.evaluate(() => {
    const dayScroll = document.querySelector('.d-flex[style*="max-height:50px"]') || document.querySelector('.DayScrollItem')?.parentElement;
    const scrollWidth = dayScroll ? dayScroll.scrollWidth : null;
    const clientWidth = dayScroll ? dayScroll.clientWidth : null;
    const hasHorizontalOverflow = scrollWidth > clientWidth;

    const recentAct = document.querySelector('#recentActivityTable');
    const recentRect = recentAct ? recentAct.getBoundingClientRect() : null;

    return {
      dayScrollScrollWidth: scrollWidth,
      dayScrollClientWidth: clientWidth,
      dayScrollOverflows: hasHorizontalOverflow,
      recentActivityWidth: recentRect ? recentRect.width : null
    };
  });
  console.log('Home Mobile (390px):', homeMobile);

  // Dental consultation mobile
  await page.goto('http://localhost:3000/dental/consultation?patientid=2223997', { waitUntil: 'networkidle' });
  const dentalMobile = await page.evaluate(() => {
    const adultChart = document.querySelector('#adultChart') || document.querySelector('.odontogram') || document.querySelector('#tabs');
    const chartRect = adultChart ? adultChart.getBoundingClientRect() : null;
    const bodyScrollWidth = document.body.scrollWidth;
    return {
      bodyScrollWidth,
      chartWidth: chartRect ? chartRect.width : null,
      pageHorizontalOverflow: bodyScrollWidth > 390
    };
  });
  console.log('Dental Consultation Mobile (390px):', dentalMobile);

  await browser.close();
})();
