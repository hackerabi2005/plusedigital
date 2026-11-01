#!/usr/bin/env node
/**
 * @file diff.mjs
 * @description Visual regression diff engine for UI_EVOLVE harness.
 * Compares baseline screenshots with current screenshots using pixelmatch and pngjs.
 * Computes pixel mismatch percentages and generates visual diff overlay images.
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
  } catch (err) {
    // Dependency not yet installed
  }

  try {
    const pngjs = await import('pngjs');
    PNG = pngjs.PNG || pngjs.default?.PNG;
  } catch (err) {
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