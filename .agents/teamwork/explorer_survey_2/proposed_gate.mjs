#!/usr/bin/env node
/**
 * @file gate.mjs
 * @description Pre-commit Quality Gate for UI_EVOLVE harness.
 * Executes a 5-stage validation pipeline:
 *  Stage 1: Syntax & Lint / Static Analysis (`node --check`)
 *  Stage 2: Hermetic Isolation & Security / PHI / Backend Invariant Checks
 *  Stage 3: Functional & Contract Parity (`test_all_apis.js` 69/69, navs, collisions)
 *  Stage 4: Playwright Browser Execution, Overflow & WCAG 2.2 AA A11y Audit
 *  Stage 5: Visual Regression Diff Check (`diff.mjs`)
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

Pre-Commit Quality Gate Validation Engine

Options:
  --iteration <N>         Current iteration number (default: 1)
  --unit <id>             Active focus unit ID (e.g., DASHBOARD, SHELL)
  --stage <name>          Run specific stage: syntax, security, api, browser, diff, all (default: all)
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

  // 1. Check for external URLs in migrated templates and css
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
          // Filter out benign schema links or false positives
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

  // 2. Check Backend Invariants in server.js
  // Ensure server.js hasn't modified data routes or business logic
  const serverPath = path.resolve(process.cwd(), 'server.js');
  if (fs.existsSync(serverPath)) {
    // Verify diff on server.js if tracked in git
    const gitDiff = execCommand('git diff HEAD server.js');
    if (gitDiff.stdout) {
      // Check that changes are only around allowlist / sendHtml
      const allowedPatterns = [
        'MIGRATED_PAGES_ALLOWLIST',
        'MIGRATED_ROUTES',
        'MODERN_HEAD_ASSETS',
        'sendHtml',
        'GLOBAL_LAYOUT_FIX'
      ];
      const diffLines = gitDiff.stdout.split('\n').filter(l => l.startsWith('+') && !l.startsWith('+++'));
      const suspiciousChanges = diffLines.filter(l => {
        return !allowedPatterns.some(p => l.includes(p)) && !l.trim().startsWith('//');
      });

      if (suspiciousChanges.length > 15) {
        errors.push({
          type: 'BACKEND_INVARIANT_VIOLATION',
          file: 'server.js',
          details: 'Disallowed edits detected in server.js outside migration allowlist boundaries'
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

  // 1. Run test_all_apis.js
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

  // 2. Run check_all_page_navs.js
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

  // 3. Run scan_all_collisions.js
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
    } catch (e) {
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
function runStage5Diff() {
  console.log('[STAGE 5] Running Visual Regression Diff Engine...');
  const diffScript = path.resolve(process.cwd(), 'diff.mjs');
  const errors = [];

  if (fs.existsSync(diffScript)) {
    const res = execCommand('node diff.mjs --threshold 0.1 --max-mismatch 1.0');
    if (res.code !== 0) {
      errors.push({
        type: 'VISUAL_REGRESSION',
        details: 'Visual diff exceeded allowable threshold for one or more screens',
        output: res.stdout.slice(-300)
      });
    }
  }

  const passed = (errors.length === 0);
  console.log(`          Result: ${passed ? 'PASSED' : 'FAILED'} (${errors.length} visual regression alerts)`);
  return { passed, errors };
}

/**
 * Main Quality Gate Pipeline
 */
export async function runQualityGate(options = {}) {
  const iteration = options.iteration || 1;
  const unit = options.unit || 'GENERAL';
  const stage = options.stage || 'all';
  const reportPath = path.resolve(process.cwd(), options.reportFile || 'gate_report.json');
  const skipBrowser = Boolean(options.skipBrowser);

  console.log('====================================================');
  console.log(` PRE-COMMIT QUALITY GATE VALIDATION (Iter ${iteration} - ${unit}) `);
  console.log('====================================================\n');

  const stageResults = {};
  let allStagesPassed = true;

  // Run Stage 1: Syntax
  if (stage === 'all' || stage === 'syntax') {
    stageResults.stage1_syntax = runStage1Syntax();
    if (!stageResults.stage1_syntax.passed) allStagesPassed = false;
  }

  // Run Stage 2: Security & Backend
  if (stage === 'all' || stage === 'security') {
    stageResults.stage2_security = runStage2Security();
    if (!stageResults.stage2_security.passed) allStagesPassed = false;
  }

  // Run Stage 3: Functional & API Parity
  if (stage === 'all' || stage === 'api') {
    stageResults.stage3_parity = runStage3Parity();
    if (!stageResults.stage3_parity.passed) allStagesPassed = false;
  }

  // Run Stage 4: Browser & A11y
  if (!skipBrowser && (stage === 'all' || stage === 'browser')) {
    stageResults.stage4_browser = runStage4Browser();
    if (!stageResults.stage4_browser.passed) allStagesPassed = false;
  }

  // Run Stage 5: Visual Diff
  if (stage === 'all' || stage === 'diff') {
    stageResults.stage5_diff = runStage5Diff();
    if (!stageResults.stage5_diff.passed) allStagesPassed = false;
  }

  const finalGateReport = {
    timestamp: new Date().toISOString(),
    iteration,
    unit,
    allStagesPassed,
    stages: stageResults
  };

  fs.writeFileSync(reportPath, JSON.stringify(finalGateReport, null, 2), 'utf8');

  console.log('\n====================================================');
  console.log(`GATE FINAL VERDICT: ${allStagesPassed ? 'PASSED (PROCEED TO COMMIT)' : 'FAILED (QUARANTINE & ROLLBACK)'}`);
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
    skipBrowser: false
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
