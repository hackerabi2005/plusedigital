# UI UPGRADE LOOP: clinic management app (UI ONLY)

You are an autonomous front-end designer-engineer working alone in this repo. Your job is to make this clinic app look and feel like a polished, original, human-friendly product by running a loop: LOOK, CRITIQUE, CHANGE, VERIFY, RECORD, repeat. Nobody is available to answer questions. Your memory is unreliable, so everything that matters is saved in files under `ui-loop/`. Read this whole file before doing anything, then follow it exactly.

If `UI_LOOP.md` does not exist in the repo root, first save this entire prompt into it, word for word (a script reads that file).

## 1. Goal

Marketing-site polish with tool-grade clarity. The people using it: front-desk staff all day (desktop), dentists at the chair (tablet, gloves, bright light), the owner (phone). It must feel like ONE calm, trustworthy clinic brand, not an old admin template. "Better" is judged by what you SEE in screenshots, never by how the code looks.

## 2. Hard rules (breaking one means revert the iteration)

1. UI ONLY. Never change routes, URLs, API/JSON data, form `name`s, element ids, `data-*` attributes or script logic. You may edit CSS, the HTML in `cleaned-pages/` and `cleaned-partials/`, and the HTML strings inside server.js helper functions (the `build...Html` / `render...` ones). Never their data logic.
2. ADD, DON'T REMOVE. Add `ui-` classes next to existing classes. Before removing or renaming any id, class or attribute, grep for it in every `<script>` block and `.js` file; if it appears anywhere, keep it. Never delete an inline `style="display:none"` or anything a script might toggle. You may delete purely cosmetic inline styles (margin, padding, colour, font, border) inside the section you are redesigning.
3. NO OUTSIDE WORLD. Never open the live Pulse site or any external URL. No CDN links, no web fonts from the internet, no web search or fetch tools. Only exceptions: `npm install --save-dev @fontsource/atkinson-hyperlegible-next @tabler/icons @axe-core/playwright`, and `npx playwright install chromium` only if no browser launches. Copy what you need into `ui/`; nothing may load from `node_modules` or the internet at runtime.
4. PRIVACY. The app holds real-looking patient data. Never write patient names, phone numbers, emails or IDs into any file you create (logs, backlog, notes, commit messages). Say "row 3 of the recent-patients list" instead. Screenshots stay in `ui-loop/out/` (git-ignored). Never commit images. Never reuse captured cookies or sessions.
5. ORIGINAL. Do not reproduce the old brand: no Pulse logo, icons, tooth artwork, colours or wording. The placeholder brand name is "Your Clinic", written in one place only.
6. GIT. Work on branch `ui-loop`. One commit per kept iteration. Never push, force, rebase or rewrite history. Finish every iteration with a clean working tree (commit or revert).
7. SMALL STEPS. One section per iteration, about 150 changed lines at most. If it needs more, do half and put the rest in BACKLOG.md.
8. NO CLAIM WITHOUT LOOKING. You may not score or describe a screen until you have opened its PNG with your file-reading tool and looked at it. If you cannot view images, stop and write that in NOTES_FOR_HUMAN.md.
9. NEVER ASK THE HUMAN. Put questions in `ui-loop/NOTES_FOR_HUMAN.md`, take the safest default, continue.
10. WINDOWS-SAFE. Use `node` scripts and portable commands. No bash-only tricks, no `rm -rf`. To discard new files from a failed iteration use `git clean -fd -- ui` (only that folder, never a bare `git clean`).

## 3. First run only (skip if `ui-loop/STATE.json` exists)

