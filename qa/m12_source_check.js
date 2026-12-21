/**
 * M12 — Source, Served HTML/CSS/JS & Link Integrity Audit
 * Runs against an isolated local Wrangler dev server on port 8796
 * with --persist-to .wrangler/state-qam12 (migrations 0001-0007).
 * Writes C:\Users\Abish\Desktop\Dentagram-QA-Full\results\m12_source.json.
 */
const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');
const {
  istNow,
  launchBrowser,
  loginDoctor,
  ensureDir,
  writeJson
} = require('./lib');

const PORT = 8796;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const PERSIST_REL = '.wrangler/state-qam12';
const PERSIST_ABS = path.join(__dirname, '..', PERSIST_REL);
const REPORT_DIR = process.env.REPORT_FOLDER || 'C:\\Users\\Abish\\Desktop\\Dentagram-QA-Full';

const LOCAL_ADMIN_PW = 'LocAdminM12#2026!';
const LOCAL_AUTH_SECRET = 'dentagram-m12-local-secret-key-min-32-chars-long';
const DOC_A_ID = 'DG-M12A';
const DOC_A_PW = 'LocDocAM12#2026!';
const DOC_B_ID = 'DG-M12B';
const DOC_B_PW = 'LocDocBM12#2026!';
const OTHER_DOC_MARKER = 'SecretOtherClinicM12';
const OTHER_DOC_NAME = 'Dr. SecretOtherNameM12';

function wait(ms) { return new Promise((r) => setTimeout(r, ms)); }

async function waitForServer(url, timeoutMs = 45000) {
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    try {
      const r = await fetch(`${url}/account/login`, { redirect: 'manual' });
      if (r.status === 200) return;
    } catch {}
    await wait(400);
  }
  throw new Error(`Local wrangler dev on ${PORT} did not start in time`);
}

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
  return new Promise((resolve) => {
    const p = spawn(cmd, args, { cwd, shell: process.platform === 'win32', stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    let err = '';
    p.stdout.on('data', (d) => { out += d.toString(); });
    p.stderr.on('data', (d) => { err += d.toString(); });
    p.on('close', (code) => resolve({ code, out: out.slice(-2000), err: err.slice(-2000) }));
  });
}

class LocalClient {
  constructor(baseUrl) {
    this.baseUrl = baseUrl;
    this.cookies = new Map();
  }
  cookieHeader() {
    return Array.from(this.cookies.entries()).map(([k, v]) => `${k}=${v}`).join('; ');
  }
  captureCookies(res) {
    const scList = typeof res.headers.getSetCookie === 'function'
      ? res.headers.getSetCookie()
      : (res.headers.get('set-cookie') ? [res.headers.get('set-cookie')] : []);
    for (const sc of scList) {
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
    this.captureCookies(res);
    return res;
  }
  async postJson(p, body, extra = {}) {
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json', ...extra },
      body: typeof body === 'string' ? body : JSON.stringify(body)
    });
  }
  async postForm(p, fields, extra = {}) {
    const sp = new URLSearchParams();
    for (const [k, v] of Object.entries(fields)) sp.set(k, String(v));
    return this.req(p, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded', ...extra },
      body: sp.toString()
    });
  }
}

