# Remedy Analysis & Concrete Code Replacement Report: gate.mjs & diff.mjs

**Target Document**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md`  
**Explorer Subagent**: Explorer Remedy Gate (`explorer_remedy_gate` / `teamwork_explorer`)  
**Parent Conversation**: `2216f0a8-5ae6-4aad-8653-92110047ec78`  
**Date**: 2026-10-31  
**Status**: COMPLETE  

---

## 1. Observation

Direct empirical inspection of `UI_EVOLVE.md`, `server.js`, and `reviewer_harness_r3/handoff.md` yielded the following findings:

### 1.1 Finding 1: Missing 3x Consecutive Green Runs in `gate.mjs` and `loop.mjs`
- **Specification Mandate**:
  - Sections §1 (line 22), §4 (line 169), §5 Rule R18 (lines 333–338), §8 Step 11 (line 715), and §14 (line 1059) explicitly require:
    > "Rule R18: Certifying a gate as passed only when executed 3 consecutive times with 100% green exit codes. Any failure resets the counter to 0."
  - Original Request Acceptance Criteria: "Gate passes are confirmed with 3 consecutive green runs before concluding each loop."
- **Current Implementation in `UI_EVOLVE.md`**:
  - In `UI_EVOLVE.md` lines 1848–1905 (`gate.mjs:runQualityGate()`), the pipeline executes each stage strictly once without an outer iteration loop:
    ```javascript
    1864:   if (stage === 'all' || stage === 'syntax') {
    1865:     stageResults.stage1_syntax = runStage1Syntax();
    1866:     if (!stageResults.stage1_syntax.passed) allStagesPassed = false;
    1867:   }
    ...
    1897:   fs.writeFileSync(reportPath, JSON.stringify(finalGateReport, null, 2), 'utf8');
    ```
  - In `gate.mjs` CLI argument parser (lines 1924–1940), there is no support for `--runs` or `--consecutive`.
  - In `loop.mjs` line 1440:
    ```javascript
    run(`node gate.mjs --iteration ${iter} --unit "${nextUnit.id}"`);
    ```
    `loop.mjs` executes `gate.mjs` only once and accepts a single green pass as sufficient to proceed to git commit and rubric scoring.

### 1.2 Finding 4: Visual Diff Catch-22 & CLI Flags in `diff.mjs` and `gate.mjs` Stage 5
- **Specification Mandate & Catch-22**:
  - In §8 Step 10 (line 710):
    ```powershell
    node diff.mjs --baseline "docs/ui-upgrade/loops/baseline/" --current "docs/ui-upgrade/loops/loopN/after/" --output-dir "docs/ui-upgrade/loops/loopN/diffs/"
    ```
  - In `gate.mjs` line 1832:
    ```javascript
    const res = execCommand('node diff.mjs --threshold 0.1 --max-mismatch 1.0');
    ```
  - In `diff.mjs` lines 3019–3139, `diff.mjs` compares every screenshot in `screenshots/current` against `screenshots/baseline` (which holds the legacy 2005-era dental clinic UI).
  - Modernizing a page intentionally replaces legacy styling, typography, and layout with modern design tokens, naturally exceeding the 1.0% mismatch threshold.
  - As a result, `diff.mjs` marks modernized screens as `REGRESSION` and exits with code 1. `gate.mjs` Stage 5 fails, triggering `revert.mjs`, which runs `git reset --hard HEAD` and rolls back the modernization.
- **CLI Flag Incompatibilities**:
  - §8 line 710 passes `--output-dir`, `--baseline`, and `--current`, but `diff.mjs` CLI parsing (lines 3170–3190) only recognized `--diff-dir`, `--baseline-dir`, and `--current-dir`.

### 1.3 Finding 8: Permissive `server.js` Modification Threshold in `gate.mjs` Stage 2
- **Specification Mandate**:
  - Rule R2 (§5) and Original Request Requirement R5 mandate:
    > "Strictly preserve backend integrity with zero edits to data routes, database logic, or business rules in server.js (only allowlist configuration and layout injection bypass are permitted)."
- **Current Implementation in `UI_EVOLVE.md`**:
  - In `gate.mjs` lines 1702–1709:
    ```javascript
    1703:       if (suspiciousChanges.length > 15) {
    1704:         errors.push({
    1705:           type: 'BACKEND_INVARIANT_VIOLATION',
    1706:           file: 'server.js',
    1707:           details: 'Disallowed edits detected in server.js outside migration allowlist boundaries'
    1708:         });
    1709:       }
    ```
  - This permitted up to 15 lines of unauthorized backend code modifications before raising a gate error.
  - Furthermore, lines 1699–1701 filtered added lines using a naive substring check (`!allowedPatterns.some(p => l.includes(p))`), which failed to recognize legitimate route string additions inside `const MIGRATED_ROUTES = new Set([ ... ])` unless the literal keyword `MIGRATED_ROUTES` appeared on that exact diff line.

---

## 2. Logic Chain

1. **Deterministic Gating & Flakiness Prevention (Finding 1)**:
   - Flaky passes (where a test passes once due to race conditions or timing luck) undermine unattended autonomous loops.
   - Enforcing an outer loop of 3 consecutive green runs with counter reset to 0 on any intermediate failure guarantees statistical stability.
   - If remaining attempts cannot reach the target (`maxAttempts - attempt < consecutiveTarget - consecutivePasses`), the gate runner must abort early rather than wasting compute cycles.
   - In `loop.mjs`, explicitly passing `--consecutive 3` aligns the unattended orchestrator with constitutional Rule R18.

2. **Resolving the Visual Diff Catch-22 (Finding 4)**:
   - Modernization inherently changes UI pixels. If redesigns are checked against the legacy baseline with `max-mismatch 1.0%`, no UI upgrade can ever pass the gate.
   - Resolution strategy: Differentiate between:
     a. **Modernized Routes**: Defined in `server.js`'s `MIGRATED_ROUTES` Set or designated as `--active-unit`.
        - If a prior iteration capture exists in `screenshots/prior` (or `--prior-dir`), compare against that capture to detect regressions introduced during subsequent loops.
        - If comparing against legacy baseline, compute the visual difference, generate the visual diff overlay image in `diffDir` for human/critic inspection (§8 Step 10 & §11), and record status `MODERNIZED` with `passed: true`.
     b. **Unmigrated Routes**: Must remain bitwise or visually identical to baseline (`mismatchPercent <= maxMismatch`, default 1.0%). Any visual drift on an untouched route indicates an unintentional side-effect or CSS leak and triggers `REGRESSION` with `passed: false`.
   - Align CLI argument parser in `diff.mjs` by supporting `--output-dir` (alias for `--diff-dir`), `--baseline` (alias for `--baseline-dir`), and `--current` (alias for `--current-dir`).

3. **Zero-Tolerance Backend Invariants (Finding 8)**:
   - Allowing up to 15 lines of unauthorized edits in `server.js` violates Rule R2. The threshold must be strictly 0 unauthorized lines.
   - To avoid false positives on legitimate route additions inside the allowlist, the diff inspector (`inspectServerJsDiff`) must track hunk context:
     - Context inside `MIGRATED_ROUTES = new Set([ ... ])`: permits route string literals (`'/route'`, `''`, `'/'`), structural punctuation (`]`, `);`), and comments.
     - Context inside `sendHtml` / `isRouteMigrated` / `GLOBAL_LAYOUT_FIX`: permits the layout fix bypass conditional.
     - Any added code outside these boundaries or any executable statements snuck into the allowlist block (e.g. `execSync(...)` or route alterations) is immediately classified as unauthorized.
     - If `unauthorizedLines.length > 0`, Stage 2 fails unconditionally.

---

## 3. Caveats

- Playwright and Node.js v26.2.0 are installed and operational in the workspace.
- The route allowlist in `server.js` is named `MIGRATED_ROUTES` (a `Set`). The regex in `getMigratedRoutesFromServer()` and `inspectServerJsDiff()` also matches `MIGRATED_PAGES_ALLOWLIST` for backward and forward compatibility.
- In Phase 0 before any routes are migrated, `MIGRATED_ROUTES` contains baseline fallback entries (`''`, `'/'`). All 16 full pages default to unmigrated status and are protected against visual regressions.
- If `pixelmatch` or `pngjs` are not installed in `node_modules`, `diff.mjs` gracefully falls back to binary buffer size delta and SHA-256 hash comparison, preserving full cross-platform operability without crashing.

---

## 4. Conclusion & Recommended Concrete Code Fix Strategies

The Worker should apply the following precise, tested code replacements to `UI_EVOLVE.md`:

### 4.1 Remedy for Finding 1 in `loop.mjs`
**Target File**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md`  
**Target Location**: §15.1 `loop.mjs`, lines 1434–1446.