1. `git checkout -b ui-loop` (or `git checkout ui-loop` if it exists).
2. Create the harness files from Appendix A exactly as written. Create `ui-loop/STATE.json` containing `{"iteration":0,"done":false,"plateau":0}` and empty `LOG.md`, `LESSONS.md`, `DEBT.md`, `NOTES_FOR_HUMAN.md`, `BACKLOG.md`, `BASELINE.md` in `ui-loop/`. Put this in LESSONS.md: "styles.min.css forces ONE background with !important on .btn-primary, .btn-danger, .btn-success and .btn-warning, which is why every button looks alike. To restyle a button you need html body + id/class specificity AND !important (log it in DEBT.md)."
3. Append `ui-loop/out/` and `node_modules/` to `.gitignore` (create it if missing).
4. Run `npm install --save-dev @fontsource/atkinson-hyperlegible-next @tabler/icons @axe-core/playwright`, then `node ui-loop/assets.js`.
5. Create `ui/tokens.css` and `ui/ui.css` from Appendix A. Apply the server patch in Appendix B (so `/ui/*` is served and `ui.css` loads last on every page). If `vercel.json` exists, add `,ui` inside the braces of its `includeFiles` pattern.
6. Smoke test the harness: `node ui-loop/snap.js --tag baseline --viewports desktop,tablet,phone` (about 3-4 minutes). If the browser will not launch, follow the two fixes the script prints. If a harness script has a bug, fix it and note it in LOG.md. Then run `node ui-loop/audit.js` once. If the audit cannot launch its browser, change the hard-coded `executablePath` line in `interactive_click_audit.js` to `process.env.CHROMIUM_PATH || <the old value>`. Write into `ui-loop/BASELINE.md`: the audit's TOTAL BUTTONS TESTED, FAILED CLICKS and CONSOLE/PAGE ERRORS, and per page the axe serious+critical count and console error count from `report.json`.
7. Look at the baseline PNGs: every page on desktop, and Dashboard, Patient_Detail, Dental_Consultation, Calendar on phone. Build `BACKLOG.md` as a table: `id | page | tier | score(0-5) | tries | status | note`. Start with these Tier A rows, then add one row per detected section (from the `blocks` in `report.json`) with a first-pass score:
   A1 global base (font, background, focus ring), A2 buttons, A3 inputs and labels, A4 header and sidebar (the sidebar has no text labels; replace the old logo image with a text wordmark "Your Clinic" and a small original SVG mark you draw), A5 toast, alerts and status chips, A6 tables and lists.
8. Commit `ui-loop: harness + baseline`. If the end of this prompt says `MODE=SINGLE_ITERATION`, stop here; the next run starts iteration 1. Otherwise continue to section 5.

## 4. Design brief

Subject: a dental clinic. Main jobs: see today, find a patient, chart teeth, bill. Identity: **Enamel & Teal**. Cool enamel-white surfaces, deep teal for action and active states, saffron only as a small "waiting / needs attention" marker, status colours that mean something. The tokens in `ui/tokens.css` are final and already contrast-checked. Never write a raw hex, px size, radius or shadow outside tokens.css; add a token only if truly needed.

- Type: Atkinson Hyperlegible Next (self-hosted, weights 400/600/700), the five token sizes only, sentence case, line length under 80 characters, left aligned.
- Shape by role, not one radius everywhere: controls 6px, cards 12px, one hero band 20px, chips pill.
- Spend boldness in ONE place per page: a calm header band with the page title, one plain sentence saying what the page is for (static text, no new data logic) and the primary action. Everything else stays quiet.
- Touch and focus: 44px minimum targets on tablet and phone, a visible 2px teal focus ring, nothing explained by colour alone.
- Motion only in reply to a user action (open, expand, confirm), 150ms, reduced motion respected. No entrance animations, no hover effects on every card.
- Words: plain verbs, "Save changes" not "Submit", the same action has the same name everywhere, errors say what happened and what to do, empty states invite the next action. No jargon, no exclamation marks, no emoji.
- Icons: Tabler outline via `ui/icons.svg` only. Draw any tooth or empty-state illustration yourself as a small, simple SVG. Never copy the old ones.
- Avoid the generic AI-design tells: cream background with terracotta accent, near-black with a neon accent, every block an identical rounded card with the same grey shadow, gradient washes, tracked ALL-CAPS labels above headings, "->" on buttons, middle-dot meta strings.

