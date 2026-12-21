/**
 * Cross-Browser Verification — Microsoft Edge (channel: 'msedge', Section 10.11)
 *
 * Default (local isolated):
 *   node qa/edge_check.js
 *   Boots local wrangler dev on port 8792 with --persist-to .wrangler/state-qa-edge (migrations 0001-0007).
 *   Outputs:
 *     C:\Users\Abish\Desktop\Dentagram-QA-Full\results\edge_local.json
 *     C:\Users\Abish\Desktop\Dentagram-QA-Full\screenshots\edge-*.png
 *
 * Live mode (ONLY after coordinator clears post-Phase 9):
 *   BASE_URL=... QA_LOGIN_ID=... QA_PASSWORD=... node qa/edge_check.js --live
 *
 * NEVER writes, prints, logs, or screenshots any password or secret.
 */
const { spawn, execFileSync } = require('child_process');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  istNow,
  roundCurrency,
  loadHandoffCreds,
  attachTelemetry,
  readDomKpis,
  ensureDir,
  writeJson
} = require('./lib');

const IS_LIVE = process.argv.includes('--live');
const PORT = Number(process.env.EDGE_QA_PORT || 8792);
const PERSIST_REL = '.wrangler/state-qa-edge';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const LOCAL_AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';
const LOCAL_ADMIN_PW = 'LocAdminEdge#2026!';
const LOCAL_DOC_ID = 'DG-EDGE1';
const LOCAL_DOC_PW = 'LocDocEdge#2026!';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') {
      execFileSync('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {}
}

async function runCmd(cmd, args, cwd) {
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('close', (code) => resolve({ code, out: out.slice(-3000), err: err.slice(-3000) }));
  });
}

