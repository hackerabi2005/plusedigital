/**
 * Phase 10 Comprehensive Suite:
 *   M14: Device / Visual Stress (12 widths, landscape, zoom 100/150/200/400%, 200% text size,
 *        dark/reduced-motion/forced-colors/print, touch emulation, 4x CPU + Slow 3G, layout audit)
 *   M15: Accessibility (@axe-core/playwright across all screens, keyboard-only E2E flows,
 *        modal focus trap & return, landmarks/labels/errors, live-region toasts, Tamil lang="ta", 200% zoom)
 *   M9:  Fault Injection (offline, 10s delay, 500/401/403/429, malformed HTML on JSON/HTMX,
 *        retry non-duplication, out-of-order response, blocking WASM/CSS/JS/font/logo)
 *   M10: Time Travel & Locale (midnight, 11:30 PM today vs 12:30 AM tomorrow, month-end,
 *        year-end, leap day 2028-02-29; IST, UTC, America/Los_Angeles, Pacific/Kiritimati;
 *        en-IN, en-US, ta-IN, hi-IN)
 *
 * Usage:
 *   node qa/phase10_suite.js              # Isolated local wrangler dev on port 8794 (.wrangler/state-qa10)
 *   BASE_URL=... QA_LOGIN_ID=... QA_PASSWORD=... node qa/phase10_suite.js --live
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const AxeBuilder = require('@axe-core/playwright').default;
const {
  DEFAULT_REPORT_DIR,
  istNow,
  istDateOffset,
  launchBrowser,
  attachTelemetry,
  loginDoctor,
  ensureDir,
  writeJson
} = require('./lib');

const PORT = Number(process.env.QA10_PORT || 8794);
const PERSIST_REL = '.wrangler/state-qa10';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const LOCAL_AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';
const LOCAL_ADMIN_PW = 'LocAdmin10#2026!';
const LOCAL_DOC_ID = 'DG-P10L';
const LOCAL_DOC_PW = 'LocDoc10#2026!';

function wait(ms) { return new Promise(r => setTimeout(r, ms)); }

function killProc(proc) {
  if (!proc || proc.killed) return;
  try {
    if (process.platform === 'win32') {
      spawn('taskkill', ['/pid', String(proc.pid), '/T', '/F'], { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {}
}

async function runCmd(cmd, args, cwd) {
  return new Promise(resolve => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', d => { out += d.toString(); });
    p.stderr.on('data', d => { err += d.toString(); });
    p.on('close', code => resolve({ code, out: out.slice(-3000), err: err.slice(-3000) }));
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

async function seedLocalEnv(baseUrl) {
  const admin = new SimpleClient(baseUrl);
  const al = await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PW });
  if (al.status !== 302) throw new Error(`Local admin login failed: ${al.status}`);
  const cr = await (await admin.postJson('/api/admin/doctors', {
    loginId: LOCAL_DOC_ID,
    password: LOCAL_DOC_PW,
    email: 'p10local@example.com'
  })).json();
  if (!cr.ok) throw new Error(`Failed creating local doctor: ${JSON.stringify(cr)}`);

  const doc = new SimpleClient(baseUrl);
  await doc.postForm('/account/login', { UserName: LOCAL_DOC_ID, Password: LOCAL_DOC_PW });
  await doc.postForm('/onboarding/profile', {
    doctorName: 'Dr. Aarthi Subramanian',
    clinicName: 'Coimbatore Smile Care',
    qualification: 'BDS, MDS',
    registrationNo: 'TNDC-10421',
    specialization: 'Endodontics',
    phone: '9842200010',
    email: 'p10local@example.com',
    branch1Name: 'RS Puram',
    branch2Name: 'Peelamedu',
    city: 'Coimbatore',
    state: 'Tamil Nadu',
    address: '100 DB Road, RS Puram'
  });

  const p1Res = await (await doc.postJson('/home/quickaddpatient', {
    FirstName: 'Ramaswamy',
    LastName: 'Pillai',
    CellPhone: '9842211001',
    Location: 'loc-1',
    Gender: '1',
    Allergies: 'Penicillin allergy, Diabetes',
    DateOfBirth: '15/06/1980'
  })).json();
  const p2Res = await (await doc.postJson('/home/quickaddpatient', {
    FirstName: 'அருண்',
    LastName: 'குமார்',
    CellPhone: '9842211002',
    Location: 'loc-1',
    Gender: '1',
    Allergies: 'Sulfa'
  })).json();
  const p3Res = await (await doc.postJson('/home/quickaddpatient', {
    FirstName: 'Meenakshi',
    LastName: 'Sundaram',
    CellPhone: '9842211003',
    Location: 'loc-2',
    Gender: '2',
    Allergies: ''
  })).json();

  const extractPid = (r) => (typeof r === 'string' || typeof r === 'number') ? String(r) : String(r?.patient?.id || r?.patientId || r?.id || '');
  let p1Id = extractPid(p1Res);
  let p2Id = extractPid(p2Res);
  let p3Id = extractPid(p3Res);
  if (!p1Id || !p2Id || !p3Id) {
    const ls = await (await doc.req('/api/local-store')).json();
    const pts = ls?.state?.patients || [];
    if (!p1Id) p1Id = String(pts[0]?.id || '');
    if (!p2Id) p2Id = String(pts[1]?.id || pts[0]?.id || '');
    if (!p3Id) p3Id = String(pts[2]?.id || pts[0]?.id || '');
  }

  const todayDmy = istDateOffset(0).dmy;
  const tomDmy = istDateOffset(1).dmy;

  const a1 = await (await doc.postForm('/calendar/saveevent', {
    PatientID: p1Id, NewEventDate: todayDmy, NewEventTime: '10:30 AM',
    NewEventDuration: '30', Location: 'loc-1', Treatment: 'Root Canal Assessment', CheckConflict: 'true'
  })).json().catch(() => null);
  const a2 = await (await doc.postForm('/calendar/saveevent', {
    PatientID: p2Id, NewEventDate: todayDmy, NewEventTime: '11:30 PM',
    NewEventDuration: '30', Location: 'loc-1', Treatment: 'Follow-up Check', CheckConflict: 'true'
  })).json().catch(() => null);
  await doc.postForm('/calendar/saveevent', {
    PatientID: p3Id, NewEventDate: tomDmy, NewEventTime: '12:30 AM',
    NewEventDuration: '30', Location: 'loc-1', Treatment: 'Early Follow-up', CheckConflict: 'true'
  });

  if (a1?.appointment?.id) {
    await doc.postForm('/home/patientcheckin', { patientID: p1Id, appointmentID: String(a1.appointment.id) });
  }

  // Add bills: 1 paid, 1 partial, 1 unpaid, 1 voided
  await doc.postForm('/patient/getaddbill', {
    patientId: p1Id, invoiceType: 'op', description: 'Root Canal Stage 1',
    total: '4500', paid: '2000', paymentMode: 'UPI / GPay'
  });
  await doc.postForm('/patient/getaddbill', {
    patientId: p2Id, invoiceType: 'op', description: 'Scaling & Polishing',
    total: '1200', paid: '1200', paymentMode: 'Cash'
  });
  await doc.postForm('/patient/getaddbill', {
    patientId: p3Id, invoiceType: 'op', description: 'Composite Restoration',
    total: '125000', paid: '25000', paymentMode: 'Card'
  });

  return { p1Id, p2Id, p3Id, appt1Id: a1?.appointment?.id, appt2Id: a2?.appointment?.id };
}

async function auditLayoutDom(page, checkSmallTargets = false) {
  return page.evaluate((chkTap) => {
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const sw = document.documentElement.scrollWidth;
    const overflowPx = Math.max(0, sw - vw);

    // Elements extending past viewport right edge or clipped internally
    const clipped = [];
    const candidates = document.querySelectorAll('.card, .card-header, .btn, button, input, select, .nav-link, .ui-kpi-card, .ui-pd-meta, h1, h2, .fc');
    for (const el of candidates) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden') continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right > vw + 4 && el.closest('table, .table-responsive, .DayScrollContainer, .ui-dash-daybar, .fc-scroller') === null) {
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

    // Check pairwise overlap among visible primary interactive buttons/inputs/links in header & main
    const interactive = Array.from(document.querySelectorAll('header a, header button, main button, main a.btn, main input:not([type="hidden"]), main select')).filter(el => {
      if (el.closest('details:not([open])')) return false;
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility === 'hidden' || parseFloat(s.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 4 && r.height > 4 && r.bottom > 0 && r.top < vh * 2;
    });
    const overlaps = [];
    for (let i = 0; i < interactive.length && overlaps.length < 10; i++) {
      const a = interactive[i];
      const ra = a.getBoundingClientRect();
      for (let j = i + 1; j < interactive.length; j++) {
        const b = interactive[j];
        if (a.contains(b) || b.contains(a)) continue;
        const rb = b.getBoundingClientRect();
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

    const smallTapTargets = [];
    if (chkTap) {
      const tapEls = document.querySelectorAll('button, a[href], input:not([type="hidden"]):not([type="radio"]):not([type="checkbox"]), select, [role="tab"], [role="button"]');
      for (const el of tapEls) {
        const s = getComputedStyle(el);
        if (s.display === 'none' || s.visibility === 'hidden') continue;
        const r = el.getBoundingClientRect();
        if (r.width === 0 || r.height === 0) continue;
        if (r.height < 44 || r.width < 44) {
          smallTapTargets.push({
            tag: el.tagName,
            id: el.id || '',
            text: (el.innerText || el.getAttribute('aria-label') || el.title || '').replace(/\s+/g, ' ').trim().slice(0, 32),
            w: Math.round(r.width),
            h: Math.round(r.height)
          });
        }
      }
    }

    return {
      vw,
      scrollW: sw,
      overflowPx,
      clippedCount: clipped.length,
      clipped,
      overlapCount: overlaps.length,
      overlaps,
      smallTapCount: smallTapTargets.length,
      smallTapTargets: smallTapTargets.slice(0, 20)
    };
  }, checkSmallTargets);
}

async function runM14(browser, baseUrl, creds, patientId, shotDir) {
  const m14 = {
    viewports: [],
    landscape: [],
    zoomLevels: [],
    textSize200: [],
    mediaFeatures: {},
    touchDrawerAndModals: {},
    cpuSlow3G: {}
  };

  const screensCore = [
    '/home/index',
    '/calendar/index',
    `/patient/detail?patientid=${patientId}`,
    `/dental/consultation?patientid=${patientId}`,
    '/home/appointmentlist',
    '/report/reports',
    '/patientconnect/index',
    '/lab/laboratory',
    '/home/settings',
    '/home/profileview',
    '/home/search'
  ];

  // 1. All 12 widths: 320, 360, 375, 390, 414, 768, 820, 1024, 1280, 1366, 1440, 1920
  const widths = [
    { w: 320, h: 568, screens: ['/account/login', '/home/index', `/patient/detail?patientid=${patientId}`, `/dental/consultation?patientid=${patientId}`, '/calendar/index', '/report/reports', '/patientconnect/index'] },
    { w: 360, h: 800, screens: ['/home/index', `/patient/detail?patientid=${patientId}`, '/home/appointmentlist'] },
    { w: 375, h: 812, screens: screensCore },
    { w: 390, h: 844, screens: ['/home/index', `/dental/consultation?patientid=${patientId}`, '/lab/laboratory'] },
    { w: 414, h: 896, screens: ['/home/index', '/home/settings', '/home/profileview'] },
    { w: 768, h: 1024, screens: screensCore },
    { w: 820, h: 1180, screens: ['/home/index', `/patient/detail?patientid=${patientId}`, '/calendar/index'] },
    { w: 1024, h: 768, screens: ['/home/index', `/patient/detail?patientid=${patientId}`, `/dental/consultation?patientid=${patientId}`] },
    { w: 1280, h: 720, screens: screensCore },
    { w: 1366, h: 768, screens: ['/home/index', '/report/reports'] },
    { w: 1440, h: 900, screens: ['/home/index', `/patient/detail?patientid=${patientId}`] },
    { w: 1920, h: 1080, screens: ['/home/index', `/dental/consultation?patientid=${patientId}`, '/report/reports'] }
  ];

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  const tel = attachTelemetry(page, baseUrl);
  await loginDoctor(page, baseUrl, creds.id, creds.pw);

  for (const vp of widths) {
    await page.setViewportSize({ width: vp.w, height: vp.h });
    for (const route of vp.screens) {
      if (route === '/account/login') {
        const anonCtx = await browser.newContext({ viewport: { width: vp.w, height: vp.h } });
        const anonPage = await anonCtx.newPage();
        await anonPage.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        const audit = await auditLayoutDom(anonPage, vp.w <= 820);
        m14.viewports.push({ viewport: `${vp.w}x${vp.h}`, route, ...audit });
        await anonCtx.close();
        continue;
      }
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(250);
      const audit = await auditLayoutDom(page, vp.w <= 820);
      m14.viewports.push({ viewport: `${vp.w}x${vp.h}`, route, ...audit });
      if ((vp.w === 320 || vp.w === 375 || vp.w === 768) && (route === '/home/index' || route.startsWith('/patient/detail') || route.startsWith('/dental/consultation') || audit.overflowPx > 0 || audit.overlapCount > 0)) {
        const tag = route.split('?')[0].replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
        await page.screenshot({ path: path.join(shotDir, `m14-vp-${vp.w}-${tag}.png`), fullPage: false });
      }
    }
  }

  // 2. Landscape phone (812x375) and landscape tablet (1024x768)
  for (const lvp of [
    { name: 'phone-landscape-812x375', w: 812, h: 375 },
    { name: 'tablet-landscape-1024x768', w: 1024, h: 768 }
  ]) {
    await page.setViewportSize({ width: lvp.w, height: lvp.h });
    for (const route of ['/home/index', `/patient/detail?patientid=${patientId}`, `/dental/consultation?patientid=${patientId}`]) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      const audit = await auditLayoutDom(page, true);
      m14.landscape.push({ name: lvp.name, route, ...audit });
      if (route === '/home/index') {
        await page.screenshot({ path: path.join(shotDir, `m14-${lvp.name}.png`), fullPage: false });
      }
    }
  }

  // 3. Zoom 100%, 150%, 200%, 400% (1280px desktop CSS zoom + WCAG 400% 320px reflow)
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const zoomPct of [100, 150, 200, 400]) {
    const scale = zoomPct / 100;
    for (const route of ['/home/index', `/patient/detail?patientid=${patientId}`, `/dental/consultation?patientid=${patientId}`]) {
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      await page.evaluate(z => { document.documentElement.style.zoom = String(z); }, scale);
      await page.waitForTimeout(200);
      const audit = await auditLayoutDom(page, false);
      m14.zoomLevels.push({ zoomPct, mode: 'css-zoom', route, ...audit });
      if (zoomPct === 200 || zoomPct === 400) {
        const tag = route.split('?')[0].replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '');
        await page.screenshot({ path: path.join(shotDir, `m14-zoom-${zoomPct}-${tag}.png`), fullPage: false });
      }
    }
  }

  // 4. Text size 200% (root font-size 32px)
  await page.setViewportSize({ width: 1280, height: 720 });
  for (const route of ['/home/index', `/patient/detail?patientid=${patientId}`, `/dental/consultation?patientid=${patientId}`]) {
    await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
    await page.evaluate(() => { document.documentElement.style.fontSize = '200%'; });
    await page.waitForTimeout(200);
    const audit = await auditLayoutDom(page, false);
    m14.textSize200.push({ route, ...audit });
    if (route === '/home/index') {
      await page.screenshot({ path: path.join(shotDir, 'm14-text200-home.png'), fullPage: false });
    }
  }

  // 5. Media features: prefers-color-scheme: dark, prefers-reduced-motion: reduce, forced-colors: active, print media
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(150);
  const darkRes = await page.evaluate(() => {
    const bodyBg = getComputedStyle(document.body).backgroundColor;
    const bodyFg = getComputedStyle(document.body).color;
    return { bodyBg, bodyFg };
  });
  await page.screenshot({ path: path.join(shotDir, 'm14-media-dark.png'), fullPage: false });
  m14.mediaFeatures.dark = darkRes;

  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.waitForTimeout(150);
  const redMotionRes = await page.evaluate(() => {
    const btn = document.querySelector('#btnSave') || document.body;
    const s = getComputedStyle(btn);
    return {
      matchesQuery: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
      transitionDuration: s.transitionDuration,
      animationDuration: s.animationDuration
    };
  });
  m14.mediaFeatures.reducedMotion = redMotionRes;

  await page.emulateMedia({ reducedMotion: 'no-preference', forcedColors: 'active' });
  await page.waitForTimeout(150);
  const forcedRes = await page.evaluate(() => ({
    matchesQuery: window.matchMedia('(forced-colors: active)').matches,
    btnVisible: Boolean(document.querySelector('#btnSave')?.getBoundingClientRect().width)
  }));
  await page.screenshot({ path: path.join(shotDir, 'm14-media-forced-colors.png'), fullPage: false });
  m14.mediaFeatures.forcedColors = forcedRes;

  await page.emulateMedia({ forcedColors: 'none', media: 'print' });
  await page.waitForTimeout(150);
  const printRes = await page.evaluate(() => {
    const sidebar = document.querySelector('aside.main-sidebar, #dekstopmenu');
    const sidebarDisplay = sidebar ? getComputedStyle(sidebar).display : 'none';
    return {
      matchesPrint: window.matchMedia('print').matches,
      sidebarHiddenInPrint: sidebarDisplay === 'none'
    };
  });
  await page.screenshot({ path: path.join(shotDir, 'm14-media-print.png'), fullPage: false });
  m14.mediaFeatures.print = printRes;
  await page.emulateMedia({ media: 'screen', colorScheme: 'light', reducedMotion: 'no-preference', forcedColors: 'none' });
  await ctx.close();

  // 6. Touch emulation (hasTouch: true, isMobile: true) + Nav drawer + Modals at 320px and 375px
  const touchCtx = await browser.newContext({
    viewport: { width: 375, height: 812 },
    hasTouch: true,
    isMobile: true
  });
  const tPage = await touchCtx.newPage();
  await loginDoctor(tPage, baseUrl, creds.id, creds.pw);
  await tPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

  // Tap nav drawer hamburger
  const burger = tPage.locator('#dekstopMenuIcon, [data-toggle="offcanvas"]').first();
  let drawerOpened = false;
  let drawerClosed = false;
  let drawerClip = null;
  if (await burger.count()) {
    await burger.tap();
    await tPage.waitForTimeout(300);
    drawerOpened = await tPage.evaluate(() => {
      const d = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
      return Boolean(d && (d.classList.contains('is-open') || document.body.classList.contains('sidebar-open')));
    });
    drawerClip = await tPage.evaluate(() => {
      const d = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
      if (!d) return null;
      const r = d.getBoundingClientRect();
      return { left: Math.round(r.left), right: Math.round(r.right), width: Math.round(r.width), vw: window.innerWidth };
    });
    await tPage.screenshot({ path: path.join(shotDir, 'm14-touch-drawer-open.png'), fullPage: false });
    const bd = tPage.locator('.ui-sidebar-backdrop');
    if (await bd.count()) {
      await bd.tap({ position: { x: 340, y: 400 } }).catch(() => bd.click({ force: true }));
      await tPage.waitForTimeout(250);
    } else {
      await tPage.keyboard.press('Escape');
    }
    drawerClosed = await tPage.evaluate(() => !document.body.classList.contains('sidebar-open') && !document.body.classList.contains('ui-drawer-open'));
  }

  // Test Quick-Book modal at 320px & 375px
  await tPage.setViewportSize({ width: 320, height: 568 });
  const qbBtn = tPage.locator('#homeBookNextSlotBtn, [data-ui-quickbook]').first();
  let qbModalFit320 = null;
  if (await qbBtn.count()) {
    await qbBtn.tap().catch(() => qbBtn.click());
    await tPage.waitForTimeout(300);
    qbModalFit320 = await tPage.evaluate(() => {
      const dlg = document.querySelector('#uiQuickBookBackdrop [role="dialog"], .ui-modal-backdrop.is-open [role="dialog"], .ui-modal-backdrop[data-ui-modal="open"] .ui-confirm-dialog');
      if (!dlg) return { opened: false };
      const r = dlg.getBoundingClientRect();
      return {
        opened: true,
        left: Math.round(r.left),
        right: Math.round(r.right),
        top: Math.round(r.top),
        bottom: Math.round(r.bottom),
        vw: window.innerWidth,
        vh: window.innerHeight,
        fitsWidth: r.left >= 0 && r.right <= window.innerWidth + 2
      };
    });
    await tPage.screenshot({ path: path.join(shotDir, 'm14-modal-320.png'), fullPage: false });
    await tPage.keyboard.press('Escape');
  }
  m14.touchDrawerAndModals = { drawerOpened, drawerClosed, drawerClip, qbModalFit320 };
  await touchCtx.close();

  // 7. 4x CPU slowdown + Slow 3G throttling
  const slowCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const slowPage = await slowCtx.newPage();
  await loginDoctor(slowPage, baseUrl, creds.id, creds.pw);
  const cdp = await slowCtx.newCDPSession(slowPage);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', {
    offline: false,
    latency: 400,
    downloadThroughput: 50 * 1024,
    uploadThroughput: 25 * 1024
  });
  const tSlow0 = Date.now();
  await slowPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle', timeout: 45000 });
  const homeSlowMs = Date.now() - tSlow0;
  const slowReady = await slowPage.evaluate(() => ({
    kpiText: document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim() || '',
    stuckSpinners: document.querySelectorAll('.ui-loading-skeleton, [aria-busy="true"]').length
  }));
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await slowCtx.close();
  m14.cpuSlow3G = { homeSlowMs, ...slowReady };

  m14.consoleErrors = tel.consoleErrors.length;
  m14.pageErrors = tel.pageErrors.length;
  return m14;
}

async function runM15(browser, baseUrl, creds, patientId, shotDir) {
  const m15 = {
    axeScans: [],
    keyboardE2E: {},
    modalFocusTraps: [],
    landmarksAndLabels: [],
    liveRegionToast: {},
    tamilLangAudit: [],
    zoom200Keyboard: {}
  };

  // 1. Axe scan on all main screens + login + admin login
  const anonCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const anonPage = await anonCtx.newPage();
  for (const route of ['/account/login', '/admin/login']) {
    await anonPage.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
    const axe = await new AxeBuilder({ page: anonPage }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    m15.axeScans.push({
      route,
      violationsCount: axe.violations.length,
      violations: axe.violations.map(v => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.slice(0, 3).map(n => ({ target: n.target, failureSummary: n.failureSummary }))
      }))
    });
  }
  await anonCtx.close();

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await loginDoctor(page, baseUrl, creds.id, creds.pw);

  const authRoutes = [
    '/home/index',
    '/home/search',
    '/calendar/index',
    '/home/appointmentlist',
    `/patient/detail?patientid=${patientId}`,
    `/dental/consultation?patientid=${patientId}`,
    '/lab/laboratory',
    '/patientconnect/index',
    '/report/reports',
    '/social/index',
    '/home/videos',
    '/home/settings',
    '/home/profileview',
    '/home/support',
    '/home/faq'
  ];

  for (const route of authRoutes) {
    await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
    await page.waitForTimeout(250);
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    m15.axeScans.push({
      route,
      violationsCount: axe.violations.length,
      violations: axe.violations.map(v => ({
        id: v.id,
        impact: v.impact,
        description: v.description,
        nodes: v.nodes.slice(0, 3).map(n => ({ target: n.target, failureSummary: n.failureSummary }))
      }))
    });

    const domAudit = await page.evaluate(() => {
      const hasMain = Boolean(document.querySelector('main, [role="main"]'));
      const hasNav = Boolean(document.querySelector('nav, [role="navigation"]'));
      const hasHeader = Boolean(document.querySelector('header, [role="banner"]'));
      const hasSkip = Boolean(document.querySelector('a[href="#main-content"], .skip-link, a.sr-only-focusable'));
      const imgsMissingAlt = Array.from(document.querySelectorAll('img')).filter(img => {
        const s = getComputedStyle(img);
        if (s.display === 'none' || s.visibility === 'hidden') return false;
        return !img.hasAttribute('alt');
      }).length;
      const tamilNodes = [];
      const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        if (/[\u0B80-\u0BFF]/.test(n.nodeValue || '')) {
          const el = n.parentElement;
          if (!el) continue;
          const s = getComputedStyle(el);
          if (s.display === 'none' || s.visibility === 'hidden') continue;
          const langAncestor = el.closest('[lang]');
          const effectiveLang = langAncestor ? langAncestor.getAttribute('lang') : '';
          tamilNodes.push({
            text: n.nodeValue.trim().slice(0, 40),
            tag: el.tagName,
            effectiveLang,
            hasLangTa: effectiveLang.toLowerCase().startsWith('ta')
          });
        }
      }
      return { hasMain, hasNav, hasHeader, hasSkip, imgsMissingAlt, tamilNodes };
    });
    m15.landmarksAndLabels.push({
      route,
      hasMain: domAudit.hasMain,
      hasNav: domAudit.hasNav,
      hasHeader: domAudit.hasHeader,
      hasSkip: domAudit.hasSkip,
      imgsMissingAlt: domAudit.imgsMissingAlt
    });
    if (domAudit.tamilNodes.length) {
      m15.tamilLangAudit.push({
        route,
        totalTamilNodes: domAudit.tamilNodes.length,
        missingLangTa: domAudit.tamilNodes.filter(t => !t.hasLangTa).slice(0, 10)
      });
    }
  }

  // 2. Live-region toast & error alert verification
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  await page.evaluate(() => {
    if (typeof window.uiNotify === 'function') window.uiNotify('A11y Toast Verification', 'info');
  });
  await page.waitForTimeout(150);
  m15.liveRegionToast = await page.evaluate(() => {
    const t = document.querySelector('.ui-flow-toast');
    const qErr = document.getElementById('quickAddError');
    return {
      toastFound: Boolean(t),
      toastRole: t?.getAttribute('role') || '',
      toastAriaLive: t?.getAttribute('aria-live') || '',
      toastText: t?.textContent?.trim() || '',
      errBannerRole: qErr?.getAttribute('role') || ''
    };
  });

  // 3. Modal focus trap & return verification
  // 3a. Login Forgot Password modal
  const fCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const fPage = await fCtx.newPage();
  await fPage.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
  const forgotTrigger = fPage.locator('#forgotPasswordLink, [data-target="#forgotModalBackdrop"], button:has-text("Forgot"), a:has-text("Forgot")').first();
  if (await forgotTrigger.count()) {
    await forgotTrigger.focus();
    await fPage.keyboard.press('Enter');
    await fPage.waitForTimeout(250);
    const trap = await testModalFocusTrap(fPage, '#forgotModalBackdrop .local-modal, #forgotModalBackdrop [role="dialog"]', 'forgot-password');
    m15.modalFocusTraps.push(trap);
  }
  await fCtx.close();

  // 3b. Dashboard Quick Book modal
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const qbTrig = page.locator('#homeBookNextSlotBtn, [data-ui-quickbook]').first();
  if (await qbTrig.count()) {
    await qbTrig.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const trap = await testModalFocusTrap(page, '.ui-modal-backdrop[data-ui-modal="open"] [role="dialog"], .ui-modal-backdrop.is-open [role="dialog"], #quickBookModal [role="dialog"]', 'quick-book');
    m15.modalFocusTraps.push(trap);
  }

  // 3c. Patient Detail Clinical Action modal (#pdActionModal)
  await page.goto(`${baseUrl}/patient/detail?patientid=${patientId}`, { waitUntil: 'networkidle' });
  const billTrig = page.locator('#pdActionRail button[data-pd-action="bill"]').first();
  if (await billTrig.count()) {
    await billTrig.focus();
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);
    const trap = await testModalFocusTrap(page, '#pdActionModal [role="dialog"]', 'pd-add-bill');
    m15.modalFocusTraps.push(trap);
  }

  // 4. Keyboard-only end-to-end flows (Sign-in, Book, Check-in, Pay, Void, Print)
  const kbCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const kbPage = await kbCtx.newPage();

  // 4a. Keyboard-only sign-in
  await kbPage.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
  const kbLoginOk = await (async () => {
    await kbPage.focus('#UserName');
    await kbPage.keyboard.type(creds.id);
    await kbPage.keyboard.press('Tab');
    await kbPage.keyboard.type(creds.pw);
    await Promise.all([
      kbPage.waitForNavigation({ waitUntil: 'networkidle' }),
      kbPage.keyboard.press('Enter')
    ]);
    return kbPage.url().includes('/home/index');
  })();
  m15.keyboardE2E.signIn = { passed: kbLoginOk, landedUrl: kbPage.url() };

  // 4b. Keyboard-only Quick Book appointment
  await kbPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const kbBookRes = await (async () => {
    const qb = kbPage.locator('#homeBookNextSlotBtn');
    await qb.focus();
    await kbPage.keyboard.press('Enter');
    await kbPage.waitForSelector('#uiQuickBookBackdrop #eventTitle', { state: 'visible', timeout: 6000 }).catch(() => null);
    const dialogVisible = await kbPage.locator('#uiQuickBookBackdrop').count();
    if (!dialogVisible) return { passed: false, reason: 'modal did not open on Enter' };
    // Search & pick patient with keyboard
    const titleInp = kbPage.locator('#uiQuickBookBackdrop #eventTitle');
    if (await titleInp.count()) {
      await titleInp.focus();
      await kbPage.keyboard.type('Ramaswamy');
      await kbPage.waitForTimeout(300);
      await kbPage.keyboard.press('ArrowDown');
      await kbPage.keyboard.press('Enter');
      await kbPage.waitForTimeout(200);
    }
    const submitBtn = kbPage.locator('#uiQuickBookBackdrop #uiQuickBookSubmitBtn');
    if (await submitBtn.count()) {
      await submitBtn.focus();
      const [resp] = await Promise.all([
        kbPage.waitForResponse(r => r.url().includes('/calendar/saveevent'), { timeout: 8000 }).catch(() => null),
        kbPage.keyboard.press('Enter')
      ]);
      await kbPage.waitForTimeout(300);
      await kbPage.keyboard.press('Escape').catch(() => {});
      return { passed: Boolean(resp && resp.status() < 400), status: resp ? resp.status() : null };
    }
    await kbPage.keyboard.press('Escape');
    return { passed: false, reason: 'submit button missing' };
  })();
  m15.keyboardE2E.bookAppointment = kbBookRes;

  // 4c. Keyboard-only Check-In on dashboard
  await kbPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const kbCheckinRes = await (async () => {
    const chkBtn = kbPage.locator('#todayAppointment button:has-text("Check In"), #todayAppointment [hx-post*="patientcheckin"]').first();
    if (!(await chkBtn.count())) {
      await kbPage.goto(`${baseUrl}/patient/detail?patientid=${patientId}`, { waitUntil: 'networkidle' });
      const pdChk = kbPage.locator('#checkins');
      await pdChk.focus();
      const [resp] = await Promise.all([
        kbPage.waitForResponse(r => r.url().includes('/home/patientcheckin'), { timeout: 8000 }).catch(() => null),
        kbPage.keyboard.press('Enter')
      ]);
      await kbPage.waitForTimeout(300);
      return { via: 'patient-detail', passed: Boolean(resp && resp.status() < 400), status: resp ? resp.status() : null };
    }
    await chkBtn.focus();
    const [resp] = await Promise.all([
      kbPage.waitForResponse(r => r.url().includes('/home/patientcheckin'), { timeout: 8000 }).catch(() => null),
      kbPage.keyboard.press('Enter')
    ]);
    await kbPage.waitForTimeout(300);
    return { via: 'dashboard', passed: Boolean(resp && resp.status() < 400), status: resp ? resp.status() : null };
  })();
  m15.keyboardE2E.checkin = kbCheckinRes;

  // 4d. Keyboard-only Add Bill, Pay, Void, and Print on Patient Detail
  await kbPage.goto(`${baseUrl}/patient/detail?patientid=${patientId}`, { waitUntil: 'networkidle' });
  const kbBillPayVoid = await (async () => {
    // Open Add Bill via keyboard
    await kbPage.focus('#pdActionRail button[data-pd-action="bill"]');
    await kbPage.keyboard.press('Enter');
    await kbPage.waitForSelector('#uiAddBillForm_op', { state: 'visible', timeout: 6000 });
    await kbPage.focus('#uiAddBillForm_op input[name="description"]');
    await kbPage.keyboard.type('Keyboard A11y Root Canal');
    await kbPage.focus('#uiAddBillForm_op input[name="total"]');
    await kbPage.keyboard.press('Control+a');
    await kbPage.keyboard.type('600');
    await kbPage.focus('#uiAddBillForm_op input[name="paid"]');
    await kbPage.keyboard.press('Control+a');
    await kbPage.keyboard.type('200');
    await kbPage.focus('#uiAddBillForm_op button[type="submit"]');
    const [addResp, reloadHtmlResp] = await Promise.all([
      kbPage.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'POST', { timeout: 8000 }).catch(() => null),
      kbPage.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'GET', { timeout: 8000 }).catch(() => null),
      kbPage.keyboard.press('Enter')
    ]);
    await kbPage.waitForTimeout(300);

    // Pay remaining ₹400 via keyboard inside #pdActionModal
    const payRow = kbPage.locator('#pdActionModal .js-bill-pay-row').first();
    let payPassed = false;
    if (await payRow.count()) {
      const payAmt = payRow.locator('.js-bill-pay-amt');
      await payAmt.focus();
      await kbPage.keyboard.press('Control+a');
      await kbPage.keyboard.type('400');
      const paySub = payRow.locator('.js-bill-add-pay');
      await paySub.focus();
      const [pResp] = await Promise.all([
        kbPage.waitForResponse(r => r.url().includes('/patient/addbillpayment'), { timeout: 8000 }).catch(() => null),
        kbPage.waitForResponse(r => r.url().includes('/patient/getaddbill') && r.request().method() === 'GET', { timeout: 8000 }).catch(() => null),
        kbPage.keyboard.press('Enter')
      ]);
      payPassed = Boolean(pResp && pResp.status() < 400);
      await kbPage.waitForTimeout(300);
    }

    // Void via keyboard inside #pdActionModal
    const voidBtn = kbPage.locator('#pdActionModal .js-bill-void').first();
    let voidPassed = false;
    if (await voidBtn.count()) {
      await voidBtn.focus();
      await kbPage.keyboard.press('Enter');
      await kbPage.waitForTimeout(250);
      const confBtn = kbPage.locator('#pdActionModal .js-vb-confirm').first();
      if (await confBtn.count() && await confBtn.isVisible()) {
        await confBtn.focus();
        const [vResp] = await Promise.all([
          kbPage.waitForResponse(r => r.url().includes('/patient/voidbill'), { timeout: 8000 }).catch(() => null),
          kbPage.keyboard.press('Enter')
        ]);
        voidPassed = Boolean(vResp && vResp.status() < 400);
      }
      await kbPage.waitForTimeout(400);
    }
    await kbPage.keyboard.press('Escape').catch(() => {});
    await kbPage.waitForTimeout(250);

    // Print via keyboard (suppress window.print dialog so headless doesn't block)
    await kbPage.evaluate(() => { window.__printCalled = 0; window.print = () => { window.__printCalled++; }; });
    const printBtn = kbPage.locator('#PatientCasePaper');
    await printBtn.focus();
    await kbPage.keyboard.press('Enter');
    await kbPage.waitForTimeout(300);
    const printTriggered = await kbPage.evaluate(() => window.__printCalled > 0 || Boolean(document.querySelector('#pdActionModal.is-open, .ui-modal-backdrop.is-open')));

    return {
      billCreated: Boolean(addResp && addResp.status() < 400),
      payPassed,
      voidPassed,
      printTriggered
    };
  })();
  m15.keyboardE2E.billPayVoidPrint = kbBillPayVoid;

  // 5. 200% zoom keyboard operability check
  await kbPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  await kbPage.evaluate(() => { document.documentElement.style.zoom = '2'; });
  await kbPage.focus('#firstName2');
  await kbPage.keyboard.type('Zoom200Keyboard');
  await kbPage.keyboard.press('Tab');
  const focusMovedToNext = await kbPage.evaluate(() => document.activeElement?.id || '');
  await kbPage.screenshot({ path: path.join(shotDir, 'm15-zoom200-keyboard.png'), fullPage: false });
  m15.zoom200Keyboard = { typed: await kbPage.inputValue('#firstName2'), focusMovedToNext };

  await kbCtx.close();
  await ctx.close();
  return m15;
}

async function testModalFocusTrap(page, dialogSel, label) {
  const beforeEscape = await page.evaluate(sel => {
    const dlg = document.querySelector(sel);
    if (!dlg) return { opened: false };
    return {
      opened: true,
      focusInsideOnOpen: dlg.contains(document.activeElement),
      activeTag: document.activeElement?.tagName || '',
      activeId: document.activeElement?.id || ''
    };
  }, dialogSel);
  if (!beforeEscape.opened) return { label, ...beforeEscape };

  let escapedDuringTab = false;
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    const inside = await page.evaluate(sel => {
      const dlg = document.querySelector(sel);
      return Boolean(dlg && dlg.contains(document.activeElement));
    }, dialogSel);
    if (!inside) { escapedDuringTab = true; break; }
  }
  await page.keyboard.press('Shift+Tab');
  const insideAfterShiftTab = await page.evaluate(sel => {
    const dlg = document.querySelector(sel);
    return Boolean(dlg && dlg.contains(document.activeElement));
  }, dialogSel);

  await page.keyboard.press('Escape');
  await page.waitForTimeout(250);
  const afterEscape = await page.evaluate(sel => {
    const dlg = document.querySelector(sel);
    const visible = Boolean(dlg && dlg.offsetWidth > 0 && dlg.offsetHeight > 0 && getComputedStyle(dlg).display !== 'none');
    return {
      closedOnEscape: !visible,
      restoredTag: document.activeElement?.tagName || '',
      restoredId: document.activeElement?.id || '',
      restoredToBody: document.activeElement === document.body
    };
  }, dialogSel);

  return {
    label,
    ...beforeEscape,
    escapedDuringTab,
    insideAfterShiftTab,
    ...afterEscape
  };
}

async function runM9(browser, baseUrl, creds, patientId, shotDir) {
  const m9 = {
    offlineQuickAdd: {},
    delay10sAndDoubleSubmit: {},
    statusCodes: [],
    malformedHtmlOnJsonHtmx: [],
    retryNonDuplication: {},
    outOfOrderSearch: {},
    blockedAssets: []
  };

  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await loginDoctor(page, baseUrl, creds.id, creds.pw);

  // 1. Offline fault on Quick Add
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  await page.fill('#firstName2', 'M9 Offline Patient');
  await page.fill('#cellPhone2', '9842288001');
  const cdp = await ctx.newCDPSession(page);
  await cdp.send('Network.enable');
  await cdp.send('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: 0, uploadThroughput: 0 });
  await page.click('#btnSave');
  await page.waitForTimeout(700);
  m9.offlineQuickAdd = await page.evaluate(() => ({
    errBanner: (document.querySelector('#quickAddError')?.textContent || document.querySelector('#uiGlobalErrorBanner')?.textContent || '').trim(),
    toast: (document.querySelector('.ui-flow-toast')?.textContent || '').trim(),
    keptName: document.querySelector('#firstName2')?.value || '',
    keptPhone: document.querySelector('#cellPhone2')?.value || '',
    saveBtnDisabled: Boolean(document.querySelector('#btnSave')?.disabled),
    ariaBusyCount: document.querySelectorAll('[aria-busy="true"]').length
  }));
  await page.screenshot({ path: path.join(shotDir, 'm9-offline-quickadd.png'), fullPage: false });
  await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });

  // 2. Retry non-duplication + 500/401/403/429 on Quick Add & Payment
  for (const code of [500, 401, 403, 429]) {
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    await page.fill('#firstName2', `M9 Status${code} Kept`);
    await page.fill('#cellPhone2', '9842288002');
    const handler = route => route.fulfill({
      status: code,
      contentType: 'application/json',
      body: JSON.stringify({ ok: false, error: code === 429 ? 'Rate limit exceeded. Please wait.' : `Simulated HTTP ${code}` })
    });
    await page.route('**/home/quickaddpatient', handler);
    await page.click('#btnSave');
    await page.waitForTimeout(500);
    const uiState = await page.evaluate(() => ({
      errBanner: (document.querySelector('#quickAddError')?.textContent || document.querySelector('#uiGlobalErrorBanner')?.textContent || '').trim(),
      toast: (document.querySelector('.ui-flow-toast')?.textContent || '').trim(),
      keptName: document.querySelector('#firstName2')?.value || '',
      saveBtnDisabled: Boolean(document.querySelector('#btnSave')?.disabled),
      kpiActive: document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim() || ''
    }));
    await page.unroute('**/home/quickaddpatient', handler);
    m9.statusCodes.push({ endpoint: '/home/quickaddpatient', code, ...uiState });
    if (code === 401 || code === 500) {
      await page.screenshot({ path: path.join(shotDir, `m9-http-${code}.png`), fullPage: false });
    }
  }

  // 2b. HTMX endpoint 500 & 401 (/home/todaycheckins)
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const htmxHandler = route => route.fulfill({ status: 500, contentType: 'text/html', body: '<div>Internal error</div>' });
  await page.route('**/home/todaycheckins*', htmxHandler);
  await page.click('#tabTodayCheckin');
  await page.waitForTimeout(500);
  m9.statusCodes.push({
    endpoint: '/home/todaycheckins',
    code: 500,
    ...(await page.evaluate(() => ({
      errBanner: (document.querySelector('#uiGlobalErrorBanner')?.textContent || '').trim(),
      toast: (document.querySelector('.ui-flow-toast')?.textContent || '').trim(),
      ariaBusyCount: document.querySelectorAll('[aria-busy="true"]').length
    })))
  });
  await page.unroute('**/home/todaycheckins*', htmxHandler);

  // 3. Malformed HTML body on JSON/HTMX endpoints (200 OK HTML garbage on /api/dashboard/kpis & /home/quickaddpatient)
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const beforeKpiText = await page.locator('[data-kpi="activePatients"]').textContent();
  const badKpiHandler = route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<!doctype html><html><body><h1>502 Upstream HTML Error</h1></body></html>'
  });
  await page.route('**/api/dashboard/kpis*', badKpiHandler);
  await page.reload({ waitUntil: 'networkidle' });
  const kpiAfterBadHtml = await page.evaluate(() => ({
    activeText: document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim() || '',
    collectedText: document.querySelector('[data-kpi="totalCollected"]')?.textContent?.trim() || '',
    bodyHasNaN: /\bNaN\b|\bundefined\b/.test(document.body.innerText)
  }));
  await page.unroute('**/api/dashboard/kpis*', badKpiHandler);
  m9.malformedHtmlOnJsonHtmx.push({ endpoint: '/api/dashboard/kpis', beforeKpiText, ...kpiAfterBadHtml });

  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  await page.fill('#firstName2', 'M9 BadHtml Kept');
  await page.fill('#cellPhone2', '9842288003');
  const badPostHandler = route => route.fulfill({
    status: 200,
    contentType: 'text/html',
    body: '<html><body>Malformed Proxy HTML</body></html>'
  });
  await page.route('**/home/quickaddpatient', badPostHandler);
  await page.click('#btnSave');
  await page.waitForTimeout(500);
  m9.malformedHtmlOnJsonHtmx.push({
    endpoint: '/home/quickaddpatient',
    ...(await page.evaluate(() => ({
      errBanner: (document.querySelector('#quickAddError')?.textContent || document.querySelector('#uiGlobalErrorBanner')?.textContent || '').trim(),
      toast: (document.querySelector('.ui-flow-toast')?.textContent || '').trim(),
      keptName: document.querySelector('#firstName2')?.value || '',
      saveBtnDisabled: Boolean(document.querySelector('#btnSave')?.disabled)
    })))
  });
  await page.unroute('**/home/quickaddpatient', badPostHandler);

  // 4. 10s delay + double click non-duplication + Retry after failure non-duplication
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  let delayedPosts = 0;
  const delayHandler = async route => {
    delayedPosts++;
    await wait(10000);
    await route.continue();
  };
  await page.route('**/home/quickaddpatient', delayHandler);
  await page.fill('#firstName2', 'M9 Delay10s Unique');
  await page.fill('#cellPhone2', '9842288004');
  await page.click('#btnSave');
  await wait(150);
  const btnDisabledDuring10s = await page.evaluate(() => Boolean(document.querySelector('#btnSave')?.disabled));
  await page.click('#btnSave', { force: true }).catch(() => {});
  await page.waitForResponse(r => r.url().includes('/home/quickaddpatient'), { timeout: 15000 }).catch(() => null);
  await page.waitForTimeout(500);
  await page.unroute('**/home/quickaddpatient', delayHandler);
  const stAfter10s = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
  const matches10s = (stAfter10s.state.patients || []).filter(p => (p.fullName || '').includes('M9 Delay10s Unique'));
  m9.delay10sAndDoubleSubmit = {
    requestsSent: delayedPosts,
    btnDisabledDuring10s,
    btnRestoredAfter: !(await page.evaluate(() => Boolean(document.querySelector('#btnSave')?.disabled))),
    recordsCreated: matches10s.length
  };

  // Retry after 500 failure -> non-duplication
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  let failOnce = true;
  const retryHandler = async route => {
    if (failOnce) {
      failOnce = false;
      return route.fulfill({ status: 500, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary 500' }) });
    }
    return route.continue();
  };
  await page.route('**/home/quickaddpatient', retryHandler);
  await page.fill('#firstName2', 'M9 RetryOnce Unique');
  await page.fill('#cellPhone2', '9842288005');
  await page.click('#btnSave');
  await page.waitForTimeout(400);
  const keptAfterFail = await page.inputValue('#firstName2');
  await page.click('#btnSave');
  await page.waitForTimeout(600);
  await page.unroute('**/home/quickaddpatient', retryHandler);
  const stAfterRetry = await page.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
  const matchesRetry = (stAfterRetry.state.patients || []).filter(p => (p.fullName || '').includes('M9 RetryOnce Unique'));
  m9.retryNonDuplication = { keptAfterFail, recordsCreated: matchesRetry.length };

  // 5. Out-of-order response test (Dashboard appointment day switcher /home/getappointmenttimings: Request A 1500ms, Request B 50ms)
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  let reqIdx = 0;
  const oooHandler = async route => {
    reqIdx++;
    const idx = reqIdx;
    if (idx === 1) {
      await wait(1500);
      return route.fulfill({ status: 200, contentType: 'text/html', body: '<div class="p-3" data-ooo="stale-first">STALE FIRST RESPONSE</div>' });
    }
    await wait(50);
    return route.fulfill({ status: 200, contentType: 'text/html', body: '<div class="p-3" data-ooo="fresh-second">FRESH SECOND RESPONSE</div>' });
  };
  await page.route('**/home/getappointmenttimings*', oooHandler);
  const dayTiles = page.locator('.DayScrollContainer .day-tile, .DayScrollContainer [data-date], .DayScrollContainer button, .DayScrollContainer a');
  if ((await dayTiles.count()) >= 3) {
    await dayTiles.nth(1).click();
    await wait(40);
    await dayTiles.nth(2).click();
    await wait(2000);
  }
  const oooDom = await page.evaluate(() => document.querySelector('#AppointmentTimingsdiv')?.innerText?.trim() || '');
  await page.unroute('**/home/getappointmenttimings*', oooHandler);
  m9.outOfOrderSearch = {
    requestsIntercepted: reqIdx,
    finalTextSample: oooDom.slice(0, 120),
    keptFreshSecond: oooDom.includes('FRESH SECOND RESPONSE'),
    overwrittenByStaleFirst: oooDom.includes('STALE FIRST RESPONSE')
  };
  await page.screenshot({ path: path.join(shotDir, 'm9-out-of-order.png'), fullPage: false });

  // 6. Blocking pulse-compute.wasm / CSS / JS / font / logo
  const assetBlocks = [
    { name: 'pulse-compute.wasm', pattern: '**/pulse-compute.wasm*' },
    { name: 'ui.css', pattern: '**/ui.css*' },
    { name: 'ui-flows.js', pattern: '**/ui-flows.js*' },
    { name: 'fonts', pattern: '**/*.woff2*' },
    { name: 'logo', pattern: '**/dentagram-logo.png*' }
  ];
  for (const ab of assetBlocks) {
    const bCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const bPage = await bCtx.newPage();
    const bErrors = [];
    bPage.on('pageerror', e => bErrors.push(String(e.message || e)));
    await loginDoctor(bPage, baseUrl, creds.id, creds.pw);
    await bPage.route(ab.pattern, route => route.abort('failed'));
    await bPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const snap = await bPage.evaluate(() => ({
      kpiActive: document.querySelector('[data-kpi="activePatients"]')?.textContent?.trim() || '',
      kpiCollected: document.querySelector('[data-kpi="totalCollected"]')?.textContent?.trim() || '',
      hasNaN: /\bNaN\b/.test(document.body.innerText),
      wasmLoaded: Boolean(window.pulseWasm && window.pulseWasm.isLoaded && window.pulseWasm.isLoaded()),
      mainVisible: Boolean(document.querySelector('main')?.getBoundingClientRect().height)
    }));
    await bPage.screenshot({ path: path.join(shotDir, `m9-block-${ab.name.replace(/[^a-z0-9]+/gi, '_')}.png`), fullPage: false });
    m9.blockedAssets.push({ asset: ab.name, pageErrors: bErrors, ...snap });
    await bCtx.close();
  }

  await ctx.close();
  return m9;
}

async function runM10(browser, baseUrl, creds, patientId, shotDir) {
  const m10 = {
    timeTravelChecks: [],
    midnightAndLateNightCompare: [],
    leapDay2028Check: {},
    localeChecks: []
  };

  // 1. Timezone + Clock boundaries: Midnight, Month-End, Year-End, Leap Day 2028-02-29
  // Across IST, UTC, America/Los_Angeles, Pacific/Kiritimati (+14:00)
  const timeCases = [
    { label: '11:30pm-IST-today', iso: '2026-12-12T18:00:00Z', expectedIstDate: '2026-12-12', expectedDmy: '12/12/2026' },
    { label: '12:30am-IST-tomorrow', iso: '2026-12-12T19:00:00Z', expectedIstDate: '2026-12-13', expectedDmy: '13/12/2026' },
    { label: 'midnight-before-2359-IST', iso: '2026-12-12T18:29:00Z', expectedIstDate: '2026-12-12', expectedDmy: '12/12/2026' },
    { label: 'midnight-after-0001-IST', iso: '2026-12-12T18:31:00Z', expectedIstDate: '2026-12-13', expectedDmy: '13/12/2026' },
    { label: 'month-end-0005-IST-Dec01', iso: '2026-11-30T18:35:00Z', expectedIstDate: '2026-12-01', expectedDmy: '01/12/2026' },
    { label: 'year-end-0005-IST-Jan01', iso: '2026-12-31T18:35:00Z', expectedIstDate: '2027-01-01', expectedDmy: '01/01/2027' },
    { label: 'leap-day-2028-02-29-IST', iso: '2028-02-29T10:00:00Z', expectedIstDate: '2028-02-29', expectedDmy: '29/02/2028' }
  ];
  const timezones = ['Asia/Kolkata', 'UTC', 'America/Los_Angeles', 'Pacific/Kiritimati'];

  for (const tz of timezones) {
    const tzCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, timezoneId: tz, locale: 'en-IN' });
    const tzPage = await tzCtx.newPage();
    await loginDoctor(tzPage, baseUrl, creds.id, creds.pw);

    for (const tc of timeCases) {
      await tzPage.clock.install({ time: new Date(tc.iso) });
      await tzPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
      const homeCheck = await tzPage.evaluate(() => {
        const dayTiles = Array.from(document.querySelectorAll('.DayScrollContainer [data-date], .DayScrollContainer .day-item, .DayScrollContainer button, .DayScrollContainer a'))
          .map(e => (e.getAttribute('data-date') || e.innerText || '').replace(/\s+/g, ' ').trim())
          .filter(Boolean)
          .slice(0, 4);
        const browserLocalYmd = new Date().toLocaleDateString('en-CA');
        const istYmd = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        return { dayTiles, browserLocalYmd, istYmd };
      });

      // Also check calendar default date & today column under this clock + timezone!
      await tzPage.goto(`${baseUrl}/calendar/index`, { waitUntil: 'networkidle' });
      const calCheck = await tzPage.evaluate(() => ({
        startDate: document.getElementById('startDate')?.value || '',
        txtGotodate: document.getElementById('txtGotodate')?.value || '',
        calHeader: (document.querySelector('.fc-toolbar-title, .fc-center h2')?.textContent || '').trim(),
        fcTodayDate: document.querySelector('.fc-day-today')?.getAttribute('data-date') || ''
      }));
      const monthsShort = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      const [expY, expM] = tc.expectedIstDate.split('-');
      const expMon = monthsShort[parseInt(expM, 10) - 1];
      const calOk = Boolean(
        calCheck.fcTodayDate === tc.expectedIstDate ||
        (calCheck.calHeader.includes(expMon) && calCheck.calHeader.includes(expY))
      );

      m10.timeTravelChecks.push({
        tz,
        case: tc.label,
        expectedIstDate: tc.expectedIstDate,
        expectedDmy: tc.expectedDmy,
        clientIstYmd: homeCheck.istYmd,
        browserLocalYmd: homeCheck.browserLocalYmd,
        dayTilesSample: homeCheck.dayTiles,
        calendarStartDate: calCheck.startDate,
        fcTodayDate: calCheck.fcTodayDate,
        calendarMatchesExpectedIst: calOk,
        calHeader: calCheck.calHeader
      });

      if (tz === 'America/Los_Angeles' && (tc.label === '11:30pm-IST-today' || tc.label === 'leap-day-2028-02-29-IST')) {
        const safeLabel = tc.label.replace(/[^a-z0-9_.-]+/gi, '_');
        await tzPage.screenshot({ path: path.join(shotDir, `m10-${tz.replace(/[^a-z0-9]+/gi, '_')}-${safeLabel}.png`), fullPage: false });
      }
    }
    await tzCtx.close();
  }

  // 2. Leap day 2028-02-29 booking & server/UI roundtrip check + 11:30 PM today vs 12:30 AM tomorrow display
  const leapCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, timezoneId: 'America/Los_Angeles', locale: 'en-IN' });
  const leapPage = await leapCtx.newPage();
  await loginDoctor(leapPage, baseUrl, creds.id, creds.pw);
  await leapPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const leapBook = await leapPage.evaluate(async (pid) => {
    const fd = new URLSearchParams({
      PatientID: String(pid),
      NewEventDate: '29/02/2028',
      NewEventTime: '11:30 PM',
      NewEventDuration: '30',
      Location: 'loc-1',
      Treatment: 'Leap Day Check',
      CheckConflict: 'true'
    });
    const r = await fetch('/calendar/saveevent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: fd.toString()
    });
    const j = await r.json().catch(() => null);
    const events = await fetch('/calendar/getdiaryevents?start=2028-02-28&end=2028-03-02', { cache: 'no-store' }).then(x => x.json()).catch(() => []);
    const leapEv = Array.isArray(events) ? events.find(e => String(e.start || '').startsWith('2028-02-29')) : null;
    return { status: r.status, savedDate: j?.appointment?.date || j?.date || (leapEv ? '2028-02-29' : ''), eventsCount: Array.isArray(events) ? events.length : 0, events };
  }, patientId);
  m10.leapDay2028Check = leapBook;

  // Verify 11:30 PM today vs 12:30 AM tomorrow appointments in America/Los_Angeles & Pacific/Kiritimati
  const apptsResp = await leapPage.evaluate(async () => {
    const st = await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json());
    const kpis = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json());
    const todayHtml = await fetch('/home/todayappointments', { cache: 'no-store' }).then(r => r.text());
    return {
      apiToday: kpis.today,
      todayCount: kpis.kpis?.todayAppointments,
      has1130Pm: todayHtml.includes('11:30 PM'),
      has1230AmTomorrowLeak: todayHtml.includes('12:30 AM'),
      totalAppts: (st.state.appointments || []).length
    };
  });
  m10.midnightAndLateNightCompare.push({ tz: 'America/Los_Angeles', ...apptsResp });
  await leapCtx.close();

  // 3. Locale checks: en-IN, en-US, ta-IN, hi-IN
  for (const loc of ['en-IN', 'en-US', 'ta-IN', 'hi-IN']) {
    const lCtx = await browser.newContext({ viewport: { width: 1280, height: 720 }, timezoneId: 'Asia/Kolkata', locale: loc });
    const lPage = await lCtx.newPage();
    await loginDoctor(lPage, baseUrl, creds.id, creds.pw);
    await lPage.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const locSnap = await lPage.evaluate(() => ({
      totalCollected: document.querySelector('[data-kpi="totalCollected"]')?.textContent?.trim() || '',
      totalPending: document.querySelector('[data-kpi="totalPending"]')?.textContent?.trim() || '',
      uiFormat125k: typeof window.uiFormatINR === 'function' ? window.uiFormatINR(125000) : ''
    }));
    await lPage.goto(`${baseUrl}/patientconnect/index`, { waitUntil: 'networkidle' });
    if (loc === 'ta-IN') {
      await lPage.selectOption('#pcLanguageSelect', 'ta').catch(() => {});
      await lPage.waitForTimeout(250);
    }
    const pcText = await lPage.evaluate(() => ({
      hasTamilPreset: /[\u0B80-\u0BFF]/.test(document.body.innerText),
      bodyOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
    }));
    await lPage.screenshot({ path: path.join(shotDir, `m10-locale-${loc}.png`), fullPage: false });
    m10.localeChecks.push({ locale: loc, ...locSnap, ...pcText });
    await lCtx.close();
  }

  return m10;
}

