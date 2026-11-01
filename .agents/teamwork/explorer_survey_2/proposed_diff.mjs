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
  --baseline-dir <dir>    Path to baseline screenshots directory (default: screenshots/baseline)
  --current-dir <dir>     Path to current screenshots directory (default: screenshots/current)
  --diff-dir <dir>        Path to output diff overlay images (default: screenshots/diffs)
  --threshold <num>       Pixelmatch matching threshold 0.0 - 1.0 (default: 0.1)
  --max-mismatch <pct>    Maximum allowable mismatch percentage for pass (default: 1.0)
  --report-file <path>    Output path for visual diff report (default: visual_diff_report.json)
  --help, -h              Show this help message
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
 * Main Visual Regression Diff Runner
 */
export async function runVisualDiff(options = {}) {
  const baselineDir = path.resolve(process.cwd(), options.baselineDir || 'screenshots/baseline');
  const currentDir = path.resolve(process.cwd(), options.currentDir || 'screenshots/current');
  const diffDir = path.resolve(process.cwd(), options.diffDir || 'screenshots/diffs');
  const threshold = options.threshold !== undefined ? parseFloat(options.threshold) : 0.1;
  const maxMismatch = options.maxMismatch !== undefined ? parseFloat(options.maxMismatch) : 1.0;
  const reportPath = path.resolve(process.cwd(), options.reportFile || 'visual_diff_report.json');

  console.log('====================================================');
  console.log(' VISUAL REGRESSION DIFF ENGINE (PIXELMATCH / PNGJS) ');
  console.log('====================================================');
  console.log(`Baseline Dir:   ${baselineDir}`);
  console.log(`Current Dir:    ${currentDir}`);
  console.log(`Diff Output:    ${diffDir}`);
  console.log(`Threshold:      ${threshold}`);
  console.log(`Max Mismatch:   ${maxMismatch}%\n`);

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
    const diffOutputPath = path.join(diffDir, file.replace(/\.png$/, '_diff.png'));

    const currentBuffer = fs.readFileSync(currentPath);
    const currentHash = computeHash(currentBuffer);

    if (!fs.existsSync(baselinePath)) {
      console.log(`  [NEW]  ${file.padEnd(30)} (No baseline file; newly added screen)`);
      comparisons.push({
        file,
        status: 'NEW',
        mismatchPercent: 0,
        baselineExists: false,
        passed: true
      });
      passedCount++;
      continue;
    }

    const baselineBuffer = fs.readFileSync(baselinePath);
    const baselineHash = computeHash(baselineBuffer);

    // Fast path: bitwise identical
    if (currentHash === baselineHash) {
      console.log(`  [PASS] ${file.padEnd(30)} (100% bitwise identical, 0.00% mismatch)`);
      comparisons.push({
        file,
        status: 'IDENTICAL',
        mismatchPercent: 0.0,
        baselineExists: true,
        passed: true
      });
      passedCount++;
      continue;
    }

    // Pixel-level diff if libraries are loaded
    if (hasNativeLibs) {
      try {
        const img1 = PNG.sync.read(baselineBuffer);
        const img2 = PNG.sync.read(currentBuffer);

        const width = Math.max(img1.width, img2.width);
        const height = Math.max(img1.height, img2.height);

        // Prepare padded canvases if dimensions differ
        const paddedImg1 = new PNG({ width, height });
        const paddedImg2 = new PNG({ width, height });
        PNG.bitblt(img1, paddedImg1, 0, 0, img1.width, img1.height, 0, 0);
        PNG.bitblt(img2, paddedImg2, 0, 0, img2.width, img2.height, 0, 0);

        const diffPng = new PNG({ width, height });

        const mismatchedPixels = pixelmatch(
          paddedImg1.data,
          paddedImg2.data,
          diffPng.data,
          width,
          height,
          { threshold, includeAA: true }
        );

        const totalPixels = width * height;
        const mismatchPercent = parseFloat(((mismatchedPixels / totalPixels) * 100).toFixed(2));
        const passed = mismatchPercent <= maxMismatch;

        // Write diff overlay PNG
        fs.writeFileSync(diffOutputPath, PNG.sync.write(diffPng));

        const statusLabel = passed ? '[PASS]' : '[DIFF]';
        console.log(`  ${statusLabel} ${file.padEnd(30)} ${mismatchPercent}% mismatch (${mismatchedPixels} px) -> ${path.basename(diffOutputPath)}`);

        comparisons.push({
          file,
          status: passed ? 'PASS' : 'REGRESSION',
          mismatchPercent,
          mismatchedPixels,
          totalPixels,
          diffFile: path.basename(diffOutputPath),
          passed
        });

        if (passed) passedCount++;
        else failedCount++;
      } catch (diffErr) {
        console.warn(`  [WARN] ${file.padEnd(30)} Pixelmatch error: ${diffErr.message}`);
        comparisons.push({ file, status: 'ERROR', error: diffErr.message, passed: false });
        failedCount++;
      }
    } else {
      // Fallback structural difference
      const sizeDelta = Math.abs(currentBuffer.length - baselineBuffer.length);
      const estDiffPercent = parseFloat(((sizeDelta / Math.max(baselineBuffer.length, 1)) * 100).toFixed(2));
      const passed = estDiffPercent <= (maxMismatch * 5); // Approximate buffer tolerance

      const statusLabel = passed ? '[PASS]' : '[DIFF]';
      console.log(`  ${statusLabel} ${file.padEnd(30)} Size delta: ${sizeDelta} bytes (~${estDiffPercent}% buffer variance)`);

      comparisons.push({
        file,
        status: passed ? 'PASS' : 'SIZE_DIFF',
        mismatchPercent: estDiffPercent,
        sizeDelta,
        passed
      });

      if (passed) passedCount++;
      else failedCount++;
    }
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
    if (args[i] === '--baseline-dir' && args[i + 1]) {
      options.baselineDir = args[i + 1];
      i++;
    } else if (args[i] === '--current-dir' && args[i + 1]) {
      options.currentDir = args[i + 1];
      i++;
    } else if (args[i] === '--diff-dir' && args[i + 1]) {
      options.diffDir = args[i + 1];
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
