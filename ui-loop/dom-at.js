// ui-loop/dom-at.js - "what is at this spot, and which CSS rules are fighting me?"
// node ui-loop/dom-at.js <Page> <x> <y> [desktop|tablet|phone] [css-property]
// x,y are page coordinates in the full-page PNG (the same pixels you see in the image).
const { BASE, PAGES, VPS, startServer, launchBrowser } = require('./lib');

(async () => {
  const [name, x, y, vpName = 'desktop', prop = 'background-color'] = process.argv.slice(2);
  const pg = PAGES.find(p => p.name.toLowerCase() === String(name).toLowerCase());
  if (!pg || x === undefined || y === undefined || !VPS[vpName]) {
    console.log('usage: node ui-loop/dom-at.js <Page> <x> <y> [desktop|tablet|phone] [css-property]\nPages: ' + PAGES.map(p => p.name).join(', '));
    process.exit(1);
  }
  const server = await startServer();
  const browser = await launchBrowser();
  const vp = VPS[vpName];
  const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, isMobile: !!vp.mobile, hasTouch: !!vp.mobile });
  const page = await ctx.newPage();
  await page.goto(BASE + pg.url, { waitUntil: 'domcontentloaded' });
  await page.waitForLoadState('networkidle', { timeout: 6000 }).catch(() => {});
  await page.waitForTimeout(500);

  const out = await page.evaluate(({ x, y, prop }) => {
    window.scrollTo(0, Math.max(0, y - 200));
    const vy = y - window.scrollY;
    const label = e => e.tagName.toLowerCase() + (e.id ? '#' + e.id : '') + ((e.getAttribute('class') || '').trim() ? '.' + e.getAttribute('class').trim().split(/\s+/).slice(0, 4).join('.') : '');
    const stack = document.elementsFromPoint(x, vy).filter(e => !['HTML', 'BODY'].includes(e.tagName)).slice(0, 6);
    if (!stack.length) return { empty: true };
    const el = stack[0];
    const cs = getComputedStyle(el);
    const rules = [];
    const walk = (list, sheet) => {
      for (const r of list) {
        try {
          if (r.type === 1) {
            if (el.matches(r.selectorText) && r.style.getPropertyValue(prop)) {
              rules.push({ sheet, sel: r.selectorText.slice(0, 100), val: r.style.getPropertyValue(prop), important: r.style.getPropertyPriority(prop) === 'important' });
            }
          } else if (r.cssRules && (!r.media || matchMedia(r.media.mediaText).matches)) {
            walk(r.cssRules, sheet);
          }
        } catch (e) { /* skip rules the browser cannot match */ }
      }
    };
    for (const s of document.styleSheets) {
      try { walk(s.cssRules, (s.href || 'inline <style>').split('/').pop().split('?')[0]); } catch (e) { /* cross-origin sheet */ }
    }
    return {
      stack: stack.map(label),
      computed: { color: cs.color, background: cs.backgroundColor, fontSize: cs.fontSize, fontFamily: cs.fontFamily.split(',')[0], padding: cs.padding, margin: cs.margin, radius: cs.borderRadius, display: cs.display },
      inlineStyle: el.getAttribute('style') || '(none)',
      prop, rules
    };
  }, { x: +x, y: +y, prop });

  if (out.empty) { console.log('Nothing at that point. Check x,y against the full-page PNG.'); }
  else {
    console.log('Elements at the point (top first):\n  ' + out.stack.join('\n  '));
    console.log('\nTop element computed: ' + JSON.stringify(out.computed));
    console.log('Inline style on it: ' + out.inlineStyle);
    console.log('\nRules that set "' + out.prop + '" on the top element, in stylesheet order (later wins unless more specific or !important):');
    if (!out.rules.length) console.log('  (none - it is inherited or set inline)');
    out.rules.forEach((r, i) => console.log('  ' + (i + 1) + '. [' + r.sheet + '] ' + r.sel + '  ->  ' + r.val + (r.important ? '  !important' : '')));
  }
  await browser.close();
  if (server) server.kill();
})().catch(e => { console.error('dom-at.js failed: ' + e.message); process.exit(1); });