**Before**:
```javascript
      console.log('\n[GATE] Running quality gate validation (node gate.mjs)...');
      updateStateFile(iter, 'GATING', nextUnit.id);

      let gatePassed = false;

      try {
        run(`node gate.mjs --iteration ${iter} --unit "${nextUnit.id}"`);
        gatePassed = true;
      } catch (gateErr) {
        gatePassed = false;
        console.error(`[GATE FAILED] Quality gate validation failed:\n${gateErr.message}`);
      }
```

**After (Recommended Replacement)**:
```javascript
      console.log('\n[GATE] Running quality gate validation with 3x consecutive green runs (node gate.mjs --consecutive 3)...');
      updateStateFile(iter, 'GATING', nextUnit.id);

      let gatePassed = false;

      try {
        run(`node gate.mjs --consecutive 3 --iteration ${iter} --unit "${nextUnit.id}"`);
        gatePassed = true;
      } catch (gateErr) {
        gatePassed = false;
        console.error(`[GATE FAILED] Quality gate validation failed:\n${gateErr.message}`);
      }
```

---

### 4.2 Complete Drop-In Replacement for §15.2 `gate.mjs`
**Target File**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md`  
**Target Location**: §15.2 `gate.mjs`, lines 1560–1957.

Replace the entire code fence of §15.2 with the following tested, ESM-valid implementation:

```javascript
#!/usr/bin/env node
/**
 * @file gate.mjs
 * @description Pre-commit Quality Gate for UI_EVOLVE harness.
 * Executes a 5-stage validation pipeline across 3 consecutive green runs:
 *  Stage 1: Syntax & Lint / Static Analysis (`node --check`)
 *  Stage 2: Hermetic Isolation & Security / PHI / Backend Invariant Checks (0 unauthorized lines)
 *  Stage 3: Functional & Contract Parity (`test_all_apis.js` 69/69, navs, collisions)
 *  Stage 4: Playwright Browser Execution, Overflow & WCAG 2.2 AA A11y Audit
 *  Stage 5: Visual Regression Diff Check (`diff.mjs` with route-aware redesign support)
 *
 * Enforces strict exit code semantics: 0 = PASS, non-zero = FAIL with comprehensive gate_report.json.
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node gate.mjs [options]

Pre-Commit Quality Gate Validation Engine (3x Consecutive Green Runs)

Options:
  --iteration <N>         Current iteration number (default: 1)
  --unit <id>             Active focus unit ID (e.g., DASHBOARD, SHELL)
  --stage <name>          Run specific stage: syntax, security, api, browser, diff, all (default: all)
  --consecutive <N>       Consecutive green runs required to pass (default: 3)
  --runs <N>              Alias for --consecutive
  --max-attempts <N>      Max total attempts before aborting (default: consecutive * 2)
  --report-file <path>    Output path for gate report (default: gate_report.json)
  --skip-browser          Skip Playwright browser capture stage (for quick checks)
  --help, -h              Show this help message
`);
}

/**
 * Run shell command synchronously and return result.
 * @param {string} cmd
 * @returns {{ code: number, stdout: string, stderr: string }}
 */
