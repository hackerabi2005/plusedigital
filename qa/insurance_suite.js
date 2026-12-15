/**
 * Dentagram Independent QA — Repeatable Insurance Suite (Section 4.4 a-g)
 *
 * Reads BASE_URL, REPORT_FOLDER, RUN_SEED, and credentials strictly from
 * environment variables (or HANDOFF_CREDENTIALS.local.md ONLY when --use-handoff-creds
 * / options.useHandoffCreds is explicitly requested). Zero hard-coded passwords.
 *
 * Implements Section 4.4:
 *   (a) Page loads + console/network/security headers/Web Vitals (TTFB, FCP, LCP, CLS)
 *   (b) Freshness: writes without reload + normal reload + Browser Back + timing
 *   (c) Multi-account isolation & cross-tenant IDOR GET check + signed-out guard
 *   (d) M14 viewport screenshots (375x812, 768x1024, 1280x720, 1920x1080) & overflow
 *   (e) Seeded random walk (Mulberry32 via seeded_rng.js) with ShadowLedger & INV-01..10
 *   (f) Backup recompute & KPI reconciliation via oracle_recompute.js
 *   (g) M11 storage dump across lifecycle moments + secret/leak scan
 */
const fs = require('fs');
const path = require('path');
const {
  DEFAULT_BASE_URL,
  DEFAULT_REPORT_DIR,
  RUN_SEED,
  istNow,
  launchBrowser,
  attachTelemetry,
  controlCensus,
  loadHandoffCreds,
  loginDoctor,
  readDomKpis,
  ShadowLedger,
  checkInvariants,
  captureStorage,
  ensureDir,
  writeJson
} = require('./lib');
const { createRng, generateSouthIndianPatient, getAllBoundaryNames } = require('./seeded_rng');
const { recomputeBackup, compareWithExpected } = require('./oracle_recompute');

const VIEWPORTS = [
  { name: '375x812', width: 375, height: 812 },
  { name: '768x1024', width: 768, height: 1024 },
  { name: '1280x720', width: 1280, height: 720 },
  { name: '1920x1080', width: 1920, height: 1080 }
];

const CORE_ROUTES = [
  '/home/index',
  '/home/search',
  '/calendar/index',
  '/home/appointmentlist',
  '/report/reports',
  '/patientconnect/index',
  '/social/index',
  '/home/settings',
  '/home/profile',
  '/home/profileview',
  '/lab/laboratory',
  '/home/videos',
  '/home/support',
  '/home/faq'
];

const SETTINGS_ROUTES = [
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
  '/home/referral'
];

const RESPONSIVE_ROUTES = [
  '/home/index',
  '/home/search',
  '/calendar/index',
  '/report/reports',
  '/home/profile'
];

async function installVitalsObserver(page) {
  await page.addInitScript(() => {
    window.__qaVitals = { lcp: null, cls: 0 };
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__qaVitals.lcp = Math.round(entry.startTime);
        }
      }).observe({ type: 'largest-contentful-paint', buffered: true });
    } catch {}
    try {
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          if (!entry.hadRecentInput) window.__qaVitals.cls += entry.value;
        }
      }).observe({ type: 'layout-shift', buffered: true });
    } catch {}
  });
}

async function readWebVitals(page) {
  return page.evaluate(() => {
    const nav = performance.getEntriesByType('navigation')[0];
    const paints = performance.getEntriesByType('paint');
    const fcpEntry = paints.find(p => p.name === 'first-contentful-paint');
    const v = window.__qaVitals || {};
    return {
      ttfbMs: nav ? Math.round(nav.responseStart - nav.requestStart) : null,
      domContentLoadedMs: nav ? Math.round(nav.domContentLoadedEventEnd - nav.startTime) : null,
      loadEventMs: nav ? Math.round(nav.loadEventEnd - nav.startTime) : null,
      fcpMs: fcpEntry ? Math.round(fcpEntry.startTime) : null,
      lcpMs: v.lcp ?? null,
      cls: Math.round((v.cls || 0) * 10000) / 10000
    };
  });
}

