#!/usr/bin/env node
/**
 * Dentagram QA — Single CLI Entry Point (Section 4.4)
 *
 * Usage:
 *   node qa/run.js <phase|all> [options]
 *
 * Phases:
 *   insurance   Run Section 4.4 repeatable Insurance Suite (qa/insurance_suite.js)
 *   oracle      Run M3 Backup Oracle (qa/oracle_recompute.js; defaults to --self-test)
 *   phase13a    Run isolated local security & destructive suite (qa/phase13a_local.js)
 *   m12         Run isolated local source & link integrity check (qa/m12_source_check.js)
 *   phase10     Run M14/M15/M9/M10 suite (qa/phase10_suite.js)
 *   live        Run live QA phases in qa/phases/ (requires --confirm-live)
 *   all         Run oracle + insurance + phase13a + m12 + phase10 (add --include-live --confirm-live for live)
 *
 * Common Options (read strictly from env vars or explicit flags; zero hard-coded passwords):
 *   --base-url=<url>         Override BASE_URL
 *   --report-dir=<path>      Override REPORT_FOLDER
 *   --read-only              Run insurance suite without mutating writes
 *   --use-handoff-creds      Explicitly allow reading HANDOFF_CREDENTIALS.local.md in-memory
 *   --walk-steps=<n>         Seeded random walk steps for insurance suite
 *   --confirm-live           Required guard before dispatching live mutations
 *   --include-live           Include live phase inside `all`
 *   --help                   Show this help
 */
const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const QA_DIR = __dirname;

function printHelp() {
  console.log(`Dentagram QA Runner (qa/run.js)
Usage:
  node qa/run.js <phase|all> [options]

Phases:
  insurance    Section 4.4 (a)-(g) repeatable insurance suite
  oracle       M3 Backup Oracle (defaults to --self-test; supports --self-test-fail, --input=<file>)
  phase13a     Local isolated Phase 13A security/destructive suite (port 8795)
  m12          Local isolated M12 source & link integrity suite
  phase10      M14/M15/M9/M10 device, a11y, fault, time/locale suite (qa/phase10_suite.js)
  live         Serialized live QA phases from qa/phases/ (requires --confirm-live)
  all          Run repeatable suites (oracle, insurance, phase13a, m12, phase10 if present)

Options:
  --base-url=<url>       Set BASE_URL for child processes
  --report-dir=<path>    Set REPORT_FOLDER for child processes
  --read-only            Non-mutating mode for insurance suite
  --use-handoff-creds    Explicitly read HANDOFF_CREDENTIALS.local.md in-memory
  --walk-steps=<n>       Steps for seeded random walk (insurance suite)
  --out=<path>           Custom JSON output path (insurance / oracle)
  --confirm-live         Explicitly authorize running live phases
  --include-live         Include live phases when running \`all\`
  --help, -h             Show help`);
}

function runNodeScript(scriptPath, passArgs, envOverrides = {}) {
  const t0 = Date.now();
  if (!fs.existsSync(scriptPath)) {
    return {
      ok: false,
      skipped: true,
      code: 1,
      durationMs: 0,
      error: `Script not found: ${scriptPath}`
    };
  }
  const res = spawnSync(process.execPath, [scriptPath, ...passArgs], {
    stdio: 'inherit',
    env: { ...process.env, ...envOverrides },
    cwd: path.resolve(QA_DIR, '..')
  });
  return {
    ok: res.status === 0,
    skipped: false,
    code: res.status ?? 1,
    durationMs: Date.now() - t0,
    error: res.error ? String(res.error.message || res.error) : ''
  };
}

async function runLivePhases(subTarget, flags, envOverrides) {
  if (!flags.confirmLive) {
    console.error('Refusing to run live mutating phases without --confirm-live flag.');
    return { ok: false, skipped: false, code: 2, durationMs: 0, error: 'Missing --confirm-live' };
  }
  const t0 = Date.now();
  const prevEnv = {};
  for (const [k, v] of Object.entries(envOverrides)) {
    prevEnv[k] = process.env[k];
    process.env[k] = v;
  }

  try {
    const stateModPath = path.join(QA_DIR, 'phases', 'state.js');
    if (!fs.existsSync(stateModPath)) {
      throw new Error(`Missing live state module: ${stateModPath}`);
    }
    const { createRunState } = require(stateModPath);
    const state = createRunState();

    const orderedRunners = [
      { key: 'phase0_2', file: 'phase0_2.js', fns: ['runPhase0And1', 'runPhase2Seed'] },
      { key: 'phase3', file: 'phase3.js', fns: ['runPhase3'] },
      { key: 'phase4_5', file: 'phase4_5.js', fns: ['runPhase4And5'] },
      { key: 'phase6_7', file: 'phase6_7.js', fns: ['runPhase6And7'] },
      { key: 'phase8_9', file: 'phase8_9.js', fns: ['runPhase8And9'] },
      { key: 'phase10_live', file: 'phase10_live.js', fns: ['runPhase10Live'] },
      { key: 'phase11_14', file: 'phase11_14.js', fns: ['runPhase11To14'] }
    ];

    const selected = subTarget
      ? orderedRunners.filter(r => r.key === subTarget)
      : orderedRunners.filter(r => fs.existsSync(path.join(QA_DIR, 'phases', r.file)));

    if (!selected.length) {
      throw new Error(`No matching live phase modules found for target: ${subTarget || 'live'}`);
    }

    for (const item of selected) {
      const modPath = path.join(QA_DIR, 'phases', item.file);
      if (!fs.existsSync(modPath)) {
        throw new Error(`Missing live phase module: ${modPath}`);
      }
      const mod = require(modPath);
      for (const fnName of item.fns) {
        if (typeof mod[fnName] === 'function') {
          console.log(`\n[run.js] Executing ${item.key}:${fnName}...`);
          await mod[fnName](state);
        }
      }
    }
    return { ok: true, skipped: false, code: 0, durationMs: Date.now() - t0 };
  } catch (err) {
    console.error('[run.js] Live phase error:', err);
    return { ok: false, skipped: false, code: 1, durationMs: Date.now() - t0, error: String(err.message || err) };
  } finally {
    for (const [k, v] of Object.entries(prevEnv)) {
      if (v === undefined) delete process.env[k];
      else process.env[k] = v;
    }
  }
}

