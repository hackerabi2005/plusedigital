const { chromium } = require('playwright');
const fs = require('fs');

const CHROME_PATH = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
const BASE_URL = 'http://localhost:3000';

const PAGES = [
  { name: 'Login Gateway', path: '/account/login' },
  { name: 'Main Clinic Dashboard', path: '/home/index' },
  { name: 'Calendar / Diary', path: '/calendar/index' },
  { name: 'Dental Consultation', path: '/dental/consultation?patientid=2223997' },
  { name: 'Patient Detail EMR', path: '/patient/detail?patientid=2223997' },
  { name: 'Appointment List Register', path: '/home/appointmentlist' },
  { name: 'Dental Laboratory', path: '/lab/laboratory' },
  { name: 'Patient Connect Campaigns', path: '/patientconnect/index' },
  { name: 'Clinical & Financial Reports', path: '/report/reports' },
  { name: 'Social Media Hub', path: '/social/index' },
  { name: 'Patient Education Videos', path: '/home/videos' },
  { name: 'Practice Master Settings', path: '/home/settings' },
  { name: 'Global Search', path: '/home/search' },
  { name: 'Doctor Profile View', path: '/home/profileview' },
  { name: 'Support & Ticketing', path: '/home/support' },
  { name: 'Knowledge Base & FAQ', path: '/home/faq' }
];

const BREAKPOINTS = [
  { name: 'Mobile', width: 375, height: 667 },
  { name: 'Tablet', width: 768, height: 1024 },
  { name: 'Desktop', width: 1280, height: 800 }
];

(async () => {
  console.log('=== SUITE 5: CSS LAYOUT STABILITY & VIEWPORT BREAKPOINTS AUDIT ===\n');

  const browser = await chromium.launch({
    executablePath: CHROME_PATH,
    headless: true
  });

  const page = await browser.newPage();
  const results = [];

  for (const bp of BREAKPOINTS) {
    console.log(`\n======================================================`);
    console.log(`TESTING BREAKPOINT: ${bp.name} (${bp.width}px x ${bp.height}px)`);
    console.log(`======================================================`);

    await page.setViewportSize({ width: bp.width, height: bp.height });

    for (const p of PAGES) {
      await page.goto(BASE_URL + p.path, { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(300);

      // Measure layout metrics
      const layoutData = await page.evaluate((vpWidth) => {
        const docElem = document.documentElement;
        const body = document.body;
        
        // Measure horizontal overflow
        const scrollWidth = Math.max(docElem.scrollWidth, body.scrollWidth);
        const hasOverflow = scrollWidth > (vpWidth + 2); // 2px tolerance for subpixel rounding
        const overflowPixels = Math.max(0, scrollWidth - vpWidth);

        // Find elements that physically extend beyond viewport
        const overflowingElements = [];
        const allElements = document.querySelectorAll('*');
        for (let el of allElements) {
          const rect = el.getBoundingClientRect();
          if (rect.right > (vpWidth + 5) && rect.width > 0 && rect.height > 0) {
            const tag = el.tagName.toLowerCase();
            const id = el.id ? `#${el.id}` : '';
            const cls = el.className && typeof el.className === 'string' ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
            overflowingElements.push({
              selector: `${tag}${id}${cls}`,
              right: Math.round(rect.right),
              width: Math.round(rect.width)
            });
            if (overflowingElements.length >= 5) break; // Limit to top 5
          }
        }

        // Check header collision
        const header = document.querySelector('.header, .navbar-fixed-top, .navbar-static-top, header');
        let headerBottom = 0;
        let headerHeight = 0;
        let contentTop = 0;
        let hasHeaderOverlap = false;

        if (header) {
          const hRect = header.getBoundingClientRect();
          headerBottom = Math.round(hRect.bottom);
          headerHeight = Math.round(hRect.height);

          const content = document.querySelector('.content-wrapper, .right-side, .mainContentRow, .main-content-area, .content');
          if (content) {
            const cRect = content.getBoundingClientRect();
            contentTop = Math.round(cRect.top);
            // If content top is below header bottom, no overlap
            // If content starts behind header (e.g. content first child is behind header)
            const firstHeading = content.querySelector('h1, h2, h3, h4, h5, h6, .card-header, .page-header, .heading_today');
            if (firstHeading) {
              const headRect = firstHeading.getBoundingClientRect();
              if (headRect.top < headerBottom && headRect.height > 0) {
                hasHeaderOverlap = true;
              }
            }
          }
        }

        return {
          scrollWidth,
          hasOverflow,
          overflowPixels,
          overflowingElements,
          headerHeight,
          headerBottom,
          contentTop,
          hasHeaderOverlap
        };
      }, bp.width);

      const status = (!layoutData.hasOverflow && !layoutData.hasHeaderOverlap) ? 'PASS' : 'WARN/FAIL';
      console.log(`[${status}] ${p.name.padEnd(28)} | ${bp.name} (${bp.width}px) | scrollW: ${layoutData.scrollWidth}px (overflow: ${layoutData.overflowPixels}px) | headerH: ${layoutData.headerHeight}px | overlap: ${layoutData.hasHeaderOverlap}`);
      if (layoutData.hasOverflow && layoutData.overflowingElements.length > 0) {
        console.log(`       Overflow culprits: ${layoutData.overflowingElements.map(e => `${e.selector} (${e.right}px)`).join(', ')}`);
      }

      results.push({
        pageName: p.name,
        path: p.path,
        breakpoint: bp.name,
        viewportWidth: bp.width,
        viewportHeight: bp.height,
        ...layoutData
      });
    }
  }

  await browser.close();

  // Summary analysis
  const totalAudits = results.length;
  const overflows = results.filter(r => r.hasOverflow);
  const headerOverlaps = results.filter(r => r.hasHeaderOverlap);

  console.log('\n======================================================');
  console.log(`LAYOUT STABILITY AUDIT TOTALS:`);
  console.log(`Total Page/Breakpoint Combinations Tested: ${totalAudits} (16 pages x 3 viewports)`);
  console.log(`Clean Viewports: ${totalAudits - overflows.length - headerOverlaps.length}/${totalAudits}`);
  console.log(`Horizontal Overflows: ${overflows.length}/${totalAudits}`);
  console.log(`Header Overlaps: ${headerOverlaps.length}/${totalAudits}`);
  console.log('======================================================');

  fs.writeFileSync(__dirname + '/suite5_layout_results.json', JSON.stringify({
    totalAudits,
    cleanCount: totalAudits - overflows.length - headerOverlaps.length,
    overflows,
    headerOverlaps,
    results
  }, null, 2));

  console.log('Suite 5 complete. Results saved.');
})();
