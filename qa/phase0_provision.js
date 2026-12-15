const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loginAdmin,
  writeJson
} = require('./lib');

async function main() {
  const baseUrl = process.env.BASE_URL || DEFAULT_BASE_URL;
  const adminPassword = process.env.ADMIN_PASSWORD;
  const desired1 = process.env.QA_LOGIN_1 || 'DG-FT1';
  const pw1 = process.env.QA_PASSWORD_1;
  const desired2 = process.env.QA_LOGIN_2 || 'DG-FT2';
  const pw2 = process.env.QA_PASSWORD_2;
  if (!adminPassword || !pw1 || !pw2) {
    throw new Error('Missing ADMIN_PASSWORD, QA_PASSWORD_1, or QA_PASSWORD_2 environment variables');
  }

  const { browser, channel } = await launchBrowser();
  const context = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await context.newPage();
  const telemetry = attachTelemetry(page, baseUrl);

  const out = {
    timestamp: istNow(),
    channel,
    baseUrl,
    initialDoctors: [],
    initialKpis: {},
    provisioned: [],
    finalDoctors: [],
    finalKpis: {},
    adminLoginCensus: null,
    adminDoctorsCensus: null,
    signOutOk: false,
    consoleErrors: [],
    failedRequests: []
  };

  try {
    await page.goto(`${baseUrl}/admin/login`, { waitUntil: 'networkidle' });
    out.adminLoginCensus = await controlCensus(page);

    await loginAdmin(page, baseUrl, adminPassword);
    await page.waitForFunction(() => {
      const tb = document.getElementById('doctorsTbody');
      return tb && !tb.textContent.includes('Loading doctor accounts');
    }, { timeout: 15000 });

    out.adminDoctorsCensus = await controlCensus(page);

    const readAdminState = async () => page.evaluate(() => {
      const kpis = {
        doctors: document.getElementById('kpiDoctors')?.textContent?.trim(),
        active: document.getElementById('kpiActive')?.textContent?.trim(),
        patients: document.getElementById('kpiPatients')?.textContent?.trim(),
        collected: document.getElementById('kpiCollected')?.textContent?.trim()
      };
      const rows = Array.from(document.querySelectorAll('#doctorsTbody tr')).map(tr => {
        const tds = Array.from(tr.querySelectorAll('td')).map(td => td.innerText.replace(/\s+/g, ' ').trim());
        const loginId = tr.querySelector('td:first-child strong')?.textContent?.trim() || (tds[0] || '').split(/\s+/)[0] || '';
        return { loginId, cells: tds };
      });
      return { kpis, rows };
    });

    const initial = await readAdminState();
    out.initialKpis = initial.kpis;
    out.initialDoctors = initial.rows;

    const existingIds = new Set(initial.rows.map(r => (r.loginId || '').toUpperCase()));

    const createIfNeeded = async (baseId, password) => {
      let targetId = baseId;
      let fallbackUsed = false;
      if (existingIds.has(targetId.toUpperCase())) {
        fallbackUsed = true;
        for (const sfx of ['B', 'C', 'D', 'E', 'F', 'G']) {
          const cand = `${baseId}${sfx}`;
          if (!existingIds.has(cand.toUpperCase())) {
            targetId = cand;
            break;
          }
        }
      }
      await page.fill('#newLoginId', targetId);
      await page.fill('#newPassword', password);
      await page.fill('#newDocName', '');
      await page.fill('#newDocEmail', '');
      const [resp] = await Promise.all([
        page.waitForResponse(r => r.url().includes('/api/admin/doctors') && r.request().method() === 'POST'),
        page.click('#createDocSubmitBtn')
      ]);
      const respStatus = resp.status();
      const respJson = await resp.json().catch(() => null);
      if (!respJson || !respJson.ok) {
        throw new Error(`Create ${targetId} failed (HTTP ${respStatus}): ${respJson && respJson.error}`);
      }
      await page.waitForFunction((id) => {
        const el = document.getElementById('credLoginId');
        return el && el.textContent.trim().toUpperCase() === id.toUpperCase();
      }, targetId, { timeout: 15000 });

      // Check banner content without logging password
      const bannerCheck = await page.evaluate((id) => ({
        visible: document.getElementById('credBanner')?.style.display !== 'none',
        urlShown: document.getElementById('credUrl')?.textContent?.trim(),
        idShown: document.getElementById('credLoginId')?.textContent?.trim(),
        pwNonEmpty: (document.getElementById('credPassword')?.textContent?.trim().length || 0) >= 8,
        alertText: document.getElementById('adminAlert')?.textContent?.trim()
      }), targetId);

      // Hide credBanner before any screenshot
      await page.evaluate(() => {
        const b = document.getElementById('credBanner');
        if (b) b.style.display = 'none';
      });
      await page.waitForTimeout(500);
      existingIds.add(targetId.toUpperCase());
      return { requestedId: baseId, actualId: targetId, fallbackUsed, bannerCheck };
    };

    out.provisioned.push(await createIfNeeded(desired1, pw1));
    out.provisioned.push(await createIfNeeded(desired2, pw2));

    const finalState = await readAdminState();
    out.finalKpis = finalState.kpis;
    out.finalDoctors = finalState.rows;

    // Take a clean screenshot of admin doctors list (credentials banner is hidden!)
    await page.screenshot({
      path: path.join(DEFAULT_REPORT_DIR, 'screenshots', 'phase0-admin-doctors.png'),
      fullPage: true
    });

    // Sign out of Admin Portal
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('a[href="/admin/logout"]')
    ]);
    out.signOutOk = page.url().includes('/admin/login');
  } finally {
    out.consoleErrors = telemetry.consoleErrors;
    out.failedRequests = telemetry.failedRequests;
    out.endpoints = telemetry.serializeEndpoints();
    await browser.close();
  }

  writeJson(path.join(DEFAULT_REPORT_DIR, 'results', 'phase0_provision.json'), out);
  console.log(JSON.stringify(out, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