function resolveAccounts(options = {}) {
  if (Array.isArray(options.accounts) && options.accounts.length) {
    return options.accounts.filter(a => a && a.id && a.pw);
  }
  const envAccounts = [
    { key: 'QA1', id: process.env.QA_LOGIN_1, pw: process.env.QA_PASSWORD_1 },
    { key: 'QA2', id: process.env.QA_LOGIN_2, pw: process.env.QA_PASSWORD_2 },
    { key: 'LEGACY', id: process.env.LEGACY_LOGIN, pw: process.env.LEGACY_PASSWORD },
    { key: 'EMPTY', id: process.env.EMPTY_LOGIN, pw: process.env.EMPTY_PASSWORD }
  ].filter(a => a.id && a.pw);

  if (envAccounts.length) return envAccounts;

  if (options.useHandoffCreds) {
    const h = loadHandoffCreds();
    const list = [];
    if (h.dg1001Password) list.push({ key: 'DG-1001', id: 'DG-1001', pw: h.dg1001Password });
    if (h.dg1002Password) list.push({ key: 'DG-1002', id: 'DG-1002', pw: h.dg1002Password });
    if (list.length) return list;
  }

  return [];
}

async function runInsuranceSuite(options = {}) {
  const baseUrl = options.baseUrl || process.env.BASE_URL || DEFAULT_BASE_URL;
  const reportDir = options.reportDir || process.env.REPORT_FOLDER || DEFAULT_REPORT_DIR;
  const runSeed = Number(options.runSeed || process.env.RUN_SEED || RUN_SEED) || 205663609;
  const readOnly = Boolean(options.readOnly || process.env.READ_ONLY === '1');
  const walkSteps = Number(options.walkSteps || process.env.WALK_STEPS || 10);
  const outPath = options.outPath
    ? path.resolve(options.outPath)
    : path.join(reportDir, 'results', 'insurance_suite.json');
  const resultsDir = options.outPath ? path.dirname(outPath) : path.join(reportDir, 'results');
  const shotDir = path.join(resultsDir, 'screenshots');
  ensureDir(resultsDir);
  ensureDir(shotDir);

  const accounts = resolveAccounts(options);
  if (!accounts.length) {
    throw new Error('Provide QA_LOGIN_1 & QA_PASSWORD_1 env vars (or pass --use-handoff-creds explicitly).');
  }

  const rng = createRng(runSeed);
  const forbiddenSecrets = accounts.map(a => a.pw).filter(Boolean);
  const { browser, channel } = await launchBrowser();

  const report = {
    startedAt: istNow(),
    baseUrl,
    runSeed,
    readOnly,
    channel,
    assetVersionExpected: 'v=26',
    pages: [],
    settingsPages: [],
    freshness: {},
    isolation: { signedOut: {}, accounts: [], idorChecks: [] },
    responsive: [],
    randomWalk: { seed: runSeed, stepsRequested: walkSteps, steps: [], invariantsPassed: false },
    oracle: null,
    invariants: null,
    storageDump: [],
    summary: {}
  };

  try {
    const primary = accounts[0];
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 720 } });
    const page = await ctx.newPage();
    await installVitalsObserver(page);
    const tel = attachTelemetry(page, baseUrl);

    // (g) M11 Storage Dump — Moment 1: signed out
    await page.goto(`${baseUrl}/account/login`, { waitUntil: 'networkidle' });
    report.storageDump.push(await captureStorage(page, ctx, primary.id, '1_signed_out', forbiddenSecrets));

    // (c) Signed-out guard check
    const signedOutApi = await page.evaluate(async () => {
      const r = await fetch('/api/dashboard/kpis', { cache: 'no-store' });
      return { status: r.status };
    });
    const signedOutNav = await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    report.isolation.signedOut = {
      apiKpisStatus: signedOutApi.status,
      homeRedirectUrl: page.url(),
      homeStatus: signedOutNav ? signedOutNav.status() : 0,
      blocked: signedOutApi.status === 401 && page.url().includes('/account/login')
    };

    // Login primary account
    await loginDoctor(page, baseUrl, primary.id, primary.pw);
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });

    // (g) M11 Storage Dump — Moment 2: post-login home
    report.storageDump.push(await captureStorage(page, ctx, primary.id, '2_post_login_home', forbiddenSecrets));

    // (a) Page loads + console/network/headers/Web Vitals
    for (const route of [...CORE_ROUTES, ...SETTINGS_ROUTES]) {
      const errStart = tel.consoleErrors.length;
      const pageErrStart = tel.pageErrors.length;
      const failStart = tel.failedRequests.length;
      const t0 = Date.now();
      const resp = await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
      const loadMs = Date.now() - t0;
      const vitals = await readWebVitals(page);
      const census = await controlCensus(page);
      const h = resp ? resp.headers() : {};
      const entry = {
        route,
        finalUrl: page.url(),
        status: resp ? resp.status() : 0,
        loadMs,
        vitals,
        controls: census.total,
        visibleControls: census.visible,
        title: census.title,
        assets: census.assets,
        headers: {
          cacheControl: h['cache-control'] || '',
          csp: !!h['content-security-policy'],
          xfo: h['x-frame-options'] || '',
          xcto: h['x-content-type-options'] || '',
          hsts: !!h['strict-transport-security'],
          referrerPolicy: h['referrer-policy'] || ''
        },
        consoleErrors: tel.consoleErrors.slice(errStart),
        pageErrors: tel.pageErrors.slice(pageErrStart),
        failedRequests: tel.failedRequests.slice(failStart)
      };
      if (CORE_ROUTES.includes(route)) report.pages.push(entry);
      else report.settingsPages.push(entry);
    }

    // (g) M11 Storage Dump — Moment 3: after traversing all routes
    report.storageDump.push(await captureStorage(page, ctx, primary.id, '3_after_routes', forbiddenSecrets));

    // (b) Freshness: writes without reload + normal reload + Back + timing
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const initialDomKpis = await readDomKpis(page);
    if (readOnly) {
      await page.reload({ waitUntil: 'networkidle' });
      const afterReload = await readDomKpis(page);
      await page.goto(`${baseUrl}/home/search`, { waitUntil: 'networkidle' });
      await page.goBack({ waitUntil: 'networkidle' });
      const afterBack = await readDomKpis(page);
      report.freshness = {
        mode: 'readOnly',
        normalReloadOk: JSON.stringify(initialDomKpis) === JSON.stringify(afterReload),
        backNavOk: JSON.stringify(initialDomKpis) === JSON.stringify(afterBack)
      };
    } else {
      const probePt = generateSouthIndianPatient(rng, 999);
      const probeFirst = `Fresh${rng.int(1000, 9999)} ${probePt.firstName}`;
      await page.fill('#firstName2', probeFirst);
      await page.fill('#cellPhone2', probePt.mobile);

      const tWrite0 = Date.now();
      const [saveResp] = await Promise.all([
        page.waitForResponse(
          r => (r.url().includes('/home/quickaddpatient') || r.url().includes('/patient/save')) && r.request().method() === 'POST',
          { timeout: 15000 }
        ).catch(() => null),
        page.click('#btnSave')
      ]);
      const saveJson = saveResp ? await saveResp.json().catch(() => null) : null;
      const createdPid = (saveJson && typeof saveJson === 'object')
        ? String(saveJson.id || saveJson.patient?.id || '')
        : String(saveJson || '').replace(/"/g, '').trim();

      await page.waitForFunction((expectedActive) => {
        const el = document.querySelector('[data-kpi="activePatients"]');
        return el && parseInt(el.textContent.trim(), 10) === expectedActive;
      }, initialDomKpis.activePatients + 1, { timeout: 10000 }).catch(() => {});
      const withoutReloadMs = Date.now() - tWrite0;
      const kpisWithoutReload = await readDomKpis(page);
      const withoutReloadOk = kpisWithoutReload.activePatients === initialDomKpis.activePatients + 1;

      await page.reload({ waitUntil: 'networkidle' });
      const kpisAfterReload = await readDomKpis(page);
      const normalReloadOk = kpisAfterReload.activePatients === initialDomKpis.activePatients + 1;

      await page.goto(`${baseUrl}/home/search?q=${encodeURIComponent(probeFirst)}`, { waitUntil: 'networkidle' });
      const searchHasProbe = await page.evaluate((name) => document.body.innerText.includes(name), probeFirst);
      await page.goBack({ waitUntil: 'networkidle' });
      await page.waitForTimeout(200);
      const kpisAfterBack = await readDomKpis(page);
      const backNavOk = kpisAfterBack.activePatients === initialDomKpis.activePatients + 1;

      // Clean up temporary probe patient
      let cleanupOk = false;
      if (createdPid) {
        const delRes = await page.evaluate(async (pid) => {
          const r = await fetch('/patient/delete', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ patientId: pid })
          });
          return r.ok;
        }, createdPid);
        await page.reload({ waitUntil: 'networkidle' });
        const kpisAfterCleanup = await readDomKpis(page);
        cleanupOk = delRes && kpisAfterCleanup.activePatients === initialDomKpis.activePatients;
      }

      report.freshness = {
        mode: 'writeVerifyCleanup',
        withoutReloadMs,
        withoutReloadOk,
        normalReloadOk,
        searchHasProbe,
        backNavOk,
        cleanupOk
      };
    }

    // (e) Seeded random walk with invariant checker
    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const { storeData: initialStore, apiKpis: initialApi } = await page.evaluate(async () => {
      const s = await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      const k = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      return { storeData: s, apiKpis: k };
    });

    const shadow = new ShadowLedger(primary.id);
    if (initialStore?.state) shadow.syncFromStore(initialStore.state);
    const boundaryNames = getAllBoundaryNames();
    const walkErrorsBefore = tel.consoleErrors.length + tel.pageErrors.length;

    for (let stepIdx = 1; stepIdx <= walkSteps; stepIdx++) {
      const actionType = rng.pick(['visitRoute', 'searchBoundary', 'branchKpi', 'checkCalendar']);
      let detail = '';
      if (actionType === 'visitRoute') {
        const route = rng.pick(CORE_ROUTES);
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        detail = route;
      } else if (actionType === 'searchBoundary') {
        const q = rng.pick(boundaryNames);
        await page.goto(`${baseUrl}/home/search?q=${encodeURIComponent(q)}`, { waitUntil: 'networkidle' });
        detail = `q=${q.slice(0, 20)}`;
      } else if (actionType === 'branchKpi') {
        const branches = initialStore?.state?.locationsList || [{ id: 'loc-1' }];
        const br = rng.pick(branches);
        const kRes = await page.evaluate(async (locId) => {
          const r = await fetch(`/api/dashboard/kpis?locationId=${encodeURIComponent(locId)}`, { cache: 'no-store' });
          return { ok: r.ok, status: r.status };
        }, br.id);
        detail = `locationId=${br.id} -> ${kRes.status}`;
      } else {
        await page.goto(`${baseUrl}/calendar/index`, { waitUntil: 'networkidle' });
        detail = '/calendar/index';
      }
      report.randomWalk.steps.push({ step: stepIdx, actionType, detail, url: page.url() });
    }

    await page.goto(`${baseUrl}/home/index`, { waitUntil: 'networkidle' });
    const postWalkDom = await readDomKpis(page);
    const { storeData: postWalkStore, apiKpis: postWalkApi } = await page.evaluate(async () => {
      const s = await fetch('/api/local-store', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      const k = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
      return { storeData: s, apiKpis: k };
    });
    if (postWalkStore?.state) shadow.syncFromStore(postWalkStore.state);
    report.invariants = (postWalkStore?.state && postWalkApi?.kpis)
      ? checkInvariants(shadow, postWalkApi, postWalkStore.state, postWalkDom)
      : { passed: false, error: 'Missing storeData or apiKpis' };

    const walkErrorsAfter = tel.consoleErrors.length + tel.pageErrors.length;
    report.randomWalk.invariantsPassed = Boolean(report.invariants?.passed);
    report.randomWalk.newErrorsDuringWalk = walkErrorsAfter - walkErrorsBefore;

    // (f) Backup recompute via oracle_recompute.js
    if (postWalkStore?.state) {
      const backupFile = path.join(resultsDir, `insurance_backup_${primary.id}.json`);
      writeJson(backupFile, postWalkStore);
      const recomputed = recomputeBackup(postWalkStore);
      const cmp = compareWithExpected(recomputed, {
        ...(postWalkApi?.kpis || {}),
        activePatients: postWalkApi?.kpis?.activePatients,
        todayAppointments: postWalkApi?.kpis?.todayAppointments,
        checkinsCount: postWalkApi?.kpis?.checkinsCount,
        totalCollected: postWalkApi?.kpis?.totalCollected,
        todayCollected: postWalkApi?.kpis?.todayCollected,
        pendingBalance: postWalkApi?.kpis?.totalPending
      });
      report.oracle = {
        backupFile,
        summary: recomputed.summary,
        appointmentsByStatus: recomputed.appointmentsByStatus,
        perBranch: recomputed.perBranch,
        anomalies: recomputed.anomalies,
        comparison: cmp
      };
    }

    // (d) M14 viewport screenshots (375x812, 768x1024, 1280x720, 1920x1080)
    for (const vp of VIEWPORTS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of RESPONSIVE_ROUTES) {
        await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle' });
        const overflow = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth
        }));
        const safe = route.replace(/\//g, '_').replace(/^_/, '');
        const file = `insurance_${safe}_${vp.name}.png`;
        const absShot = path.join(shotDir, file);
        await page.screenshot({ path: absShot, fullPage: false });
        report.responsive.push({
          route,
          viewport: vp.name,
          overflowPx: Math.max(0, overflow.scrollWidth - overflow.clientWidth),
          screenshot: `results/screenshots/${file}`,
          screenshotAbs: absShot
        });
      }
    }

    // (g) M11 Storage Dump — Moment 4: post logout
    await page.goto(`${baseUrl}/account/logout`, { waitUntil: 'networkidle' }).catch(() => {});
    report.storageDump.push(await captureStorage(page, ctx, primary.id, '4_post_logout', forbiddenSecrets));
    await ctx.close();

    // (c) Multi-account isolation & IDOR checks
    const firstAccountPatients = (postWalkStore?.state?.patients || []).map(p => String(p.id));
    for (const acc of accounts) {
      const c = await browser.newContext({ viewport: { width: 1280, height: 720 } });
      const p = await c.newPage();
      await loginDoctor(p, baseUrl, acc.id, acc.pw);
      const res = await p.evaluate(async () => {
        const k = await fetch('/api/dashboard/kpis', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
        const pts = await fetch('/api/patients', { cache: 'no-store' }).then(r => r.json()).catch(() => null);
        return {
          title: document.title,
          brandClinic: document.querySelector('.ui-brand-clinic')?.textContent?.trim() || '',
          kpis: k?.kpis || null,
          patientCount: pts?.count ?? 0
        };
      });
      report.isolation.accounts.push({ account: acc.id, key: acc.key, ...res });

      // Cross-tenant IDOR GET probe from secondary account against primary's patient ID
      if (acc.id !== primary.id && firstAccountPatients.length) {
        const targetPid = firstAccountPatients[0];
        const detailResp = await p.goto(`${baseUrl}/patient/detail?patientid=${encodeURIComponent(targetPid)}`, { waitUntil: 'networkidle' });
        const billResp = await p.goto(`${baseUrl}/patient/getaddbill?patientid=${encodeURIComponent(targetPid)}`, { waitUntil: 'networkidle' });
        report.isolation.idorChecks.push({
          attacker: acc.id,
          targetAccount: primary.id,
          targetPatientId: targetPid,
          detailStatus: detailResp ? detailResp.status() : 0,
          getAddBillStatus: billResp ? billResp.status() : 0,
          blocked: (detailResp && detailResp.status() === 404) && (billResp && billResp.status() === 404)
        });
      }
      await c.close();
    }
  } finally {
    await browser.close();
  }

  report.finishedAt = istNow();
  const allChecked = [...report.pages, ...report.settingsPages];
  report.summary = {
    pagesChecked: allChecked.length,
    pagesWithErrors: allChecked.filter(p => p.consoleErrors.length || p.pageErrors.length || p.failedRequests.length || p.status >= 400).length,
    freshnessOk: report.freshness.mode === 'readOnly'
      ? (report.freshness.normalReloadOk && report.freshness.backNavOk)
      : (report.freshness.withoutReloadOk && report.freshness.normalReloadOk && report.freshness.backNavOk && report.freshness.cleanupOk),
    isolationSignedOutBlocked: Boolean(report.isolation.signedOut.blocked),
    accountsIsolatedChecked: report.isolation.accounts.length,
    idorChecksPassed: report.isolation.idorChecks.every(x => x.blocked),
    responsiveChecks: report.responsive.length,
    responsiveOverflows: report.responsive.filter(r => r.overflowPx > 0).length,
    randomWalkSteps: report.randomWalk.steps.length,
    invariantsPassed: Boolean(report.invariants?.passed),
    oraclePassed: Boolean(report.oracle?.comparison?.ok),
    storageMoments: report.storageDump.length,
    storageClean: report.storageDump.every(s => s.leakCheck === 'CLEAN')
  };

  writeJson(outPath, report);
  report.outputPath = outPath;
  return report;
}

function parseCliArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--read-only') args.readOnly = true;
    else if (a === '--use-handoff-creds') args.useHandoffCreds = true;
    else if (a.startsWith('--base-url=')) args.baseUrl = a.slice(11);
    else if (a === '--base-url' && argv[i + 1]) args.baseUrl = argv[++i];
    else if (a.startsWith('--report-dir=')) args.reportDir = a.slice(13);
    else if (a === '--report-dir' && argv[i + 1]) args.reportDir = argv[++i];
    else if (a.startsWith('--walk-steps=')) args.walkSteps = Number(argv[i].slice(13));
    else if (a === '--walk-steps' && argv[i + 1]) args.walkSteps = Number(argv[++i]);
    else if (a.startsWith('--out=')) args.outPath = a.slice(6);
    else if (a === '--out' && argv[i + 1]) args.outPath = argv[++i];
  }
  return args;
}

if (require.main === module) {
  const args = parseCliArgs(process.argv.slice(2));
  runInsuranceSuite(args).then(report => {
    console.log('\n=== DENTAGRAM INSURANCE SUITE SUMMARY ===');
    console.table([...report.pages, ...report.settingsPages].map(p => ({
      route: p.route,
      status: p.status,
      loadMs: p.loadMs,
      ttfb: p.vitals?.ttfbMs ?? '-',
      fcp: p.vitals?.fcpMs ?? '-',
      lcp: p.vitals?.lcpMs ?? '-',
      cls: p.vitals?.cls ?? '-',
      controls: p.controls,
      errs: p.consoleErrors.length + p.pageErrors.length,
      fails: p.failedRequests.length
    })));
    console.log('Summary:', JSON.stringify(report.summary, null, 2));
    console.log('Saved JSON:', report.outputPath);
    const ok = report.summary.pagesWithErrors === 0 &&
      report.summary.freshnessOk &&
      report.summary.isolationSignedOutBlocked &&
      report.summary.idorChecksPassed &&
      report.summary.responsiveOverflows === 0 &&
      report.summary.invariantsPassed &&
      report.summary.oraclePassed &&
      report.summary.storageClean;
    if (!ok) process.exit(1);
  }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}

module.exports = {
  runInsuranceSuite,
  CORE_ROUTES,
  SETTINGS_ROUTES,
  RESPONSIVE_ROUTES,
  VIEWPORTS
};
