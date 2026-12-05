// audit/tools/capture.js — local-only screenshot + metrics harness.
// Usage: node audit/tools/capture.js <base-url> <out-dir>   (e.g. http://localhost:3123 audit/screens/before)
// Blocks every non-localhost request and records it. Writes <out-dir>/metrics.json.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = path.resolve(process.argv[3] || 'audit/screens/before');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const ROUTES = [
  ['login', '/account/login'],
  ['dashboard', '/home/index'],
  ['calendar', '/calendar/index'],
  ['appointment-list', '/home/appointmentlist'],
  ['search', '/home/search'],
  ['patient-detail', '/patient/detail?patientid=2223997'],
  ['patient-detail-other', '/patient/detail?patientid=2223851'],
  ['consultation', '/dental/consultation?patientid=2223997'],
  ['consultation-other', '/dental/consultation?patientid=2223851'],
  ['patient-communication', '/patient/patientcommunication?patientid=2223997'],
  ['lab', '/lab/laboratory'],
  ['patientconnect', '/patientconnect/index'],
  ['reports', '/report/reports'],
  ['social', '/social/index'],
  ['videos', '/home/videos'],
  ['settings', '/home/settings'],
  ['settings-users', '/home/users'],
  ['settings-procedures', '/home/procedure'],
  ['settings-medical', '/home/medicalconditions'],
  ['profile', '/home/profileview'],
  ['support', '/home/support'],
  ['faq', '/home/faq'],
  ['unknown-route', '/home/thisdoesnotexist'],
  ['unknown-top', '/nope']
];
const WIDTHS = [[360, 780], [768, 1024], [1440, 900]];

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  let browser = null;
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try { browser = await chromium.launch(opts); break; } catch {}
  }
  if (!browser) throw new Error('No local Chromium/Chrome/Edge available');
  const metrics = {};
  for (const [w, h] of WIDTHS) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'light' });
    for (const [name, route] of ROUTES) {
      const page = await ctx.newPage();
      const m = { route, width: w, external: [], consoleErrors: [], pageErrors: [], emptyAssets: [], requests: 0, bytes: 0 };
      await page.route('**/*', (r) => {
        const u = new URL(r.request().url());
        if (!['localhost', '127.0.0.1'].includes(u.hostname)) { m.external.push(u.href.slice(0, 160)); return r.abort(); }
        return r.continue();
      });
      page.on('console', (msg) => {
        if (msg.type() === 'error') {
          const text = msg.text().slice(0, 200);
          if (/^\/(nope|home\/thisdoesnotexist)$/.test(route) && /status of 404/i.test(text)) return;
          m.consoleErrors.push(text);
        }
      });
      page.on('pageerror', (e) => m.pageErrors.push(String(e.message).slice(0, 200)));
      page.on('response', async (res) => {
        m.requests++;
        try {
          const b = await res.body();
          m.bytes += b.length;
          const u = res.url();
          if (/\.(js|css)(\?|$)/i.test(u) && b.length === 0) m.emptyAssets.push(u.replace(BASE, ''));
          if (/\.png(\?|$)/i.test(u) && b.length === 68) m.emptyAssets.push(u.replace(BASE, '') + ' (1x1 placeholder)');
        } catch {}
      });
      const t0 = Date.now();
      try {
        const resp = await page.goto(BASE + route, { waitUntil: 'networkidle', timeout: 45000 });
        m.status = resp && resp.status();
        m.contentType = resp && resp.headers()['content-type'];
      } catch (e) { m.navError = e.message.slice(0, 160); }
      m.loadMs = Date.now() - t0;
      await page.waitForTimeout(600);
      try {
        Object.assign(m, await page.evaluate((vw) => {
          const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none'; };
          const all = [...document.querySelectorAll('body *')].filter(vis);
          const colors = new Set(), bgs = new Set(), sizes = new Set(), fams = new Set();
          let tinyText = 0;
          for (const el of all) {
            const s = getComputedStyle(el);
            const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
            if (hasText) { colors.add(s.color); sizes.add(s.fontSize); fams.add(s.fontFamily.split(',')[0]); if (parseFloat(s.fontSize) < 12) tinyText++; }
            if (s.backgroundColor !== 'rgba(0, 0, 0, 0)') bgs.add(s.backgroundColor);
          }
          const interactive = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button], [tabindex="0"]')].filter(vis);
          const small = interactive.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 24 || r.height < 24; }).length;
          const under44 = interactive.filter((el) => { const r = el.getBoundingClientRect(); return r.width < 44 || r.height < 44; }).length;
          const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
          const dupIds = [...new Set(ids.filter((x, i) => ids.indexOf(x) !== i))];
          const logoSels = ['#PulseNavLogo', '#desktopLogo', '#mobileLogo', 'img[src*="clinic-logo.svg"]', '.login-logo', '.ui-header-brand'];
          const visibleBrandLogos = logoSels.filter((sel) => [...document.querySelectorAll(sel)].some(vis));
          return {
            title: document.title,
            h1: [...document.querySelectorAll('h1')].map((h) => h.textContent.trim().slice(0, 60)),
            overflowX: document.documentElement.scrollWidth - vw,
            docHeight: document.documentElement.scrollHeight,
            stylesheets: document.styleSheets.length,
            scripts: document.scripts.length,
            domNodes: document.getElementsByTagName('*').length,
            distinctTextColors: colors.size, distinctBg: bgs.size, distinctFontSizes: [...sizes].sort((a, b) => parseFloat(a) - parseFloat(b)), fontFamilies: [...fams],
            tinyTextNodes: tinyText,
            interactive: interactive.length, targetsUnder24: small, targetsUnder44: under44,
            dupIds: dupIds.slice(0, 30), dupIdCount: dupIds.length,
            visibleBrandLogos,
            visibleText: document.body ? document.body.innerText.slice(0, 400).replace(/\s+/g, ' ') : ''
          };
        }, w));
      } catch (e) { m.evalError = e.message.slice(0, 160); }
      // Run Axe accessibility & contrast checks across all 3 widths (360, 768, 1440)
      try {
        await page.addScriptTag({ content: AXE });
        const ax = await page.evaluate(async () => {
          const r = await window.axe.run(document, { resultTypes: ['violations'] });
          return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 2).map((n) => n.target.join(' ')) }));
        });
        m.axe = ax;
        m.axeTotalNodes = ax.reduce((s, v) => s + v.nodes, 0);
      } catch (e) { m.axeError = e.message.slice(0, 160); }
      const file = path.join(OUT, `${name}-${w}.png`);
      try { await page.screenshot({ path: file, fullPage: true, timeout: 60000 }); m.screenshot = path.relative(process.cwd(), file).replace(/\\/g, '/'); }
      catch (e) { try { await page.screenshot({ path: file }); m.screenshot = path.relative(process.cwd(), file).replace(/\\/g, '/') + ' (viewport only)'; } catch {} }
      m.external = [...new Set(m.external)];
      m.emptyAssets = [...new Set(m.emptyAssets)];
      metrics[`${name}@${w}`] = m;
      console.log(`${name}@${w} status=${m.status} ext=${m.external.length} errs=${m.pageErrors.length + m.consoleErrors.length} ovx=${m.overflowX} axe=${m.axeTotalNodes ?? '-'} logos=${(m.visibleBrandLogos || []).length} ${m.loadMs}ms`);
      await page.close();
    }
    await ctx.close();
  }
  await browser.close();
  fs.writeFileSync(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));

  function summarize(map) {
    const entries = Object.values(map || {});
    return {
      captures: entries.length,
      axeViolations: entries.reduce((s, x) => s + (x.axeTotalNodes || 0), 0),
      axePages: entries.filter((x) => (x.axeTotalNodes || 0) > 0).length,
      overflowPages: entries.filter((x) => (x.overflowX || 0) > 0).length,
      externalRequests: entries.reduce((s, x) => s + (x.external ? x.external.length : 0), 0),
      consoleOrPageErrors: entries.reduce((s, x) => s + (x.consoleErrors ? x.consoleErrors.length : 0) + (x.pageErrors ? x.pageErrors.length : 0), 0),
      tinyTextNodes: entries.reduce((s, x) => s + (x.tinyTextNodes || 0), 0),
      visibleBrandLogos: entries.reduce((s, x) => s + (x.visibleBrandLogos ? x.visibleBrandLogos.length : 0), 0),
      placeholder1x1: entries.reduce((s, x) => s + (x.emptyAssets ? x.emptyAssets.filter((a) => a.includes('1x1 placeholder')).length : 0), 0)
    };
  }

  const afterSummary = summarize(metrics);
  const beforePath = path.resolve('audit/screens/before/metrics.json');
  if (fs.existsSync(beforePath) && path.resolve(OUT) !== path.dirname(beforePath)) {
    try {
      const beforeSummary = summarize(JSON.parse(fs.readFileSync(beforePath, 'utf8')));
      const diff = { before: beforeSummary, after: afterSummary };
      fs.writeFileSync(path.join(OUT, 'diff-summary.json'), JSON.stringify(diff, null, 2));
      console.log('\n=== BEFORE vs AFTER METRICS SUMMARY ===');
      console.log('| Metric | Before | After |');
      console.log('| :--- | ---: | ---: |');
      for (const k of Object.keys(afterSummary)) {
        console.log(`| ${k} | ${beforeSummary[k] ?? '-'} | ${afterSummary[k]} |`);
      }
    } catch {}
  } else {
    console.log('\n=== CAPTURE SUMMARY ===', afterSummary);
  }

  if (afterSummary.externalRequests > 0) {
    console.error(`\n[LOCAL-FIRST FAIL] ${afterSummary.externalRequests} external request(s) attempted!`);
    process.exit(1);
  }
})();
