#!/usr/bin/env node
/**
 * @file score.mjs
 * @description Multi-dimensional rubric scoring engine for UI_EVOLVE harness.
 * Evaluates Visual Design, Responsiveness, Accessibility (WCAG 2.2 AA),
 * Code Quality, and Behavioral Parity. Computes score deltas and updates
 * `SCORES.json` atomically.
 */

import process from 'node:process';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Default weights per rubric dimension
 */
export const RUBRIC_WEIGHTS = {
  visualDesign: 0.25,
  responsiveness: 0.20,
  accessibility: 0.25,
  codeQuality: 0.15,
  behavioralParity: 0.15
};

/**
 * Print CLI Help
 */
function printHelp() {
  console.log(`
Usage: node score.mjs [options]

Multi-Dimensional Rubric Scoring Engine & SCORES.json Updater

Options:
  --iteration <N>         Current iteration number (default: 1)
  --scores-file <path>    Path to SCORES.json (default: SCORES.json)
  --gate-report <path>    Path to gate_report.json (default: gate_report.json)
  --axe-report <path>     Path to accessibility_report.json (default: accessibility_report.json)
  --target <score>        Target overall passing score threshold (default: 95)
  --dry-run               Calculate and print score without saving to SCORES.json
  --help, -h              Show this help message
`);
}

/**
 * Safely parse JSON from a file, returning null if missing or invalid.
 * @param {string} filePath
 * @returns {object|null}
 */
function readJsonSafe(filePath) {
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf8');
      return JSON.parse(content);
    }
  } catch (err) {
    // Ignore read errors
  }
  return null;
}

/**
 * Evaluates the 5 dimensions based on available test reports and repo inspection.
 * @param {object} params
 * @returns {object} Calculated scores breakdown
 */
export function calculateScores(params = {}) {
  const gateReport = params.gateReport || {};
  const axeReport = params.axeReport || {};

  // 1. Visual Design & Aesthetics (0 - 100, Weight 25%)
  let visualScore = 75; // Baseline
  if (gateReport.visualDiff && gateReport.visualDiff.passed) {
    visualScore += 15;
  }
  if (gateReport.hasSemanticTokens) {
    visualScore += 10;
  }
  if (gateReport.visualDiff && gateReport.visualDiff.mismatchPercent > 5.0) {
    visualScore -= 20;
  }
  visualScore = Math.max(0, Math.min(100, visualScore));

  // 2. Responsiveness & Multi-Density (0 - 100, Weight 20%)
  let respScore = 70; // Baseline
  if (gateReport.overflowChecks) {
    const hasOverflow = gateReport.overflowChecks.failedRoutes && gateReport.overflowChecks.failedRoutes.length > 0;
    if (hasOverflow) {
      respScore -= 35;
    } else {
      respScore += 25;
    }
  } else {
    respScore += 15;
  }
  if (gateReport.touchTargets && gateReport.touchTargets.passed) {
    respScore += 10;
  }
  respScore = Math.max(0, Math.min(100, respScore));

  // 3. Accessibility (WCAG 2.2 AA) (0 - 100, Weight 25%)
  let a11yScore = 70; // Baseline
  const violations = axeReport.violations || [];
  const criticalCount = violations.filter(v => v.impact === 'critical').length;
  const seriousCount = violations.filter(v => v.impact === 'serious').length;
  const moderateCount = violations.filter(v => v.impact === 'moderate').length;

  a11yScore -= (criticalCount * 20);
  a11yScore -= (seriousCount * 10);
  a11yScore -= (moderateCount * 5);

  if (criticalCount === 0 && seriousCount === 0) {
    a11yScore += 25;
  }
  if (gateReport.a11yHeadings && gateReport.a11yHeadings.passed) {
    a11yScore += 5;
  }
  a11yScore = Math.max(0, Math.min(100, a11yScore));

  // 4. Code Quality & Maintainability (0 - 100, Weight 15%)
  let codeScore = 80; // Baseline
  if (gateReport.syntaxChecks && !gateReport.syntaxChecks.passed) {
    codeScore -= 40;
  }
  if (gateReport.hermeticCheck && gateReport.hermeticCheck.passed) {
    codeScore += 10;
  } else if (gateReport.hermeticCheck && !gateReport.hermeticCheck.passed) {
    codeScore -= 30;
  }
  if (gateReport.consoleErrors && gateReport.consoleErrors.length > 0) {
    codeScore -= 15;
  } else {
    codeScore += 10;
  }
  codeScore = Math.max(0, Math.min(100, codeScore));

  // 5. Behavioral & Contract Parity (0 - 100, Weight 15%)
  let parityScore = 100; // Baseline
  if (gateReport.apiTests) {
    const passed = gateReport.apiTests.passed || 0;
    const total = gateReport.apiTests.total || 69;
    parityScore = Math.round((passed / total) * 100);
  }
  if (gateReport.navigationChecks && !gateReport.navigationChecks.passed) {
    parityScore = Math.max(0, parityScore - 25);
  }
  parityScore = Math.max(0, Math.min(100, parityScore));

  // Compute Weighted Overall Score
  const overall = Math.round(
    (visualScore * RUBRIC_WEIGHTS.visualDesign) +
    (respScore * RUBRIC_WEIGHTS.responsiveness) +
    (a11yScore * RUBRIC_WEIGHTS.accessibility) +
    (codeScore * RUBRIC_WEIGHTS.codeQuality) +
    (parityScore * RUBRIC_WEIGHTS.behavioralParity)
  );

  return {
    overall,
    dimensions: {
      visualDesign: { score: visualScore, weight: RUBRIC_WEIGHTS.visualDesign },
      responsiveness: { score: respScore, weight: RUBRIC_WEIGHTS.responsiveness },
      accessibility: { score: a11yScore, weight: RUBRIC_WEIGHTS.accessibility, criticalViolations: criticalCount, seriousViolations: seriousCount },
      codeQuality: { score: codeScore, weight: RUBRIC_WEIGHTS.codeQuality },
      behavioralParity: { score: parityScore, weight: RUBRIC_WEIGHTS.behavioralParity }
    }
  };
}

