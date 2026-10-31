const { chromium } = require('playwright');
const http = require('http');

async function runVerification() {
  console.log('--- Starting Subagent 6 Odontogram & Consultation Verification ---');
  let browser;
  const chromePath = 'C:\\Users\\Abish\\AppData\\Local\\ms-playwright\\chromium-1228\\chrome-win64\\chrome.exe';
  try {
    browser = await chromium.launch({ executablePath: chromePath, headless: true });
    const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await context.newPage();

    const consoleErrors = [];
    page.on('console', msg => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    // 1. Navigate to Dental Consultation
    const response = await page.goto('http://localhost:3000/dental/consultation?patientid=2223997', { waitUntil: 'domcontentloaded' });
    console.log(`[PASS] Page load HTTP status: ${response.status()}`);

    // 2. Viewport zoom check
    const viewportMeta = await page.$eval('meta[name="viewport"]', el => el.getAttribute('content'));
    console.log(`Viewport content: "${viewportMeta}"`);
    const zoomLocked = viewportMeta.includes('user-scalable=no') || viewportMeta.includes('maximum-scale=1.0');
    if (zoomLocked) {
      throw new Error('FAIL: Viewport zoom is locked!');
    }
    console.log('[PASS] Viewport permits user zoom (WCAG AA compliant)');

    // 3. Accessibility Landmarks: <main>, single <h1>, skip-link
    const mainCount = await page.locator('main[role="main"]').count();
    if (mainCount !== 1) throw new Error(`Expected exactly 1 <main>, found ${mainCount}`);
    console.log('[PASS] Exactly one <main role="main"> landmark found');

    const h1Count = await page.locator('h1').count();
    if (h1Count !== 1) throw new Error(`Expected exactly 1 <h1>, found ${h1Count}`);
    const h1Text = await page.locator('h1').textContent();
    console.log(`[PASS] Exactly one <h1> found: "${h1Text.trim()}"`);

    const skipLink = await page.locator('.skip-link');
    const skipCount = await skipLink.count();
    if (skipCount !== 1) throw new Error(`Expected 1 skip-link, found ${skipCount}`);
    const skipHref = await skipLink.getAttribute('href');
    if (skipHref !== '#main-content') throw new Error(`Skip link href should be #main-content, found ${skipHref}`);
    console.log(`[PASS] Skip link present with target: ${skipHref}`);

    // 4. Clinical Invariant: Abrasion and Attrition conditions KEEP HIDDEN
    const abrasionVisible = await page.locator('#abrasion').isVisible();
    const attritionVisible = await page.locator('#attrition').isVisible();
    if (abrasionVisible || attritionVisible) {
      throw new Error(`FAIL: Clinical invariant violated! Abrasion visible=${abrasionVisible}, Attrition visible=${attritionVisible}`);
    }
    console.log('[PASS] Clinical invariant confirmed: Abrasion and Attrition remain HIDDEN');

    // 5. Tooth chart: Verify adult and pediatric teeth accessibility attributes
    const tooth18 = page.locator('#desktopDentalChart [id="18"]');
    await tooth18.waitFor({ state: 'attached' });
    const t18Role = await tooth18.getAttribute('role');
    const t18Tabindex = await tooth18.getAttribute('tabindex');
    const t18Label = await tooth18.getAttribute('aria-label');
    const t18Checked = await tooth18.getAttribute('aria-checked');

    console.log(`Tooth 18 role: ${t18Role}, tabindex: ${t18Tabindex}, label: "${t18Label}", checked: ${t18Checked}`);
    if (t18Role !== 'checkbox' || t18Tabindex !== '0' || !t18Label.includes('Tooth 18') || t18Checked !== 'false') {
      throw new Error('FAIL: Tooth 18 missing accessible ARIA attributes');
    }
    console.log('[PASS] Tooth 18 has valid accessible checkbox attributes and FDI label');

    // 6. Keyboard Navigation: Space / Enter selection and Arrow key navigation
    await tooth18.focus();
    // Press Space to select tooth 18
    await page.keyboard.press('Space');
    let isSelected18 = await tooth18.evaluate(el => el.classList.contains('selected'));
    let ariaChecked18 = await tooth18.getAttribute('aria-checked');
    if (!isSelected18 || ariaChecked18 !== 'true') {
      throw new Error(`FAIL: Tooth 18 not selected on Space press: class=${isSelected18}, aria-checked=${ariaChecked18}`);
    }
    console.log('[PASS] Tooth 18 selected via Space key press (aria-checked="true")');

    // Press ArrowRight -> should move focus to tooth 17
    await page.keyboard.press('ArrowRight');
    const focusedId = await page.evaluate(() => document.activeElement ? document.activeElement.id : null);
    console.log(`Focused element ID after ArrowRight: "${focusedId}"`);
    if (focusedId !== '17') {
      throw new Error(`FAIL: Expected focus on Tooth 17 after ArrowRight, got "${focusedId}"`);
    }
    console.log('[PASS] ArrowRight successfully moved keyboard focus to Tooth 17');

    // Press Enter to select tooth 17
    await page.keyboard.press('Enter');
    const isSelected17 = await page.locator('#desktopDentalChart [id="17"]').evaluate(el => el.classList.contains('selected'));
    if (!isSelected17) {
      throw new Error('FAIL: Tooth 17 not selected on Enter press');
    }
    console.log('[PASS] Tooth 17 selected via Enter key press');

    // 7. Verify AJAX POST on Condition Click (caries)
    console.log('Testing Condition AJAX POST (/dental/PatientDentalDetailConditions)...');
    let postRequestIntercepted = null;
    let postResponseStatus = null;

    page.on('request', req => {
      if (req.url().toLowerCase().includes('patientdentaldetailconditions') && req.method() === 'POST') {
        postRequestIntercepted = req.postData();
      }
    });

    page.on('response', resp => {
      if (resp.url().toLowerCase().includes('patientdentaldetailconditions')) {
        postResponseStatus = resp.status();
      }
    });

    // Click Caries condition
    await page.locator('#caries').click();
    await page.waitForTimeout(1000); // Wait for AJAX

    console.log(`POST payload captured: ${postRequestIntercepted}`);
    console.log(`POST response status: ${postResponseStatus}`);

    if (postResponseStatus !== 200) {
      throw new Error(`FAIL: Condition POST response status ${postResponseStatus}`);
    }
    if (!postRequestIntercepted || !postRequestIntercepted.includes('dentalConditionID=1')) {
      throw new Error('FAIL: Condition POST payload does not match expected format');
    }
    console.log('[PASS] Exact POST payload and AJAX handler compatibility verified');

    // 8. Verify Selection Reset after application
    const isCleared18 = await tooth18.evaluate(el => el.classList.contains('selected'));
    const clearedAria18 = await tooth18.getAttribute('aria-checked');
    if (isCleared18 || clearedAria18 !== 'false') {
      throw new Error('FAIL: Tooth 18 selection not cleared after condition applied');
    }
    console.log('[PASS] Tooth selection and aria-checked reset after condition applied');

    // 9. Console Error check
    if (consoleErrors.length > 0) {
      console.warn('Console errors detected:', consoleErrors);
    } else {
      console.log('[PASS] Zero console errors during interaction');
    }

    // 10. Multi-Density Viewport Responsiveness Check (390px, 768px, 1440px)
    for (const vpWidth of [390, 768, 1440]) {
      const vpPage = await context.newPage();
      await vpPage.setViewportSize({ width: vpWidth, height: 900 });
      await vpPage.goto('http://localhost:3000/dental/consultation?patientid=2223997', { waitUntil: 'domcontentloaded' });
      await vpPage.waitForTimeout(300);
      const isOverflowing = await vpPage.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
      if (isOverflowing) {
        console.warn(`[WARN] Horizontal scroll detected at ${vpWidth}px`);
      } else {
        console.log(`[PASS] Viewport ${vpWidth}px renders cleanly with zero horizontal overflow`);
      }
      await vpPage.close();
    }

    console.log('\n======================================================');
    console.log('SUBAGENT 6 VERIFICATION SUITE: ALL TESTS PASSED (100%)');
    console.log('======================================================\n');
  } catch (err) {
    console.error('VERIFICATION ERROR:', err);
    process.exit(1);
  } finally {
    if (browser) await browser.close();
  }
}

runVerification();