async function runReproVerify(browser, baseUrl, creds, patientId, shotDir) {
  const repro = {};
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
  const page = await ctx.newPage();
  await loginDoctor(page, baseUrl, creds.id, creds.pw);

  // Repro 1 & 2: BUG-DA-01 Out-of-order day switcher on /home/index
  repro.outOfOrder = [];
  for (let pass = 1; pass <= 2; pass++) {
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    let reqIdx = 0;
    const h = async route => {
      reqIdx++;
      if (reqIdx === 1) {
        await wait(1200);
        return route.fulfill({ status: 200, contentType: 'text/html', body: `<div class="p-3">STALE FIRST RESPONSE PASS ${pass}</div>` });
      }
      await wait(40);
      return route.fulfill({ status: 200, contentType: 'text/html', body: `<div class="p-3">FRESH SECOND RESPONSE PASS ${pass}</div>` });
    };
    await page.route('**/home/getappointmenttimings*', h);
    const tiles = page.locator('.DayScrollContainer .day-tile, .DayScrollContainer [data-date], .DayScrollContainer button, .DayScrollContainer a');
    if ((await tiles.count()) >= 3) {
      await tiles.nth(1).click();
      await wait(40);
      await tiles.nth(2).click();
      await wait(1600);
    }
    const txt = await page.evaluate(() => document.querySelector('#AppointmentTimingsdiv')?.innerText?.trim() || '');
    await page.screenshot({ path: path.join(shotDir, `m9-bug-ooo-repro${pass}.png`), fullPage: false });
    await page.unroute('**/home/getappointmenttimings*', h);
    repro.outOfOrder.push({ pass, overwrittenByStale: txt.includes('STALE FIRST RESPONSE'), txt: txt.slice(0, 80) });
  }

  // Repro 1 & 2: BUG-DA-02 Raw JSON.parse error on malformed HTML + silent 500 on /home/todaycheckins
  repro.malformedHtmlAndCheckins500 = [];
  for (let pass = 1; pass <= 2; pass++) {
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const hHtml = route => route.fulfill({ status: 200, contentType: 'text/html', body: '<html><body>502 Bad Gateway</body></html>' });
    await page.route('**/home/quickaddpatient', hHtml);
    await page.fill('#firstName2', `Repro BadHtml ${pass}`);
    await page.fill('#cellPhone2', '9842288010');
    await page.click('#btnSave');
    await page.waitForTimeout(450);
    const errText = (await page.locator('#quickAddError').textContent().catch(() => '')).trim();
    await page.unroute('**/home/quickaddpatient', hHtml);

    const h500 = route => route.fulfill({ status: 500, contentType: 'text/html', body: '<div>Internal Error</div>' });
    await page.route('**/home/todaycheckins*', h500);
    await page.click('#tabTodayCheckin');
    await page.waitForTimeout(450);
    const checkinUi = await page.evaluate(() => ({
      banner: (document.querySelector('#uiGlobalErrorBanner')?.textContent || '').trim(),
      toast: (document.querySelector('.ui-flow-toast')?.textContent || '').trim(),
      paneText: (document.querySelector('#todayCheckin')?.innerText || '').trim().slice(0, 80)
    }));
    await page.screenshot({ path: path.join(shotDir, `m9-bug-html500-repro${pass}.png`), fullPage: false });
    await page.unroute('**/home/todaycheckins*', h500);
    repro.malformedHtmlAndCheckins500.push({ pass, rawJsonErrorShown: /Unexpected token/i.test(errText), errText, checkinUi });
  }

  // Repro 1 & 2: BUG-DA-03 Color contrast on /home/appointmentlist + BUG-DA-04 #UserdropdownMenuButton mismatch
  repro.axeContrastAndHeader = [];
  for (let pass = 1; pass <= 2; pass++) {
    await page.goto(`${baseUrl}/home/appointmentlist`, { waitUntil: 'networkidle' });
    const axe = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
    await page.screenshot({ path: path.join(shotDir, `m15-bug-contrast-repro${pass}.png`), fullPage: false });
    const headerInfo = await page.evaluate(() => {
      const b = document.getElementById('UserdropdownMenuButton');
      return { text: b?.innerText?.trim() || '', ariaLabel: b?.getAttribute('aria-label') || '' };
    });
    repro.axeContrastAndHeader.push({
      pass,
      violations: axe.violations.map(v => ({ id: v.id, impact: v.impact, count: v.nodes.length })),
      headerInfo
    });
  }

  // Repro 1 & 2: BUG-DA-05 Missing skip link + missing lang="ta" on Tamil patient names
  repro.tamilAndSkip = [];
  for (const [idx, route] of ['/home/index', '/home/search'].entries()) {
    await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
    const info = await page.evaluate(() => {
      const hasSkip = Boolean(document.querySelector('a[href="#main-content"], .ui-skip-link, .skip-link'));
      const tamilEl = Array.from(document.querySelectorAll('a, span, div')).find(el => /[\u0B80-\u0BFF]/.test(el.textContent || ''));
      return {
        hasSkip,
        tamilSample: tamilEl?.textContent?.trim().slice(0, 30) || '',
        closestLang: tamilEl?.closest('[lang]')?.getAttribute('lang') || ''
      };
    });
    await page.screenshot({ path: path.join(shotDir, `m15-bug-tamillang-repro${idx + 1}.png`), fullPage: false });
    repro.tamilAndSkip.push({ pass: idx + 1, route, ...info });
  }

  // Repro 1 & 2: BUG-DA-06 Mobile 375x812 small tap targets & 320x568 /patient/detail & /dental/consultation layout
  repro.mobileTapAnd320 = [];
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
  const tapSnap = await page.evaluate(() => ['#mobile-book-appointment', '#mobilealertsDropdown'].map(sel => {
    const el = document.querySelector(sel);
    const r = el ? el.getBoundingClientRect() : null;
    return { sel, w: r ? Math.round(r.width) : 0, h: r ? Math.round(r.height) : 0 };
  }));
  await page.screenshot({ path: path.join(shotDir, 'm14-bug-smalltap-375-repro1.png'), fullPage: false });
  await page.setViewportSize({ width: 320, height: 568 });
  await page.goto(`${baseUrl}/dental/consultation?patientid=${patientId}`, { waitUntil: 'networkidle' });
  const tabClip320 = await page.evaluate(() => {
    const t6 = document.getElementById('tab6');
    const r = t6 ? t6.getBoundingClientRect() : null;
    return { tab6Right: r ? Math.round(r.right) : 0, vw: window.innerWidth };
  });
  await page.screenshot({ path: path.join(shotDir, 'm14-bug-320clip-repro2.png'), fullPage: false });
  repro.mobileTapAnd320.push({ tapSnap, tabClip320 });

  await ctx.close();
  return repro;
}

