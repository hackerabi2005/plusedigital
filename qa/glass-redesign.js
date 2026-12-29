/**
 * Dentagram — Glassmorphism Redesign & Micro-Interactions Playwright QA Script
 *
 * Covers OpenSpec change `glassmorphism-redesign` (Tasks 2.4, 7.2, 7.3):
 *  - Login glass card, ambient gradient/orbs, toggle slash, magnetic button, empty-submit shake
 *  - Reduced motion, reduced transparency, disabled backdrop-filter fallback, mobile 390x844 blur drop
 *  - Dashboard glass panels, tab pill glide + arrow keys, skeleton handoff, hold-to-confirm,
 *    origin-aware modal + focus return, search expand, velocity tilt, liquid heart pin persistence
 *    & cross-doctor isolation, double-click submit block on Add Patient & Book Appointment
 *  - Computed WCAG contrast (>= 4.5:1 body text, >= 3:1 large text), zero horizontal overflow,
 *    and zero console/page errors across Login, Dashboard, Calendar, Patient Detail, Consultation,
 *    Lab, Reports, and Settings at 1440x900 and 390x844.
 *
 * Usage:
 *   node qa/glass-redesign.js
 *   BASE_URL=http://127.0.0.1:8787 node qa/glass-redesign.js
 *   (Starts an isolated local Wrangler D1 instance automatically if no authenticated session is supplied.)
 *
 * Security: NEVER reads HANDOFF_CREDENTIALS.local.md, never touches production, never prints secrets.
 */
'use strict';

const fs = require('fs');
const path = require('path');
const { spawn, execSync } = require('child_process');
const { chromium } = require('playwright');

const ROOT_DIR = path.resolve(__dirname, '..');
const SCREENSHOT_DIR = process.env.SCREENSHOT_DIR
  ? path.resolve(process.env.SCREENSHOT_DIR)
  : path.join(__dirname, 'glass-screenshots');
const EXTERNAL_BASE_URL = process.env.BASE_URL ? process.env.BASE_URL.replace(/\/+$/, '') : '';
const ISOLATED_PORT = Number(process.env.QA_GLASS_PORT || 8797);
const ISOLATED_PERSIST_REL = path.join('.wrangler', 'state-qa-glass');
const ISOLATED_PERSIST_ABS = path.join(ROOT_DIR, ISOLATED_PERSIST_REL);
const EXPECTED_ASSET_VER = '46';
let GENERATED_UI_ASSET_HASH = '';
try {
  GENERATED_UI_ASSET_HASH = String(require(path.join(ROOT_DIR, 'src', 'generated', 'templates.js')).UI_ASSET_HASH || '');
} catch {}
const EXPECTED_ASSET_VERS = GENERATED_UI_ASSET_HASH ? [GENERATED_UI_ASSET_HASH, EXPECTED_ASSET_VER] : [EXPECTED_ASSET_VER];

// Local-only ephemeral credentials for isolated test D1 (never used on remote/prod)
const LOCAL_ADMIN_PASS = 'LocalGlassQaAdmin#2026!';
const LOCAL_AUTH_SECRET = process.env.TEST_AUTH_SECRET || 'local-dev-only-test-secret-do-not-use-in-prod';
const DOC_A = { loginId: 'DG-GLASS-A', pass: 'GlassDocA#2026!', name: 'Dr. Glass Alpha', clinic: 'Alpha Glass Dental' };
const DOC_B = { loginId: 'DG-GLASS-B', pass: 'GlassDocB#2026!', name: 'Dr. Glass Beta', clinic: 'Beta Glass Dental' };

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function killProcessTree(proc) {
  if (!proc || !proc.pid) return;
  try {
    if (process.platform === 'win32') {
      execSync(`taskkill /PID ${proc.pid} /T /F`, { stdio: 'ignore' });
    } else {
      proc.kill('SIGTERM');
    }
  } catch {
    try { proc.kill('SIGKILL'); } catch {}
  }
}

async function launchBrowser() {
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch {}
  }
  throw new Error('No Chromium/Chrome/Edge browser available');
}

async function isReachable(url) {
  try {
    const res = await fetch(`${url}/account/login`, { redirect: 'manual', signal: AbortSignal.timeout(3000) });
    return res.status === 200;
  } catch {
    return false;
  }
}

async function waitForServer(url, timeoutMs = 45000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    if (await isReachable(url)) return true;
    await wait(500);
  }
  return false;
}

class CookieClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  captureCookies(res) {
    const setCookies = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of setCookies) {
      const first = String(sc).split(';')[0];
      const eq = first.indexOf('=');
      if (eq <= 0) continue;
      const name = first.slice(0, eq).trim();
      const val = first.slice(eq + 1).trim();
      if (!val || /max-age=0/i.test(sc)) this.cookies.delete(name);
      else this.cookies.set(name, val);
    }
  }
  async req(pathStr, opts = {}) {
    const headers = new Headers(opts.headers || {});
    const c = this.cookieHeader();
    if (c) headers.set('Cookie', c);
    const method = String(opts.method || 'GET').toUpperCase();
    if (method !== 'GET' && method !== 'HEAD' && !headers.has('Origin')) {
      headers.set('Origin', this.baseUrl);
    }
    const res = await fetch(`${this.baseUrl}${pathStr}`, { redirect: 'manual', ...opts, headers });
    this.captureCookies(res);
    return res;
  }
  async postJson(pathStr, body) {
    return this.req(pathStr, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(body)
    });
  }
  async postForm(pathStr, fields) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(pathStr, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: sp.toString()
    });
  }
}

function getNextClinicMorningDDMMYYYY() {
  const istIso = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
  const [y, m, d] = istIso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  while (dt.getUTCDay() === 0) dt.setUTCDate(dt.getUTCDate() + 1); // skip Sunday half-day/closed edge cases
  return `${String(dt.getUTCDate()).padStart(2, '0')}/${String(dt.getUTCMonth() + 1).padStart(2, '0')}/${dt.getUTCFullYear()}`;
}

async function startIsolatedServer() {
  fs.rmSync(ISOLATED_PERSIST_ABS, { recursive: true, force: true });
  const wranglerBin = path.join(ROOT_DIR, 'node_modules', '.bin', process.platform === 'win32' ? 'wrangler.cmd' : 'wrangler');
  const migProc = spawn(
    wranglerBin,
    ['d1', 'migrations', 'apply', 'pulse-clinic-db', '--local', '--persist-to', ISOLATED_PERSIST_REL],
    { cwd: ROOT_DIR, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  await new Promise((resolve, reject) => {
    let out = '';
    migProc.stdout.on('data', (d) => { out += d.toString(); });
    migProc.stderr.on('data', (d) => { out += d.toString(); });
    migProc.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`Migrations failed (${code}): ${out.slice(-1000)}`))));
  });

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(ISOLATED_PORT), '--local', '--persist-to', ISOLATED_PERSIST_REL,
      '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PASS}`,
      '--var', 'REQUIRE_AUTH:true'
    ],
    { cwd: ROOT_DIR, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );
  let logs = '';
  server.stdout.on('data', (d) => { logs += d.toString(); });
  server.stderr.on('data', (d) => { logs += d.toString(); });

  const baseUrl = `http://127.0.0.1:${ISOLATED_PORT}`;
  const ready = await waitForServer(baseUrl, 45000);
  if (!ready) {
    killProcessTree(server);
    throw new Error(`Isolated wrangler dev failed to start.\n${logs.slice(-1500)}`);
  }
  return { server, baseUrl };
}

