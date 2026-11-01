// ui-loop/snap.js - screenshots + objective checks (the agent's eyes).
// node ui-loop/snap.js --tag NAME [--pages Dashboard,Calendar] [--viewports desktop,tablet,phone] [--no-axe] [--no-blocks]
const fs = require('fs');
const path = require('path');
const { BASE, PAGES, VPS, startServer, launchBrowser } = require('./lib');
let AxeBuilder = null;
try { const m = require('@axe-core/playwright'); AxeBuilder = m.AxeBuilder || m.default || m; } catch (e) { /* axe optional */ }

const argv = process.argv.slice(2);
const opt = (n, d) => { const i = argv.indexOf('--' + n); return i >= 0 && argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : d; };
const has = n => argv.includes('--' + n);
const TAG = opt('tag', 'run');
const wantPages = opt('pages', 'all').split(',');
const wantVps = opt('viewports', 'desktop').split(',');

// ---- runs inside the browser ----
function measure() {
  const de = document.documentElement;
  const visible = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const clickable = Array.from(document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, [role=button]')).filter(visible);
  const smallTargets = clickable.filter(el => { const r = el.getBoundingClientRect(); return Math.min(r.width, r.height) < 32; }).length;
  let tinyText = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  while (walker.nextNode()) {
    const n = walker.currentNode; const el = n.parentElement;
    if (!el || !n.nodeValue.trim() || ['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName)) continue;
    if (parseFloat(getComputedStyle(el).fontSize) < 12 && visible(el)) tinyText++;
  }
  return {
    docHeight: de.scrollHeight, docWidth: de.scrollWidth,
    overflowX: de.scrollWidth > window.innerWidth + 1,
    smallTargets, tinyText,
    inlineStyles: document.querySelectorAll('[style]').length,
    stylesheets: document.querySelectorAll('link[rel=stylesheet]').length,
    uiCss: !!document.querySelector('link[href*="/ui/ui.css"]')
  };
}

// Finds the page's visual "sections": outermost boxed elements (card, panel, form, table, header, sidebar...).
function findBlocks() {
  const de = document.documentElement;
  const pageArea = de.scrollWidth * de.scrollHeight;
  const bodyBg = getComputedStyle(document.body).backgroundColor;
  const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + ((el.getAttribute('class') || '').trim() ? '.' + el.getAttribute('class').trim().split(/\s+/).slice(0, 3).join('.') : '');
  const cand = [];
  for (const el of document.body.querySelectorAll('*')) {
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'SVG', 'PATH', 'OPTION'].includes(el.tagName.toUpperCase())) continue;
    const r = el.getBoundingClientRect();
    const area = r.width * r.height;
    const tallRail = r.width >= 50 && r.height >= 300; // sidebars are narrow but tall
    if ((r.width < 140 && !tallRail) || r.height < 60 || area < 9000 || area > pageArea * 0.45) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || +cs.opacity === 0) continue;
    const border = parseFloat(cs.borderTopWidth) > 0 && cs.borderTopStyle !== 'none';
    const shadow = cs.boxShadow !== 'none';
    const bg = cs.backgroundColor !== 'rgba(0, 0, 0, 0)' && cs.backgroundColor !== bodyBg;
    const semantic = ['HEADER', 'NAV', 'ASIDE', 'FORM', 'TABLE', 'SECTION'].includes(el.tagName);
    if (!(border || shadow || bg || semantic)) continue;
    cand.push({ el, x: r.left + window.scrollX, y: r.top + window.scrollY, w: r.width, h: r.height, area });
  }
  cand.sort((a, b) => b.area - a.area);
  const chosen = [];
  for (const c of cand) { if (!chosen.some(p => p.el.contains(c.el))) chosen.push(c); }
  chosen.sort((a, b) => a.y - b.y || a.x - b.x);
  return chosen.slice(0, 12).map((c, i) => {
    // label = a heading-like word only (never cell text), so reports never contain patient data
    const head = c.el.querySelector('h1,h2,h3,h4,h5,h6,legend,caption,.cardHeadingText,.panel-title,.box-title,th,label,button');
    return { n: i + 1, selector: name(c.el), label: head ? head.innerText.trim().replace(/\s+/g, ' ').slice(0, 40) : '', x: Math.round(c.x), y: Math.round(c.y), w: Math.round(c.w), h: Math.round(c.h) };
  });
}