function scanTextFindings(text, label, isAppBundle = true) {
  const findings = {
    htmlComments: [],
    debugFlags: [],
    todos: [],
    sampleOrLegacyData: [],
    otherDoctorLeaks: [],
    secretsOrKeys: [],
    sourceMaps: [],
    mixedContentHttp: []
  };

  if (label.startsWith('html:')) {
    const commentRe = /<!--([\s\S]*?)-->/g;
    let m;
    while ((m = commentRe.exec(text)) !== null) {
      const body = m[1].trim();
      if (body && !body.startsWith('[if ')) {
        findings.htmlComments.push(body.slice(0, 140));
      }
    }
  }

  const debugPatterns = [
    /\bDEBUG\s*[:=]\s*true\b/gi,
    /\b__DEV__\b/g,
    /\bdebugMode\s*[:=]\s*true\b/gi,
    /\bdebugger\s*;/g,
    /\bconsole\.debug\s*\(/g
  ];
  for (const re of debugPatterns) {
    const matches = text.match(re);
    if (matches) findings.debugFlags.push(...matches.slice(0, 5));
  }

  // Only flag TODO/FIXME in comments or app text (avoid false positive on UI words unless uppercase TODO/FIXME)
  const todoMatches = text.match(/\b(TODO|FIXME|XXX|HACK)\b[:\s-]*[^\n\r<]{0,80}/g);
  if (todoMatches) findings.todos.push(...todoMatches.slice(0, 10));

  const samplePatterns = [
    /@gmail\.com/gi,
    /\bYalini\b/gi,
    /pulse-clinic-in\.workers\.dev/gi,
    /lorem\s+ipsum/gi,
    /localhost:\d{4}/gi,
    /127\.0\.0\.1:\d{4}/gi,
    /\bDG-100[12]\b/g
  ];
  if (process.env.QA_LEGACY_PATTERN) {
    samplePatterns.push(new RegExp(process.env.QA_LEGACY_PATTERN, 'gi'));
  }
  for (const re of samplePatterns) {
    const matches = text.match(re);
    if (matches) findings.sampleOrLegacyData.push(...matches.slice(0, 5));
  }

  if (text.includes(OTHER_DOC_MARKER) || text.includes(OTHER_DOC_NAME) || text.includes(DOC_B_ID)) {
    findings.otherDoctorLeaks.push(`Leaked ${DOC_B_ID}/${OTHER_DOC_MARKER}`);
  }

  const secretPatterns = [
    /AUTH_SECRET/g,
    /ADMIN_PASSWORD/g,
    /LocAdminM12/g,
    /LocDocAM12/g,
    /\bpk_live_[A-Za-z0-9]+/g,
    /\bsk_live_[A-Za-z0-9]+/g,
    /\bAIza[0-9A-Za-z\-_]{20,}/g,
    /\bAKIA[0-9A-Z]{16}\b/g,
    /-----BEGIN [A-Z ]*PRIVATE KEY-----/g,
    /pbkdf2\$\d+\$/g,
    /password_hash|passwordHash/g
  ];
  for (const re of secretPatterns) {
    const matches = text.match(re);
    if (matches) findings.secretsOrKeys.push(...matches.slice(0, 5));
  }

  const smMatches = text.match(/(?:\/\/|\/\*)[@#]\s*sourceMappingURL=[^\s*]+/g);
  if (smMatches) findings.sourceMaps.push(...smMatches.slice(0, 5));

  // Check for non-localhost http:// URLs excluding XML namespaces and vendor license/homepage comments
  const activeHttpRe = /(?:src|href|action)\s*=\s*["'](http:\/\/[^"']+)["']/gi;
  let am;
  while ((am = activeHttpRe.exec(text)) !== null) {
    const u = am[1];
    if (/^http:\/\/(127\.0\.0\.1|localhost)/i.test(u)) continue;
    findings.mixedContentHttp.push(u.slice(0, 120));
  }
  if (isAppBundle && !label.startsWith('html:')) {
    const jsHttpRe = /http:\/\/[^\s"'<>)]+/gi;
    let jm;
    while ((jm = jsHttpRe.exec(text)) !== null) {
      const u = jm[0];
      if (/^http:\/\/(www\.w3\.org|schemas\.|purl\.org|127\.0\.0\.1|localhost)/i.test(u)) continue;
      findings.mixedContentHttp.push(u.slice(0, 120));
    }
  }

  return findings;
}

async function main() {
  const repoRoot = path.join(__dirname, '..');
  ensureDir(path.join(REPORT_DIR, 'results'));
  ensureDir(path.join(REPORT_DIR, 'screenshots'));

  const report = {
    timestamp: istNow(),
    baseUrl: BASE_URL,
    screensChecked: [],
    assetsChecked: [],
    brokenAssets: [],
    browserFailedRequests: [],
    externalLinks: [],
    externalLinksMissingRel: [],
    metaChecks: {
      robotsTxt: null,
      faviconIco: null,
      manifestJson: null,
      siteWebmanifest: null,
      pagesWithFaviconTag: 0,
      pagesWithoutFaviconTag: [],
      pagesWithManifestTag: 0,
      pagesWithNoindexMeta: 0,
      pagesWithXRobotsTag: 0,
      pagesMissingNoindex: []
    },
    findings: {
      htmlComments: [],
      debugFlags: [],
      todos: [],
      sampleOrLegacyData: [],
      otherDoctorLeaks: [],
      secretsOrKeys: [],
      appSourceMaps: [],
      vendorSourceMaps: [],
      mixedContentHttp: []
    },
    summary: {}
  };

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

  const server = spawn(
    wranglerBin,
    [
      'dev', '--port', String(PORT), '--local', '--persist-to', PERSIST_REL,
      '--var', `AUTH_SECRET:${LOCAL_AUTH_SECRET}`,
      '--var', `ADMIN_PASSWORD:${LOCAL_ADMIN_PW}`,
      '--var', 'REQUIRE_AUTH:true'
    ],
    { cwd: repoRoot, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' }
  );

  let browser = null;
  try {
    await waitForServer(BASE_URL, 45000);

    // Provision 2 doctors so we can verify zero cross-doctor name leakage in served assets
    const admin = new LocalClient(BASE_URL);
    await admin.postForm('/admin/login', { Password: LOCAL_ADMIN_PW });
    await admin.postJson('/api/admin/doctors', { loginId: DOC_A_ID, password: DOC_A_PW, email: 'm12a@example.com' });
    await admin.postJson('/api/admin/doctors', { loginId: DOC_B_ID, password: DOC_B_PW, email: 'm12b@example.com' });

    const docB = new LocalClient(BASE_URL);
    await docB.postForm('/account/login', { UserName: DOC_B_ID, Password: DOC_B_PW });
    await docB.postForm('/onboarding/profile', {
      doctorName: OTHER_DOC_NAME, clinicName: OTHER_DOC_MARKER, phone: '9876500099', branch1Name: 'SecretBranch'
    });

    const docA = new LocalClient(BASE_URL);
    await docA.postForm('/account/login', { UserName: DOC_A_ID, Password: DOC_A_PW });
    await docA.postForm('/onboarding/profile', {
      doctorName: 'Dr. M12 Verify', clinicName: 'M12 Verify Dental', phone: '9876500012', branch1Name: 'RS Puram'
    });
    const ptRes = await (await docA.postJson('/home/quickaddpatient', {
      FirstName: 'M12', LastName: 'Patient', CellPhone: '9333333301', Location: 'loc-1', Gender: '1'
    })).json();
    const pid = (typeof ptRes === 'string' || typeof ptRes === 'number') ? String(ptRes) : String(ptRes?.patient?.id || ptRes?.id || '');
    if (!pid) throw new Error('M12 failed to create patient');

    // Static meta endpoints: robots.txt, favicon.ico, manifest.json, site.webmanifest
    const anon = new LocalClient(BASE_URL);
    for (const [key, ep] of [
      ['robotsTxt', '/robots.txt'],
      ['faviconIco', '/favicon.ico'],
      ['manifestJson', '/manifest.json'],
      ['siteWebmanifest', '/site.webmanifest']
    ]) {
      const r = await anon.req(ep);
      const txt = await r.text();
      report.metaChecks[key] = {
        status: r.status,
        contentType: r.headers.get('content-type') || '',
        length: txt.length,
        preview: txt.slice(0, 200)
      };
    }

    const publicScreens = ['/account/login', '/admin/login'];
    const authScreens = [
      '/home/index',
      '/calendar/index',
      '/home/appointmentlist',
      '/home/search',
      `/patient/detail?patientid=${pid}`,
      `/dental/consultation?patientid=${pid}`,
      `/dental/previewandprint?patientId=${pid}`,
      '/lab/laboratory',
      '/patientconnect/index',
      '/report/reports',
      '/social/index',
      '/home/videos',
      '/home/settings',
      '/home/users',
      '/home/locations',
      '/home/fees',
      '/home/appointmenttiming',
      '/home/consents',
      '/home/groups',
      '/home/procedure',
      '/home/medicalconditions',
      '/inventory/supplier',
      '/home/remedies',
      '/home/packageremedies',
      '/home/referral',
      '/home/profile',
      '/home/profileview',
      '/home/support',
      '/home/faq',
      '/home/expenses'
    ];

    const assetUrls = new Set(['/ui/pulse-compute.wasm', '/Content/images/dental/normal/16.svg']);

    async function auditScreen(client, route, isPublic) {
      const r = await client.req(route);
      const html = await r.text();
      const xRobots = r.headers.get('x-robots-tag') || '';
      const hasNoindexMeta = /<meta[^>]+name=["']robots["'][^>]+noindex/i.test(html);
      const hasFaviconTag = /<link[^>]+rel=["'](?:shortcut )?icon["']/i.test(html);
      const hasManifestTag = /<link[^>]+rel=["']manifest["']/i.test(html);

      if (hasFaviconTag) report.metaChecks.pagesWithFaviconTag++;
      else report.metaChecks.pagesWithoutFaviconTag.push(route);
      if (hasManifestTag) report.metaChecks.pagesWithManifestTag++;
      if (hasNoindexMeta) report.metaChecks.pagesWithNoindexMeta++;
      if (/noindex/i.test(xRobots)) report.metaChecks.pagesWithXRobotsTag++;
      if (!hasNoindexMeta && !/noindex/i.test(xRobots)) {
        report.metaChecks.pagesMissingNoindex.push(route);
      }

      // Preserve <script src="..."> attributes while stripping inline script body templates (e.g. '/Content/images/dental/' + folder)
      const htmlWithoutInlineScripts = html.replace(/<script\b([^>]*)>[\s\S]*?<\/script>/gi, '<script$1></script>');
      const attrRe = /\b(?:src|href)=["']([^"'#]+)["']/gi;
      let am;
      while ((am = attrRe.exec(htmlWithoutInlineScripts)) !== null) {
        const raw = am[1].trim();
        if (!raw || raw.startsWith('data:') || raw.startsWith('blob:') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) continue;
        if (/^https?:\/\//i.test(raw)) {
          // External URL
          if (!raw.startsWith(BASE_URL)) {
            const tagSnippet = html.slice(Math.max(0, am.index - 80), Math.min(html.length, am.index + raw.length + 140));
            const isAnchor = /<a\b/i.test(tagSnippet);
            const hasTargetBlank = /target=["']_blank["']/i.test(tagSnippet);
            const relMatch = tagSnippet.match(/rel=["']([^"']+)["']/i);
            const relVal = relMatch ? relMatch[1] : '';
            const entry = { route, url: raw, isAnchor, hasTargetBlank, rel: relVal };
            report.externalLinks.push(entry);
            if (isAnchor && hasTargetBlank && (!/\bnoopener\b/i.test(relVal) || !/\bnoreferrer\b/i.test(relVal))) {
              report.externalLinksMissingRel.push(entry);
            }
          }
          continue;
        }
        // Local asset or route — check static assets (css, js, png, jpg, svg, ico, wasm, woff, woff2, json)
        if (/\.(css|js|png|jpe?g|gif|svg|ico|wasm|woff2?|ttf|eot|json|webmanifest)(\?|$)/i.test(raw) || raw.startsWith('/ui/') || raw.startsWith('/Content/')) {
          assetUrls.add(raw);
        }
      }

      const f = scanTextFindings(html, `html:${route}`, true);
      if (f.htmlComments.length) report.findings.htmlComments.push({ source: route, items: f.htmlComments });
      if (f.debugFlags.length) report.findings.debugFlags.push({ source: route, items: f.debugFlags });
      if (f.todos.length) report.findings.todos.push({ source: route, items: f.todos });
      if (f.sampleOrLegacyData.length) report.findings.sampleOrLegacyData.push({ source: route, items: f.sampleOrLegacyData });
      if (f.otherDoctorLeaks.length) report.findings.otherDoctorLeaks.push({ source: route, items: f.otherDoctorLeaks });
      if (f.secretsOrKeys.length) report.findings.secretsOrKeys.push({ source: route, items: f.secretsOrKeys });
      if (f.sourceMaps.length) report.findings.appSourceMaps.push({ source: route, items: f.sourceMaps });
      if (f.mixedContentHttp.length) report.findings.mixedContentHttp.push({ source: route, items: f.mixedContentHttp });

      report.screensChecked.push({
        route,
        public: isPublic,
        status: r.status,
        xRobots,
        hasNoindexMeta,
        hasFaviconTag,
        hasManifestTag
      });
    }

    for (const r of publicScreens) await auditScreen(anon, r, true);
    await auditScreen(admin, '/admin/doctors', false);
    for (const r of authScreens) await auditScreen(docA, r, false);

    // Also probe vendor source map targets referenced in CSS/JS
    report.metaChecks.vendorSourceMapTargets = [];
    for (const mapPath of ['/Content/bootstrap/css/bootstrap.min.css.map', '/Content/vendors/jquery.min.map']) {
      const mr = await docA.req(mapPath);
      report.metaChecks.vendorSourceMapTargets.push({ url: mapPath, status: mr.status });
    }

    // Fetch & inspect every unique CSS/JS/image/wasm asset
    for (const assetUrl of Array.from(assetUrls).sort()) {
      const r = await docA.req(assetUrl);
      const ct = r.headers.get('content-type') || '';
      const status = r.status;
      report.assetsChecked.push({ url: assetUrl, status, contentType: ct });
      if (status >= 400) {
        report.brokenAssets.push({ url: assetUrl, status, contentType: ct });
        continue;
      }
      if (/javascript|css|text|svg|json/i.test(ct)) {
        const body = await r.text();
        const isAppAsset = assetUrl.startsWith('/ui/');
        const f = scanTextFindings(body, `asset:${assetUrl}`, isAppAsset);
        if (isAppAsset && f.debugFlags.length) report.findings.debugFlags.push({ source: assetUrl, items: f.debugFlags });
        if (isAppAsset && f.todos.length) report.findings.todos.push({ source: assetUrl, items: f.todos });
        if (isAppAsset && f.sampleOrLegacyData.length) report.findings.sampleOrLegacyData.push({ source: assetUrl, items: f.sampleOrLegacyData });
        if (f.otherDoctorLeaks.length) report.findings.otherDoctorLeaks.push({ source: assetUrl, items: f.otherDoctorLeaks });
        if (f.secretsOrKeys.length) report.findings.secretsOrKeys.push({ source: assetUrl, items: f.secretsOrKeys });
        if (f.sourceMaps.length) {
          if (isAppAsset) report.findings.appSourceMaps.push({ source: assetUrl, items: f.sourceMaps });
          else report.findings.vendorSourceMaps.push({ source: assetUrl, items: f.sourceMaps });
        }
        if (f.mixedContentHttp.length) report.findings.mixedContentHttp.push({ source: assetUrl, items: f.mixedContentHttp });
      }
    }

    // Browser runtime asset & image check across main screens
    const launched = await launchBrowser();
    browser = launched.browser;
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    page.on('response', (res) => {
      if (res.status() >= 400) {
        report.browserFailedRequests.push({ pageUrl: page.url(), url: res.url(), status: res.status() });
      }
    });
    page.on('requestfailed', (req) => {
      report.browserFailedRequests.push({ pageUrl: page.url(), url: req.url(), error: req.failure()?.errorText || 'failed' });
    });

    await loginDoctor(page, BASE_URL, DOC_A_ID, DOC_A_PW);
    const keyBrowserScreens = [
      '/home/index',
      '/calendar/index',
      '/home/appointmentlist',
      '/home/search',
      `/patient/detail?patientid=${pid}`,
      `/dental/consultation?patientid=${pid}`,
      '/lab/laboratory',
      '/report/reports',
      '/social/index',
      '/home/videos',
      '/home/settings',
      '/home/profileview'
    ];
    for (const scr of keyBrowserScreens) {
      await page.goto(`${BASE_URL}${scr}`, { waitUntil: 'networkidle' });
      await page.waitForTimeout(200);
      const brokenImgs = await page.evaluate(() => {
        return Array.from(document.querySelectorAll('img')).filter((img) => {
          const s = window.getComputedStyle(img);
          return s.display !== 'none' && (!img.complete || img.naturalWidth === 0);
        }).map((img) => img.getAttribute('src'));
      });
      if (brokenImgs.length > 0) {
        report.brokenAssets.push({ screen: scr, brokenImgs });
      }
    }
    // Double-reproduction & screenshot evidence for M12 findings
    const reproRobots1 = await anon.req('/robots.txt');
    const reproRobots2 = await anon.req('/robots.txt');
    const reproMapCss1 = await docA.req('/Content/bootstrap/css/bootstrap.min.css.map');
    const reproMapCss2 = await docA.req('/Content/bootstrap/css/bootstrap.min.css.map');
    const reproMapJs1 = await docA.req('/Content/vendors/jquery.min.map');
    const reproMapJs2 = await docA.req('/Content/vendors/jquery.min.map');
    report.metaChecks.reproductions = {
      robotsTxt404: { run1: reproRobots1.status, run2: reproRobots2.status, reproducedTwice: reproRobots1.status === 404 && reproRobots2.status === 404 },
      bootstrapMap404: { run1: reproMapCss1.status, run2: reproMapCss2.status, reproducedTwice: reproMapCss1.status === 404 && reproMapCss2.status === 404 },
      jqueryMap404: { run1: reproMapJs1.status, run2: reproMapJs2.status, reproducedTwice: reproMapJs1.status === 404 && reproMapJs2.status === 404 }
    };

    const reproPage = await ctx.newPage();
    await reproPage.goto(`${BASE_URL}/robots.txt`, { waitUntil: 'networkidle' });
    await reproPage.screenshot({ path: path.join(REPORT_DIR, 'screenshots', 'local-m12-robots-404.png'), fullPage: false });
    await reproPage.goto(`${BASE_URL}/Content/bootstrap/css/bootstrap.min.css.map`, { waitUntil: 'networkidle' });
    await reproPage.screenshot({ path: path.join(REPORT_DIR, 'screenshots', 'local-m12-sourcemap-404.png'), fullPage: false });
    await reproPage.close();
    await ctx.close();

    report.summary = {
      screensCheckedCount: report.screensChecked.length,
      non200Screens: report.screensChecked.filter((s) => s.status !== 200).map((s) => ({ route: s.route, status: s.status })),
      assetsCheckedCount: report.assetsChecked.length,
      brokenAssetsCount: report.brokenAssets.length,
      browserFailedRequestsCount: report.browserFailedRequests.length,
      externalLinksCount: report.externalLinks.length,
      externalLinksMissingRelCount: report.externalLinksMissingRel.length,
      htmlCommentsCount: report.findings.htmlComments.length,
      debugFlagsCount: report.findings.debugFlags.length,
      todosCount: report.findings.todos.length,
      sampleOrLegacyDataCount: report.findings.sampleOrLegacyData.length,
      otherDoctorLeaksCount: report.findings.otherDoctorLeaks.length,
      secretsOrKeysCount: report.findings.secretsOrKeys.length,
      appSourceMapsCount: report.findings.appSourceMaps.length,
      vendorSourceMapsCount: report.findings.vendorSourceMaps.length,
      mixedContentHttpCount: report.findings.mixedContentHttp.length,
      robotsStatus: report.metaChecks.robotsTxt?.status,
      faviconStatus: report.metaChecks.faviconIco?.status,
      manifestStatus: report.metaChecks.manifestJson?.status,
      pagesMissingNoindexCount: report.metaChecks.pagesMissingNoindex.length,
      pagesWithoutFaviconTagCount: report.metaChecks.pagesWithoutFaviconTag.length
    };
  } finally {
    if (browser) await browser.close().catch(() => {});
    killProc(server);
    await wait(800);
    fs.rmSync(PERSIST_ABS, { recursive: true, force: true });
  }

  writeJson(path.join(REPORT_DIR, 'results', 'm12_source.json'), report);
  console.log('M12 SOURCE SUMMARY:', JSON.stringify(report.summary, null, 2));
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
