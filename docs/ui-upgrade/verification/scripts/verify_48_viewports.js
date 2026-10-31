const { chromium } = require('playwright');
const fs = require('fs');
const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

const routes = [
  { name: 'Login', path: '/account/login' },
  { name: 'Dashboard', path: '/home/index' },
  { name: 'Calendar', path: '/calendar/index' },
  { name: 'Appointment List', path: '/home/appointmentlist' },
  { name: 'Videos', path: '/home/videos' },
  { name: 'Laboratory', path: '/lab/laboratory' },
  { name: 'Patient Connect', path: '/patientconnect/index' },
  { name: 'Reports', path: '/report/reports' },
  { name: 'Social', path: '/social/index' },
  { name: 'Settings', path: '/home/settings' },
  { name: 'Search', path: '/home/search' },
  { name: 'Profile View', path: '/home/profileview' },
  { name: 'Support', path: '/home/support' },
  { name: 'FAQ', path: '/home/faq' },
  { name: 'Patient Detail', path: '/patient/detail?patientid=2223997' },
  { name: 'Dental Consultation', path: '/dental/consultation?patientid=2223997' }
];

const viewports = [
  { name: 'mobile', width: 390, height: 844 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'desktop', width: 1440, height: 900 }
];

(async () => {
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const auditResults = [];
  let totalIssues = 0;

  console.log('=== STARTING 48-VIEWPORT AUDIT (main===1, h1===1, overflow===0, errs===0) ===\n');

  for (const vp of viewports) {
    console.log(`\n--- Viewport: ${vp.name.toUpperCase()} (${vp.width}x${vp.height}) ---`);

    for (const r of routes) {
      const page = await browser.newPage();
      await page.setViewportSize({ width: vp.width, height: vp.height });

      const consoleErrors = [];
      const pageErrors = [];
      page.on('console', msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); });
      page.on('pageerror', err => { pageErrors.push(err.message); });

      let status = 0;
      try {
        const response = await page.goto(`http://localhost:3000${r.path}`, {
          waitUntil: 'domcontentloaded',
          timeout: 25000
        });
        status = response ? response.status() : 0;
        await page.waitForTimeout(600);

        const check = await page.evaluate((vpWidth) => {
          const mainCount = document.querySelectorAll('main, [role="main"]').length;
          // Count distinct <main> elements or elements with role=main
          const uniqueMains = new Set([...document.querySelectorAll('main'), ...document.querySelectorAll('[role="main"]')]).size;
          const h1Elements = Array.from(document.querySelectorAll('h1'));
          const h1Count = h1Elements.length;
          const h1Text = h1Elements.map(h => (h.innerText || h.textContent || '').trim()).join(' | ');

          // Horizontal overflow check
          const docScrollWidth = document.documentElement.scrollWidth;
          const bodyScrollWidth = document.body.scrollWidth;
          const innerW = window.innerWidth;
          const hasOverflow = docScrollWidth > innerW + 1 || bodyScrollWidth > innerW + 1;

          // Check dropdownjs caret character (should not be empty or missing)
          const dropdowns = Array.from(document.querySelectorAll('.dropdownjs, .dropdownjsInline'));
          const dropdownPseudoContent = dropdowns.map(d => {
            const beforeStyle = window.getComputedStyle(d, '::after');
            return {
              content: beforeStyle.content,
              fontFamily: beforeStyle.fontFamily
            };
          });

          // Check header logo
          const logoImg = document.querySelector('#desktopLogo, #mobileLogo, .top-nav .brand img, .login-left img.logo');
          const logoSrc = logoImg ? logoImg.getAttribute('src') : null;

          return {
            mainCount: uniqueMains,
            h1Count,
            h1Text,
            hasOverflow,
            docScrollWidth,
            dropdownCount: dropdowns.length,
            dropdownPseudoContent: dropdownPseudoContent.slice(0, 2),
            logoSrc
          };
        }, vp.width);


        const issues = [];
        if (check.mainCount !== 1) issues.push(`main=${check.mainCount} (expected 1)`);
        if (check.h1Count !== 1) issues.push(`h1=${check.h1Count} (expected 1)`);
        if (check.hasOverflow) issues.push(`overflow=YES (${check.docScrollWidth}px > ${vp.width}px)`);
        if (consoleErrors.length > 0 || pageErrors.length > 0) issues.push(`errs=${consoleErrors.length + pageErrors.length}`);

        const passed = issues.length === 0 && status === 200;
        if (!passed) totalIssues++;

        console.log(`[${vp.name.toUpperCase().padEnd(7)}] ${r.name.padEnd(20)} | main=${check.mainCount} | h1=${check.h1Count} ("${check.h1Text.substring(0, 30)}") | overflow=${check.hasOverflow ? 'YES' : 'NO'} | errs=${consoleErrors.length + pageErrors.length} | ${passed ? '✅ CLEAN' : '❌ ISSUES: ' + issues.join(', ')}`);

        auditResults.push({
          viewport: vp.name,
          width: vp.width,
          route: r.path,
          name: r.name,
          status,
          mainCount: check.mainCount,
          h1Count: check.h1Count,
          h1Text: check.h1Text,
          hasOverflow: check.hasOverflow,
          errors: consoleErrors.length + pageErrors.length,
          logoSrc: check.logoSrc,
          passed,
          issues
        });

      } catch (e) {
        totalIssues++;
        console.error(`[${vp.name.toUpperCase()}] ${r.name} ERROR: ${e.message}`);
      } finally {
        await page.close();
      }
    }
  }

  await browser.close();

  console.log(`\n======================================================`);
  console.log(`TOTAL AUDIT CHECKS: ${auditResults.length} / 48`);
  console.log(`PASSED: ${auditResults.filter(r => r.passed).length} / 48`);
  console.log(`TOTAL ISSUES FOUND: ${totalIssues}`);
  console.log(`======================================================\n`);

  if (totalIssues > 0) {
    process.exit(1);
  }
})();
