// audit/tools/capture.js — local-only dual Empty-Store + 72-capture Populated screenshot & strict QA gate.
// Usage: node audit/tools/capture.js <base-url> <out-dir>   (e.g. http://127.0.0.1:3115 audit/screens/after)
// Blocks every non-localhost request and records it. Writes <out-dir>/metrics.json and exits non-zero on violations.
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');

const BASE = process.argv[2] || 'http://localhost:3000';
const OUT = path.resolve(process.argv[3] || 'audit/screens/after');
const AXE = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const WIDTHS = [[360, 780], [768, 1024], [1440, 900]];

async function launchBrowser() {
  for (const opts of [{ headless: true }, { headless: true, channel: 'chrome' }, { headless: true, channel: 'msedge' }]) {
    try { return await chromium.launch(opts); } catch {}
  }
  throw new Error('No local Chromium/Chrome/Edge available');
}

async function auditRoute(ctx, name, route, w, screenshotPath = null) {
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
        hasEmptyState: document.querySelectorAll('.ui-empty-state, #calendarEmptyBanner').length,
        visibleText: document.body ? document.body.innerText.slice(0, 400).replace(/\s+/g, ' ') : ''
      };
    }, w));
  } catch (e) { m.evalError = e.message.slice(0, 160); }
  try {
    await page.addScriptTag({ content: AXE });
    const ax = await page.evaluate(async () => {
      const r = await window.axe.run(document, { resultTypes: ['violations'] });
      return r.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, sample: v.nodes.slice(0, 2).map((n) => n.target.join(' ')) }));
    });
    m.axe = ax;
    m.axeTotalNodes = ax.reduce((s, v) => s + v.nodes, 0);
  } catch (e) { m.axeError = e.message.slice(0, 160); }
  if (screenshotPath) {
    try { await page.screenshot({ path: screenshotPath, fullPage: true, timeout: 60000 }); m.screenshot = path.relative(process.cwd(), screenshotPath).replace(/\\/g, '/'); }
    catch { try { await page.screenshot({ path: screenshotPath }); m.screenshot = path.relative(process.cwd(), screenshotPath).replace(/\\/g, '/') + ' (viewport only)'; } catch {} }
  }
  m.external = [...new Set(m.external)];
  m.emptyAssets = [...new Set(m.emptyAssets)];
  await page.close();
  return m;
}