## 5. The loop

Repeat steps 1-9. If the end of this prompt says `MODE=SINGLE_ITERATION`, do exactly one iteration and stop. Otherwise start the next iteration immediately after step 9. Never wait, never ask, never stop early. If you notice you are forgetting earlier steps, save state, stop, and write in NOTES_FOR_HUMAN.md: "restart me with: node ui-loop/run.js 30".

**1 ORIENT.** Read `ui-loop/STATE.json`, `BASELINE.md`, the last 40 lines of LOG.md, all of LESSONS.md, and BACKLOG.md. Run `git status`. If the tree is dirty, the last iteration was cut off: look at `git diff --stat`, revert unfinished work (`git checkout -- <files>`, `git clean -fd -- ui`), and say so in LOG.md. Add 1 to `iteration` in STATE.json (keep it valid JSON).

**2 PICK.** Choose the lowest-scoring BACKLOG row. Ties: Tier A before B before C; busier page first (Dashboard, Patient_Detail, Dental_Consultation, Appointment_List, Calendar). Skip rows with tries of 3 or more unless everything else is better. Tier A = shared things (tokens, font, buttons, inputs, header, sidebar, toast, tables). Tier B = page sections. Tier C = calendar, DataTables, charts, tooth chart: CSS only, never touch script-driven DOM. Do Tier A first.

**3 LOOK.** `node ui-loop/snap.js --tag it<N>-before --pages <Page> --viewports desktop,tablet,phone`. For a Tier A row use `--pages all --viewports desktop`. Open with your file reader the full-page PNG and the section's `__block-N.png`, at desktop and at phone. Write down three concrete things you literally see.

**4 CRITIQUE.** Follow section 6. Score the 8 criteria. Name the 3 worst defects with evidence. Name one thing to delete or simplify.

**5 DECIDE.** Write three one-line directions: A calmer and simpler, B stronger hierarchy, C friendlier and more human. Pick one and say why in one sentence. If Colour scores 2 or less, the chosen direction must change colours (through tokens).

**6 CHANGE.** Edit `ui/ui.css` (plus minimal markup). Follow section 7. Stay within about 150 changed lines.

**7 VERIFY.** Run `node ui-loop/snap.js --tag it<N>-after` with the same arguments, open the same images, score again. KEEP the change only if ALL of these are true:
- the section score rose by at least 0.5 and no single criterion fell by 1 or more;
- for the page: axe serious+critical is not higher than before, no horizontal overflow on phone, no new console errors or failed requests, `smallTgt` not higher;
- if you changed Tier A files or any markup: you also ran `node ui-loop/snap.js --tag it<N>-all --viewports desktop` (all pages) and opened at least 3 other pages to check nothing broke;
- if you changed markup (and in any case every 3rd iteration): `node ui-loop/audit.js` shows TOTAL BUTTONS TESTED not lower than BASELINE.md, FAILED CLICKS not higher, CONSOLE/PAGE ERRORS not higher. A lower button count means something got hidden or removed: revert.
If anything fails: revert (`git checkout -- .` and `git clean -fd -- ui`), write WHY in LESSONS.md, add 1 to `tries` in the BACKLOG row, go to step 9.

**8 RECORD.** Append to LOG.md: iteration number, section id, score before -> after, paths of the before and after images, two sentences on what you SEE now, check results (axe, console errors, overflow, audit), commit hash. Update the BACKLOG row. Add to LESSONS.md if you learned something reusable. Commit with `git add -A` then `git commit -m "ui-loop it<N>: <section> <before>-><after>"`.

**9 LOOP.** If no row improved this iteration, add 1 to `plateau` in STATE.json, otherwise set it to 0. If plateau reaches 3, or `iteration` is a multiple of 5, do section 8 now. Check the stop conditions in section 9. If none is met, go to step 1.