async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${url}/account/login`, { redirect: 'manual' });
      if (r.status === 200) return;
    } catch {}
    await wait(400);
  }
  throw new Error(`Local wrangler dev on ${PORT} did not start within ${timeoutMs}ms`);
}

class SimpleClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  capture(res) {
    const list = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of list) {
      const first = String(sc).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const k = first.slice(0, eq).trim();
      const v = first.slice(eq + 1).trim();
      if (!v || /max-age=0/i.test(sc)) this.cookies.delete(k);
      else this.cookies.set(k, v);
    }
  }
  async req(p, opts = {}) {
    const headers = new Headers(opts.headers || {});
    const c = this.cookieHeader();
    if (c) headers.set('Cookie', c);
    const res = await fetch(`${this.baseUrl}${p}`, { redirect: 'manual', ...opts, headers });
    this.capture(res);
    return res;
  }
  async postJson(p, body) {
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  }
  async postForm(p, fields) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: sp.toString()
    });
  }
}

async function provisionLocalDoctor(baseUrl) {
  const admin = new SimpleClient(baseUrl);
  const al = await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PW });
  if (al.status !== 302) throw new Error(`Local admin login failed: ${al.status}`);
  const res = await (await admin.postJson('/api/admin/doctors', {
    loginId: LOCAL_DOC_ID,
    password: LOCAL_DOC_PW,
    email: 'edge-qa@example.com'
  })).json();
  if (!res.ok) throw new Error(`Failed creating local Edge doctor: ${JSON.stringify(res)}`);
}

async function auditLayout(page) {
  return page.evaluate(() => {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const sw = document.documentElement.scrollWidth;
    const overflowPx = Math.max(0, sw - vw);

    function hasHorizontalScrollAncestor(el) {
      let cur = el.parentElement;
      while (cur && cur !== document.body && cur !== document.documentElement) {
        const st = getComputedStyle(cur);
        if ((st.overflowX === 'auto' || st.overflowX === 'scroll') && cur.scrollWidth > cur.clientWidth + 2) {
          return cur;
        }
        cur = cur.parentElement;
      }
      return null;
    }

    function clippedRect(el) {
      let r = el.getBoundingClientRect();
      let left = r.left, right = r.right, top = r.top, bottom = r.bottom;
      let cur = el.parentElement;
      while (cur && cur !== document.body) {
        const st = getComputedStyle(cur);
        if (st.overflowX === 'auto' || st.overflowX === 'scroll' || st.overflowX === 'hidden' || st.overflowX === 'clip') {
          const cr = cur.getBoundingClientRect();
          left = Math.max(left, cr.left);
          right = Math.min(right, cr.right);
          top = Math.max(top, cr.top);
          bottom = Math.min(bottom, cr.bottom);
        }
        cur = cur.parentElement;
      }
      return { left, right, top, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
    }

    const clipped = [];
    const candidates = document.querySelectorAll('.card, .card-header, .btn, button, input, select, .nav-link, .ui-kpi-cell, .ui-pd-meta, h1, h2');
    for (const el of candidates) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 4 && !hasHorizontalScrollAncestor(el) && el.closest('table, .table-responsive, .DayScrollContainer, .ui-dash-daybar, .fc-scroller') === null) {
        clipped.push({
          kind: 'offscreen-right',
          tag: el.tagName,
          id: el.id || '',
          cls: String(el.className || '').slice(0, 50),
          right: Math.round(r.right),
          vw
        });
      } else if ((s.overflowX === 'hidden' || s.overflowX === 'clip') && el.scrollWidth > el.clientWidth + 6 && el.clientWidth > 20) {
        clipped.push({
          kind: 'internal-clip',
          tag: el.tagName,
          id: el.id || '',
          cls: String(el.className || '').slice(0, 50),
          scrollW: el.scrollWidth,
          clientW: el.clientWidth,
          text: (el.innerText || '').trim().slice(0, 30)
        });
      }
      if (clipped.length >= 12) break;
    }

    const interactive = Array.from(document.querySelectorAll('header a, header button, main button, main a.btn, main input:not([type="hidden"]), main select')).filter((el) => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
      const r = clippedRect(el);
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < vh * 2;
    });
    const overlaps = [];
    for (let i = 0; i < interactive.length && overlaps.length < 10; i++) {
      const a = interactive[i];
      const ra = clippedRect(a);
      for (let j = i + 1; j < interactive.length; j++) {
        const b = interactive[j];
        if (a.contains(b) || b.contains(a)) continue;
        const rb = clippedRect(b);
        const ix = Math.max(0, Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left));
        const iy = Math.max(0, Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top));
        if (ix > 4 && iy > 4) {
          overlaps.push({
            a: (a.id || a.innerText || a.tagName).trim().slice(0, 28),
            b: (b.id || b.innerText || b.tagName).trim().slice(0, 28),
            ix: Math.round(ix),
            iy: Math.round(iy)
          });
        }
      }
    }

    return {
      vw,
      vh,
      sw,
      overflowPx,
      clippedCount: clipped.length,
      clipped,
      overlapCount: overlaps.length,
      overlaps
    };
  });
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  const shotDir = path.join(DEFAULT_REPORT_DIR, 'screenshots');
  const resDir = path.join(DEFAULT_REPORT_DIR, 'results');
  ensureDir(shotDir);
  ensureDir(resDir);

  let baseUrl = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
  let docLoginId = process.env.QA_LOGIN_ID || (IS_LIVE ? 'DG-B-jzj6c' : LOCAL_DOC_ID);
  let docPassword = process.env.QA_PASSWORD || (IS_LIVE ? '' : LOCAL_DOC_PW);
  const shotPrefix = IS_LIVE ? 'edge-live' : 'edge';
  const patientFirst = IS_LIVE ? 'EdgeSpot jzj6c' : 'Arvind';
  const patientMobile = IS_LIVE ? ('98422' + String(Date.now()).slice(-5)) : '9842299101';

  if (IS_LIVE) {
    baseUrl = (process.env.BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, '');
    if (!docPassword) {
      const creds = loadHandoffCreds();
      if (!creds.adminPassword) throw new Error('Live mode requires QA_PASSWORD or HANDOFF_CREDENTIALS adminPassword');
      const admin = new SimpleClient(baseUrl);
      const al = await admin.postForm('/admin/login', { Password: creds.adminPassword });
      if (al.status !== 302) throw new Error(`Live admin login failed: ${al.status}`);
      const list = await (await admin.req('/api/admin/doctors')).json();
      const target = (list.doctors || []).find((d) => String(d.loginId || '').toUpperCase() === docLoginId.toUpperCase());
      if (!target) throw new Error(`Doctor ${docLoginId} not found in /api/admin/doctors`);
      docPassword = crypto.randomBytes(14).toString('base64url') + 'A1!';
      const rst = await admin.postJson('/api/admin/doctors/reset-password', { id: target.id, password: docPassword });
      if (!rst.ok) throw new Error(`Failed refreshing in-memory password for ${docLoginId}`);
    }
  }

  const report = {
    mode: IS_LIVE ? 'live' : 'local',
    timestamp: istNow(),
    baseUrl,
    browserChannel: 'msedge',
    browserVersion: null,
    migrationsApplied: [],
    timings: {},
    steps: {},
    responsive: { '1280x720': [], '375x812': [] },
    consoleErrors: [],
    consoleWarnings: [],
    pageErrors: [],
    failedRequests: [],
    screenshots: [],
    passed: false
  };

  let server = null;
  let browser = null;

  try {
    if (!IS_LIVE) {
      fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
      const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
      const migRes = await runCmd(
        wranglerBin,
        ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL],
        repoRoot
      );
      if (migRes.code !== 0) {
        throw new Error(`D1 migrations failed: ${migRes.out}\n${migRes.err}`);
      }
      report.migrationsApplied = (migRes.out.match(/000\d_[^\s│]+/g) || []);

      server = spawn(
        wranglerBin,
        [
          'dev', '--port', String(PORT), '--local', '--persist-to', PERSIST_REL,
          '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
          '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PW}`,
          '--var', 'REQUIRE_AUTH:true'
        ],
        { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
      );
      await waitForServer(baseUrl, 45000);
      await provisionLocalDoctor(baseUrl);
    }

    browser = await chromium.launch({ headless: true, channel: 'msedge' });
    report.browserVersion = browser.version();

    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    const tel = attachTelemetry(page, baseUrl);

    // 1. Sign-in
    let t0 = Date.now();
    await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    const loginLoadMs = Date.now() - t0;
    await page.fill('#UserName', docLoginId);
    await page.fill('#Password', docPassword);
    // Password toggle check in Edge
    const pwBefore = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwAfterShow = await page.getAttribute('#Password', 'type');
    await page.click('#togglePasswordBtn');
    const pwAfterHide = await page.getAttribute('#Password', 'type');

    t0 = Date.now();
    await Promise.all([
      page.waitForNavigation({ waitUntil: 'networkidle' }),
      page.click('button[type="submit"]')
    ]);
    const signInMs = Date.now() - t0;
    const afterLoginUrl = page.url();
    report.timings.loginLoadMs = loginLoadMs;
    report.timings.signInMs = signInMs;
    report.steps.signIn = {
      passed: afterLoginUrl.includes('/onboarding') || afterLoginUrl.includes('/home'),
      landedUrl: afterLoginUrl,
      pwToggleOk: pwBefore === 'password' && pwAfterShow === 'text' && pwAfterHide === 'password'
    };

    // 2. Onboarding (if landed on /onboarding)
    if (afterLoginUrl.includes('/onboarding')) {
      t0 = Date.now();
      await page.fill('#doctorName', 'Dr. Priya Narayanan');
      await page.fill('#clinicName', 'Kovai Edge Dental Care');
      await page.fill('#qualification', 'BDS, MDS');
      await page.fill('#registrationNo', 'TNDC-87920');
      await page.selectOption('#specialization', 'Endodontics');
      await page.fill('#phone', '9842208792');
      await page.fill('#email', 'edge-qa@example.com');
      await page.fill('#branch1Name', 'RS Puram');
      await page.fill('#branch2Name', 'Peelamedu');
      await page.fill('#city', 'Coimbatore');
      await page.fill('#state', 'Tamil Nadu');
      await page.fill('#address', '42 DB Road, RS Puram, Coimbatore');
      await Promise.all([
        page.waitForNavigation({ waitUntil: 'networkidle' }),
        page.click('button[type="submit"]')
      ]);
      const onboardingMs = Date.now() - t0;
      report.timings.onboardingMs = onboardingMs;
      report.steps.onboarding = {
        performed: true,
        passed: page.url().includes('/home'),
        landedUrl: page.url()
      };
    } else {
      report.steps.onboarding = { performed: false, passed: true, note: 'Already onboarded' };
    }

    // 3. Quick Add Patient on Dashboard so KPIs, Chart, Booking, Check-In, Payment/Void, Rx have a clean target
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.fill('#firstName2', patientFirst);
    await page.fill('#cellPhone2', patientMobile);
    await page.fill('#allergies2', 'Penicillin allergy');
    const [qaResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/home/quickaddpatient'), { timeout: 10000 }),
      page.click('#btnSave')
    ]);
    const qaJson = await qaResp.json().catch(() => ({}));
    let patientId = String(qaJson?.patient?.id || qaJson?.patientId || qaJson?.id || '');
    if (!patientId) {
      const ls = await page.evaluate(async () => {
        const r = await fetch('/api/local-store', { credentials: 'same-origin' });
        return r.json();
      });
      const found = (ls?.state?.patients || []).find((p) => String(p.mobile || '').includes(patientMobile)) || (ls?.state?.patients || [])[0];
      patientId = String(found?.id || '');
    }
    await page.waitForTimeout(500);

    // Reload Dashboard to verify KPIs, ZingChart, and Appointment Slots
    t0 = Date.now();
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(600);
    const dashboardLoadMs = Date.now() - t0;
    report.timings.dashboardLoadMs = dashboardLoadMs;

    const dashCheck = await page.evaluate(() => {
      const chartEl = document.getElementById('chartDiv3');
      const chartBox = chartEl ? chartEl.getBoundingClientRect() : null;
      const chartRendered = Boolean(
        chartEl &&
        !chartEl.classList.contains('d-none') &&
        chartBox && chartBox.width > 100 && chartBox.height > 100 &&
        chartEl.querySelector('svg, canvas, [id*="chartDiv3"]')
      );
      const dayItems = document.querySelectorAll('#appointmentDayScroll .DayScrollItem').length;
      const slotItems = document.querySelectorAll('#AppointmentTimingsdiv .AppointmentTime').length;
      const freeSlots = document.querySelectorAll('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"])').length;
      return { chartRendered, chartRect: chartBox ? { w: Math.round(chartBox.width), h: Math.round(chartBox.height) } : null, dayItems, slotItems, freeSlots };
    });
    // Click Next 7 Days & Prev 7 Days to confirm slot navigation works in Edge
    await page.click('#dayNextBtn');
    await page.waitForTimeout(450);
    const nextWeekFirstDate = await page.locator('#appointmentDayScroll .DayScrollItem').first().getAttribute('data-appointmentdate').catch(() => '');
    await page.click('#dayPrevBtn');
    await page.waitForTimeout(450);
    const dashKpisInitial = await readDomKpis(page);

    const dashShot1280 = path.join(shotDir, `${shotPrefix}-dashboard-1280.png`);
    await page.screenshot({ path: dashShot1280, fullPage: true });
    report.screenshots.push(dashShot1280);

    report.steps.dashboard = {
      passed: dashKpisInitial.activePatients >= 1 && dashCheck.chartRendered && dashCheck.dayItems >= 7 && dashCheck.slotItems > 0,
      kpis: dashKpisInitial,
      ...dashCheck,
      nextWeekFirstDate,
      patientId
    };

    // 4. Booking via Quick Book Modal on Dashboard
    t0 = Date.now();
    await page.click('#homeBookNextSlotBtn');
    await page.waitForSelector('#uiQuickBookBackdrop #eventTitle', { state: 'visible', timeout: 8000 });
    await page.fill('#uiQuickBookBackdrop #eventTitle', patientFirst);
    await page.waitForTimeout(400);
    const acItem = page.locator('.ui-autocomplete .ui-menu-item, .autocomplete-suggestions .autocomplete-suggestion').first();
    if (await acItem.count()) {
      await acItem.click();
    } else {
      await page.keyboard.press('ArrowDown');
      await page.keyboard.press('Enter');
    }
    await page.waitForTimeout(250);
    const [bookResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/calendar/saveevent'), { timeout: 10000 }),
      page.click('#uiQuickBookSubmitBtn')
    ]);
    const bookingMs = Date.now() - t0;
    report.timings.bookingMs = bookingMs;
    await page.waitForTimeout(600);
    const dashKpisAfterBook = await readDomKpis(page);
    const todayApptText = await page.locator('#todayAppointment').innerText().catch(() => '');

    const bookingShot = path.join(shotDir, `${shotPrefix}-booking-1280.png`);
    await page.screenshot({ path: bookingShot, fullPage: false });
    report.screenshots.push(bookingShot);

    report.steps.booking = {
      passed: bookResp.status() < 400 && todayApptText.toLowerCase().includes(patientFirst.toLowerCase()),
      status: bookResp.status(),
      todayAppointmentsKpi: dashKpisAfterBook.todayAppointments
    };

    // 5. Check-In on Dashboard
    t0 = Date.now();
    const chkBtn = page.locator('#todayAppointment button:has-text("Check In"), #todayAppointment [hx-post*="patientcheckin"]').first();
    let checkinStatus = 0;
    let checkinVia = 'dashboard';
    if (await chkBtn.count()) {
      const [cResp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/home/patientcheckin'), { timeout: 10000 }),
        chkBtn.click()
      ]);
      checkinStatus = cResp.status();
    } else {
      checkinVia = 'patient-detail';
      await page.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
      const [cResp] = await Promise.all([
        page.waitForResponse((r) => r.url().includes('/home/patientcheckin'), { timeout: 10000 }),
        page.click('#checkins')
      ]);
      checkinStatus = cResp.status();
      await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    }
    const checkinMs = Date.now() - t0;
    report.timings.checkinMs = checkinMs;
    await page.waitForTimeout(500);
    const todayCheckinText = await page.locator('#todayCheckin').innerText().catch(() => '');
    const kpiAfterCheckin = await readDomKpis(page);
    report.steps.checkIn = {
      passed: checkinStatus > 0 && checkinStatus < 400 && (kpiAfterCheckin.checkinBadge >= 1 || todayCheckinText.toLowerCase().includes(patientFirst.toLowerCase())),
      via: checkinVia,
      status: checkinStatus,
      checkinBadge: kpiAfterCheckin.checkinBadge
    };

    // 6. Payment & Void on Patient Detail + Dashboard KPI verification
    await page.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    t0 = Date.now();
    await page.click('#pdActionRail button[data-pd-action="bill"]');
    await page.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 8000 });
    await page.fill('#uiAddBillForm_op input[name="description"]', 'Edge Cross-Browser RCT');
    await page.fill('#uiAddBillForm_op input[name="total"]', '1500');
    await page.fill('#uiAddBillForm_op input[name="paid"]', '500');
    await page.selectOption('#uiAddBillForm_op select[name="paymentMode"]', 'UPI / GPay').catch(() => {});
    const [addBillResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/patient/getaddbill') && r.request().method() === 'POST', { timeout: 10000 }),
      page.click('#uiAddBillForm_op button[type="submit"]')
    ]);
    await page.waitForFunction(
      () => /Edge Cross-Browser RCT/i.test(document.querySelector('#pdActionModal [data-bill-card]')?.innerText || ''),
      { timeout: 8000 }
    );
    await page.waitForLoadState('networkidle').catch(() => {});
    const cardAfterCreate = (await page.locator('#pdActionModal [data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

    // Add partial payment of 500 -> Paid 1000, Balance 500
    const payAmtInput = page.locator('#pdActionModal .js-bill-pay-row .js-bill-pay-amt').first();
    let addPayStatus = 0;
    if (await payAmtInput.count()) {
      await payAmtInput.fill('500');
      const directPayPromise = page.waitForResponse((r) => r.url().includes('/patient/addpayment'), { timeout: 8000 }).then((r) => ({ kind: 'direct', resp: r })).catch(() => null);
      const confirmPromise = page.waitForSelector('[data-ui-modal-confirm]', { state: 'visible', timeout: 8000 }).then(() => ({ kind: 'confirm' })).catch(() => null);
      await page.locator('#pdActionModal .js-bill-pay-row .js-bill-add-pay').first().click();
      const firstOutcome = await Promise.race([directPayPromise, confirmPromise]);
      if (firstOutcome && firstOutcome.kind === 'confirm') {
        const [payResp] = await Promise.all([
          page.waitForResponse((r) => r.url().includes('/patient/addpayment'), { timeout: 10000 }),
          page.click('[data-ui-modal-confirm]')
        ]);
        addPayStatus = payResp.status();
      } else if (firstOutcome && firstOutcome.kind === 'direct') {
        addPayStatus = firstOutcome.resp.status();
      } else {
        const modalDiag = await page.evaluate(() => ({
          payInputVal: document.querySelector('#pdActionModal .js-bill-pay-amt')?.value || '',
          modalHtml: (document.getElementById('pdActionModalBody')?.innerText || '').slice(0, 300),
          confirmVisible: Boolean(document.querySelector('[data-ui-modal-confirm]'))
        }));
        throw new Error('Payment click neither opened confirm modal nor fired /patient/addpayment: ' + JSON.stringify(modalDiag));
      }
      await page.waitForFunction(
        () => /Paid:\s*₹?1,000/i.test(document.querySelector('#pdActionModal [data-bill-card]')?.innerText || ''),
        { timeout: 8000 }
      );
    }
    const paymentMs = Date.now() - t0;
    report.timings.paymentMs = paymentMs;
    const cardAfterPay = (await page.locator('#pdActionModal [data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

    // Verify Dashboard KPIs reflect ₹1,000 collected & ₹500 pending
    await page.click('#pdActionModal [data-ui-modal-close]');
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const kpiAfterPay = await readDomKpis(page);

    // Re-open Billing and Void the invoice
    await page.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    t0 = Date.now();
    await page.click('#pdActionRail button[data-pd-action="bill"]');
    await page.waitForSelector('#pdActionModal .js-bill-void', { state: 'visible', timeout: 8000 });
    await page.locator('#pdActionModal .js-bill-void').first().click();
    await page.waitForSelector('#pdActionModal .js-vb-confirm', { state: 'visible', timeout: 6000 });
    const voidReasonInp = page.locator('#pdActionModal .js-bill-inline-editor input[type="text"], #pdActionModal .js-bill-inline-editor textarea, #pdActionModal .js-void-reason').first();
    if (await voidReasonInp.count()) {
      await voidReasonInp.fill('Edge QA void verification');
    }
    const [voidResp] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/patient/voidbill'), { timeout: 10000 }),
      page.locator('#pdActionModal .js-vb-confirm').first().click()
    ]);
    await page.waitForFunction(
      () => /voided/i.test(document.querySelector('#pdActionModal [data-bill-card]')?.innerText || ''),
      { timeout: 8000 }
    );
    const voidMs = Date.now() - t0;
    report.timings.voidMs = voidMs;
    const cardAfterVoid = (await page.locator('#pdActionModal [data-bill-card]').first().innerText().catch(() => '')).replace(/\s+/g, ' ').trim();
    const payRowsAfterVoid = await page.locator('#pdActionModal [data-bill-card] .js-bill-pay-row').count();

    const billingVoidShot = path.join(shotDir, `${shotPrefix}-billing-void-1280.png`);
    await page.screenshot({ path: billingVoidShot, fullPage: false });
    report.screenshots.push(billingVoidShot);
    await page.click('#pdActionModal [data-ui-modal-close]');

    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const kpiAfterVoid = await readDomKpis(page);

    report.steps.paymentAndVoid = {
      passed: (
        addBillResp.status() < 400 &&
        addPayStatus > 0 && addPayStatus < 400 &&
        roundCurrency(kpiAfterPay.totalCollected - dashKpisInitial.totalCollected) === 1000 &&
        roundCurrency(kpiAfterPay.totalPending - dashKpisInitial.totalPending) === 500 &&
        voidResp.status() < 400 &&
        /void/i.test(cardAfterVoid) &&
        payRowsAfterVoid === 0 &&
        roundCurrency(kpiAfterVoid.totalCollected) === roundCurrency(dashKpisInitial.totalCollected) &&
        roundCurrency(kpiAfterVoid.totalPending) === roundCurrency(dashKpisInitial.totalPending)
      ),
      cardAfterCreate,
      cardAfterPay,
      kpiBefore: { totalCollected: dashKpisInitial.totalCollected, totalPending: dashKpisInitial.totalPending },
      kpiAfterPay: { totalCollected: kpiAfterPay.totalCollected, totalPending: kpiAfterPay.totalPending },
      voidStatus: voidResp.status(),
      cardAfterVoid,
      payRowsAfterVoid,
      kpiAfterVoid: { totalCollected: kpiAfterVoid.totalCollected, totalPending: kpiAfterVoid.totalPending }
    };

    // 7. Prescription + Prescription / Case Paper Print Preview
    await page.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    t0 = Date.now();
    await page.click('#pdActionRail button[data-pd-action="prescription"]');
    await page.waitForSelector('#pdActionModalBody input[name="medicine"]', { state: 'visible', timeout: 8000 });
    await page.fill('#pdActionModalBody input[name="medicine"]', 'Paracetamol 500mg');
    await page.fill('#pdActionModalBody input[name="dosage"]', '1-0-1');
    await page.fill('#pdActionModalBody input[name="duration"]', '3 Days');
    await page.fill('#pdActionModalBody input[name="instruction"]', 'After Food');
    await page.click('#pdActionModalBody button[type="submit"]');
    await page.waitForFunction(() => (document.getElementById('pdActionModalBody')?.innerText || '').includes('Paracetamol 500mg'), { timeout: 8000 });
    await page.click('#pdActionModal [data-ui-modal-close]');
    await page.waitForSelector('#pdActionModal', { state: 'hidden', timeout: 5000 }).catch(() => {});

    // Open Case Paper / Rx Print Preview from Patient Detail
    await page.click('#PatientCasePaper');
    await page.waitForSelector('#pdActionModal .js-print-case-paper, #pdActionModal button:has-text("Print")', { state: 'visible', timeout: 8000 });
    await page.waitForFunction((name) => {
      const t = document.getElementById('pdActionModalBody')?.innerText || '';
      return t.includes('Paracetamol 500mg') && t.toLowerCase().includes(name.toLowerCase());
    }, patientFirst, { timeout: 8000 });
    await page.evaluate(() => {
      window.__edgePrintCalls = 0;
      window.print = () => { window.__edgePrintCalls += 1; };
    });
    const printBtn = page.locator('#pdActionModal .js-print-case-paper, #pdActionModal button:has-text("Print"), #pdActionModal a:has-text("Print")').first();
    const printBtnVisible = (await printBtn.count()) > 0 && await printBtn.isVisible().catch(() => false);
    if (printBtnVisible) {
      await printBtn.click();
      await page.waitForTimeout(250);
    }
    const modalPrintCalls = await page.evaluate(() => window.__edgePrintCalls || 0);
    const modalPreviewText = (await page.locator('#pdActionModalBody').innerText().catch(() => '')).replace(/\s+/g, ' ').trim();

    const rxPrintShot1280 = path.join(shotDir, `${shotPrefix}-rx-print-1280.png`);
    await page.screenshot({ path: rxPrintShot1280, fullPage: false });
    report.screenshots.push(rxPrintShot1280);
    if (await page.locator('#pdActionModal [data-ui-modal-close]').isVisible().catch(() => false)) {
      await page.click('#pdActionModal [data-ui-modal-close]');
    }

    // Also verify Consultation Preview & Print tab (#tab5) + CSS @media print in Edge
    await page.goto(`${baseUrl}/dental/consultation?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    await page.click('#tab5');
    await page.waitForFunction(() => (document.getElementById('section5')?.innerText || '').includes('Paracetamol 500mg'), { timeout: 8000 });
    await page.emulateMedia({ media: 'print' });
    const printMediaCheck = await page.evaluate(() => {
      const sheet = document.querySelector('#section5 .ui-print-sheet');
      const hideBtn = document.querySelector('#section5 .ui-print-hide');
      return {
        sheetVisible: sheet ? getComputedStyle(sheet).display !== 'none' : false,
        printBtnHiddenInPrintMedia: hideBtn ? getComputedStyle(hideBtn).display === 'none' : false
      };
    });
    await page.emulateMedia({ media: 'screen' });
    const rxPrintMs = Date.now() - t0;
    report.timings.rxPrintPreviewMs = rxPrintMs;

    report.steps.prescriptionPrintPreview = {
      passed: (
        /Paracetamol 500mg/.test(modalPreviewText) &&
        modalPreviewText.toLowerCase().includes(patientFirst.toLowerCase()) &&
        printBtnVisible &&
        modalPrintCalls >= 1 &&
        printMediaCheck.sheetVisible &&
        printMediaCheck.printBtnHiddenInPrintMedia
      ),
      printBtnVisible,
      modalPrintCalls,
      printMediaCheck,
      hasClinicAndDocHeader: /Dental|Clinic|Dr\./i.test(modalPreviewText)
    };

    // 8. Responsive checks at 1280x720 and 375x812 across core routes
    const routesToCheck = IS_LIVE
      ? [
          { name: 'dashboard', path: '/home/index' },
          { name: 'patient-detail', path: `/patient/detail?patientid=${encodeURIComponent(patientId)}` }
        ]
      : [
          { name: 'dashboard', path: '/home/index' },
          { name: 'calendar', path: '/calendar/index' },
          { name: 'patient-detail', path: `/patient/detail?patientid=${encodeURIComponent(patientId)}` },
          { name: 'consultation', path: `/dental/consultation?patientid=${encodeURIComponent(patientId)}` },
          { name: 'reports', path: '/report/reports' },
          { name: 'settings', path: '/home/settings' }
        ];

    for (const vp of [{ key: '1280x720', width: 1280, height: 720 }, { key: '375x812', width: 375, height: 812 }]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const r of routesToCheck) {
        const navT0 = Date.now();
        const resp = await page.goto(`${baseUrl}${r.path}`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(450);
        const navMs = Date.now() - navT0;
        const layout = await auditLayout(page);

        if (vp.key === '375x812' && ['dashboard', 'patient-detail', 'consultation'].includes(r.name)) {
          const shot = path.join(shotDir, `${shotPrefix}-${r.name}-375.png`);
          await page.screenshot({ path: shot, fullPage: true });
          report.screenshots.push(shot);
        }

        report.responsive[vp.key].push({
          route: r.path,
          name: r.name,
          status: resp ? resp.status() : 0,
          navMs,
          ...layout
        });
      }
    }

    // Mobile Patient Case Paper print preview modal check at 375x812
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(patientId)}`, { waitUntil: 'networkidle' });
    await page.click('#PatientCasePaper');
    await page.waitForSelector('#pdActionModal .js-print-case-paper, #pdActionModal button:has-text("Print")', { state: 'visible', timeout: 8000 });
    await page.waitForFunction(() => (document.getElementById('pdActionModalBody')?.innerText || '').includes('Paracetamol 500mg'), { timeout: 8000 });
    const mobileModalLayout = await auditLayout(page);
    const rxMobileShot = path.join(shotDir, `${shotPrefix}-rx-print-375.png`);
    await page.screenshot({ path: rxMobileShot, fullPage: false });
    report.screenshots.push(rxMobileShot);
    report.responsive['375x812'].push({
      route: '/patient/detail#PatientCasePaper',
      name: 'rx-print-modal',
      status: 200,
      navMs: 0,
      ...mobileModalLayout
    });

    report.consoleErrors = tel.consoleErrors;
    report.consoleWarnings = tel.consoleWarnings;
    report.pageErrors = tel.pageErrors;
    report.abortedNavigationRequests = tel.failedRequests.filter((f) => f.error === 'net::ERR_ABORTED');
    report.failedRequests = tel.failedRequests.filter((f) => f.error !== 'net::ERR_ABORTED');

    const overflowIssues = [...report.responsive['1280x720'], ...report.responsive['375x812']].filter((x) => x.overflowPx > 0 || x.overlapCount > 0 || x.clippedCount > 0);
    const stepValues = Object.values(report.steps);
    report.summary = {
      stepsTotal: stepValues.length,
      stepsPassed: stepValues.filter((s) => s.passed).length,
      responsiveChecks: report.responsive['1280x720'].length + report.responsive['375x812'].length,
      responsiveIssuesCount: overflowIssues.length,
      consoleErrorsCount: report.consoleErrors.length,
      pageErrorsCount: report.pageErrors.length,
      failedRequestsCount: report.failedRequests.length,
      abortedNavigationRequestsCount: report.abortedNavigationRequests.length
    };
    report.passed = (
      report.summary.stepsPassed === report.summary.stepsTotal &&
      report.summary.consoleErrorsCount === 0 &&
      report.summary.pageErrorsCount === 0 &&
      report.summary.failedRequestsCount === 0 &&
      overflowIssues.length === 0
    );

    const outName = IS_LIVE ? 'edge_live.json' : 'edge_local.json';
    writeJson(path.join(resDir, outName), report);
    console.log(JSON.stringify({
      mode: report.mode,
      browserChannel: report.browserChannel,
      browserVersion: report.browserVersion,
      passed: report.passed,
      summary: report.summary,
      timings: report.timings,
      steps: report.steps,
      overflowIssues
    }, null, 2));
  } finally {
    if (browser) await browser.close().catch(() => {});
    if (server) killProc(server);
  }
}

main().then(() => process.exit(0)).catch((err) => {
  console.error(err);
  process.exit(1);
});