async function main() {
  const isLive = process.argv.includes('--live') || process.env.MODE === 'live';
  const reportDir = process.env.REPORT_FOLDER || DEFAULT_REPORT_DIR;
  const shotDir = path.join(reportDir, 'screenshots');
  ensureDir(shotDir);
  ensureDir(path.join(reportDir, 'results'));

  let baseUrl = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;
  const creds = {
    id: process.env.QA_LOGIN_ID || LOCAL_DOC_ID,
    pw: process.env.QA_PASSWORD || LOCAL_DOC_PW
  };

  let server = null;
  let patientId = '';
  const migrationsApplied = [];

  if (!isLive) {
    baseUrl = `http://127.0.0.1:${PORT}`;
    const repoRoot = path.join(__dirname, '..');
    fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
    const wranglerBin = path.join(repoRoot, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
    const migRes = await runCmd(
      wranglerBin,
      ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', PERSIST_REL],
      repoRoot
    );
    if (migRes.code !== 0) throw new Error(`D1 migrations failed:\n${migRes.out}\n${migRes.err}`);
    migrationsApplied.push(...(migRes.out.match(/000\d_[^\s│]+/g) || []));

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
    const seeded = await seedLocalEnv(baseUrl);
    patientId = seeded.p1Id;
  } else {
    if (!process.env.BASE_URL || !process.env.QA_LOGIN_ID || !process.env.QA_PASSWORD) {
      throw new Error('Live mode requires BASE_URL, QA_LOGIN_ID, QA_PASSWORD');
    }
  }

  const { browser, channel } = await launchBrowser();
  const report = {
    timestamp: istNow(),
    mode: isLive ? 'live' : 'local',
    baseUrl,
    channel,
    migrationsApplied,
    m14: null,
    m15: null,
    m9: null,
    m10: null
  };

  try {
    if (isLive && !patientId) {
      const tmpCtx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const tmpPage = await tmpCtx.newPage();
      await loginDoctor(tmpPage, baseUrl, creds.id, creds.pw);
      const st = await tmpPage.evaluate(() => fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()));
      patientId = String(st.state.patients?.[0]?.id || '1');
      await tmpCtx.close();
    }

    report.m14 = await runM14(browser, baseUrl, creds, patientId, shotDir);
    report.m15 = await runM15(browser, baseUrl, creds, patientId, shotDir);
    report.m9 = await runM9(browser, baseUrl, creds, patientId, shotDir);
    report.m10 = await runM10(browser, baseUrl, creds, patientId, shotDir);
    report.reproductions = await runReproVerify(browser, baseUrl, creds, patientId, shotDir);
  } finally {
    await browser.close().catch(() => {});
    if (server) {
      killProc(server);
      await wait(800);
      fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
    }
  }

  const outFile = process.env.RESULTS_FILE || path.join(reportDir, 'results', isLive ? 'phase10_live.json' : 'phase10_local.json');
  writeJson(outFile, report);

  const summary = {
    mode: report.mode,
    outFile,
    m14: {
      viewportsTested: report.m14.viewports.length,
      overflowCases: report.m14.viewports.filter(v => v.overflowPx > 0).length,
      overlapCases: report.m14.viewports.filter(v => v.overlapCount > 0).length,
      clippedCases: report.m14.viewports.filter(v => v.clippedCount > 0).length,
      smallTapCases: report.m14.viewports.filter(v => v.smallTapCount > 0).length,
      zoomOverflowCases: report.m14.zoomLevels.filter(z => z.overflowPx > 0).length,
      text200OverflowCases: report.m14.textSize200.filter(t => t.overflowPx > 0).length,
      drawerOpened: report.m14.touchDrawerAndModals.drawerOpened,
      drawerClosed: report.m14.touchDrawerAndModals.drawerClosed
    },
    m15: {
      axeScreensScanned: report.m15.axeScans.length,
      axeScreensWithViolations: report.m15.axeScans.filter(a => a.violationsCount > 0).length,
      totalAxeViolations: report.m15.axeScans.reduce((acc, a) => acc + a.violationsCount, 0),
      tamilScreensMissingLangTa: report.m15.tamilLangAudit.filter(t => t.missingLangTa.length > 0).length,
      modalTrapsTested: report.m15.modalFocusTraps.length,
      keyboardE2E: report.m15.keyboardE2E
    },
    m9: {
      offlineKeptText: Boolean(report.m9.offlineQuickAdd.keptName),
      statusCodesTested: report.m9.statusCodes.length,
      malformedHtmlTested: report.m9.malformedHtmlOnJsonHtmx.length,
      delay10sRecords: report.m9.delay10sAndDoubleSubmit.recordsCreated,
      retryRecords: report.m9.retryNonDuplication.recordsCreated,
      outOfOrderKeptFresh: report.m9.outOfOrderSearch.keptFreshSecond,
      blockedAssetsTested: report.m9.blockedAssets.length
    },
    m10: {
      timeTravelCases: report.m10.timeTravelChecks.length,
      calendarMismatches: report.m10.timeTravelChecks.filter(c => !c.calendarMatchesExpectedIst).length,
      leapDayBooked: report.m10.leapDay2028Check.savedDate,
      localesTested: report.m10.localeChecks.length
    }
  };
  console.log('PHASE 10 SUMMARY:', JSON.stringify(summary, null, 2));
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