async function seedEphemeralDemoData() {
  const postJson = async (url, body) => {
    const r = await fetch(BASE + url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    return r.text();
  };
  const pid1 = String(JSON.parse(await postJson('/home/quickaddpatient', {
    FirstName: 'Ananya', LastName: 'Rao', Gender: '2', CellPhone: '9876500111', Location: '1395', DOB: '1992-05-12', Group: 'Regular Patients'
  })));
  const pid2 = String(JSON.parse(await postJson('/home/quickaddpatient', {
    FirstName: 'Karthik', LastName: 'Subramanian', Gender: '1', CellPhone: '9876500222', Location: '1396', DOB: '1988-03-20', Group: 'Implant Care Club'
  })));
  await postJson('/calendar/saveevent', { PatientID: pid1, NewEventDate: '24/10/2026', NewEventTime: '11:30 AM', NewEventDuration: '30', Location: '1395', Treatment: 'Root Canal Treatment' });
  await postJson('/calendar/saveevent', { PatientID: pid2, NewEventDate: '24/10/2026', NewEventTime: '02:15 PM', NewEventDuration: '30', Location: '1396', Treatment: 'Implant Consult' });
  await fetch(`${BASE}/home/patientcheckin?patientID=${encodeURIComponent(pid1)}`);
  await postJson('/patient/getclinicalexamination', { patientId: pid1, chiefComplaint: 'Sensitivity on upper right molar', diagnosis: 'Caries #16' });
  await postJson('/patient/getaddprocedure', { patientId: pid1, name: 'Root Canal Treatment', teeth: '16', cost: 3500, discount: 500 });
  await postJson('/patient/getaddprescription', { patientId: pid1, medicine: 'Tab. Amoxicillin 500mg', dosage: '1-0-1', duration: '5 Days' });
  await postJson('/patient/getaddbill', { patientId: pid1, description: 'RCT #16', total: 3000, paid: 1500, mode: 'UPI / GPay' });
  await postJson('/dental/patientdentaldetailconditions', { patientID: pid1, dentalConditionID: '1', teethNumbers: '16,26', CreateDateTime: '24/10/2026' });
  await postJson('/patient/addpatientlaborder', { patientId: pid1, labName: 'Dentcare', title: 'Zirconia Crown #16', tooth: '16', cost: 2200 });
  await postJson('/patient/sendmessage', { patientId: pid1, type: 'SMS', message: 'Reminder for your follow-up dental visit.' });
  return { pid1, pid2 };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await launchBrowser();
  const emptyMetrics = {};
  const metrics = {};
  let seededDuringCapture = false;

  try {
    // 1. Empty-store verification pass across core routes (if store starts empty)
    const initialStore = await (await fetch(`${BASE}/api/local-store`)).json();
    const startsEmpty = Boolean(initialStore && initialStore.counts && initialStore.counts.patients === 0);

    if (startsEmpty) {
      console.log('=== PASS 1: EMPTY-STORE BOOT AUDIT ===');
      const emptyRoutes = [
        ['empty-dashboard', '/home/index'],
        ['empty-calendar', '/calendar/index'],
        ['empty-appointment-list', '/home/appointmentlist'],
        ['empty-search', '/home/search'],
        ['empty-patient-detail', '/patient/detail'],
        ['empty-consultation', '/dental/consultation']
      ];
      for (const [w, h] of [[360, 780], [1440, 900]]) {
        const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'light' });
        for (const [name, route] of emptyRoutes) {
          const shot = path.join(OUT, `${name}-${w}.png`);
          const m = await auditRoute(ctx, name, route, w, shot);
          emptyMetrics[`${name}@${w}`] = m;
          console.log(`${name}@${w} status=${m.status} empty=${m.hasEmptyState} ext=${m.external.length} errs=${m.pageErrors.length + m.consoleErrors.length} ovx=${m.overflowX} axe=${m.axeTotalNodes} u24=${m.targetsUnder24}`);
        }
        await ctx.close();
      }
      fs.writeFileSync(path.join(OUT, 'empty-metrics.json'), JSON.stringify(emptyMetrics, null, 2));
    }

    // 2. Populated 72-capture clinical suite (24 routes x 3 widths)
    let pid1 = initialStore?.state?.patients?.[0]?.id || '';
    let pid2 = initialStore?.state?.patients?.[1]?.id || pid1;
    if (!pid1) {
      const seeded = await seedEphemeralDemoData();
      pid1 = seeded.pid1;
      pid2 = seeded.pid2;
      seededDuringCapture = true;
    }

    const ROUTES = [
      ['login', '/account/login'],
      ['dashboard', '/home/index'],
      ['calendar', '/calendar/index'],
      ['appointment-list', '/home/appointmentlist'],
      ['search', '/home/search'],
      ['patient-detail', `/patient/detail?patientid=${encodeURIComponent(pid1)}`],
      ['patient-detail-other', `/patient/detail?patientid=${encodeURIComponent(pid2)}`],
      ['consultation', `/dental/consultation?patientid=${encodeURIComponent(pid1)}`],
      ['consultation-other', `/dental/consultation?patientid=${encodeURIComponent(pid2)}`],
      ['patient-communication', `/patient/patientcommunication?patientid=${encodeURIComponent(pid1)}`],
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

    console.log('\n=== PASS 2: 72-CAPTURE FULL ROUTE & RESPONSIVE AUDIT ===');
    for (const [w, h] of WIDTHS) {
      const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: 'light' });
      for (const [name, route] of ROUTES) {
        const file = path.join(OUT, `${name}-${w}.png`);
        const m = await auditRoute(ctx, name, route, w, file);
        metrics[`${name}@${w}`] = m;
        console.log(`${name}@${w} status=${m.status} ext=${m.external.length} errs=${m.pageErrors.length + m.consoleErrors.length} ovx=${m.overflowX} axe=${m.axeTotalNodes ?? '-'} u24=${m.targetsUnder24 ?? '-'} logos=${(m.visibleBrandLogos || []).length} ${m.loadMs}ms`);
      }
      await ctx.close();
    }
  } finally {
    await browser.close();
    if (seededDuringCapture) {
      try { await fetch(`${BASE}/api/local-store/clear-patients`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' }); } catch {}
    }
  }

  fs.writeFileSync(path.join(OUT, 'metrics.json'), JSON.stringify(metrics, null, 2));

  function summarize(map) {
    const entries = Object.values(map || {});
    return {
      captures: entries.length,
      axeViolations: entries.reduce((s, x) => s + (x.axeTotalNodes || 0), 0),
      axePages: entries.filter((x) => (x.axeTotalNodes || 0) > 0).length,
      targetsUnder24: entries.reduce((s, x) => s + (x.targetsUnder24 || 0), 0),
      overflowPages: entries.filter((x) => (x.overflowX || 0) > 0).length,
      externalRequests: entries.reduce((s, x) => s + (x.external ? x.external.length : 0), 0),
      consoleOrPageErrors: entries.reduce((s, x) => s + (x.consoleErrors ? x.consoleErrors.length : 0) + (x.pageErrors ? x.pageErrors.length : 0), 0),
      tinyTextNodes: entries.reduce((s, x) => s + (x.tinyTextNodes || 0), 0),
      visibleBrandLogos: entries.reduce((s, x) => s + (x.visibleBrandLogos ? x.visibleBrandLogos.length : 0), 0),
      emptyAssets: entries.reduce((s, x) => s + (x.emptyAssets ? x.emptyAssets.length : 0), 0),
      placeholder1x1: entries.reduce((s, x) => s + (x.emptyAssets ? x.emptyAssets.filter((a) => a.includes('1x1 placeholder')).length : 0), 0)
    };
  }

  const afterSummary = summarize(metrics);
  const emptySummary = summarize(emptyMetrics);
  const beforePath = path.resolve('audit/screens/before/metrics.json');
  if (fs.existsSync(beforePath) && path.resolve(OUT) !== path.dirname(beforePath)) {
    try {
      const beforeSummary = summarize(JSON.parse(fs.readFileSync(beforePath, 'utf8')));
      const diff = { before: beforeSummary, after: afterSummary, emptyPass: emptySummary };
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

  const combined = [afterSummary, emptySummary];
  const failures = [];
  for (const s of combined) {
    if (!s.captures) continue;
    if (s.axeViolations > 0) failures.push(`axeViolations=${s.axeViolations}`);
    if (s.targetsUnder24 > 0) failures.push(`targetsUnder24=${s.targetsUnder24}`);
    if (s.overflowPages > 0) failures.push(`overflowPages=${s.overflowPages}`);
    if (s.externalRequests > 0) failures.push(`externalRequests=${s.externalRequests}`);
    if (s.consoleOrPageErrors > 0) failures.push(`consoleOrPageErrors=${s.consoleOrPageErrors}`);
    if (s.visibleBrandLogos > 0) failures.push(`visibleBrandLogos=${s.visibleBrandLogos}`);
    if (s.emptyAssets > 0) failures.push(`emptyAssets=${s.emptyAssets}`);
  }
  if (failures.length > 0) {
    console.error('\n[QA GATE FAIL]', [...new Set(failures)].join(', '));
    process.exit(1);
  }
})();
