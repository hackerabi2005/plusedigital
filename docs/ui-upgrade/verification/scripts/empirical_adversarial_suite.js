const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';

const routes = [
  { name: 'Login', path: '/account/login' },
  { name: 'Dashboard', path: '/home/index' },
  { name: 'Calendar', path: '/calendar/index' },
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
  { name: 'Dental Consultation', path: '/dental/consultation?patientid=2223997' },
  { name: 'Appointment List', path: '/home/appointmentlist' }
];

async function runAdversarialSuite() {
  console.log('=== STARTING EMPIRICAL ADVERSARIAL CHALLENGER SUITE ===\n');
  const browser = await chromium.launch({ executablePath: chromePath, headless: true });
  const results = {
    timestamp: new Date().toISOString(),
    routes: {},
    summary: {
      keyboardFailures: 0,
      zoomOverflowFailures: 0,
      touchTargetViolations: 0,
      extremeDataFailures: 0,
      brandingLeaks: 0
    }
  };

  try {
    for (const route of routes) {
      console.log(`\n--------------------------------------------------`);
      console.log(`Testing Route: ${route.name} (${route.path})`);
      console.log(`--------------------------------------------------`);
      const routeData = {
        name: route.name,
        path: route.path,
        keyboard: {},
        zoom200: {},
        zoom400: {},
        tabletDensity: {},
        extremeData: {},
        branding: {}
      };

      const page = await browser.newPage();

      // Navigate to route
      try {
        await page.goto(`http://localhost:3000${route.path}`, { waitUntil: 'domcontentloaded', timeout: 15000 });
        await page.waitForTimeout(1000);
      } catch (err) {
        console.error(`Navigation failed for ${route.name}:`, err.message);
        routeData.navigationError = err.message;
        await page.close();
        results.routes[route.name] = routeData;
        continue;
      }

      // ==========================================
      // TEST 1: KEYBOARD NAVIGATION & FOCUS
      // ==========================================
      console.log(`[1] Testing Keyboard Navigation & Focus...`);
      const keyboardFindings = await page.evaluate(async () => {
        const findings = {
          focusableCount: 0,
          tabIndexElements: 0,
          suppressedFocusOutlines: 0,
          activeElementsSample: [],
          hasSkipLink: false,
          mainHasFocusTarget: false
        };

        // Check skip link
        const firstLink = document.querySelector('a');
        if (firstLink && (firstLink.textContent.toLowerCase().includes('skip') || firstLink.getAttribute('href') === '#main' || firstLink.getAttribute('href') === '#content')) {
          findings.hasSkipLink = true;
        }

        // Check interactive elements with outline: none / 0
        const interactive = Array.from(document.querySelectorAll('a, button, input, select, textarea, [tabindex]'));
        findings.focusableCount = interactive.length;

        interactive.slice(0, 100).forEach(el => {
          const comp = window.getComputedStyle(el);
          if (comp.outlineStyle === 'none' || comp.outlineWidth === '0px') {
            findings.suppressedFocusOutlines++;
          }
        });

        return findings;
      });

      // Press Tab 15 times and check activeElement progression
      const tabProgression = [];
      for (let i = 0; i < 15; i++) {
        await page.keyboard.press('Tab');
        const activeInfo = await page.evaluate(() => {
          const el = document.activeElement;
          if (!el || el === document.body) return null;
          const rect = el.getBoundingClientRect();
          const comp = window.getComputedStyle(el);
          return {
            tag: el.tagName,
            id: el.id,
            className: el.className ? String(el.className).substring(0, 40) : '',
            text: (el.textContent || el.value || '').trim().substring(0, 30),
            outline: comp.outline,
            boxShadow: comp.boxShadow,
            rect: { width: Math.round(rect.width), height: Math.round(rect.height) }
          };
        });
        if (activeInfo) {
          tabProgression.push(activeInfo);
        }
      }
      keyboardFindings.tabProgression = tabProgression;
      routeData.keyboard = keyboardFindings;

      // ==========================================
      // TEST 2: ZOOM 200% & 400% (REFLOW & OVERFLOW)
      // ==========================================
      console.log(`[2] Testing Zoom 200% Reflow & Overflow...`);
      // 200% zoom on 1280px = 640px width viewport
      await page.setViewportSize({ width: 640, height: 800 });
      await page.waitForTimeout(500);

      const zoom200Check = await page.evaluate(() => {
        const docWidth = document.documentElement.scrollWidth;
        const bodyWidth = document.body.scrollWidth;
        const winWidth = window.innerWidth;
        const hasHorizontalScroll = docWidth > winWidth || bodyWidth > winWidth;

        // Check body overflow rule
        const bodyComp = window.getComputedStyle(document.body);
        const overflowX = bodyComp.overflowX;

        // Find elements spilling outside window
        const offscreenElements = [];
        const allVisible = Array.from(document.querySelectorAll('*')).filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && el.children.length === 0;
        });

        allVisible.forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.right > winWidth + 5) {
            offscreenElements.push({
              tag: el.tagName,
              id: el.id,
              class: el.className ? String(el.className).substring(0, 30) : '',
              text: (el.textContent || '').trim().substring(0, 30),
              right: Math.round(r.right),
              overflow: Math.round(r.right - winWidth)
            });
          }
        });

        // Check fixed header overlap
        const fixedHeaders = Array.from(document.querySelectorAll('.header, .navbar-fixed-top, nav.fixed, header.fixed'));
        const headerHeights = fixedHeaders.map(h => h.getBoundingClientRect().height);

        return {
          winWidth,
          docWidth,
          bodyWidth,
          hasHorizontalScroll,
          overflowX,
          offscreenCount: offscreenElements.length,
          offscreenSample: offscreenElements.slice(0, 5),
          headerHeights
        };
      });
      routeData.zoom200 = zoom200Check;

      // 400% zoom on 1280px = 320px width viewport
      await page.setViewportSize({ width: 320, height: 800 });
      await page.waitForTimeout(500);
      const zoom400Check = await page.evaluate(() => {
        const docWidth = document.documentElement.scrollWidth;
        const winWidth = window.innerWidth;
        return {
          winWidth,
          docWidth,
          hasHorizontalScroll: docWidth > winWidth,
          overflowPx: Math.max(0, docWidth - winWidth)
        };
      });
      routeData.zoom400 = zoom400Check;

      // ==========================================
      // TEST 3: TABLET DENSITY (768px & 1024px) TOUCH TARGETS
      // ==========================================
      console.log(`[3] Testing Tablet Density Touch Targets (768px & 1024px)...`);
      await page.setViewportSize({ width: 768, height: 1024 });
      await page.waitForTimeout(500);

      const tabletCheck768 = await page.evaluate(() => {
        const interactive = Array.from(document.querySelectorAll('a, button, input:not([type="hidden"]), select, textarea, [role="button"], [onclick], .btn'));
        const visible = interactive.filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.height > 0 && el.offsetParent !== null;
        });

        const targetViolations = [];
        visible.forEach(el => {
          const r = el.getBoundingClientRect();
          if (r.width < 44 || r.height < 44) {
            targetViolations.push({
              tag: el.tagName,
              id: el.id,
              class: el.className ? String(el.className).substring(0, 30) : '',
              text: (el.textContent || el.value || el.placeholder || '').trim().substring(0, 25),
              width: Math.round(r.width),
              height: Math.round(r.height)
            });
          }
        });

        return {
          totalInteractive: visible.length,
          violationsCount: targetViolations.length,
          violationPercent: visible.length > 0 ? Math.round((targetViolations.length / visible.length) * 100) : 0,
          violationsSample: targetViolations.slice(0, 8)
        };
      });
      routeData.tabletDensity = tabletCheck768;

      // ==========================================
      // TEST 4: BRANDING LEAKS ("Pulse", "mydigitalclinic.net")
      // ==========================================
      console.log(`[4] Checking Vendor Branding Leaks...`);
      const brandingCheck = await page.evaluate(() => {
        const bodyText = document.body.innerText || '';
        const bodyHtml = document.body.innerHTML || '';
        const hasPulseText = /\bPulse\b/i.test(bodyText);
        const hasMyDigitalClinic = /mydigitalclinic\.net/i.test(bodyHtml);
        const matches = [];
        if (hasPulseText) matches.push('Visible "Pulse" text');
        if (hasMyDigitalClinic) matches.push('Raw "mydigitalclinic.net" markup');

        // Check page title
        const title = document.title;
        if (/pulse/i.test(title)) matches.push(`Title contains Pulse: "${title}"`);

        return {
          leaks: matches,
          hasLeaks: matches.length > 0,
          title
        };
      });
      routeData.branding = brandingCheck;

      // ==========================================
      // TEST 5: SPECIFIC DEEP TESTS
      // ==========================================
      // Dental Consultation Tooth Chart
      if (route.name === 'Dental Consultation') {
        console.log(`[5a] Deep Check: Odontogram Tooth Chart Keyboard & Touch Targets...`);
        const toothChartCheck = await page.evaluate(() => {
          // Find teeth elements
          const teeth = Array.from(document.querySelectorAll('[id*="tooth"], [class*="tooth"], area, .tooth-box, #divToothChart *'));
          const teethInteractive = teeth.filter(t => {
            const r = t.getBoundingClientRect();
            return r.width > 0 && r.height > 0;
          });

          const teethWithTabIndex = teeth.filter(t => t.hasAttribute('tabindex'));
          const teethButtons = teeth.filter(t => t.tagName === 'BUTTON');
          const teethButtonsCount = teethButtons.length;
          const sampleTeethSizes = teethInteractive.slice(0, 10).map(t => {
            const r = t.getBoundingClientRect();
            return {
              id: t.id,
              tag: t.tagName,
              width: Math.round(r.width),
              height: Math.round(r.height),
              tabIndex: t.getAttribute('tabindex'),
              hasOnClick: !!t.onclick || t.hasAttribute('onclick')
            };
          });

          return {
            totalTeethElements: teeth.length,
            interactiveTeethCount: teethInteractive.length,
            teethWithTabIndexCount: teethWithTabIndex.length,
            teethButtonsCount: teethButtons.length,
            isKeyboardNavigable: teethWithTabIndex.length > 0 || teethButtonsCount > 0,
            sampleTeethSizes
          };
        });
        routeData.odontogram = toothChartCheck;
      }

      // Modals Check on Calendar & Appointment List
      if (route.name === 'Calendar' || route.name === 'Appointment List') {
        console.log(`[5b] Deep Check: Modal Dialogs & Focus Traps...`);
        const modalCheck = await page.evaluate(() => {
          const modals = Array.from(document.querySelectorAll('.modal, [role="dialog"], .dialog'));
          return {
            count: modals.length,
            modalIds: modals.map(m => m.id),
            hasAriaModal: modals.some(m => m.getAttribute('aria-modal') === 'true'),
            hasRoleDialog: modals.some(m => m.getAttribute('role') === 'dialog')
          };
        });
        routeData.modals = modalCheck;
      }

      // Long Patient Name / Extreme Data Stress Test
      console.log(`[5c] Deep Check: Extreme Data Injection (100-char patient name)...`);
      const extremeDataCheck = await page.evaluate(() => {
        // Find patient name container or primary header
        const nameHeader = document.querySelector('.patient-name, #lblPatientName, h1, .navbar-brand, .user-name');
        if (!nameHeader) return { tested: false, reason: 'No header/name container found' };

        const origText = nameHeader.textContent;
        const origHeight = nameHeader.getBoundingClientRect().height;
        const extremeName = 'Dr. Bartholomew Alexander Montgomery-Featherstonehaugh III, FDS RCS Eng & PhD Orthodontics';

        nameHeader.textContent = extremeName;
        const newHeight = nameHeader.getBoundingClientRect().height;
        const newRect = nameHeader.getBoundingClientRect();
        const winWidth = window.innerWidth;
        const overflowsWindow = newRect.right > winWidth;
        const causesLineWrapExplosion = newHeight > origHeight * 2.5;

        // Revert text
        nameHeader.textContent = origText;

        return {
          tested: true,
          targetSelector: nameHeader.tagName + (nameHeader.id ? '#' + nameHeader.id : ''),
          origHeight: Math.round(origHeight),
          newHeight: Math.round(newHeight),
          overflowsWindow,
          causesLineWrapExplosion
        };
      });
      routeData.extremeData = extremeDataCheck;

      await page.close();
      results.routes[route.name] = routeData;

      // Accumulate summary
      if (keyboardFindings.suppressedFocusOutlines > 10) results.summary.keyboardFailures++;
      if (zoom200Check.hasHorizontalScroll || zoom200Check.offscreenCount > 0) results.summary.zoomOverflowFailures++;
      if (tabletCheck768.violationsCount > 0) results.summary.touchTargetViolations++;
      if (extremeDataCheck.overflowsWindow || extremeDataCheck.causesLineWrapExplosion) results.summary.extremeDataFailures++;
      if (brandingCheck.hasLeaks) results.summary.brandingLeaks++;
    }
  } finally {
    await browser.close();
  }

  // Write results to JSON
  const outputPath = path.join(__dirname, 'adversarial_empirical_results.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2), 'utf8');
  console.log(`\n=== ADVERSARIAL SUITE COMPLETE ===`);
  console.log(`Raw results saved to: ${outputPath}`);
  console.log(`Summary:`, results.summary);
}

runAdversarialSuite().catch(err => {
  console.error('Fatal execution error:', err);
  process.exit(1);
});