(async () => {
  const outRoot = path.join('ui-loop', 'out', TAG);
  fs.mkdirSync(outRoot, { recursive: true });
  const server = await startServer();
  const browser = await launchBrowser();
  const report = [];

  for (const vpName of wantVps) {
    const vp = VPS[vpName];
    if (!vp) { console.error('unknown viewport: ' + vpName + ' (use desktop, tablet, phone)'); continue; }
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: 1, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
    const external = [];
    // block anything that is not localhost, and record it (rule: no external resources)
    await ctx.route('**/*', route => {
      const u = route.request().url();
      if (/^https?:/i.test(u) && !/^(localhost|127\.0\.0\.1)$/.test(new URL(u).hostname)) { external.push(u.slice(0, 120)); return route.abort(); }
      return route.continue();
    });
    const dir = path.join(outRoot, vpName);
    fs.mkdirSync(dir, { recursive: true });

    for (const p of PAGES.filter(p => wantPages.includes('all') || wantPages.includes(p.name))) {
      const t0 = Date.now();
      const page = await ctx.newPage();
      const rec = { page: p.name, viewport: vpName, errors: [], failed: [], external: [], tiles: [], blocks: [] };
      page.on('console', m => { if (m.type() === 'error') rec.errors.push(m.text().slice(0, 160)); });
      page.on('pageerror', e => rec.errors.push(('PAGEERROR ' + e.message).slice(0, 160)));
      page.on('response', r => { if (r.status() >= 400) rec.failed.push(r.status() + ' ' + new URL(r.url()).pathname); });
      try {
        external.length = 0;
        await page.goto(BASE + p.url, { waitUntil: 'domcontentloaded', timeout: 20000 });
        await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
        await page.waitForTimeout(600);
        Object.assign(rec, await page.evaluate(measure));
        rec.external = [...external];

        rec.full = path.join(dir, p.name + '.png');
        await page.screenshot({ path: rec.full, fullPage: true, animations: 'disabled' });

        // tiles: screen-height slices of the full page (max 6) - good for looking at one area at a time
        if (rec.docHeight > vp.h * 1.15) {
          const n = Math.min(6, Math.ceil(rec.docHeight / vp.h));
          for (let i = 0; i < n; i++) {
            const y = i * vp.h;
            const file = path.join(dir, p.name + '__tile-' + (i + 1) + '.png');
            await page.screenshot({ path: file, fullPage: true, animations: 'disabled', clip: { x: 0, y, width: Math.min(vp.w, rec.docWidth), height: Math.min(vp.h, rec.docHeight - y) } });
            rec.tiles.push(file);
          }
        }

        // blocks: one cropped image per detected section
        if (!has('no-blocks')) {
          const blocks = await page.evaluate(findBlocks);
          for (const b of blocks) {
            const w = Math.min(b.w, rec.docWidth - Math.max(0, b.x));
            const h = Math.min(b.h, rec.docHeight - Math.max(0, b.y), 1400);
            if (w < 10 || h < 10) continue;
            b.file = path.join(dir, p.name + '__block-' + b.n + '.png');
            await page.screenshot({ path: b.file, fullPage: true, animations: 'disabled', clip: { x: Math.max(0, b.x), y: Math.max(0, b.y), width: w, height: h } });
            rec.blocks.push(b);
          }
        }

        // accessibility (first viewport only, to keep runs fast)
        if (AxeBuilder && !has('no-axe') && vpName === wantVps[0]) {
          const res = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
          const byImpact = {};
          for (const v of res.violations) byImpact[v.impact] = (byImpact[v.impact] || 0) + v.nodes.length;
          rec.axe = {
            serious_critical: (byImpact.serious || 0) + (byImpact.critical || 0), byImpact,
            top: res.violations.sort((a, b) => b.nodes.length - a.nodes.length).slice(0, 5).map(v => v.id + ' x' + v.nodes.length + ' (' + v.impact + ')')
          };
        }
      } catch (e) { rec.fatal = String(e.message).split('\n')[0].slice(0, 200); }
      await page.close();
      report.push(rec);
      console.log('  ' + vpName + ' ' + p.name + (rec.fatal ? ' FAILED' : ' ok') + ' (' + Math.round((Date.now() - t0) / 100) / 10 + 's)');
    }
    await ctx.close();
  }
  await browser.close();
  if (server) server.kill();

  fs.writeFileSync(path.join(outRoot, 'report.json'), JSON.stringify(report, null, 2));
  const pad = (s, n) => String(s).padEnd(n);
  console.log('\n' + [pad('page', 20), pad('vp', 8), pad('height', 7), pad('errs', 5), pad('4xx', 4), pad('ext', 4), pad('axe(s+c)', 9), pad('overflowX', 10), pad('smallTgt', 9), pad('tinyTxt', 8), pad('inlineSt', 9), 'ui.css'].join(' '));
  for (const r of report) {
    console.log([pad(r.page, 20), pad(r.viewport, 8), pad(r.docHeight ?? '-', 7), pad(r.errors.length, 5), pad(r.failed.length, 4), pad(r.external.length, 4), pad(r.axe ? r.axe.serious_critical : '-', 9), pad(r.overflowX ?? '-', 10), pad(r.smallTargets ?? '-', 9), pad(r.tinyText ?? '-', 8), pad(r.inlineStyles ?? '-', 9), r.uiCss ?? '-'].join(' ') + (r.fatal ? '  FATAL: ' + r.fatal : ''));
  }
  console.log('\nImages and report.json are in ' + outRoot);
  console.log('Open the PNGs with your file reader. Full page: <vp>/<Page>.png  Sections: <vp>/<Page>__block-N.png  Screen slices: <vp>/<Page>__tile-N.png');
})().catch(e => { console.error('snap.js failed: ' + e.message); process.exit(1); });