function parseRunnerArgs(argv) {
  const phase = argv.find(a => !a.startsWith('-')) || '';
  const passArgs = [];
  const flags = {
    help: argv.includes('--help') || argv.includes('-h'),
    confirmLive: argv.includes('--confirm-live'),
    includeLive: argv.includes('--include-live')
  };
  const envOverrides = {};

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === phase) continue;
    if (a === '--confirm-live' || a === '--include-live' || a === '--help' || a === '-h') continue;
    if (a.startsWith('--base-url=')) {
      envOverrides.BASE_URL = a.slice(11);
    } else if (a === '--base-url' && argv[i + 1]) {
      envOverrides.BASE_URL = argv[++i];
    } else if (a.startsWith('--report-dir=')) {
      envOverrides.REPORT_FOLDER = a.slice(13);
    } else if (a === '--report-dir' && argv[i + 1]) {
      envOverrides.REPORT_FOLDER = argv[++i];
    }
    passArgs.push(a);
  }
  return { phase, passArgs, flags, envOverrides };
}

async function main() {
  const { phase, passArgs, flags, envOverrides } = parseRunnerArgs(process.argv.slice(2));
  if (flags.help || !phase) {
    printHelp();
    process.exit(flags.help ? 0 : 2);
  }

  const results = [];
  const record = (name, r) => results.push({ phase: name, status: r.ok ? 'PASS' : (r.skipped ? 'SKIPPED' : 'FAIL'), code: r.code, durationMs: r.durationMs, error: r.error || '' });

  const dispatchPhase = async (name) => {
    if (name === 'oracle') {
      const oracleArgs = passArgs.some(a => a === '--self-test' || a === '--self-test-fail' || a.startsWith('--input'))
        ? passArgs
        : ['--self-test', ...passArgs];
      record('oracle', runNodeScript(path.join(QA_DIR, 'oracle_recompute.js'), oracleArgs, envOverrides));
    } else if (name === 'insurance') {
      record('insurance', runNodeScript(path.join(QA_DIR, 'insurance_suite.js'), passArgs, envOverrides));
    } else if (name === 'phase13a') {
      record('phase13a', runNodeScript(path.join(QA_DIR, 'phase13a_local.js'), passArgs, envOverrides));
    } else if (name === 'm12') {
      record('m12', runNodeScript(path.join(QA_DIR, 'm12_source_check.js'), passArgs, envOverrides));
    } else if (name === 'phase10') {
      const p10 = path.join(QA_DIR, 'phase10_suite.js');
      if (!fs.existsSync(p10)) {
        console.warn('[run.js] qa/phase10_suite.js not found yet; skipping phase10.');
        record('phase10', { ok: false, skipped: true, code: 1, durationMs: 0, error: 'qa/phase10_suite.js missing' });
      } else {
        record('phase10', runNodeScript(p10, passArgs, envOverrides));
      }
    } else if (name === 'live' || name.startsWith('live:')) {
      const subTarget = name.includes(':') ? name.split(':')[1] : '';
      record(name, await runLivePhases(subTarget, flags, envOverrides));
    } else {
      console.error(`Unknown phase: ${name}`);
      printHelp();
      process.exit(2);
    }
  };

  if (phase === 'all') {
    await dispatchPhase('oracle');
    await dispatchPhase('insurance');
    await dispatchPhase('phase13a');
    await dispatchPhase('m12');
    if (fs.existsSync(path.join(QA_DIR, 'phase10_suite.js'))) {
      await dispatchPhase('phase10');
    } else {
      record('phase10', { ok: true, skipped: true, code: 0, durationMs: 0, error: 'Not present (skipped in all)' });
    }
    if (flags.includeLive) {
      await dispatchPhase('live');
    }
  } else {
    await dispatchPhase(phase);
  }

  console.log('\n=== DENTAGRAM QA RUNNER SUMMARY ===');
  console.table(results);
  const failed = results.filter(r => r.status === 'FAIL');
  process.exit(failed.length ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