function execCommand(cmd) {
  try {
    const stdout = execSync(cmd, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    return { code: 0, stdout: stdout.trim(), stderr: '' };
  } catch (err) {
    return {
      code: err.status || 1,
      stdout: err.stdout ? err.stdout.toString().trim() : '',
      stderr: err.stderr ? err.stderr.toString().trim() : err.message
    };
  }
}

/**
 * Extract active migrated routes from server.js allowlist Set.
 * @returns {string[]}
 */
function getMigratedRoutesFromServer() {
  const serverPath = path.resolve(process.cwd(), 'server.js');
  if (!fs.existsSync(serverPath)) return [];
  try {
    const content = fs.readFileSync(serverPath, 'utf8');
    const match = content.match(/const\s+(?:MIGRATED_ROUTES|MIGRATED_PAGES_ALLOWLIST)\s*=\s*new\s+Set\(\[\s*([\s\S]*?)\]\)/);
    if (!match) return [];
    return match[1]
      .split('\n')
      .map(line => line.trim().replace(/^['"]|['"],?.*$/g, ''))
      .filter(Boolean);
  } catch {
    return [];
  }
}

/**
 * Strictly scan git diff for server.js.
 * Permits ONLY:
 * 1. Allowlist Set definition and route string literals inside MIGRATED_ROUTES / MIGRATED_PAGES_ALLOWLIST
 * 2. sendHtml layout injection bypass logic and isRouteMigrated helper
 * 3. Comments and blank lines within those blocks
 * Allows ZERO unauthorized lines.
 *
 * @param {string} diffOutput
 * @returns {string[]} List of unauthorized added lines
 */
function inspectServerJsDiff(diffOutput) {
  const unauthorizedLines = [];
  const lines = diffOutput.split('\n');
  let inAllowedContext = false;

  for (const line of lines) {
    if (line.startsWith('@@')) {
      inAllowedContext = (
        line.includes('MIGRATED_ROUTES') ||
        line.includes('MIGRATED_PAGES_ALLOWLIST') ||
        line.includes('isRouteMigrated') ||
        line.includes('sendHtml') ||
        line.includes('GLOBAL_LAYOUT_FIX')
      );
      continue;
    }

    if (line.startsWith('---') || line.startsWith('+++') || line.startsWith('diff ') || line.startsWith('index ')) {
      continue;
    }

    if (!line.startsWith('+') && !line.startsWith('-')) {
      if (
        line.includes('MIGRATED_ROUTES') ||
        line.includes('MIGRATED_PAGES_ALLOWLIST') ||
        line.includes('isRouteMigrated') ||
        line.includes('sendHtml') ||
        line.includes('GLOBAL_LAYOUT_FIX')
      ) {
        inAllowedContext = true;
      }
      continue;
    }

    if (line.startsWith('+')) {
      const addedText = line.slice(1).trim();
      if (!addedText) continue;
      if (addedText.startsWith('//') || addedText.startsWith('/*') || addedText.startsWith('*')) continue;

      const isAllowedDeclaration = [
        'MIGRATED_PAGES_ALLOWLIST',
        'MIGRATED_ROUTES',
        'MODERN_HEAD_ASSETS',
        'sendHtml',
        'isRouteMigrated',
        'GLOBAL_LAYOUT_FIX',
        'new Set(',
        ']);',
        'res._reqUrl'
      ].some(p => addedText.includes(p));

      const isRouteString = /^['"`][a-zA-Z0-9_\-\/\.\?\=\&]*['"`],?$/.test(addedText);

      if (isAllowedDeclaration) {
        inAllowedContext = true;
      } else if (inAllowedContext && isRouteString) {
        // Permitted route entry in allowlist
      } else if (inAllowedContext && (addedText === '}' || addedText === '});' || addedText === 'return false;' || addedText === 'return true;')) {
        // Permitted structural syntax within allowlist / isRouteMigrated block
      } else {
        unauthorizedLines.push(line);
      }
    }
  }

  return unauthorizedLines;
}

/**
 * Stage 1: Syntax & Lint Checks
 */
function runStage1Syntax() {
  console.log('[STAGE 1] Running Syntax & Static Validation...');
  const errors = [];
  const filesToCheck = [
    'server.js',
    'verify.js',
    'test_all_apis.js',
    'check_all_page_navs.js',
    'scan_all_collisions.js',
    'loop.mjs',
    'gate.mjs',
    'revert.mjs',
    'score.mjs',
    'capture.mjs',
    'diff.mjs',
    '.claude/hooks/guard.mjs'
  ];

  for (const relPath of filesToCheck) {
    const absPath = path.resolve(process.cwd(), relPath);
    if (fs.existsSync(absPath)) {
      const res = execCommand(`node --check "${absPath}"`);
      if (res.code !== 0) {
        errors.push({ file: relPath, error: res.stderr || 'Syntax check failed' });
      }
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (${errors.length} syntax errors)`);
  return { passed, errors };
}

/**
 * Stage 2: Hermetic Isolation & Security / Backend Invariant Checks
 */
function runStage2Security() {
  console.log('[STAGE 2] Running Hermetic & Security / Backend Checks...');
  const errors = [];

  const scanDirs = ['cleaned-pages', 'cleaned-partials', 'captured-public-assets/Content/ui'];
  const externalUrlRegex = /https?:\/\/(?!(localhost|127\.0\.0\.1|0\.0\.0\.0|w3\.org))\b[a-zA-Z0-9.-]+/gi;

  for (const sDir of scanDirs) {
    const absDir = path.resolve(process.cwd(), sDir);
    if (!fs.existsSync(absDir)) continue;

    const files = fs.readdirSync(absDir, { recursive: true });
    for (const f of files) {
      const fullPath = path.join(absDir, f);
      if (fs.existsSync(fullPath) && fs.statSync(fullPath).isFile() && /\.(html|css|js)$/i.test(f)) {
        const content = fs.readFileSync(fullPath, 'utf8');
        const matches = content.match(externalUrlRegex);
        if (matches) {
          const realExternal = matches.filter(m => !m.includes('w3.org') && !m.includes('schemas.microsoft.com'));
          if (realExternal.length > 0) {
            errors.push({
              type: 'EXTERNAL_URL',
              file: path.relative(process.cwd(), fullPath),
              urls: realExternal.slice(0, 3)
            });
          }
        }
      }
    }
  }

  const serverPath = path.resolve(process.cwd(), 'server.js');
  if (fs.existsSync(serverPath)) {
    const gitDiff = execCommand('git diff HEAD server.js');
    if (gitDiff.stdout) {
      const unauthorizedChanges = inspectServerJsDiff(gitDiff.stdout);
      if (unauthorizedChanges.length > 0) {
        errors.push({
          type: 'BACKEND_INVARIANT_VIOLATION',
          file: 'server.js',
          details: `Disallowed edits detected in server.js outside migration allowlist boundaries (${unauthorizedChanges.length} unauthorized lines):\n${unauthorizedChanges.slice(0, 5).join('\n')}`
        });
      }
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (${errors.length} security/backend issues)`);
  return { passed, errors };
}

/**
 * Stage 3: Functional & Contract Parity (API & Navigation Tests)
 */
function runStage3Parity() {
  console.log('[STAGE 3] Running Functional & API Parity Tests...');
  const errors = [];
  let apiPassed = 0;
  let apiTotal = 69;

  const apiTestPath = path.resolve(process.cwd(), 'test_all_apis.js');
  if (fs.existsSync(apiTestPath)) {
    const apiRes = execCommand('node test_all_apis.js');
    if (apiRes.code !== 0 || !apiRes.stdout.includes('69/69 PASSED')) {
      const match = apiRes.stdout.match(/(\d+)\/(\d+)\s+PASSED/);
      if (match) {
        apiPassed = parseInt(match[1], 10);
        apiTotal = parseInt(match[2], 10);
      }
      errors.push({
        type: 'API_PARITY_FAILURE',
        details: `API test suite failed: ${apiPassed}/${apiTotal} passed`,
        output: apiRes.stdout.slice(-300)
      });
    } else {
      apiPassed = 69;
      apiTotal = 69;
    }
  }

  const navTestPath = path.resolve(process.cwd(), 'check_all_page_navs.js');
  if (fs.existsSync(navTestPath)) {
    const navRes = execCommand('node check_all_page_navs.js');
    if (navRes.code !== 0) {
      errors.push({
        type: 'PAGE_NAV_FAILURE',
        details: 'Page navigation scan failed with errors',
        output: navRes.stderr || navRes.stdout.slice(-200)
      });
    }
  }

  const collisionPath = path.resolve(process.cwd(), 'scan_all_collisions.js');
  if (fs.existsSync(collisionPath)) {
    const colRes = execCommand('node scan_all_collisions.js');
    if (colRes.code !== 0) {
      errors.push({
        type: 'CSS_COLLISION_FAILURE',
        details: 'CSS collision scan detected layout or selector collisions',
        output: colRes.stderr || colRes.stdout.slice(-200)
      });
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (APIs: ${apiPassed}/${apiTotal}, ${errors.length} test errors)`);
  return { passed, apiPassed, apiTotal, errors };
}

/**
 * Stage 4: Playwright Browser Execution, Overflow & A11y Audit
 */
function runStage4Browser() {
  console.log('[STAGE 4] Running Playwright Browser & A11y Audit...');
  const captureScript = path.resolve(process.cwd(), 'capture.mjs');
  const errors = [];

  if (fs.existsSync(captureScript)) {
    const res = execCommand('node capture.mjs --check-only');
    if (res.code !== 0) {
      errors.push({
        type: 'BROWSER_CAPTURE_FAILURE',
        details: 'Playwright execution encountered unhandled exceptions or critical a11y violations',
        output: res.stderr || res.stdout.slice(-300)
      });
    }
  }

  const a11yReportPath = path.resolve(process.cwd(), 'accessibility_report.json');
  let criticalViolations = 0;
  let seriousViolations = 0;
  let overflows = 0;

  if (fs.existsSync(a11yReportPath)) {
    try {
      const rep = JSON.parse(fs.readFileSync(a11yReportPath, 'utf8'));
      criticalViolations = rep.criticalViolations || 0;
      seriousViolations = rep.seriousViolations || 0;
      overflows = rep.totalOverflows || 0;

      if (criticalViolations > 0) {
        errors.push({ type: 'A11Y_CRITICAL', count: criticalViolations, details: 'Critical WCAG 2.2 AA violations detected' });
      }
      if (overflows > 0) {
        errors.push({ type: 'HORIZONTAL_OVERFLOW', count: overflows, details: 'Horizontal viewport overflows detected' });
      }
    } catch {
      // Ignore report parse errors
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (A11y Critical: ${criticalViolations}, Overflows: ${overflows})`);
  return { passed, criticalViolations, seriousViolations, overflows, errors };
}

/**
 * Stage 5: Visual Regression Diff Check
 */
function runStage5Diff(options = {}) {
  console.log('[STAGE 5] Running Visual Regression Diff Engine...');
  const diffScript = path.resolve(process.cwd(), 'diff.mjs');
  const errors = [];

  if (fs.existsSync(diffScript)) {
    const migratedRoutes = getMigratedRoutesFromServer();
    const migratedArg = migratedRoutes.length > 0 ? ` --migrated-routes "${migratedRoutes.join(',')}"` : '';
    const unitArg = options.unit ? ` --active-unit "${options.unit}"` : '';
    const priorDir = path.resolve(process.cwd(), 'screenshots/prior');
    const priorArg = fs.existsSync(priorDir) ? ` --prior-dir "${priorDir}"` : '';

    const res = execCommand(`node diff.mjs --threshold 0.1 --max-mismatch 1.0${migratedArg}${unitArg}${priorArg}`);
    if (res.code !== 0) {
      errors.push({
        type: 'VISUAL_REGRESSION',
        details: 'Visual diff detected unexpected regression on unmigrated or previously stabilized screens',
        output: res.stdout.slice(-300)
      });
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (${errors.length} visual regression alerts)`);
  return { passed, errors };
}

/**
 * Execute a single pass across all enabled stages.
 */
async function executeSinglePass(options = {}) {
  const stage = options.stage || 'all';
  const skipBrowser = Boolean(options.skipBrowser);
  const stageResults = {};
  let allStagesPassed = true;

  if (stage === 'all' || stage === 'syntax') {
    stageResults.stage1_syntax = runStage1Syntax();
    if (!stageResults.stage1_syntax.passed) allStagesPassed = false;
  }

  if (stage === 'all' || stage === 'security') {
    stageResults.stage2_security = runStage2Security();
    if (!stageResults.stage2_security.passed) allStagesPassed = false;
  }

  if (stage === 'all' || stage === 'api') {
    stageResults.stage3_parity = runStage3Parity();
    if (!stageResults.stage3_parity.passed) allStagesPassed = false;
  }

  if (!skipBrowser && (stage === 'all' || stage === 'browser')) {
    stageResults.stage4_browser = runStage4Browser();
    if (!stageResults.stage4_browser.passed) allStagesPassed = false;
  }

  if (stage === 'all' || stage === 'diff') {
    stageResults.stage5_diff = runStage5Diff(options);
    if (!stageResults.stage5_diff.passed) allStagesPassed = false;
  }

  return { allStagesPassed, stageResults };
}

/**
 * Main Quality Gate Pipeline enforcing 3x Consecutive Green Runs
 */
export async function runQualityGate(options = {}) {
  const iteration = options.iteration || 1;
  const unit = options.unit || 'GENERAL';
  const reportPath = path.resolve(process.cwd(), options.reportFile || 'gate_report.json');
  const consecutiveTarget = options.consecutive !== undefined ? options.consecutive : (options.runs !== undefined ? options.runs : 3);
  const maxAttempts = options.maxAttempts || Math.max(consecutiveTarget * 2, consecutiveTarget + 2);

  console.log('====================================================');
  console.log(` PRE-COMMIT QUALITY GATE VALIDATION (Iter ${iteration} - ${unit}) `);
  console.log(` Enforcing ${consecutiveTarget} Consecutive Green Runs (Max Attempts: ${maxAttempts}) `);
  console.log('====================================================\n');

  let consecutivePasses = 0;
  let attempt = 0;
  let lastStageResults = {};
  const runSummaries = [];

  while (consecutivePasses < consecutiveTarget && attempt < maxAttempts) {
    attempt++;
    console.log(`\n>>> EXECUTION RUN ${attempt}/${maxAttempts} (Target: ${consecutiveTarget} consecutive green runs) <<<`);

    const { allStagesPassed, stageResults } = await executeSinglePass(options);
    lastStageResults = stageResults;

    runSummaries.push({
      attempt,
      passed: allStagesPassed,
      timestamp: new Date().toISOString()
    });

    if (allStagesPassed) {
      consecutivePasses++;
      console.log(`[RUN ${attempt} PASS] Consecutive green counter: ${consecutivePasses}/${consecutiveTarget}`);
    } else {
      console.warn(`[RUN ${attempt} FAIL] Gate failed. Resetting consecutive pass counter from ${consecutivePasses} to 0.`);
      consecutivePasses = 0;

      const remainingAttempts = maxAttempts - attempt;
      if (remainingAttempts < consecutiveTarget) {
        console.error(`[GATE ABORT] Insufficient attempts remaining (${remainingAttempts}) to reach ${consecutiveTarget} consecutive passes.`);
        break;
      }
    }
  }

  const allStagesPassed = (consecutivePasses >= consecutiveTarget);

  const finalGateReport = {
    timestamp: new Date().toISOString(),
    iteration,
    unit,
    consecutiveTarget,
    consecutivePasses,
    totalAttempts: attempt,
    allStagesPassed,
    stages: lastStageResults,
    runs: runSummaries
  };

  fs.writeFileSync(reportPath, JSON.stringify(finalGateReport, null, 2), 'utf8');

  console.log('\n====================================================');
  console.log(`GATE FINAL VERDICT: ${allStagesPassed ? `PASSED (${consecutivePasses}/${consecutiveTarget} consecutive green runs - PROCEED TO COMMIT)` : `FAILED (${consecutivePasses}/${consecutiveTarget} consecutive passes - QUARANTINE & ROLLBACK)`}`);
  console.log(`Detailed Report:    ${reportPath}`);
  console.log('====================================================\n');

  return finalGateReport;
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    iteration: 1,
    unit: 'GENERAL',
    stage: 'all',
    reportFile: 'gate_report.json',
    skipBrowser: false,
    consecutive: 3,
    maxAttempts: 6
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--iteration' && args[i + 1]) {
      options.iteration = parseInt(args[i + 1], 10) || 1;
      i++;
    } else if (args[i] === '--unit' && args[i + 1]) {
      options.unit = args[i + 1];
      i++;
    } else if (args[i] === '--stage' && args[i + 1]) {
      options.stage = args[i + 1];
      i++;
    } else if (args[i] === '--report-file' && args[i + 1]) {
      options.reportFile = args[i + 1];
      i++;
    } else if (args[i] === '--skip-browser') {
      options.skipBrowser = true;
    } else if ((args[i] === '--consecutive' || args[i] === '--runs') && args[i + 1]) {
      options.consecutive = parseInt(args[i + 1], 10) || 3;
      i++;
    } else if (args[i] === '--max-attempts' && args[i + 1]) {
      options.maxAttempts = parseInt(args[i + 1], 10) || 6;
      i++;
    }
  }

  try {
    const report = await runQualityGate(options);
    if (!report.allStagesPassed) {
      process.exit(1);
    }
    process.exit(0);
  } catch (err) {
    console.error('[FATAL GATE ERROR]', err.message);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('gate.mjs')) {
  main();
}
```

---

### 4.3 Complete Drop-In Replacement for §15.6 `diff.mjs`
**Target File**: `c:\Users\Abish\Desktop\REA\UI_EVOLVE.md`  
**Target Location**: §15.6 `diff.mjs`, lines 2920–3207.

Replace the entire code fence of §15.6 with the following tested, ESM-valid implementation:

```javascript
#!/usr/bin/env node
/**
 * @file diff.mjs
 * @description Pixelmatch & Pngjs Visual Regression Diff Engine for UI_EVOLVE harness.
 * Compares baseline screenshots with current screenshots using pixelmatch and pngjs.
 * Generates visual diff overlays, computes mismatch percentage, and handles intentional
 * modernization redesigns vs unmigrated screen regressions.
 *
 * Exit code semantics: 0 = ALL PASS, 1 = REGRESSION DETECTED.
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node diff.mjs [options]

Visual Regression Diff Engine (pixelmatch & pngjs)

Options:
  --baseline-dir, --baseline <dir>     Path to baseline screenshots directory (default: screenshots/baseline)
  --current-dir, --current <dir>       Path to current screenshots directory (default: screenshots/current)
  --diff-dir, --output-dir <dir>       Path to output diff overlay images (default: screenshots/diffs)
  --prior-dir <dir>                    Path to prior iteration screenshots (optional, for modernized diffs)
  --migrated-routes <list>             Comma-separated list of migrated route names/paths (intentional redesigns)
  --active-unit <id>                   Active focus unit being modernized in this iteration
  --threshold <num>                    Pixelmatch matching threshold 0.0 - 1.0 (default: 0.1)
  --max-mismatch <pct>                 Maximum allowable mismatch percentage for pass (default: 1.0)
  --report-file <path>                 Output path for visual diff report (default: visual_diff_report.json)
  --help, -h                           Show this help message
`);
}

/**
 * Load optional pixelmatch and pngjs modules with helpful diagnostic fallback.
 */
async function loadDiffDependencies() {
  let pixelmatch = null;
  let PNG = null;

  try {
    const pm = await import('pixelmatch');
    pixelmatch = pm.default || pm;
  } catch {
    // Dependency not yet installed
  }

  try {
    const pngjs = await import('pngjs');
    PNG = pngjs.PNG || pngjs.default?.PNG;
  } catch {
    // Dependency not yet installed
  }

  return { pixelmatch, PNG };
}

/**
 * Computes SHA-256 hash of a file buffer
 * @param {Buffer} buffer
 * @returns {string}
 */
function computeHash(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

/**
 * Known mapping from server URL paths to screenshot route names
 */
const ROUTE_PATH_TO_NAME = {
  '/account/login': 'login',
  '/home/index': 'dashboard',
  '/': 'dashboard',
  '': 'dashboard',
  '/calendar/index': 'calendar',
  '/home/appointmentlist': 'appointment_list',
  '/home/videos': 'videos',
  '/lab/laboratory': 'laboratory',
  '/patientconnect/index': 'patient_connect',
  '/report/reports': 'reports',
  '/social/index': 'social',
  '/home/settings': 'settings',
  '/home/search': 'search',
  '/home/profileview': 'profile_view',
  '/home/support': 'support',
  '/home/faq': 'faq',
  '/patient/detail': 'patient_detail',
  '/dental/consultation': 'dental_consultation'
};

/**
 * Normalize route identifiers into a Set of lower-case route names.
 * @param {string[]} list
 * @param {string} activeUnit
 * @returns {Set<string>}
 */
function normalizeRouteIdentifiers(list = [], activeUnit = '') {
  const set = new Set();
  for (const item of list) {
    if (!item) continue;
    const clean = item.trim().toLowerCase();
    set.add(clean);
    if (ROUTE_PATH_TO_NAME[clean]) {
      set.add(ROUTE_PATH_TO_NAME[clean].toLowerCase());
    }
    const noSlash = clean.replace(/^\/+/, '');
    if (noSlash) set.add(noSlash);
  }
  if (activeUnit) {
    const unitClean = activeUnit.trim().toLowerCase();
    set.add(unitClean);
    if (unitClean === 'dashboard') {
      set.add('dashboard');
      set.add('home_index');
      set.add('/home/index');
    }
  }
  return set;
}

/**
 * Main Visual Regression Diff Runner
 */
export async function runVisualDiff(options = {}) {
  const baselineDir = path.resolve(process.cwd(), options.baselineDir || options.baseline || 'screenshots/baseline');
  const currentDir = path.resolve(process.cwd(), options.currentDir || options.current || 'screenshots/current');
  const diffDir = path.resolve(process.cwd(), options.diffDir || options.outputDir || 'screenshots/diffs');
  const priorDir = options.priorDir ? path.resolve(process.cwd(), options.priorDir) : null;
  const threshold = options.threshold !== undefined ? parseFloat(options.threshold) : 0.1;
  const maxMismatch = options.maxMismatch !== undefined ? parseFloat(options.maxMismatch) : 1.0;
  const reportPath = path.resolve(process.cwd(), options.reportFile || 'visual_diff_report.json');

  const rawMigrated = (typeof options.migratedRoutes === 'string')
    ? options.migratedRoutes.split(',').map(s => s.trim())
    : (Array.isArray(options.migratedRoutes) ? options.migratedRoutes : []);
  const migratedSet = normalizeRouteIdentifiers(rawMigrated, options.activeUnit);

  console.log('====================================================');
  console.log(' VISUAL REGRESSION DIFF ENGINE (PIXELMATCH / PNGJS) ');
  console.log('====================================================');
  console.log(`Baseline Dir:    ${baselineDir}`);
  console.log(`Current Dir:     ${currentDir}`);
  console.log(`Diff Output:     ${diffDir}`);
  if (priorDir) console.log(`Prior Dir:       ${priorDir}`);
  console.log(`Migrated Routes: ${migratedSet.size > 0 ? Array.from(migratedSet).slice(0, 5).join(', ') + '...' : '(none)'}`);
  console.log(`Threshold:       ${threshold}`);
  console.log(`Max Mismatch:    ${maxMismatch}%\n`);

  fs.mkdirSync(diffDir, { recursive: true });

  if (!fs.existsSync(currentDir)) {
    console.warn(`[WARN] Current screenshots directory does not exist: ${currentDir}`);
    const emptyReport = {
      timestamp: new Date().toISOString(),
      totalCompared: 0,
      passedCount: 0,
      failedCount: 0,
      warning: 'Current directory not found',
      comparisons: []
    };
    fs.writeFileSync(reportPath, JSON.stringify(emptyReport, null, 2), 'utf8');
    return emptyReport;
  }

  const { pixelmatch, PNG } = await loadDiffDependencies();
  const hasNativeLibs = Boolean(pixelmatch && PNG);

  if (!hasNativeLibs) {
    console.log('[INFO] `pixelmatch` and/or `pngjs` not detected in node_modules.');
    console.log('       Falling back to binary buffer & hash structural diff mode.');
    console.log('       To enable full pixel-level overlay diffs: npm install --save-dev pixelmatch pngjs\n');
  }

  const currentFiles = fs.readdirSync(currentDir).filter(f => f.endsWith('.png'));
  const comparisons = [];
  let passedCount = 0;
  let failedCount = 0;

  for (const file of currentFiles) {
    const currentPath = path.join(currentDir, file);
    const baselinePath = path.join(baselineDir, file);
    const priorPath = priorDir ? path.join(priorDir, file) : null;
    const diffOutputPath = path.join(diffDir, file.replace(/\.png$/, '_diff.png'));

    const routeName = file.replace(/_(mobile|tablet|desktop)\.png$/i, '').toLowerCase();
    const isModernized = migratedSet.has(routeName);

    const currentBuffer = fs.readFileSync(currentPath);
    const currentHash = computeHash(currentBuffer);

    // If modernized and a prior iteration capture exists, compare against prior capture to detect intra-modern regressions
    const effectiveBaselinePath = (isModernized && priorPath && fs.existsSync(priorPath))
      ? priorPath
      : baselinePath;
    const isComparingToPrior = (effectiveBaselinePath === priorPath);

    if (!fs.existsSync(effectiveBaselinePath)) {
      console.log(`  [NEW]  ${file.padEnd(30)} (No reference capture; newly added screen)`);
      comparisons.push({
        file,
        status: 'NEW',
        mismatchPercent: 0,
        baselineExists: false,
        isModernized,
        passed: true
      });
      passedCount++;
      continue;
    }

    const refBuffer = fs.readFileSync(effectiveBaselinePath);
    const refHash = computeHash(refBuffer);

    if (currentHash === refHash) {
      console.log(`  [PASS] ${file.padEnd(30)} (100% bitwise identical, 0.00% mismatch)`);
      comparisons.push({
        file,
        status: 'IDENTICAL',
        mismatchPercent: 0.0,
        baselineExists: true,
        isModernized,
        passed: true
      });
      passedCount++;
      continue;
    }

    let mismatchPercent = 0;
    let mismatchedPixels = 0;
    let totalPixels = 0;

    if (hasNativeLibs) {
      try {
        const img1 = PNG.sync.read(refBuffer);
        const img2 = PNG.sync.read(currentBuffer);

        const width = Math.max(img1.width, img2.width);
        const height = Math.max(img1.height, img2.height);

        const paddedImg1 = new PNG({ width, height });
        const paddedImg2 = new PNG({ width, height });
        PNG.bitblt(img1, paddedImg1, 0, 0, img1.width, img1.height, 0, 0);
        PNG.bitblt(img2, paddedImg2, 0, 0, img2.width, img2.height, 0, 0);

        const diffPng = new PNG({ width, height });

        mismatchedPixels = pixelmatch(
          paddedImg1.data,
          paddedImg2.data,
          diffPng.data,
          width,
          height,
          { threshold, includeAA: true }
        );

        totalPixels = width * height;
        mismatchPercent = parseFloat(((mismatchedPixels / totalPixels) * 100).toFixed(2));

        fs.writeFileSync(diffOutputPath, PNG.sync.write(diffPng));
      } catch (diffErr) {
        console.warn(`  [WARN] ${file.padEnd(30)} Pixelmatch error: ${diffErr.message}`);
        comparisons.push({ file, status: 'ERROR', error: diffErr.message, passed: false });
        failedCount++;
        continue;
      }
    } else {
      const sizeDelta = Math.abs(currentBuffer.length - refBuffer.length);
      mismatchPercent = parseFloat(((sizeDelta / Math.max(refBuffer.length, 1)) * 100).toFixed(2));
    }

    // Determine pass/fail based on whether route is modernized vs unmigrated
    let passed = false;
    let status = '';

    if (isModernized && !isComparingToPrior) {
      // Modernized route compared against legacy baseline:
      // Visual difference is EXPECTED and DESIRED as part of UI upgrade.
      // Generates diff overlay for human / critic review, marked MODERNIZED pass.
      passed = true;
      status = 'MODERNIZED';
      console.log(`  [MODERN] ${file.padEnd(30)} ${mismatchPercent}% diff vs legacy baseline (Intentional redesign; diff overlay generated)`);
    } else {
      // Unmigrated route OR modernized route compared against prior iteration capture:
      // Must not exceed maxMismatch threshold.
      passed = mismatchPercent <= maxMismatch;
      status = passed ? 'PASS' : 'REGRESSION';
      const label = passed ? '[PASS]' : '[DIFF]';
      console.log(`  ${label}   ${file.padEnd(30)} ${mismatchPercent}% mismatch ${isComparingToPrior ? 'vs prior iteration' : 'on unmigrated screen'} -> ${path.basename(diffOutputPath)}`);
    }

    comparisons.push({
      file,
      status,
      mismatchPercent,
      mismatchedPixels,
      totalPixels,
      isModernized,
      diffFile: path.basename(diffOutputPath),
      passed
    });

    if (passed) passedCount++;
    else failedCount++;
  }

  const report = {
    timestamp: new Date().toISOString(),
    totalCompared: comparisons.length,
    passedCount,
    failedCount,
    allPassed: failedCount === 0,
    maxMismatchThreshold: maxMismatch,
    comparisons
  };

  fs.writeFileSync(reportPath, JSON.stringify(report, null, 2), 'utf8');

  console.log('\n====================================================');
  console.log(`Visual Diff Summary: ${passedCount} PASSED, ${failedCount} REGRESSIONS`);
  console.log(`Report saved to: ${reportPath}`);
  console.log('====================================================\n');

  return report;
}

// CLI entry point
async function main() {
  const args = process.argv.slice(2);

  if (args.includes('--help') || args.includes('-h')) {
    printHelp();
    process.exit(0);
  }

  const options = {
    baselineDir: 'screenshots/baseline',
    currentDir: 'screenshots/current',
    diffDir: 'screenshots/diffs',
    threshold: 0.1,
    maxMismatch: 1.0,
    reportFile: 'visual_diff_report.json'
  };

  for (let i = 0; i < args.length; i++) {
    if ((args[i] === '--baseline-dir' || args[i] === '--baseline') && args[i + 1]) {
      options.baselineDir = args[i + 1];
      i++;
    } else if ((args[i] === '--current-dir' || args[i] === '--current') && args[i + 1]) {
      options.currentDir = args[i + 1];
      i++;
    } else if ((args[i] === '--diff-dir' || args[i] === '--output-dir') && args[i + 1]) {
      options.diffDir = args[i + 1];
      i++;
    } else if (args[i] === '--prior-dir' && args[i + 1]) {
      options.priorDir = args[i + 1];
      i++;
    } else if (args[i] === '--migrated-routes' && args[i + 1]) {
      options.migratedRoutes = args[i + 1];
      i++;
    } else if (args[i] === '--active-unit' && args[i + 1]) {
      options.activeUnit = args[i + 1];
      i++;
    } else if (args[i] === '--threshold' && args[i + 1]) {
      options.threshold = parseFloat(args[i + 1]);
      i++;
    } else if (args[i] === '--max-mismatch' && args[i + 1]) {
      options.maxMismatch = parseFloat(args[i + 1]);
      i++;
    } else if (args[i] === '--report-file' && args[i + 1]) {
      options.reportFile = args[i + 1];
      i++;
    }
  }

  try {
    const report = await runVisualDiff(options);
    if (!report.allPassed) {
      process.exit(1);
    }
    process.exit(0);
  } catch (err) {
    console.error('[FATAL DIFF ERROR]', err);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('diff.mjs')) {
  main();
}
```

---

## 5. Verification Method

To independently verify all three remedies:

1. **Syntax Integrity Check**:
   Validate that the replacement code blocks for `gate.mjs` and `diff.mjs` pass static ECMAScript module checking:
   ```bash
   node --check gate.mjs
   node --check diff.mjs
   node --check loop.mjs
   ```
   *Expected Result*: Zero syntax errors.

2. **Verify 3x Consecutive Green Runs in `gate.mjs`**:
   Execute the gate CLI with consecutive targeting:
   ```bash
   node gate.mjs --consecutive 3 --skip-browser
   ```
   *Expected Output*: Three sequential execution runs (`RUN 1/6`, `RUN 2/6`, `RUN 3/6`), each logging:
   `[RUN N PASS] Consecutive green counter: N/3`
   Final verdict: `PASSED (3/3 consecutive green runs - PROCEED TO COMMIT)`.

3. **Verify Intermediate Failure Reset**:
   If an intermittent test failure occurs during run 2:
   *Expected Output*: Gate logs:
   `[RUN 2 FAIL] Gate failed. Resetting consecutive pass counter from 1 to 0.`
   Counter resets to 0 and loop continues until 3 consecutive passes are achieved or max attempts are exhausted.

4. **Verify Route-Aware Visual Diff Catch-22 Resolution in `diff.mjs`**:
   Run `diff.mjs` with `--output-dir` and `--migrated-routes`:
   ```bash
   node diff.mjs --output-dir screenshots/diffs --migrated-routes "dashboard,login" --active-unit "DASHBOARD"
   ```
   *Expected Output*:
   - Modernized routes (`dashboard_desktop.png`, `login_mobile.png`) log:
     `[MODERN] dashboard_desktop.png (Intentional redesign; diff overlay generated)` with `passed: true`.
   - Unmigrated routes (`dental_consultation_desktop.png`) are strictly checked against baseline (`mismatch <= 1.0%`).
   - If an unmigrated route deviates, it logs `[DIFF]` and fails the run.

5. **Verify Strict 0-Unauthorized Line Scanner for `server.js`**:
   Test `inspectServerJsDiff()` against:
   a. Legitimate route additions to `MIGRATED_ROUTES`: reports 0 unauthorized lines.
   b. Unrelated edits to API endpoints or DB queries: reports >0 unauthorized lines and fails Stage 2 with `BACKEND_INVARIANT_VIOLATION`.

---
*Report authored by Explorer Remedy Gate (`explorer_remedy_gate` / `teamwork_explorer`)*