/**
 * Atomically updates SCORES.json
 */
export async function updateScores(options = {}) {
  const iteration = options.iteration || 1;
  const scoresPath = path.resolve(process.cwd(), options.scoresFile || 'SCORES.json');
  const gateReportPath = path.resolve(process.cwd(), options.gateReport || 'gate_report.json');
  const axeReportPath = path.resolve(process.cwd(), options.axeReport || 'accessibility_report.json');
  const targetThreshold = options.target || 95;
  const dryRun = Boolean(options.dryRun);

  const existingScores = readJsonSafe(scoresPath) || {
    target_score: targetThreshold,
    current_iteration: 0,
    overall_score: 0,
    history: []
  };

  const gateReport = readJsonSafe(gateReportPath) || {};
  const axeReport = readJsonSafe(axeReportPath) || {};

  const currentResult = calculateScores({ gateReport, axeReport });
  const prevOverall = existingScores.overall_score || 0;
  const delta = currentResult.overall - prevOverall;
  const deltaFormatted = delta >= 0 ? `+${delta}` : `${delta}`;

  console.log('====================================================');
  console.log(` RUBRIC EVALUATION & SCORECARD (Iteration ${iteration}) `);
  console.log('====================================================');
  console.log(`Visual Design & Aesthetics:     ${currentResult.dimensions.visualDesign.score}/100 (wt: 25%)`);
  console.log(`Responsiveness & Multi-Density: ${currentResult.dimensions.responsiveness.score}/100 (wt: 20%)`);
  console.log(`Accessibility (WCAG 2.2 AA):    ${currentResult.dimensions.accessibility.score}/100 (wt: 25%)`);
  console.log(`Code Quality & Maintainability: ${currentResult.dimensions.codeQuality.score}/100 (wt: 15%)`);
  console.log(`Behavioral & Contract Parity:   ${currentResult.dimensions.behavioralParity.score}/100 (wt: 15%)`);
  console.log('----------------------------------------------------');
  console.log(`OVERALL SCORE:                  ${currentResult.overall}/100 [Delta: ${deltaFormatted}]`);
  console.log(`TARGET THRESHOLD:               ${targetThreshold}/100`);
  console.log(`STATUS:                         ${currentResult.overall >= targetThreshold ? 'TARGET ACHIEVED (DONE)' : 'IN PROGRESS'}`);
  console.log('====================================================\n');

  if (dryRun) {
    console.log('[DRY-RUN] Calculated scores displayed above; SCORES.json not modified.');
    return currentResult;
  }

  // Update history
  const historyEntry = {
    iteration,
    timestamp: new Date().toISOString(),
    overall_score: currentResult.overall,
    delta: delta,
    dimensions: currentResult.dimensions
  };

  const updatedScoresData = {
    schema_version: '2.0.0',
    target_score: targetThreshold,
    current_iteration: iteration,
    overall_score: currentResult.overall,
    last_updated: new Date().toISOString(),
    dimensions: currentResult.dimensions,
    history: [
      ...(existingScores.history || []).filter(h => h.iteration !== iteration),
      historyEntry
    ]
  };

  // Atomic write via temp file
  const tmpPath = `${scoresPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(updatedScoresData, null, 2), 'utf8');
  fs.renameSync(tmpPath, scoresPath);

  console.log(`[SAVED] Atomically updated ${scoresPath}`);
  return updatedScoresData;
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
    scoresFile: 'SCORES.json',
    gateReport: 'gate_report.json',
    axeReport: 'accessibility_report.json',
    target: 95,
    dryRun: false
  };

  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--iteration' && args[i + 1]) {
      options.iteration = parseInt(args[i + 1], 10) || 1;
      i++;
    } else if (args[i] === '--scores-file' && args[i + 1]) {
      options.scoresFile = args[i + 1];
      i++;
    } else if (args[i] === '--gate-report' && args[i + 1]) {
      options.gateReport = args[i + 1];
      i++;
    } else if (args[i] === '--axe-report' && args[i + 1]) {
      options.axeReport = args[i + 1];
      i++;
    } else if (args[i] === '--target' && args[i + 1]) {
      options.target = parseInt(args[i + 1], 10) || 95;
      i++;
    } else if (args[i] === '--dry-run') {
      options.dryRun = true;
    }
  }

  try {
    await updateScores(options);
    process.exit(0);
  } catch (err) {
    console.error('[FATAL SCORE ERROR]', err.message);
    process.exit(1);
  }
}

if (process.argv[1] && process.argv[1].endsWith('score.mjs')) {
  main();
}