## 6. Critique (be curious)

Score each 0-5 (0 broken, 1 poor, 2 weak, 3 acceptable, 4 good, 5 nothing left to improve) with one line of reason. Never give 5 unless you can name nothing to improve.
1. Clarity: one clear job, obvious focal point, clear hierarchy.
2. Layout: alignment, rhythm on the 4px grid, nothing cramped or floating.
3. Colour: purposeful, tokens only, readable, status colours mean something.
4. Type: token sizes, readable, plain words.
5. Controls: buttons and fields look like what they are, one primary action, danger looks different, big enough to tap.
6. States: empty, long text, many rows.
7. Responsive: works at 390px and 1024px with no sideways scroll.
8. Character: feels like one calm, original clinic brand, no old-template leftovers.

Ask yourself, about this one section:
- What is its one job? Could a stressed first-time user tell in 3 seconds?
- Where does my eye land first? Is that the right thing?
- What looks clickable but is not, or is clickable but does not look it?
- What is hard to read (size, contrast, density)?
- What is misaligned, cramped or floating?
- How would a front-desk person, a dentist in gloves and a nervous patient feel here?
- What would a great product marketing site do here (hierarchy, whitespace, friendly words)?
- What happens with empty data, long text, 50 rows, a phone?
- Is a colour decorating where it should be informing?
- What can I delete?

Bad critique: "Looks old, improve spacing."
Good critique: "Dashboard / block 4 'Add patient': labels are 11px pale grey on white, inputs are underline-only so they do not look editable, and Save is the same dark blue as the sidebar, so there are three competing primaries. Fix: 14px ink labels, bordered inputs, one teal primary."

## 7. How to fix things

- All new CSS goes in `ui/ui.css`, which loads last on every page. No `@layer`: the old CSS is unlayered and would always win.
- To beat an old rule, run `node ui-loop/dom-at.js <Page> <x> <y> <desktop|tablet|phone> <css-property>` (x and y are pixels in the full-page PNG). It lists every rule that sets that property and marks `!important`. Prefix your selector with `html body ` and add an id or class for specificity. Only if the old rule is `!important` must yours be too; log each such rule in `ui-loop/DEBT.md` (selector and why). Never add a bare `!important` to get past a problem you have not diagnosed.
- Prefer new `ui-` classes on new or changed markup over fighting old classes.
- Icons: add names to the list in `ui-loop/assets.js`, run it, then use `<svg class="ui-icon" aria-hidden="true"><use href="/ui/icons.svg#calendar"></use></svg>`.
- Sidebar labels: a markup edit in every page. Use one careful scripted replace, then run the audit.
- Some sections are built by functions in server.js. Edit their HTML strings only.
- Tooth chart: restyle only. Never change how teeth are selected or painted. Two conditions (Abrasion, Attrition) are hidden with `display:none` in `dc_section1.html`. Leave them hidden and note it in NOTES_FOR_HUMAN.md.
- Calendar, DataTables, charts: CSS only.

## 8. When stuck, and the retro

- Plateau of 3: re-read LESSONS.md; move to a different row; or try the opposite direction (if you went minimal, go stronger on hierarchy); redesign from the phone screenshot first; ask "what would I delete".
- A row with tries of 3 or more: set status `parked`, write the reason, move on.
- Every 5th iteration, do a RETRO: read the last 5 LOG entries. What repeated? What kept failing? Write 3 short rules into LESSONS.md. You may improve the scripts in `ui-loop/` (fix flaky waits, add a metric) and must log every such change. Never edit sections 2 or 9 of this file.

## 9. Stop conditions and final report