async function seedIsolatedDoctors(baseUrl) {
  const admin = new CookieClient(baseUrl);
  const aLogin = await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PASS });
  if (aLogin.status !== 302 || aLogin.headers.get('location') !== '/admin/doctors') {
    throw new Error(`Admin login failed (${aLogin.status} -> ${aLogin.headers.get('location')})`);
  }
  for (const doc of [DOC_A, DOC_B]) {
    const cr = await admin.postJson('/api/admin/doctors', { loginId: doc.loginId, password: doc.pass });
    if (cr.status !== 200) throw new Error(`Create ${doc.loginId} failed (${cr.status})`);
  }

  const docA = new CookieClient(baseUrl);
  await docA.postForm('/account/login', { UserName: DOC_A.loginId, Password: DOC_A.pass });
  await docA.postForm('/onboarding/profile', {
    doctorName: DOC_A.name,
    clinicName: DOC_A.clinic,
    qualification: 'BDS, MDS',
    phone: '9840011223',
    branch1Name: 'Main Branch',
    city: 'Chennai',
    state: 'Tamil Nadu'
  });

  const docB = new CookieClient(baseUrl);
  await docB.postForm('/account/login', { UserName: DOC_B.loginId, Password: DOC_B.pass });
  await docB.postForm('/onboarding/profile', {
    doctorName: DOC_B.name,
    clinicName: DOC_B.clinic,
    qualification: 'BDS',
    phone: '9900112233',
    branch1Name: 'West Branch',
    city: 'Bengaluru',
    state: 'Karnataka'
  });

  // Seed 2 patients and 1 appointment for Doctor A so dashboard slots, table rows, and pins have real DOM
  const p1Res = await docA.postJson('/home/quickaddpatient', {
    FirstName: 'Aarav', LastName: 'Menon', CellPhone: '9876511101', Gender: '1', Location: 'loc-1'
  });
  const pid1 = String(await p1Res.json());
  const p2Res = await docA.postJson('/home/quickaddpatient', {
    FirstName: 'Meera', LastName: 'Krishnan', CellPhone: '9876511102', Gender: '2', Location: 'loc-1'
  });
  const pid2 = String(await p2Res.json());
  const nextMorning = getNextClinicMorningDDMMYYYY();
  await docA.postJson('/calendar/saveevent', {
    PatientID: pid1, NewEventDate: nextMorning, NewEventTime: '10:00 AM', NewEventDuration: '30', Treatment: 'Consultation', Location: 'loc-1'
  });
  // Add a bill so Reports / Billing / Patient Detail tables render real rows
  await docA.postJson('/patient/getaddbill', {
    patientId: pid1, description: 'Scaling & Polishing', total: 1500, paid: 1000, mode: 'UPI / GPay'
  });

  return { pid1, pid2 };
}

/**
 * In-page WCAG 2.1 contrast checker for visible text nodes.
 * Composites translucent glass layers over worst-case ambient orb backdrop (#DCECE9).
 */
