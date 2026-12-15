/**
 * Serialized Live-Site QA Runner (Phases 0.5 - 14)
 * Usage:
 *   node qa/live_runner.js stage1   # Phases 0.5, 1, 2, 3 (3A, 3B, 3C E-01..E-13)
 *   node qa/live_runner.js stage2   # Phases 4, 5, 6 (Clinic Day, Module Sweep A-M, Deep QA + 10m Idle)
 *   node qa/live_runner.js stage3   # Phases 7, 8, 9 (Hostile Safe Set, M5, Sessions/IDOR/Races, Admin D)
 *   node qa/live_runner.js stage4   # Phase 10 (M14, M15, M6, M9, M10, Idle 60s, Prints, Speed)
 *   node qa/live_runner.js stage5   # Phases 11, 12, 13B, 14 (Walks/Chaos, Volume/Soak, C Destructive, Cleanup)
 *   node qa/live_runner.js all      # All stages in one single in-memory process
 */
const { launchBrowser, loginAdmin, istNow } = require('./lib');
const { createRunState } = require('./phases/state');
const { runPhase0And1, runPhase2Seed } = require('./phases/phase0_2');
const { runPhase3 } = require('./phases/phase3');
const { runPhase4And5 } = require('./phases/phase4_5');
const { runPhase6And7 } = require('./phases/phase6_7');
const { runPhase8And9 } = require('./phases/phase8_9');
const { runPhase10Live } = require('./phases/phase10_live');
const { runPhase11And12 } = require('./phases/phase11_12');
const { runPhase13B, runPhase14, runPhase13BAnd14 } = require('./phases/phase13b_14');
const { runBugReproAndAuditFix } = require('./phases/bug_repro_and_audit');

async function refreshInMemoryJzj6cPasswords(state, ids) {
  const { browser } = await launchBrowser({ channel: 'chrome' });
  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await loginAdmin(page, state.baseUrl, state.creds.adminPassword);
    const list = await page.evaluate(() => fetch('/api/admin/doctors').then(r => r.json()).then(x => x.doctors || []));
    for (const key of ids) {
      const doc = state.creds[key];
      const found = list.find(d => String(d.loginId || '').toUpperCase() === doc.id.toUpperCase());
      if (!found) throw new Error(`Doctor ${doc.id} not found in /api/admin/doctors`);
      const newPw = state.rng.randomPassword(20);
      const ok = await page.evaluate(async ({ id, pw }) => {
        const r = await fetch('/api/admin/doctors/reset-password', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ id, password: pw })
        });
        return r.ok;
      }, { id: found.id, pw: newPw });
      if (!ok) throw new Error(`Failed in-memory password refresh for ${doc.id}`);
      doc.pw = newPw;
    }
    await ctx.close();
  } finally {
    await browser.close();
  }
}

async function main() {
  const arg = (process.argv[2] || 'all').toLowerCase();
  const state = createRunState();
  console.log(`[${istNow()}] Starting live_runner mode="${arg}" BASE_URL=${state.baseUrl}`);

  if (arg === 'all') {
    await runPhase0And1(state);
    await runPhase2Seed(state);
    await runPhase3(state);
    await runPhase4And5(state);
    await runPhase6And7(state);
    await runPhase8And9(state);
    await runPhase10Live(state);
    await runPhase11And12(state);
    await runPhase13BAnd14(state);
  } else if (arg === 'stage1') {
    await runPhase0And1(state);
    await runPhase2Seed(state);
    await runPhase3(state);
  } else if (arg === 'stage1b') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A']);
    await runPhase3(state);
  } else if (arg === 'stage2') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A']);
    await runPhase4And5(state);
    await runPhase6And7(state);
  } else if (arg === 'stage2b') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A']);
    await runPhase6And7(state);
  } else if (arg === 'stage3') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A', 'B']);
    await runPhase8And9(state);
  } else if (arg === 'stage4') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A']);
    await runPhase10Live(state);
  } else if (arg === 'stage5a') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A', 'B']);
    await runBugReproAndAuditFix(state);
    await runPhase11And12(state);
    await runPhase13B(state);
  } else if (arg === 'stage5a_retry') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A', 'B']);
    await runPhase11And12(state);
    await runPhase13B(state);
  } else if (arg === 'stage5b') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A', 'B', 'C', 'D']);
    await runPhase14(state);
  } else if (arg === 'stage5') {
    state.loadStateSnapshot();
    await refreshInMemoryJzj6cPasswords(state, ['A', 'B']);
    await runBugReproAndAuditFix(state);
    await runPhase11And12(state);
    await runPhase13BAnd14(state);
  } else {
    throw new Error(`Unknown stage "${arg}". Use stage1|stage2|stage3|stage4|stage5|all`);
  }

  console.log(`[${istNow()}] Completed live_runner mode="${arg}" cleanly.`);
}

main().catch((err) => {
  console.error(`[${istNow()}] FATAL:`, err);
  process.exit(1);
});