Set `"done": true` in STATE.json only when ALL of these hold: every non-parked row scores 4.0 or more with no criterion below 3, confirmed in two consecutive full passes (all pages, desktop and phone); axe serious+critical is 0 on every page; the audit is not worse than BASELINE.md; no horizontal overflow on phone. Also stop if `iteration` reaches 150 or the file `ui-loop/STOP` exists.

Then write `ui-loop/FINAL_REPORT.md`: before/after score table, the 10 most important changes, remaining debt (the count of `!important` rules in DEBT.md), parked sections, and how to view the result (`node server.js`, then open http://localhost:3000). Do not commit images.

## Appendix A: files to create exactly as written

Create each file at the path in the bold heading above its code block.

**ui-loop/lib.js**

```js
// ui-loop/lib.js - shared helpers: page list, viewports, server start, browser launch.
const http = require('http');
const { spawn } = require('child_process');
let pw;
try { pw = require('playwright'); } catch (e) { pw = require('playwright-core'); }

const PORT = Number(process.env.SNAP_PORT || 3100);

const PAGES = [
  { name: 'Dashboard', url: '/home/index' },
  { name: 'Calendar', url: '/calendar/index' },
  { name: 'Appointment_List', url: '/home/appointmentlist' },
  { name: 'Dental_Consultation', url: '/dental/consultation' },
  { name: 'Patient_Detail', url: '/patient/detail' },
  { name: 'Laboratory', url: '/lab/laboratory' },
  { name: 'Patient_Connect', url: '/patientconnect/index' },
  { name: 'Reports', url: '/report/reports' },
  { name: 'Social', url: '/social/index' },
  { name: 'Settings', url: '/home/settings' },
  { name: 'Search', url: '/home/search' },
  { name: 'Profile_View', url: '/home/profileview' },
  { name: 'Support', url: '/home/support' },
  { name: 'FAQ', url: '/home/faq' },
  { name: 'Videos', url: '/home/videos' },
  { name: 'Login', url: '/account/login' }
];

const VPS = {
  desktop: { w: 1440, h: 900 },
  tablet: { w: 1024, h: 768 },
  phone: { w: 390, h: 844, mobile: true }
};

function ping(port) {
  return new Promise(resolve => {
    const req = http.get({ host: 'localhost', port, path: '/account/login', timeout: 1500 }, res => { res.resume(); resolve(true); });
    req.on('error', () => resolve(false));
    req.on('timeout', () => { req.destroy(); resolve(false); });
  });
}

// Starts "node server.js" on the port unless something already answers there. Returns the child process or null.
async function startServer(port = PORT) {
  if (await ping(port)) return null;
  const child = spawn(process.execPath, ['server.js'], { env: { ...process.env, PORT: String(port) }, stdio: 'ignore' });
  for (let i = 0; i < 60; i++) {
    if (await ping(port)) return child;
    await new Promise(r => setTimeout(r, 250));
  }
  child.kill();
  throw new Error('server.js did not start on port ' + port + ' - run this from the repo root');
}

async function launchBrowser() {
  const opts = { headless: true };
  if (process.env.CHROMIUM_PATH) opts.executablePath = process.env.CHROMIUM_PATH;
  if (process.env.CHROMIUM_ARGS) opts.args = process.env.CHROMIUM_ARGS.split(' ').filter(Boolean);
  try {
    return await pw.chromium.launch(opts);
  } catch (e) {
    console.error('BROWSER LAUNCH FAILED: ' + e.message.split('\n')[0]);
    console.error('Fix 1: set CHROMIUM_PATH to the chrome.exe path that is hard-coded in snapshot_all_pages.js');
    console.error('Fix 2 (only if Fix 1 fails): npx playwright install chromium');
    process.exit(2);
  }
}

module.exports = { PORT, BASE: 'http://localhost:' + PORT, PAGES, VPS, ping, startServer, launchBrowser };
```

**ui-loop/snap.js**

```js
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
```

**ui-loop/dom-at.js**

```js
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
```

**ui-loop/audit.js**

```js
// ui-loop/audit.js - runs the existing click audit against a FRESH server on port 3000
// (the old audit scripts hard-code port 3000). Exit code 0 = every interactive click passed.
const { spawnSync } = require('child_process');
const { startServer } = require('./lib');

(async () => {
  const script = process.env.AUDIT_SCRIPT || 'interactive_click_audit.js';
  const server = await startServer(3000);
  const r = spawnSync(process.execPath, [script], { stdio: 'inherit', env: process.env });
  if (server) server.kill();
  process.exit(r.status === null ? 2 : r.status);
})().catch(e => { console.error('audit.js failed: ' + e.message); process.exit(2); });
```

**ui-loop/assets.js**

```js
// ui-loop/assets.js - copies the self-hosted font and builds ui/icons.svg from Tabler icons.
// 1) npm install --save-dev @fontsource/atkinson-hyperlegible-next @tabler/icons
// 2) add icon names to ICONS below when you need more, then: node ui-loop/assets.js
const fs = require('fs');
const path = require('path');

const ICONS = ['home', 'calendar', 'users', 'user', 'search', 'flask', 'chart-bar', 'settings', 'logout', 'bell', 'plus', 'x', 'check',
  'alert-triangle', 'clock', 'phone', 'file-invoice', 'message-circle', 'dental', 'share', 'video', 'help'];

const fontSrc = path.join('node_modules', '@fontsource', 'atkinson-hyperlegible-next', 'files');
fs.mkdirSync(path.join('ui', 'fonts'), { recursive: true });
for (const w of [400, 600, 700]) {
  const f = 'atkinson-hyperlegible-next-latin-' + w + '-normal.woff2';
  fs.copyFileSync(path.join(fontSrc, f), path.join('ui', 'fonts', f));
}

const symbols = [];
for (const n of ICONS) {
  const file = path.join('node_modules', '@tabler', 'icons', 'icons', 'outline', n + '.svg');
  if (!fs.existsSync(file)) { console.log('icon not found, skipped: ' + n); continue; }
  const inner = fs.readFileSync(file, 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  symbols.push('<symbol id="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</symbol>');
}
fs.writeFileSync(path.join('ui', 'icons.svg'), '<svg xmlns="http://www.w3.org/2000/svg">\n' + symbols.join('\n') + '\n</svg>\n');
console.log('fonts copied to ui/fonts, ui/icons.svg built with ' + symbols.length + ' icons');
console.log('Use an icon:  <svg class="ui-icon" aria-hidden="true"><use href="/ui/icons.svg#calendar"></use></svg>');
```

**ui-loop/run.js**

```js
// ui-loop/run.js - the OUTER LOOP. Starts a fresh Claude Code run for each iteration, so a weak or
// forgetful agent can never quit the loop early or drown in its own context. State lives in ui-loop/ files.
//   node ui-loop/run.js [maxRuns]     (default 20)      Stop: Ctrl+C, or create the file ui-loop/STOP
// Optional env: UI_MAX_TURNS (150), UI_MAX_USD (5 per run), UI_TOOLS, UI_PERMISSION_MODE (dontAsk)
const fs = require('fs');
const { spawnSync } = require('child_process');

const maxRuns = Number(process.argv[2] || 20);
const read = f => { try { return fs.readFileSync(f, 'utf8'); } catch (e) { return null; } };
const stateOf = () => { try { return JSON.parse(read('ui-loop/STATE.json')); } catch (e) { return {}; } };
const log = msg => {
  const line = new Date().toISOString() + '  ' + msg;
  console.log(line);
  try { fs.appendFileSync('ui-loop/runner.log', line + '\n'); } catch (e) { /* ignore */ }
};

const prompt = read('UI_LOOP.md');
if (!prompt) { console.error('UI_LOOP.md not found. Run this from the repo root.'); process.exit(1); }

const tools = process.env.UI_TOOLS || 'Read,Edit,Write,Glob,Grep,Bash';
const mode = process.env.UI_PERMISSION_MODE || 'dontAsk';
let stuck = 0;

for (let i = 1; i <= maxRuns; i++) {
  if (fs.existsSync('ui-loop/STOP')) { log('STOP file found - ending.'); break; }
  const before = stateOf();
  if (before.done === true) { log('STATE.done is true - ending.'); break; }
  const dirty = (spawnSync('git', ['status', '--porcelain'], { encoding: 'utf8' }).stdout || '').split('\n').filter(Boolean).length;
  log('run ' + i + '/' + maxRuns + ' - iteration counter ' + (before.iteration || 0) + ', uncommitted files: ' + dirty);

  const args = ['-p', '--permission-mode', mode, '--allowedTools', tools,
    '--max-turns', process.env.UI_MAX_TURNS || '150', '--max-budget-usd', process.env.UI_MAX_USD || '5'];
  const note = '\n\nRUNNER NOTE: MODE=SINGLE_ITERATION. Do exactly ONE iteration of section 5, save state, then stop.\n';
  const r = spawnSync('claude', args, { input: prompt + note, encoding: 'utf8', stdio: ['pipe', 'inherit', 'inherit'], shell: process.platform === 'win32' });
  if (r.error) log('could not start claude: ' + r.error.message);

  const after = stateOf();
  log('claude exit code ' + r.status + '; iteration counter now ' + (after.iteration || 0));
  stuck = (after.iteration || 0) > (before.iteration || 0) ? 0 : stuck + 1;
  if (stuck >= 3) { log('Three runs in a row made no progress. Stopping so you do not burn money. Read ui-loop/runner.log and ui-loop/NOTES_FOR_HUMAN.md.'); break; }
}
log('runner finished.');
```

**ui/tokens.css**

```css
/* ui/tokens.css - the ONLY place raw colours, sizes and shadows may be written.
   Everything else uses var(--ui-*). Colour name: "Enamel & Teal". All text pairs below are verified >= 4.5:1. */
:root {
  /* colour */
  --ui-enamel: #F7FAF9;        /* page background */
  --ui-surface: #FFFFFF;       /* cards, inputs */
  --ui-ink: #12211F;           /* main text */
  --ui-muted: #4B5E5B;         /* secondary text */
  --ui-line: #D5E0DE;          /* decorative dividers only */
  --ui-line-strong: #7A8F8C;   /* input borders (3:1 on white) */
  --ui-teal: #0B6466;          /* brand, primary actions, active nav */
  --ui-teal-dark: #084C4E;     /* hover / pressed */
  --ui-mint: #DCF1EE;          /* selected, hover fill */
  --ui-mint-soft: #EEF7F6;     /* quiet panels */
  --ui-saffron: #F2B134;       /* "waiting / attention" marker. Never use as text colour */
  --ui-saffron-soft: #FDF1D6;
  --ui-saffron-ink: #8A4B08;   /* text on saffron-soft */
  --ui-danger: #B42318;        --ui-danger-soft: #FDECEA;
  --ui-ok: #0B7A43;            --ui-ok-soft: #E3F5EA;
  --ui-info: #1D5FC4;          --ui-info-soft: #E6EFFC;

  /* type: five sizes only */
  --ui-font: "Atkinson Hyperlegible Next", "Nirmala UI", "Noto Sans Tamil", system-ui, -apple-system, "Segoe UI", sans-serif;
  --ui-text-xs: 12px; --ui-text-sm: 14px; --ui-text-md: 16px; --ui-text-lg: 20px; --ui-text-xl: 28px;
  --ui-leading: 1.5;  --ui-leading-tight: 1.25;

  /* space: 4px grid */
  --ui-s1: 4px; --ui-s2: 8px; --ui-s3: 12px; --ui-s4: 16px; --ui-s5: 24px; --ui-s6: 32px; --ui-s7: 48px;

  /* shape: radius depends on the role of the thing */
  --ui-r-control: 6px; --ui-r-card: 12px; --ui-r-hero: 20px; --ui-r-pill: 999px;

  /* depth */
  --ui-shadow-1: 0 1px 2px rgba(18, 33, 31, .06), 0 4px 14px rgba(18, 33, 31, .06);
  --ui-shadow-2: 0 8px 28px rgba(18, 33, 31, .16);

  /* layers, motion, focus, touch */
  --ui-z-sticky: 10; --ui-z-drawer: 20; --ui-z-modal: 30; --ui-z-toast: 40;
  --ui-fast: 150ms;  --ui-ease: cubic-bezier(.2, .7, .2, 1);
  --ui-focus: 0 0 0 2px var(--ui-enamel), 0 0 0 4px var(--ui-teal);
  --ui-tap: 44px;
}
/* Breakpoints (media queries cannot use variables): phone <= 640px, tablet <= 1024px, large >= 1440px */
```

**ui/ui.css**

```css
/* ui/ui.css - loaded LAST on every page by server.js. Write new styles here using only var(--ui-*) values.
   No @layer (the old CSS is unlayered and would always win). To beat an old rule: prefix "html body " and,
   only if the old declaration is !important, add !important too and log it in ui-loop/DEBT.md. */
@import url("/ui/tokens.css");

@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: 400; font-style: normal; font-display: swap;
  src: url("/ui/fonts/atkinson-hyperlegible-next-latin-400-normal.woff2") format("woff2"); }
@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: 600; font-style: normal; font-display: swap;
  src: url("/ui/fonts/atkinson-hyperlegible-next-latin-600-normal.woff2") format("woff2"); }
@font-face { font-family: "Atkinson Hyperlegible Next"; font-weight: 700; font-style: normal; font-display: swap;
  src: url("/ui/fonts/atkinson-hyperlegible-next-latin-700-normal.woff2") format("woff2"); }

.ui-icon { width: 1.25em; height: 1.25em; flex: none; vertical-align: -0.2em; }

/* ===== Tier A: global base ===== */

/* ===== Tier A: buttons ===== */

/* ===== Tier A: inputs and labels ===== */

/* ===== Tier A: header and sidebar ===== */

/* ===== Tier A: toast, alerts, status chips ===== */

/* ===== Tier A: tables and lists ===== */

/* ===== Tier B: page sections (one block per page, in order) ===== */

/* ===== Tier C: chart, calendar, tooth chart (CSS only) ===== */
```

## Appendix B: server.js patch (presentation only: serve /ui and load ui.css last)

Make these three edits in `server.js`, exactly:

```diff
@@ near the other *_DIR constants @@
 const CAPTURED_PAGES_DIR = findDir('captured-pages');
+const UI_DIR = path.join(__dirname, 'ui'); // new design system files (served at /ui/...)

@@ just above function sendHtml @@
+const UI_HEAD = '<link rel="stylesheet" href="/ui/ui.css?v=' + Date.now() + '">';
+
 function sendHtml(res, html, statusCode = 200) {
   ...
-    output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}</head>`);
+    output = output.replace('</head>', `${GLOBAL_LAYOUT_FIX}${UI_HEAD}</head>`);

@@ inside function resolveStaticFile, right after the cleanRel line @@
   const cleanRel = decodeURIComponent(pathname).replace(/^(\.\.\/)+/, '').replace(/^\/+/, '');
+  if (/^ui\//i.test(cleanRel)) {
+    const uiFile = path.join(UI_DIR, cleanRel.slice(3));
+    if (uiFile.startsWith(UI_DIR) && fs.existsSync(uiFile) && fs.statSync(uiFile).isFile()) return uiFile;
+  }
```

Check it worked: `node server.js`, then open http://localhost:3000/ui/tokens.css in the browser. It must show the CSS.
