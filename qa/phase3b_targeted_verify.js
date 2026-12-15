const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  loginDoctor,
  writeJson
} = require('./lib');

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const loginId = process.env.QA_LOGIN_1 || 'DG-FT1F';
  const password = process.env.QA_PASSWORD_1;
  if (!password) throw new Error('QA_PASSWORD_1 required');

  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const { browser } = await launchBrowser();
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();

  const out = { timestamp: istNow() };
  try {
    await loginDoctor(page, baseUrl, loginId, password);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(500);

    // 1. E-10: Inspect actual Dashboard free slots DOM and click one!
    out.e10Slots = await page.evaluate(() => {
      const container = document.querySelector('#divAppointmentTimings, .ui-slots-wrap, #todaySlots, [id*="slot" i], [id*="timing" i]') || document.body;
      const btns = Array.from(document.querySelectorAll('button, a')).filter(el =>
        /\b\d{1,2}:\d{2}\s*(AM|PM)\b/i.test(el.innerText || '') && !el.closest('#todayAppointment')
      );
      return btns.slice(0, 10).map(b => ({
        tag: b.tagName, cls: b.className, text: b.innerText.replace(/\s+/g, ' ').trim(),
        disabled: !!b.disabled, attrs: Object.fromEntries(Array.from(b.attributes).map(a => [a.name, a.value]))
      }));
    });
    const freeSlot = page.locator('button.ui-slot-btn, button.ui-slot-open, button[data-slot-status="open"], button[data-time], a[data-time]').first();
    if (await freeSlot.count()) {
      await freeSlot.click();
      await page.waitForSelector('#uiQuickBookBackdrop', { timeout: 4000 }).catch(() => {});
      out.e10ClickModalOpened = (await page.locator('#uiQuickBookBackdrop').count()) > 0;
      await page.keyboard.press('Escape');
      await page.waitForTimeout(200);
    } else if (out.e10Slots.length) {
      // Click the first non-booked time button
      const firstOpen = out.e10Slots.find(s => !/booked/i.test(s.cls + ' ' + s.text));
      if (firstOpen) {
        await page.locator(`button:has-text("${firstOpen.text.split(' ')[0]}")`).first().click();
        await page.waitForSelector('#uiQuickBookBackdrop', { timeout: 4000 }).catch(() => {});
        out.e10ClickModalOpened = (await page.locator('#uiQuickBookBackdrop').count()) > 0;
        await page.keyboard.press('Escape');
      }
    }

    // 2. E-05 & E-09: Inspect SVG / chart container on Dashboard + sidebar toggle!
    out.e05_e09Chart = await page.evaluate(async () => {
      const act = await fetch('/api/dashboard/activity?locationId=all', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      const svg = document.querySelector('#homeWeeklyChart svg, #activityChart svg, .ui-chart-wrap svg, main svg');
      const card = svg ? svg.closest('.card') : null;
      const sRect = svg ? svg.getBoundingClientRect() : null;
      const cRect = card ? card.getBoundingClientRect() : null;
      return {
        api: act,
        hasSvg: !!svg,
        svgWidth: sRect ? Math.round(sRect.width) : 0,
        cardRight: cRect ? Math.round(cRect.right) : 0,
        svgRight: sRect ? Math.round(sRect.right) : 0,
        clippedRight: (sRect && cRect) ? (sRect.right > cRect.right + 2) : false,
        cardHeaderText: card ? (card.querySelector('.card-header, .cardHeadingText')?.innerText?.replace(/\s+/g, ' ').trim() || '') : ''
      };
    });

    // 3. E-06: Check ONLY terminal status rows (Completed / Cancelled / No-Show) by their status pill column on /home/appointmentlist!
    await page.goto(`${baseUrl}/home/appointmentlist`, { waitUntil: 'networkidle' });
    out.e06TerminalCheck = await page.evaluate(() => {
      return Array.from(document.querySelectorAll('tbody tr')).map(tr => {
        const tds = Array.from(tr.querySelectorAll('td'));
        const statusCell = tds[tds.length - 2]?.innerText?.trim() || '';
        const actionBtns = Array.from((tds[tds.length - 1] || tr).querySelectorAll('button')).map(b => b.innerText.trim());
        return { statusCell, actionBtns };
      }).filter(r => /^(Completed|Cancelled|No-Show|No Show)$/i.test(r.statusCell));
    });

    // 4. E-11 Repro #2: Patient Connect SSR cost flash (₹38 -> ₹19) + Tamil SMS counter & placeholder!
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Network.enable');
    await cdp.send('Network.emulateNetworkConditions', {
      offline: false, latency: 400, downloadThroughput: (400 * 1024) / 8, uploadThroughput: (400 * 1024) / 8
    });
    await page.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'domcontentloaded' });
    const pcSsr = await page.evaluate(() => ({
      recipients: document.getElementById('pcRecipientCount')?.textContent?.trim(),
      credits: document.getElementById('pcCreditEstimate')?.textContent?.trim(),
      cost: document.getElementById('pcCostEstimate')?.textContent?.trim()
    }));
    await page.screenshot({ path: path.join(shotDir, 'BUG-pc-cost-flash-before.png'), fullPage: false });
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(400);
    const pcHydrated = await page.evaluate(() => ({
      recipients: document.getElementById('pcRecipientCount')?.textContent?.trim(),
      credits: document.getElementById('pcCreditEstimate')?.textContent?.trim(),
      cost: document.getElementById('pcCostEstimate')?.textContent?.trim(),
      insertNameBtnText: document.getElementById('pcInsertNameChip')?.textContent?.trim(),
      placeholderSample: document.getElementById('pcMessageInput')?.value || ''
    }));
    await page.screenshot({ path: path.join(shotDir, 'BUG-pc-cost-flash-after.png'), fullPage: false });
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

    // Test Tamil SMS segment count (76 Tamil chars -> UCS-2 should be 2 segments, NOT 1!)
    await page.fill('#pcMessageInput', 'வணக்கம் {PatientName}, உங்கள் பல் பரிசோதனை நினைவூட்டல் - QA Dental Clinic');
    await page.waitForTimeout(300);
    const pcTamil = await page.evaluate(() => ({
      counter: document.getElementById('pcCharCounter')?.textContent?.trim(),
      preview: document.getElementById('pcMessagePreview')?.textContent?.trim(),
      cost: document.getElementById('pcCostEstimate')?.textContent?.trim()
    }));
    await page.screenshot({ path: path.join(shotDir, 'BUG-pc-tamil-sms-segments.png'), fullPage: false });
    out.pcBugs = { pcSsr, pcHydrated, costFlashMismatch: pcSsr.cost !== pcHydrated.cost, pcTamil };

    // 5. Billing Report Voided row Mode column ("Pending" on Voided invoice!)
    await page.goto(`${baseUrl}/report/reports`, { waitUntil: 'networkidle' });
    await page.selectOption('#reportModuleSelect', 'billing');
    await page.waitForTimeout(600);
    out.reportVoidedRows = await page.evaluate(() =>
      Array.from(document.querySelectorAll('#otherModuleReportSection tbody tr'))
        .map(tr => Array.from(tr.querySelectorAll('td')).map(td => td.innerText.replace(/\s+/g, ' ').trim()))
        .filter(cells => cells.some(c => /voided/i.test(c)))
    );
    await page.screenshot({ path: path.join(shotDir, 'BUG-report-voided-mode-pending.png'), fullPage: false });

    // 6. Check Lab, Videos, Support submit behavior carefully
    await page.goto(`${baseUrl}/lab/laboratory`, { waitUntil: 'networkidle' });
    out.labState = await page.evaluate(() => ({
      partners: document.getElementById('labPartnersBody')?.innerText?.replace(/\s+/g, ' ').trim(),
      orders: document.getElementById('labOrdersBody')?.innerText?.replace(/\s+/g, ' ').trim()
    }));

    await page.goto(`${baseUrl}/home/videos`, { waitUntil: 'networkidle' });
    out.videosCount = await page.evaluate(() => ({
      badge: document.getElementById('videoCountBadge')?.textContent?.trim(),
      hasFTGuide: (document.getElementById('youtubevideo')?.innerText || '').includes('FT Root Canal Guide')
    }));

    await page.goto(`${baseUrl}/home/support`, { waitUntil: 'networkidle' });
    out.supportState = await page.evaluate(() => ({
      badge: document.getElementById('ticketCountBadge')?.textContent?.trim(),
      body: document.getElementById('ticketHistoryBody')?.innerText?.replace(/\s+/g, ' ').trim()
    }));

    // 7. Check topbar clinic name selector on /home/index
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    out.topbarBrand = await page.evaluate(() => ({
      brandText: document.querySelector('.ui-brand-clinic, .ui-brand-lockup')?.innerText?.replace(/\s+/g, ' ').trim(),
      title: document.title,
      avatarText: document.querySelector('.ui-avatar, [data-testid="avatar"]')?.textContent?.trim()
    }));
  } finally {
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase3b_targeted_verify.json'), out);
  console.log(JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