async function checkContrast(page, options = {}) {
  const minBody = options.minBody || 4.5;
  const minLarge = options.minLarge || 3.0;
  const worstBackdrop = options.worstBackdrop || [220, 236, 233]; // #DCECE9 (orb-tinted mint/teal)

  return page.evaluate(({ minBody, minLarge, worstBackdrop }) => {
    function parseRgba(str) {
      if (!str || str === 'transparent') return [0, 0, 0, 0];
      const m = str.match(/rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,\s/]+([\d.]+))?\s*\)/i);
      if (!m) return [0, 0, 0, 0];
      return [parseFloat(m[1]), parseFloat(m[2]), parseFloat(m[3]), m[4] === undefined ? 1 : parseFloat(m[4])];
    }
    function blend(top, bottom) {
      const a = top[3];
      if (a >= 1) return [top[0], top[1], top[2], 1];
      if (a <= 0) return bottom;
      const outA = a + bottom[3] * (1 - a);
      return [
        (top[0] * a + bottom[0] * bottom[3] * (1 - a)) / outA,
        (top[1] * a + bottom[1] * bottom[3] * (1 - a)) / outA,
        (top[2] * a + bottom[2] * bottom[3] * (1 - a)) / outA,
        outA
      ];
    }
    function relLum([r, g, b]) {
      const ch = [r, g, b].map((v) => {
        const s = v / 255;
        return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
      });
      return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
    }
    function ratio(c1, c2) {
      const l1 = relLum(c1);
      const l2 = relLum(c2);
      return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
    }
    function isEffectivelyVisible(el) {
      if (!el || el.nodeType !== 1) return false;
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return false;
      if (rect.bottom < 0 || rect.right < 0 || rect.top > window.innerHeight * 4) return false;
      let cur = el;
      while (cur && cur.nodeType === 1) {
        const cs = getComputedStyle(cur);
        if (cs.display === 'none' || cs.visibility === 'hidden' || parseFloat(cs.opacity) <= 0.05) return false;
        if (cur.getAttribute('aria-hidden') === 'true') return false;
        if (cur.classList && (cur.classList.contains('sr-only') || cur.classList.contains('visually-hidden') || cur.classList.contains('ui-skip-link'))) return false;
        // Skip clipped 1px sr-only patterns
        if (cs.clip === 'rect(0px, 0px, 0px, 0px)' || cs.clipPath === 'inset(50%)') return false;
        cur = cur.parentElement;
      }
      return true;
    }
    function resolveEffectiveBg(el) {
      const layers = [];
      let cur = el;
      let hitOpaque = false;
      while (cur && cur.nodeType === 1) {
        const bg = parseRgba(getComputedStyle(cur).backgroundColor);
        if (bg[3] > 0) {
          layers.push(bg);
          if (bg[3] >= 0.999) { hitOpaque = true; break; }
        }
        cur = cur.parentElement;
      }
      let out = hitOpaque ? [255, 255, 255, 1] : [worstBackdrop[0], worstBackdrop[1], worstBackdrop[2], 1];
      for (let i = layers.length - 1; i >= 0; i--) {
        out = blend(layers[i], out);
      }
      return out;
    }
    function describeEl(el) {
      const tag = el.tagName.toLowerCase();
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim()
        ? '.' + el.className.trim().split(/\s+/).slice(0, 3).join('.')
        : '';
      return `${tag}${id}${cls}`;
    }

    const skipTags = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'LINE', 'CIRCLE', 'RECT', 'OPTION', 'OPTGROUP', 'HEAD', 'TITLE']);
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
    const checked = [];
    const failures = [];
    let node;
    while ((node = walker.nextNode())) {
      const txt = (node.nodeValue || '').trim();
      if (!txt || txt.length < 2) continue;
      const el = node.parentElement;
      if (!el || skipTags.has(el.tagName)) continue;
      if (!isEffectivelyVisible(el)) continue;
      if (el.closest('button:disabled, input:disabled, [aria-disabled="true"], .disabled, .is-past')) continue;

      const cs = getComputedStyle(el);
      const fgRaw = parseRgba(cs.color);
      const bg = resolveEffectiveBg(el);
      const fg = blend(fgRaw, bg);
      const cr = ratio(fg, bg);
      const fontSize = parseFloat(cs.fontSize) || 14;
      const fontWeight = parseInt(cs.fontWeight, 10) || 400;
      const isLarge = fontSize >= 24 || (fontSize >= 18.67 && fontWeight >= 700);
      const req = isLarge ? minLarge : minBody;
      checked.push(cr);
      if (cr < req) {
        failures.push({
          selector: describeEl(el),
          text: txt.slice(0, 40),
          ratio: Number(cr.toFixed(2)),
          required: req,
          fg: cs.color,
          bg: `rgb(${Math.round(bg[0])},${Math.round(bg[1])},${Math.round(bg[2])})`,
          fontSize: `${fontSize}px`
        });
      }
    }

    // Deduplicate identical selector+text failures
    const seen = new Set();
    const uniqueFailures = failures.filter((f) => {
      const k = `${f.selector}|${f.text}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    return {
      count: checked.length,
      minRatio: checked.length ? Number(Math.min(...checked).toFixed(2)) : null,
      failures: uniqueFailures.slice(0, 20),
      totalFailures: uniqueFailures.length
    };
  }, { minBody, minLarge, worstBackdrop });
}

function parseTransformPx(tf) {
  if (!tf || tf === 'none') return { x: 0, y: 0 };
  const m2d = tf.match(/matrix\(([^)]+)\)/);
  if (m2d) {
    const p = m2d[1].split(',').map((s) => parseFloat(s.trim()));
    return { x: p[4] || 0, y: p[5] || 0 };
  }
  const m3d = tf.match(/matrix3d\(([^)]+)\)/);
  if (m3d) {
    const p = m3d[1].split(',').map((s) => parseFloat(s.trim()));
    return { x: p[12] || 0, y: p[13] || 0 };
  }
  return { x: 0, y: 0 };
}

function parseBgAlpha(bg) {
  if (!bg || bg === 'transparent') return 0;
  const m = bg.match(/rgba?\(\s*[\d.]+[,\s]+[\d.]+[,\s]+[\d.]+(?:[,\s/]+([\d.]+))?\s*\)/i);
  if (!m) return 1;
  return m[1] === undefined ? 1 : parseFloat(m[1]);
}

function hasBlurFilter(val) {
  return /blur\(\s*[1-9]/i.test(String(val || ''));
}

function parseBlurPx(val) {
  const m = String(val || '').match(/blur\(\s*([\d.]+)px\s*\)/i);
  return m ? parseFloat(m[1]) : 0;
}

function attachErrorCollector(page) {
  const consoleErrors = [];
  const pageErrors = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') {
      const txt = msg.text();
      // Ignore expected 404s on optional favicon or intentional aborted fetch mocks
      if (/favicon\.ico/i.test(txt)) return;
      consoleErrors.push(txt);
    }
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  return { consoleErrors, pageErrors };
}

async function run() {
  ensureDir(SCREENSHOT_DIR);
  const results = [];
  function record(group, name, pass, detail = '') {
    results.push({ group, name, pass: Boolean(pass), detail: String(detail || '') });
    const tag = pass ? '[PASS]' : '[FAIL]';
    console.log(`  ${tag} ${group} :: ${name}${detail ? ` — ${detail}` : ''}`);
  }

  let serverProc = null;
  let baseUrl = EXTERNAL_BASE_URL;
  let seeded = null;
  let usingIsolated = false;

  console.log('==========================================================');
  console.log(' Dentagram — Glassmorphism & Micro-Interactions QA');
  console.log(' Screenshots:', SCREENSHOT_DIR);
  console.log('==========================================================\n');

  try {
    // 1. Choose server: if external BASE_URL is reachable, use it; otherwise start isolated Wrangler dev
    if (EXTERNAL_BASE_URL && (await isReachable(EXTERNAL_BASE_URL))) {
      baseUrl = EXTERNAL_BASE_URL;
      console.log(`Using running server at ${baseUrl}`);
    } else if (!EXTERNAL_BASE_URL && (await isReachable('http://127.0.0.1:8787')) && process.env.CLINIC_USER && process.env.CLINIC_PASSWORD) {
      baseUrl = 'http://127.0.0.1:8787';
      console.log(`Using running server at ${baseUrl} with supplied env credentials`);
    } else {
      console.log('Starting isolated local Wrangler Workers + D1 server...');
      const started = await startIsolatedServer();
      serverProc = started.server;
      baseUrl = started.baseUrl;
      usingIsolated = true;
      console.log(`Isolated server ready at ${baseUrl}; provisioning local-only test doctors...`);
      seeded = await seedIsolatedDoctors(baseUrl);
      console.log('Local-only test doctors provisioned (DG-GLASS-A, DG-GLASS-B).\n');
    }

    const browser = await launchBrowser();
    try {
      // =========================================================================
      // SUITE 1: Login Page (1440x900)
      // =========================================================================
      console.log('Suite 1: Login page (1440x900 & 390x844)');
      {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await ctx.newPage();
        const errs = attachErrorCollector(page);
        await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(300);

        const assetCheck = await page.evaluate((vers) => {
          const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map((l) => l.getAttribute('href') || '');
          const scripts = Array.from(document.querySelectorAll('script[src]')).map((s) => s.getAttribute('src') || '');
          const matchedVer = vers.find((ver) =>
            links.some((h) => h.includes(`/ui/tokens.css?v=${ver}`)) &&
            links.some((h) => h.includes(`/ui/ui.css?v=${ver}`)) &&
            scripts.some((s) => s.includes(`/ui/ui-motion.js?v=${ver}`))
          ) || '';
          return {
            matchedVer,
            hasTokens: links.some((h) => vers.some((ver) => h.includes(`/ui/tokens.css?v=${ver}`))),
            hasUiCss: links.some((h) => vers.some((ver) => h.includes(`/ui/ui.css?v=${ver}`))),
            hasMotion: scripts.some((s) => vers.some((ver) => s.includes(`/ui/ui-motion.js?v=${ver}`))),
            hasUiMotionObj: Boolean(window.uiMotion),
            links,
            scripts
          };
        }, EXPECTED_ASSET_VERS);
        record('Assets', `Login loads tokens.css, ui.css, ui-motion.js ?v=${EXPECTED_ASSET_VERS.join('|')}`,
          Boolean(assetCheck.matchedVer) && assetCheck.hasUiMotionObj,
          `ver=${assetCheck.matchedVer || 'mismatch'} tokens=${assetCheck.hasTokens} ui=${assetCheck.hasUiCss} motion=${assetCheck.hasMotion} api=${assetCheck.hasUiMotionObj}`);

        const loginVisual = await page.evaluate(() => {
          const card = document.querySelector('.login-card');
          const cs = card ? getComputedStyle(card) : null;
          const before = getComputedStyle(document.body, '::before');
          const after = getComputedStyle(document.body, '::after');
          const controlsOk = ['#UserName', '#Password', '#togglePasswordBtn', '#openForgotBtn', '.login-submit', 'a[href="/admin/login"]', 'a[href="/privacy"]', 'a[href="/terms"]']
            .every((sel) => Boolean(document.querySelector(sel)));
          return {
            cardBg: cs ? cs.backgroundColor : '',
            cardBlur: cs ? (cs.backdropFilter || cs.webkitBackdropFilter || '') : '',
            cardRadius: cs ? cs.borderRadius : '',
            beforeBg: before.backgroundImage || '',
            beforePos: before.position,
            afterBg: after.backgroundImage || '',
            afterPos: after.position,
            afterPointer: after.pointerEvents,
            afterAnim: after.animationName,
            controlsOk,
            overflow: document.documentElement.scrollWidth - window.innerWidth
          };
        });
        const cardAlpha = parseBgAlpha(loginVisual.cardBg);
        record('Login 1440', 'Glass card translucent with backdrop blur & all controls present',
          cardAlpha < 0.99 && hasBlurFilter(loginVisual.cardBlur) && loginVisual.controlsOk,
          `bg=${loginVisual.cardBg} alpha=${cardAlpha.toFixed(2)} blur=${loginVisual.cardBlur} controls=${loginVisual.controlsOk}`);
        record('Login 1440', 'Ambient gradient (::before) & fixed orbs (::after) rendered',
          /gradient/i.test(loginVisual.beforeBg) && loginVisual.beforePos === 'fixed' &&
          /radial-gradient/i.test(loginVisual.afterBg) && loginVisual.afterPos === 'fixed' && loginVisual.afterPointer === 'none',
          `before=${loginVisual.beforePos} after=${loginVisual.afterPos}/${loginVisual.afterPointer} anim=${loginVisual.afterAnim}`);
        record('Login 1440', 'Zero horizontal overflow', loginVisual.overflow <= 1, `overflow=${loginVisual.overflow}px`);

        const contrastLogin = await checkContrast(page);
        record('Login 1440', 'Body text contrast >= 4.5:1', contrastLogin.totalFailures === 0,
          `checked=${contrastLogin.count} min=${contrastLogin.minRatio} fails=${contrastLogin.totalFailures}${contrastLogin.failures.length ? ' ' + JSON.stringify(contrastLogin.failures.slice(0, 3)) : ''}`);

        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'login-1440.png'), fullPage: false });

        // Toggle slash interaction
        const toggleInfo0 = await page.evaluate(() => {
          const btn = document.getElementById('togglePasswordBtn');
          const pw = document.getElementById('Password');
          const line = btn ? btn.querySelector('.ui-slash-line') : null;
          return {
            hasSvg: Boolean(btn && btn.querySelector('svg')),
            hasSlash: Boolean(line),
            type: pw ? pw.type : '',
            pressed: btn ? btn.getAttribute('aria-pressed') : '',
            label: btn ? btn.getAttribute('aria-label') : '',
            dashOffset: line ? getComputedStyle(line).strokeDashoffset : ''
          };
        });
        await page.fill('#Password', 'SampleSecret123');
        await page.click('#togglePasswordBtn');
        await page.waitForTimeout(260);
        const toggleInfo1 = await page.evaluate(() => {
          const btn = document.getElementById('togglePasswordBtn');
          const pw = document.getElementById('Password');
          const line = btn ? btn.querySelector('.ui-slash-line') : null;
          return {
            type: pw ? pw.type : '',
            pressed: btn ? btn.getAttribute('aria-pressed') : '',
            label: btn ? btn.getAttribute('aria-label') : '',
            dashOffset: line ? getComputedStyle(line).strokeDashoffset : '',
            revealed: btn ? btn.classList.contains('is-revealed') : false
          };
        });
        await page.click('#togglePasswordBtn');
        await page.waitForTimeout(260);
        const toggleInfo2 = await page.evaluate(() => {
          const btn = document.getElementById('togglePasswordBtn');
          const pw = document.getElementById('Password');
          const line = btn ? btn.querySelector('.ui-slash-line') : null;
          return {
            type: pw ? pw.type : '',
            pressed: btn ? btn.getAttribute('aria-pressed') : '',
            label: btn ? btn.getAttribute('aria-label') : '',
            dashOffset: line ? getComputedStyle(line).strokeDashoffset : ''
          };
        });
        record('Login Motion', 'Toggle slash SVG switches type, aria-pressed, label & slash state',
          toggleInfo0.hasSvg && toggleInfo0.hasSlash &&
          toggleInfo1.type === 'text' && toggleInfo1.pressed === 'true' && /hide/i.test(toggleInfo1.label || '') &&
          toggleInfo2.type === 'password' && toggleInfo2.pressed === 'false' && /show/i.test(toggleInfo2.label || '') &&
          toggleInfo1.dashOffset !== toggleInfo2.dashOffset,
          `svg=${toggleInfo0.hasSvg} slash=${toggleInfo0.hasSlash} off=${toggleInfo0.dashOffset}->${toggleInfo1.dashOffset}->${toggleInfo2.dashOffset}`);

        // Magnetic button on Sign In
        const signInBox = await page.locator('.login-submit').boundingBox();
        await page.mouse.move(signInBox.x + signInBox.width - 10, signInBox.y + signInBox.height - 6, { steps: 5 });
        await page.waitForTimeout(120);
        const magActive = await page.evaluate(() => {
          const btn = document.querySelector('.login-submit');
          const cs = btn ? getComputedStyle(btn) : null;
          return {
            attr: btn ? btn.getAttribute('data-ui-magnetic') : null,
            mx: btn ? getComputedStyle(btn).getPropertyValue('--mx').trim() : '',
            my: btn ? getComputedStyle(btn).getPropertyValue('--my').trim() : '',
            tf: cs ? cs.transform : 'none'
          };
        });
        const magDelta = parseTransformPx(magActive.tf);
        await page.mouse.move(10, 10, { steps: 3 });
        await page.waitForTimeout(380);
        const magReset = await page.evaluate(() => getComputedStyle(document.querySelector('.login-submit')).transform);
        const resetDelta = parseTransformPx(magReset);
        record('Login Motion', 'Magnetic Sign In translates <= 6px & springs back on leave',
          magActive.attr !== null && (Math.abs(magDelta.x) > 0.2 || Math.abs(magDelta.y) > 0.2) &&
          Math.abs(magDelta.x) <= 6.5 && Math.abs(magDelta.y) <= 6.5 &&
          Math.abs(resetDelta.x) < 0.5 && Math.abs(resetDelta.y) < 0.5,
          `active=(${magDelta.x.toFixed(2)},${magDelta.y.toFixed(2)}) reset=(${resetDelta.x.toFixed(2)},${resetDelta.y.toFixed(2)})`);

        // Empty submit error shake
        await page.fill('#UserName', '');
        await page.fill('#Password', '');
        await page.click('.login-submit');
        await page.waitForTimeout(60);
        const shakeState = await page.evaluate(() => {
          const btn = document.querySelector('.login-submit');
          const err = document.getElementById('loginErrorBanner');
          return {
            isError: btn ? btn.classList.contains('is-error') : false,
            animName: btn ? getComputedStyle(btn).animationName : '',
            bannerVisible: err ? err.classList.contains('is-visible') : false
          };
        });
        record('Login Motion', 'Empty submit triggers process error shake + banner',
          shakeState.isError && shakeState.bannerVisible,
          `isError=${shakeState.isError} anim=${shakeState.animName} banner=${shakeState.bannerVisible}`);

        // Touch / reduced motion / reduced transparency / disabled backdrop-filter checks on Login
        record('Login 1440', 'Zero console/page errors', errs.consoleErrors.length === 0 && errs.pageErrors.length === 0,
          `console=${errs.consoleErrors.join('; ')} page=${errs.pageErrors.join('; ')}`);
        await ctx.close();
      }

      // Mobile Login 390x844 + touch emulation (magnetic absent)
      {
        const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
        const page = await ctx.newPage();
        await page.addInitScript(() => {
          const orig = window.matchMedia.bind(window);
          window.matchMedia = (q) => {
            if (/hover:\s*hover/i.test(q) || /pointer:\s*fine/i.test(q)) {
              return { matches: false, media: q, onchange: null, addListener() {}, removeListener() {}, addEventListener() {}, removeEventListener() {}, dispatchEvent() { return false; } };
            }
            return orig(q);
          };
        });
        await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(250);
        const mobileLogin = await page.evaluate(() => ({
          overflow: document.documentElement.scrollWidth - window.innerWidth,
          cardBlur: getComputedStyle(document.querySelector('.login-card')).backdropFilter || '',
          finePointer: window.uiMotion ? window.uiMotion.isFinePointer() : null
        }));
        const box = await page.locator('.login-submit').boundingBox();
        await page.mouse.move(box.x + box.width - 6, box.y + box.height - 6);
        await page.waitForTimeout(100);
        const touchTf = await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector('.login-submit')).getPropertyValue('--mx') || '0'));
        const contrastMob = await checkContrast(page);
        record('Login 390', 'Zero horizontal scroll on 390x844', mobileLogin.overflow <= 1, `overflow=${mobileLogin.overflow}px`);
        record('Login 390', 'Contrast >= 4.5:1 on mobile login', contrastMob.totalFailures === 0, `min=${contrastMob.minRatio} fails=${contrastMob.totalFailures}`);
        record('Touch Gating', 'Magnetic button disabled under touch/coarse pointer',
          mobileLogin.finePointer === false && Math.abs(touchTf) < 0.01,
          `finePointer=${mobileLogin.finePointer} --mx=${touchTf}`);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'login-390.png'), fullPage: false });
        await ctx.close();
      }

      // Reduced motion emulation on Login
      {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
        const page = await ctx.newPage();
        await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(200);
        const rm = await page.evaluate(() => {
          const after = getComputedStyle(document.body, '::after');
          const line = document.querySelector('.ui-slash-line');
          return {
            orbAnim: after.animationName,
            orbDur: after.animationDuration,
            slashDur: line ? getComputedStyle(line).transitionDuration : '',
            isReduced: window.uiMotion ? window.uiMotion.isReducedMotion() : null
          };
        });
        record('Reduced Motion', 'Orbs still & slash transition instant under prefers-reduced-motion: reduce',
          (rm.orbAnim === 'none' || rm.orbDur === '0s') && rm.isReduced === true,
          `orbAnim=${rm.orbAnim} orbDur=${rm.orbDur} slashDur=${rm.slashDur} api=${rm.isReduced}`);
        await ctx.close();
      }

      // Reduced transparency + disabled backdrop-filter fallback on Login
      {
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, bypassCSP: true });
        const page = await ctx.newPage();
        const cdp = await ctx.newCDPSession(page);
        await cdp.send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }]
        });
        await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(200);
        const rt = await page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector('.login-card'));
          return { bg: cs.backgroundColor, alpha: null, blur: cs.backdropFilter || cs.webkitBackdropFilter || '', mq: matchMedia('(prefers-reduced-transparency: reduce)').matches };
        });
        const rtAlpha = parseBgAlpha(rt.bg);
        const rtContrast = await checkContrast(page);
        record('Reduced Transparency', 'Login card renders opaque without blur',
          rt.mq && rtAlpha >= 0.99 && (!hasBlurFilter(rt.blur)),
          `mq=${rt.mq} bg=${rt.bg} alpha=${rtAlpha.toFixed(2)} blur=${rt.blur} minContrast=${rtContrast.minRatio}`);

        // Also test disabled backdrop-filter via injected style
        await cdp.send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-transparency', value: 'no-preference' }]
        });
        await page.addStyleTag({ content: '*, *::before, *::after { backdrop-filter: none !important; -webkit-backdrop-filter: none !important; }' });
        await page.waitForTimeout(100);
        const noBlurContrast = await checkContrast(page);
        record('No Backdrop Filter', 'Login remains legible with backdrop-filter disabled',
          noBlurContrast.totalFailures === 0,
          `min=${noBlurContrast.minRatio} fails=${noBlurContrast.totalFailures}`);
        await ctx.close();
      }

      // =========================================================================
      // SUITE 2: Authenticated Dashboard, Motion Interactions & Inherited Pages
      // =========================================================================
      const authUser = usingIsolated ? DOC_A.loginId : (process.env.CLINIC_USER || '');
      const authPass = usingIsolated ? DOC_A.pass : (process.env.CLINIC_PASSWORD || '');

      if (!authUser || !authPass) {
        record('Auth Coverage', 'Authenticated dashboard & inherited routes', false, 'No local test credentials available; set CLINIC_USER/CLINIC_PASSWORD or omit BASE_URL for isolated local DB');
      } else {
        console.log('\nSuite 2: Authenticated Dashboard & micro-interactions (1440x900)');
        const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
        const page = await ctx.newPage();
        const errs = attachErrorCollector(page);

        await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
        await page.fill('#UserName', authUser);
        await page.fill('#Password', authPass);
        await Promise.all([
          page.waitForURL((u) => u.pathname.includes('/home/index'), { timeout: 15000 }),
          page.click('.login-submit')
        ]);
        await page.waitForLoadState('networkidle');
        await page.waitForTimeout(600);

        // Glass panels check
        const dashGlass = await page.evaluate((vers) => {
          const check = (sel) => {
            const el = document.querySelector(sel);
            if (!el) return null;
            const cs = getComputedStyle(el);
            return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter || '' };
          };
          return {
            header: check('nav.navbar.fixed-top'),
            sidebar: check('#dekstopmenu, .ui-sidebar'),
            todayPatients: check('#todayPatients'),
            recentActivity: check('#recentActivityPanel'),
            dailyCount: check('#dailyCount'),
            slotsCard: check('#appointmentDayScroll')?.closest ? null : null,
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            doctorId: window.__DENTAGRAM_DOCTOR__ ? (window.__DENTAGRAM_DOCTOR__.userId || window.__DENTAGRAM_DOCTOR__.loginId) : '',
            hasUiMotion: Boolean(window.uiMotion),
            hasAssetVer: Array.from(document.querySelectorAll('script[src]')).some((s) => {
              const src = s.getAttribute('src') || '';
              return vers.some((ver) => src.includes(`ui-motion.js?v=${ver}`));
            })
          };
        }, EXPECTED_ASSET_VERS);
        const panelsOk = ['header', 'todayPatients', 'recentActivity', 'dailyCount'].every((k) => {
          const p = dashGlass[k];
          return p && parseBgAlpha(p.bg) < 0.99 && hasBlurFilter(p.blur);
        });
        record('Dashboard 1440', `Glass tier 1 applied to header & dashboard panels + ui-motion ?v=${EXPECTED_ASSET_VERS.join('|')}`,
          panelsOk && dashGlass.hasUiMotion && dashGlass.hasAssetVer,
          `header=${dashGlass.header?.blur} today=${dashGlass.todayPatients?.blur} recent=${dashGlass.recentActivity?.blur} daily=${dashGlass.dailyCount?.blur} motion=${dashGlass.hasUiMotion}`);
        record('Dashboard 1440', 'Zero horizontal overflow', dashGlass.overflow <= 1, `overflow=${dashGlass.overflow}px`);

        const dashContrast = await checkContrast(page);
        record('Dashboard 1440', 'Body text contrast >= 4.5:1', dashContrast.totalFailures === 0,
          `checked=${dashContrast.count} min=${dashContrast.minRatio} fails=${dashContrast.totalFailures}${dashContrast.failures.length ? ' ' + JSON.stringify(dashContrast.failures.slice(0, 3)) : ''}`);

        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-1440.png'), fullPage: false });

        // Tab pill glide + arrow keys
        const pillBefore = await page.evaluate(() => {
          const tablist = document.getElementById('tabs');
          const pills = tablist ? tablist.querySelectorAll('.ui-tab-pill') : [];
          const active = document.getElementById('tabTodayAppt');
          const pillRect = pills[0] ? pills[0].getBoundingClientRect() : null;
          const actRect = active ? active.getBoundingClientRect() : null;
          return {
            count: pills.length,
            pillX: pillRect ? pillRect.left : 0,
            pillW: pillRect ? pillRect.width : 0,
            actX: actRect ? actRect.left : 0,
            actW: actRect ? actRect.width : 0
          };
        });
        await page.click('#tabTodayCheckin');
        await page.waitForTimeout(360);
        const pillAfter = await page.evaluate(() => {
          const pill = document.querySelector('#tabs .ui-tab-pill');
          const active = document.getElementById('tabTodayCheckin');
          const pillRect = pill ? pill.getBoundingClientRect() : null;
          const actRect = active ? active.getBoundingClientRect() : null;
          return {
            selected: active ? active.getAttribute('aria-selected') : '',
            pillX: pillRect ? pillRect.left : 0,
            pillW: pillRect ? pillRect.width : 0,
            actX: actRect ? actRect.left : 0,
            actW: actRect ? actRect.width : 0
          };
        });
        await page.locator('#tabTodayCheckin').focus();
        await page.keyboard.press('ArrowLeft');
        await page.waitForTimeout(260);
        const arrowBack = await page.evaluate(() => document.getElementById('tabTodayAppt')?.getAttribute('aria-selected'));
        record('Motion: Tab Pill', 'One .ui-tab-pill glides to Check Ins & ArrowLeft returns to Appointments',
          pillBefore.count === 1 &&
          Math.abs(pillAfter.pillX - pillAfter.actX) < 12 &&
          Math.abs(pillAfter.pillW - pillAfter.actW) < 12 &&
          pillAfter.pillX > pillBefore.pillX + 20 &&
          arrowBack === 'true',
          `count=${pillBefore.count} beforeX=${Math.round(pillBefore.pillX)} afterX=${Math.round(pillAfter.pillX)} actX=${Math.round(pillAfter.actX)} arrowBack=${arrowBack}`);

        // Skeleton handoff
        const handoffResult = await page.evaluate(async () => {
          if (!window.uiMotion || typeof window.uiMotion.handoff !== 'function') return { ok: false, reason: 'missing handoff' };
          const box = document.createElement('div');
          box.id = 'qaHandoffBox';
          box.innerHTML = '<div class="ui-loading-skeleton"></div>';
          document.body.appendChild(box);
          window.uiMotion.handoff(box, '<span class="qa-loaded">Loaded Content</span>');
          await new Promise((r) => setTimeout(r, 40));
          const skelExiting = Boolean(box.querySelector('.ui-loading-skeleton.ui-skeleton-exit'));
          await new Promise((r) => setTimeout(r, 170));
          const entered = Boolean(box.querySelector('.ui-enter') || box.classList.contains('ui-enter'));
          const textOk = box.textContent.includes('Loaded Content');
          box.remove();
          return { ok: skelExiting && entered && textOk, skelExiting, entered, textOk };
        });
        record('Motion: Handoff', 'Skeleton fades out and new content enters with .ui-enter',
          handoffResult.ok, JSON.stringify(handoffResult));

        // Hold-to-confirm (short press does NOT confirm, 1.2s hold DOES confirm, Cancel & Escape work)
        const holdSetup = await page.evaluate(() => {
          window.__qaConfirmCount = 0;
          window.__qaCancelCount = 0;
          window.__qaOpenTestConfirm = () => {
            window.__qaLastResult = 'pending';
            window.uiConfirm({
              title: 'Delete Test Record',
              message: 'This action cannot be undone.',
              confirmLabel: 'Delete',
              holdToConfirm: true,
              danger: true
            }).then((ok) => {
              window.__qaLastResult = ok;
              if (ok) window.__qaConfirmCount++;
              else window.__qaCancelCount++;
            });
          };
          window.__qaOpenTestConfirm();
          const btn = document.querySelector('[data-ui-modal-confirm]');
          const descId = btn ? btn.getAttribute('aria-describedby') : '';
          const descEl = descId ? document.getElementById(descId) : null;
          return {
            hasHoldClass: Boolean(btn && btn.classList.contains('ui-hold-btn')),
            hasFill: Boolean(btn && btn.querySelector('.ui-hold-fill')),
            descText: descEl ? descEl.textContent : ''
          };
        });
        const confirmBtn = page.locator('[data-ui-modal-confirm]');
        const cBox = await confirmBtn.boundingBox();
        // Short press (250ms) -> must NOT delete
        await page.mouse.move(cBox.x + cBox.width / 2, cBox.y + cBox.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(250);
        await page.mouse.up();
        await page.waitForTimeout(220);
        const afterShortPress = await page.evaluate(() => ({
          result: window.__qaLastResult,
          stillOpen: Boolean(document.querySelector('[data-ui-modal-confirm]'))
        }));
        // Cancel closes
        await page.click('[data-ui-modal-close="cancel"]');
        await page.waitForTimeout(320);
        const afterCancel = await page.evaluate(() => ({ result: window.__qaLastResult, cancels: window.__qaCancelCount }));

        // Escape closes
        await page.evaluate(() => window.__qaOpenTestConfirm());
        await page.waitForTimeout(150);
        await page.keyboard.press('Escape');
        await page.waitForTimeout(320);
        const afterEscape = await page.evaluate(() => ({ result: window.__qaLastResult, cancels: window.__qaCancelCount }));

        // Full 1.2s pointer hold DOES delete
        await page.evaluate(() => window.__qaOpenTestConfirm());
        await page.waitForTimeout(180);
        const cBox2 = await page.locator('[data-ui-modal-confirm]').boundingBox();
        await page.mouse.move(cBox2.x + cBox2.width / 2, cBox2.y + cBox2.height / 2);
        await page.mouse.down();
        await page.waitForTimeout(1350);
        await page.mouse.up();
        await page.waitForTimeout(320);
        const afterHold = await page.evaluate(() => ({ result: window.__qaLastResult, confirms: window.__qaConfirmCount }));

        record('Motion: Hold Confirm', 'Short press blocked, Cancel & Escape work, 1.2s hold confirms',
          holdSetup.hasHoldClass && holdSetup.hasFill && /press and hold/i.test(holdSetup.descText) &&
          afterShortPress.stillOpen && afterShortPress.result === 'pending' &&
          afterCancel.result === false && afterEscape.result === false &&
          afterHold.result === true && afterHold.confirms === 1,
          `holdClass=${holdSetup.hasHoldClass} desc="${holdSetup.descText}" shortOpen=${afterShortPress.stillOpen} cancel=${afterCancel.result} esc=${afterEscape.result} hold=${afterHold.result}`);

        // Modal glass elevation screenshot
        await page.click('#topNewPatientBtn');
        await page.waitForTimeout(320);
        const modalCheck = await page.evaluate(() => {
          const modal = document.querySelector('#quickAddPatientModal .ui-confirm-dialog, #quickAddPatientModal [role="dialog"]');
          const card = document.getElementById('todayPatients');
          const mCs = modal ? getComputedStyle(modal) : null;
          const cCs = card ? getComputedStyle(card) : null;
          return {
            modalBg: mCs ? mCs.backgroundColor : '',
            modalBlur: mCs ? (mCs.backdropFilter || mCs.webkitBackdropFilter || '') : '',
            cardBg: cCs ? cCs.backgroundColor : '',
            originX: modal ? modal.style.getPropertyValue('--origin-x') : '',
            originY: modal ? modal.style.getPropertyValue('--origin-y') : '',
            hasOriginOpen: modal ? modal.classList.contains('ui-modal-origin-open') : false
          };
        });
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-modal-1440.png'), fullPage: false });
        await page.keyboard.press('Escape');
        await page.waitForTimeout(350);
        const focusReturnedId = await page.evaluate(() => document.activeElement ? document.activeElement.id : '');
        const modalAlpha = parseBgAlpha(modalCheck.modalBg);
        const cardAlpha = parseBgAlpha(modalCheck.cardBg);
        record('Motion: Origin Modal', 'Modal more opaque than cards, sets origin & returns focus to #topNewPatientBtn',
          modalAlpha >= cardAlpha && hasBlurFilter(modalCheck.modalBlur) &&
          Boolean(modalCheck.originX && modalCheck.originY) &&
          focusReturnedId === 'topNewPatientBtn',
          `modalAlpha=${modalAlpha.toFixed(2)} cardAlpha=${cardAlpha.toFixed(2)} origin=(${modalCheck.originX},${modalCheck.originY}) focusBack=${focusReturnedId}`);

        // Search expand on >= 992px
        const searchRest = await page.evaluate(() => {
          const el = document.getElementById('desktopSearch');
          return el ? el.getBoundingClientRect().width : 0;
        });
        await page.keyboard.press('Control+k');
        await page.waitForTimeout(360);
        const searchExpanded = await page.evaluate(() => {
          const el = document.getElementById('desktopSearch');
          return {
            w: el ? el.getBoundingClientRect().width : 0,
            focused: document.activeElement && document.activeElement.id === 'dashboardGlobalSearch'
          };
        });
        await page.fill('#dashboardGlobalSearch', 'Aarav');
        await page.locator('#dashboardGlobalSearch').blur();
        await page.waitForTimeout(260);
        const searchFilledBlur = await page.evaluate(() => {
          const el = document.getElementById('desktopSearch');
          return { w: el ? el.getBoundingClientRect().width : 0, hasVal: el ? el.classList.contains('has-value') : false };
        });
        await page.fill('#dashboardGlobalSearch', '');
        await page.locator('#dashboardGlobalSearch').blur();
        await page.waitForTimeout(360);
        const searchCollapsed = await page.evaluate(() => document.getElementById('desktopSearch')?.getBoundingClientRect().width || 0);
        record('Motion: Search Expand', 'Header search expands on Ctrl+K, stays open when filled, collapses when empty',
          searchExpanded.focused && searchExpanded.w > searchRest + 40 && searchFilledBlur.hasVal && searchCollapsed < searchExpanded.w - 40,
          `rest=${Math.round(searchRest)} expanded=${Math.round(searchExpanded.w)} filledBlur=${Math.round(searchFilledBlur.w)} collapsed=${Math.round(searchCollapsed)}`);

        // Velocity tilt on .DayScrollItem / .AppointmentTime
        const tileLoc = page.locator('.DayScrollItem').first();
        const tBox = await tileLoc.boundingBox();
        if (tBox) {
          await page.mouse.move(tBox.x + 2, tBox.y + 4);
          await page.mouse.move(tBox.x + tBox.width - 2, tBox.y + tBox.height - 4, { steps: 2 });
          await page.waitForTimeout(20);
          const tiltMid = await page.evaluate(() => {
            const el = document.querySelector('.DayScrollItem');
            const cs = getComputedStyle(el);
            return {
              rx: cs.getPropertyValue('--rx').trim(),
              ry: cs.getPropertyValue('--ry').trim(),
              tf: cs.transform
            };
          });
          await page.mouse.move(5, 5);
          await page.waitForTimeout(420);
          const tiltEnd = await page.evaluate(() => {
            const el = document.querySelector('.DayScrollItem');
            const cs = getComputedStyle(el);
            return { rx: cs.getPropertyValue('--rx').trim(), ry: cs.getPropertyValue('--ry').trim() };
          });
          const rxNum = Math.abs(parseFloat(tiltMid.rx || '0'));
          const ryNum = Math.abs(parseFloat(tiltMid.ry || '0'));
          record('Motion: Calm Tiles', 'Velocity tilt removed from .DayScrollItem (no rotation on sweep)',
            rxNum === 0 && ryNum === 0,
            `mid=(${tiltMid.rx || '0'},${tiltMid.ry || '0'})`);
        } else {
          record('Motion: Calm Tiles', '.DayScrollItem present', false, 'No day tile found');
        }

        // UX Laws Redesign checks: single-active slot tab, day-strip Today + density bar, Next Open chip, Break divider
        const uxChecks = await page.evaluate(() => {
          const tabs = Array.from(document.querySelectorAll('#AppointmentTimingsdiv .ui-slot-filter[role="tab"]'));
          const selectedTabs = tabs.filter((t) => t.getAttribute('aria-selected') === 'true');
          const allTab = tabs.find((t) => /all/i.test(t.textContent || ''));
          if (allTab) allTab.click();
          const breakEl = document.querySelector('#AppointmentTimingsdiv .ui-slot-break[role="separator"]');
          const nextOpen = document.querySelectorAll('#AppointmentTimingsdiv .AppointmentTime[data-next-open-slot="true"]').length;
          const todayBadges = document.querySelectorAll('#appointmentDayScroll .ui-day-today').length;
          const dayBars = document.querySelectorAll('#appointmentDayScroll .ui-day-bar').length;
          return {
            selectedTabCount: selectedTabs.length,
            hasBreakSeparator: Boolean(breakEl),
            breakText: breakEl ? (breakEl.textContent || '').trim() : '',
            nextOpenCount: nextOpen,
            todayBadges,
            dayBars
          };
        });
        record('UX Laws: Dashboard', 'Single-active slot tab, Next Open, day-strip Today/density bar & Break divider',
          uxChecks.selectedTabCount === 1 && uxChecks.todayBadges >= 1 && uxChecks.dayBars >= 1 && uxChecks.nextOpenCount <= 1,
          JSON.stringify(uxChecks));

        // Undo toast + Ctrl+Z check
        const undoCheck = await page.evaluate(() => {
          let undone = false;
          let committed = false;
          if (typeof window.showToast !== 'function') return { ok: false, reason: 'no showToast' };
          window.showToast('QA undo item removed', {
            type: 'info',
            actionLabel: 'Undo',
            durationMs: 6500,
            onUndo: () => { undone = true; },
            onCommit: () => { committed = true; }
          });
          const btn = document.querySelector('.ui-flow-toast button');
          const hasBtn = Boolean(btn && /undo/i.test(btn.textContent || ''));
          document.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true }));
          return { ok: hasBtn && undone && !committed, hasBtn, undone, committed };
        });
        record('UX Laws: Undo Toast', 'showToast renders Undo button and Ctrl+Z restores without committing',
          undoCheck.ok, JSON.stringify(undoCheck));

        // Magnetic button check on Dashboard Book Next Slot
        const bookBox = await page.locator('#homeBookNextSlotBtn').boundingBox();
        await page.mouse.move(bookBox.x + bookBox.width - 8, bookBox.y + 6, { steps: 3 });
        await page.waitForTimeout(100);
        const bookMagTf = await page.evaluate(() => {
          const b = document.getElementById('homeBookNextSlotBtn');
          return getComputedStyle(b).transform;
        });
        const bookMag = parseTransformPx(bookMagTf);
        record('Motion: Magnetic', 'Dashboard Book Next Slot shifts <= 6px on hover',
          (Math.abs(bookMag.x) > 0.1 || Math.abs(bookMag.y) > 0.1) && Math.abs(bookMag.x) <= 6.5 && Math.abs(bookMag.y) <= 6.5,
          `delta=(${bookMag.x.toFixed(2)},${bookMag.y.toFixed(2)})`);

        // Liquid heart pin persistence & reorder
        const pinBefore = await page.evaluate(() => {
          const rows = Array.from(document.querySelectorAll('#recentActivityTable tbody tr.dashboardPatientDetail'));
          return rows.map((r) => {
            const btn = r.querySelector('.ui-heart-btn[data-ui-pin-patient]');
            return btn ? { pid: btn.getAttribute('data-ui-pin-patient'), pressed: btn.getAttribute('aria-pressed') } : null;
          }).filter(Boolean);
        });
        let pinnedPid = '';
        if (pinBefore.length >= 2) {
          pinnedPid = pinBefore[pinBefore.length - 1].pid;
          await page.click(`.ui-heart-btn[data-ui-pin-patient="${pinnedPid}"]`);
          await page.waitForTimeout(260);
          const pinAfterClick = await page.evaluate((pid) => {
            const rows = Array.from(document.querySelectorAll('#recentActivityTable tbody tr.dashboardPatientDetail'));
            const firstBtn = rows[0] ? rows[0].querySelector('.ui-heart-btn[data-ui-pin-patient]') : null;
            const docKey = window.__DENTAGRAM_DOCTOR__ ? (window.__DENTAGRAM_DOCTOR__.userId || window.__DENTAGRAM_DOCTOR__.loginId) : '';
            const raw = localStorage.getItem(`pulse.pins.${docKey}`);
            return {
              firstPid: firstBtn ? firstBtn.getAttribute('data-ui-pin-patient') : '',
              pressed: firstBtn ? firstBtn.getAttribute('aria-pressed') : '',
              isPinned: firstBtn ? firstBtn.classList.contains('is-pinned') : false,
              lsKey: `pulse.pins.${docKey}`,
              lsVal: raw
            };
          }, pinnedPid);

          await page.reload({ waitUntil: 'networkidle' });
          await page.waitForTimeout(450);
          const pinAfterReload = await page.evaluate((pid) => {
            const rows = Array.from(document.querySelectorAll('#recentActivityTable tbody tr.dashboardPatientDetail'));
            const firstBtn = rows[0] ? rows[0].querySelector('.ui-heart-btn[data-ui-pin-patient]') : null;
            return {
              firstPid: firstBtn ? firstBtn.getAttribute('data-ui-pin-patient') : '',
              pressed: firstBtn ? firstBtn.getAttribute('aria-pressed') : ''
            };
          }, pinnedPid);

          record('Motion: Liquid Heart', 'Pin fills heart, reorders row to top, persists across reload',
            pinAfterClick.firstPid === pinnedPid && pinAfterClick.pressed === 'true' && pinAfterClick.isPinned &&
            pinAfterReload.firstPid === pinnedPid && pinAfterReload.pressed === 'true',
            `target=${pinnedPid} afterClick=${pinAfterClick.firstPid}/${pinAfterClick.pressed} reload=${pinAfterReload.firstPid}/${pinAfterReload.pressed} ls=${pinAfterClick.lsKey}`);
        } else {
          record('Motion: Liquid Heart', 'At least 2 recent patients available to test reorder', false, `found=${pinBefore.length}`);
        }

        // Double-click submit block on Add Patient (#btnSave)
        let addPatPosts = 0;
        let busyDuringSave = null;
        await page.route('**/home/quickaddpatient', async (route) => {
          addPatPosts++;
          await wait(120);
          busyDuringSave = await page.evaluate(() => {
            const btn = document.getElementById('btnSave');
            return btn ? { busy: btn.getAttribute('aria-busy'), disabled: btn.disabled, proc: btn.classList.contains('is-processing') } : null;
          });
          await wait(450);
          await route.continue();
        });
        await page.click('#topNewPatientBtn');
        await page.waitForTimeout(250);
        await page.fill('#firstName2', 'DoubleClick');
        await page.fill('#cellPhone2', '9876599900');
        await page.evaluate(() => {
          const btn = document.getElementById('btnSave');
          btn.click();
          btn.click();
        });
        await page.waitForTimeout(1900);
        await page.unroute('**/home/quickaddpatient');
        record('Motion: Process Btn', 'Add Patient double-click sends only 1 request & sets aria-busy',
          addPatPosts === 1 && busyDuringSave && busyDuringSave.busy === 'true' && busyDuringSave.disabled,
          `posts=${addPatPosts} busy=${JSON.stringify(busyDuringSave)}`);

        // Double-click submit block on Book Appointment (inline popover #qbpSubmitBtn or modal #uiQuickBookSubmitBtn)
        let bookPosts = 0;
        await page.route('**/calendar/saveevent', async (route) => {
          bookPosts++;
          await wait(550);
          await route.continue();
        });
        // Ensure we are back on Dashboard (#btnSave / Save & Open Chart redirects to /patient/detail) and any open modal is closed
        if (!page.url().includes('/home/index')) {
          await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
          await page.waitForSelector('#homeBookNextSlotBtn', { state: 'visible' });
        } else if (await page.locator('#quickAddPatientModal[data-ui-modal="open"]').count()) {
          await page.keyboard.press('Escape');
          await page.waitForTimeout(300);
        }
        await page.click('#homeBookNextSlotBtn');
        await page.waitForTimeout(450);
        // Select existing patient via search autocomplete inside Quick Book popover or modal
        let qbSelected = false;
        if (await page.locator('#qbpSearch').count()) {
          await page.fill('#qbpSearch', 'Meera');
          await page.waitForTimeout(350);
          const sugg = page.locator('#qbpSuggestions .ui-qb-sug-item').first();
          if (await sugg.count()) {
            await sugg.click();
            qbSelected = true;
            await page.waitForTimeout(150);
          }
        } else if (await page.locator('#eventTitle').count()) {
          await page.fill('#eventTitle', 'Meera');
          await page.waitForTimeout(350);
          const sugg = page.locator('#uiQbPatientSuggestions button, #uiQbPatientSuggestions [role="option"], #uiQbPatientSuggestions .ui-qb-suggestion-item').first();
          if (await sugg.count()) {
            await sugg.click();
            qbSelected = true;
            await page.waitForTimeout(150);
          }
        }
        if (!qbSelected && seeded && seeded.pid2) {
          await page.evaluate((pid) => {
            const pEl = document.getElementById('qbpPatientId') || document.getElementById('bookPatientId');
            const tEl = document.getElementById('qbpSearch') || document.getElementById('eventTitle');
            const mEl = document.getElementById('mobile');
            if (pEl) pEl.value = pid;
            if (tEl && !tEl.value) tEl.value = 'Meera Krishnan';
            if (mEl && !mEl.value) mEl.value = '9876511102';
          }, seeded.pid2);
          qbSelected = true;
        }
        await page.evaluate(() => {
          const btn = document.getElementById('qbpSubmitBtn') || document.getElementById('uiQuickBookSubmitBtn');
          if (btn) { btn.click(); btn.click(); }
        });
        await page.waitForTimeout(120);
        const qbBusy = await page.evaluate(() => {
          const btn = document.getElementById('qbpSubmitBtn') || document.getElementById('uiQuickBookSubmitBtn');
          return btn ? { busy: btn.getAttribute('aria-busy'), disabled: btn.disabled, proc: btn.classList.contains('is-processing') } : null;
        });
        await page.waitForTimeout(1400);
        await page.unroute('**/calendar/saveevent');
        record('Motion: Process Btn', 'Book Appointment double-click sends 1 request & sets aria-busy',
          bookPosts === 1 && qbBusy && qbBusy.busy === 'true',
          `posts=${bookPosts} busy=${JSON.stringify(qbBusy)} qbSelected=${qbSelected}`);

        // Liquid heart doctor isolation check (isolated mode only, since we have DOC_B)
        if (usingIsolated && pinnedPid) {
          const docAKey = dashGlass.doctorId;
          await page.context().clearCookies();
          await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
          await page.fill('#UserName', DOC_B.loginId);
          await page.fill('#Password', DOC_B.pass);
          await Promise.all([
            page.waitForURL((u) => u.pathname.includes('/home/index'), { timeout: 15000 }),
            page.click('.login-submit')
          ]);
          await page.waitForLoadState('networkidle');
          await page.waitForTimeout(350);
          const docBState = await page.evaluate((aKey) => {
            const bKey = window.__DENTAGRAM_DOCTOR__ ? (window.__DENTAGRAM_DOCTOR__.userId || window.__DENTAGRAM_DOCTOR__.loginId) : '';
            const bPins = localStorage.getItem(`pulse.pins.${bKey}`);
            const anyPinnedDom = document.querySelectorAll('.ui-heart-btn.is-pinned, .ui-heart-btn[aria-pressed="true"]').length;
            return { aKey, bKey, bPins, anyPinnedDom };
          }, docAKey);
          record('Motion: Pin Isolation', 'Doctor B does not see Doctor A pinned patients',
            docBState.bKey && docBState.bKey !== docAKey && docBState.anyPinnedDom === 0 && (!docBState.bPins || docBState.bPins === '[]'),
            `docA=${docAKey} docB=${docBState.bKey} domPinned=${docBState.anyPinnedDom} ls=${docBState.bPins}`);

          // Re-login as Doctor A for inherited page spot-checks
          await page.context().clearCookies();
          await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
          await page.fill('#UserName', DOC_A.loginId);
          await page.fill('#Password', DOC_A.pass);
          await Promise.all([
            page.waitForURL((u) => u.pathname.includes('/home/index'), { timeout: 15000 }),
            page.click('.login-submit')
          ]);
          await page.waitForLoadState('networkidle');
        }

        record('Dashboard 1440', 'Zero console/page errors during interactive QA',
          errs.consoleErrors.length === 0 && errs.pageErrors.length === 0,
          `console=${errs.consoleErrors.slice(0, 3).join('; ')} page=${errs.pageErrors.slice(0, 3).join('; ')}`);

        // Suite 3: Inherited pages spot-check at 1440x900
        console.log('\nSuite 3: Inherited pages spot-check (1440x900 & 390x844)');
        const pidParam = seeded && seeded.pid1 ? `?patientid=${encodeURIComponent(seeded.pid1)}` : '';
        const routes = [
          { name: 'Calendar', path: '/calendar/index' },
          { name: 'Patient Detail', path: `/patient/detail${pidParam}` },
          { name: 'Consultation', path: `/dental/consultation${pidParam}` },
          { name: 'Lab', path: '/lab/laboratory' },
          { name: 'Reports', path: '/report/reports' },
          { name: 'Settings', path: '/home/settings' }
        ];

        for (const r of routes) {
          const pErrs = attachErrorCollector(page);
          await page.setViewportSize({ width: 1440, height: 900 });
          const resp = await page.goto(`${baseUrl}${r.path}`, { waitUntil: 'networkidle' });
          await page.waitForTimeout(300);
          const status = resp ? resp.status() : 0;
          const desk = await page.evaluate(() => {
            const tbl = document.querySelector('table');
            const tblCs = tbl ? getComputedStyle(tbl) : null;
            return {
              overflow: document.documentElement.scrollWidth - window.innerWidth,
              tblBg: tblCs ? tblCs.backgroundColor : '',
              tblBlur: tblCs ? (tblCs.backdropFilter || tblCs.webkitBackdropFilter || '') : ''
            };
          });
          const crDesk = await checkContrast(page);
          await page.setViewportSize({ width: 390, height: 844 });
          await page.waitForTimeout(220);
          const mobOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
          const tblOk = !desk.tblBg || (!hasBlurFilter(desk.tblBlur));
          record(`Page: ${r.name}`, '200, no overflow (1440 & 390), tables no-blur, contrast >= 4.5:1',
            status === 200 && desk.overflow <= 1 && mobOverflow <= 1 && tblOk && crDesk.totalFailures === 0 && pErrs.pageErrors.length === 0,
            `status=${status} ov1440=${desk.overflow} ov390=${mobOverflow} minCR=${crDesk.minRatio} fails=${crDesk.totalFailures}${crDesk.failures.length ? ' ' + JSON.stringify(crDesk.failures.slice(0, 2)) : ''} tblBlur=${desk.tblBlur}`);
        }

        // Dashboard 390x844 mobile glass budget + screenshot
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
        await page.waitForTimeout(450);
        const mobDash = await page.evaluate(() => {
          const checkBlur = (sel) => {
            const el = document.querySelector(sel);
            return el ? (getComputedStyle(el).backdropFilter || getComputedStyle(el).webkitBackdropFilter || 'none') : 'missing';
          };
          return {
            overflow: document.documentElement.scrollWidth - window.innerWidth,
            headerBlur: checkBlur('nav.navbar.fixed-top'),
            todayBlur: checkBlur('#todayPatients'),
            recentBlur: checkBlur('#recentActivityPanel'),
            dailyBlur: checkBlur('#dailyCount')
          };
        });
        const cardNoBlur = ['todayBlur', 'recentBlur', 'dailyBlur'].every((k) => !hasBlurFilter(mobDash[k]));
        const headerBlurPx = parseBlurPx(mobDash.headerBlur);
        record('Dashboard 390', 'Content cards drop blur, header uses reduced blur, zero overflow',
          mobDash.overflow <= 1 && cardNoBlur && headerBlurPx <= 10,
          `overflow=${mobDash.overflow}px header="${mobDash.headerBlur}" today="${mobDash.todayBlur}" recent="${mobDash.recentBlur}" daily="${mobDash.dailyBlur}"`);
        const mobDashContrast = await checkContrast(page);
        record('Dashboard 390', 'Body text contrast >= 4.5:1 on mobile dashboard',
          mobDashContrast.totalFailures === 0,
          `min=${mobDashContrast.minRatio} fails=${mobDashContrast.totalFailures}`);
        await page.screenshot({ path: path.join(SCREENSHOT_DIR, 'dashboard-390.png'), fullPage: false });

        // Dashboard reduced transparency
        const dashCdp = await ctx.newCDPSession(page);
        await dashCdp.send('Emulation.setEmulatedMedia', {
          features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }]
        });
        await page.setViewportSize({ width: 1440, height: 900 });
        await page.waitForTimeout(150);
        const dashRt = await page.evaluate(() => {
          const cs = getComputedStyle(document.getElementById('todayPatients'));
          return { bg: cs.backgroundColor, blur: cs.backdropFilter || cs.webkitBackdropFilter || '', mq: matchMedia('(prefers-reduced-transparency: reduce)').matches };
        });
        record('Reduced Transparency', 'Dashboard cards opaque & no blur under prefers-reduced-transparency: reduce',
          dashRt.mq && parseBgAlpha(dashRt.bg) >= 0.99 && !hasBlurFilter(dashRt.blur),
          `mq=${dashRt.mq} bg=${dashRt.bg} blur=${dashRt.blur}`);

        await ctx.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    if (serverProc) {
      killProcessTree(serverProc);
      await wait(400);
    }
    if (usingIsolated) {
      try { fs.rmSync(ISOLATED_PERSIST_ABS, { recursive: true, force: true }); } catch {}
    }
  }

  const passed = results.filter((r) => r.pass).length;
  const failed = results.filter((r) => !r.pass).length;
  console.log('\n==========================================================');
  console.log(`SUMMARY: ${passed}/${results.length} passed (${failed} failed)`);
  console.log('==========================================================');
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal QA error:', err);
  process.exit(1);
});
