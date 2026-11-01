/**
 * @file score.mjs
 * Multi-dimensional rubric scoring engine for UI_EVOLVE harness.
 */

export const RUBRIC_WEIGHTS = {
  visualDesign: 0.25,
  responsiveness: 0.20,
  accessibility: 0.25,
  codeQuality: 0.15,
  behavioralParity: 0.15
};

/**
 * Evaluates the 5 rubric dimensions based on quality gate stages and diagnostic reports.
 * Supports both signatures:
 *   - calculateScores(gateReport, a11yReport, criticReport)
 *   - calculateScores({ gateReport, axeReport, a11yReport, criticReport })
 *
 * @param {object} gateReportOrParams
 * @param {object} [a11yReportArg]
 * @param {object} [criticReportArg]
 * @returns {object} Calculated scores breakdown
 */
export function calculateScores(gateReportOrParams = {}, a11yReportArg = null, criticReportArg = null) {
  let gateReport = {};
  let a11yReport = {};
  let criticReport = {};

  // Support both object params and positional arguments
  if (a11yReportArg !== null || criticReportArg !== null || gateReportOrParams.stages || gateReportOrParams.allStagesPassed !== undefined) {
    gateReport = gateReportOrParams || {};
    a11yReport = a11yReportArg || {};
    criticReport = criticReportArg || {};
  } else if (gateReportOrParams && typeof gateReportOrParams === 'object') {
    gateReport = gateReportOrParams.gateReport || {};
    a11yReport = gateReportOrParams.a11yReport || gateReportOrParams.axeReport || {};
    criticReport = gateReportOrParams.criticReport || {};
  }

  const stages = gateReport.stages || {};
  const stage1 = stages.stage1_syntax || gateReport.stage1_syntax || gateReport.syntaxChecks || {};
  const stage2 = stages.stage2_security || gateReport.stage2_security || gateReport.hermeticCheck || {};
  const stage3 = stages.stage3_parity || gateReport.stage3_parity || gateReport.apiTests || {};
  const stage4 = stages.stage4_browser || gateReport.stage4_browser || gateReport.browserChecks || {};
  const stage5 = stages.stage5_diff || gateReport.stage5_diff || gateReport.visualDiff || {};

  // 1. Behavioral Parity & Invariants (Weight: 0.15)
  // Reflects stage3_parity.apiPassed / stage3_parity.apiTotal and parity errors
  let parityScore = 100;
  if (stage3.apiTotal !== undefined && stage3.apiTotal > 0) {
    const passed = Number(stage3.apiPassed) || 0;
    const total = Number(stage3.apiTotal) || 69;
    parityScore = Math.round((passed / total) * 100);
  } else if (stage3.passed === false) {
    parityScore = 0;
  }
  if (Array.isArray(stage3.errors) && stage3.errors.length > 0) {
    const nonApiErrors = stage3.errors.filter(e => e.type !== 'API_PARITY_FAILURE');
    parityScore = Math.max(0, parityScore - (nonApiErrors.length * 20));
  }
  if (stage3.passed === false && parityScore > 80) {
    parityScore = 80;
  }
  parityScore = Math.max(0, Math.min(100, parityScore));

  // 2. Code Quality & Ponytail Simplicity (Weight: 0.15)
  // Reflects stage1_syntax.passed and stage2_security.passed
  let codeScore = 100;
  if (stage1.passed === false) {
    const syntaxErrCount = Array.isArray(stage1.errors) && stage1.errors.length > 0 ? stage1.errors.length : 1;
    codeScore -= Math.min(50, 25 * syntaxErrCount);
  }
  if (stage2.passed === false) {
    const secErrCount = Array.isArray(stage2.errors) && stage2.errors.length > 0 ? stage2.errors.length : 1;
    codeScore -= Math.min(50, 25 * secErrCount);
  }
  codeScore = Math.max(0, Math.min(100, codeScore));

  // 3. Accessibility & WCAG 2.2 AA (Weight: 0.25)
  // Reflects stage4_browser.criticalViolations and stage4_browser.seriousViolations
  let a11yScore = 100;
  const criticalCount = stage4.criticalViolations ?? a11yReport.criticalViolations ?? (
    Array.isArray(a11yReport.violations) ? a11yReport.violations.filter(v => v.impact === 'critical').length : 0
  );
  const seriousCount = stage4.seriousViolations ?? a11yReport.seriousViolations ?? (
    Array.isArray(a11yReport.violations) ? a11yReport.violations.filter(v => v.impact === 'serious').length : 0
  );
  const moderateCount = Array.isArray(a11yReport.violations)
    ? a11yReport.violations.filter(v => v.impact === 'moderate').length
    : 0;

  a11yScore -= (criticalCount * 25);
  a11yScore -= (seriousCount * 15);
  a11yScore -= (moderateCount * 5);

  if (stage4.passed === false && criticalCount === 0 && seriousCount === 0) {
    a11yScore -= 20;
  }
  a11yScore = Math.max(0, Math.min(100, a11yScore));

  // 4. Multi-Viewport Responsiveness (Weight: 0.20)
  // Reflects stage4_browser.overflows
  let respScore = 100;
  const overflows = stage4.overflows ?? a11yReport.totalOverflows ?? 0;
  if (overflows > 0) {
    respScore -= (overflows * 25);
  }
  if (stage4.passed === false && overflows === 0) {
    const hasOverflowError = Array.isArray(stage4.errors) && stage4.errors.some(e => e.type === 'HORIZONTAL_OVERFLOW');
    if (hasOverflowError) respScore -= 35;
  }
  respScore = Math.max(0, Math.min(100, respScore));

  // 5. Visual Design & System (Weight: 0.25)
  // Reflects stage5_diff and criticReport if available
  let visualScore = 100;
  if (stage5.passed === false) {
    const diffErrCount = Array.isArray(stage5.errors) && stage5.errors.length > 0 ? stage5.errors.length : 1;
    visualScore -= Math.min(50, 30 * diffErrCount);
  }
  if (criticReport) {
    if (typeof criticReport.visualScore === 'number') {
      visualScore = Math.min(visualScore, criticReport.visualScore);
    } else if (Array.isArray(criticReport.defects)) {
      const s1Count = criticReport.defects.filter(d => d.severity === 'S1').length;
      const s2Count = criticReport.defects.filter(d => d.severity === 'S2').length;
      visualScore -= (s1Count * 15 + s2Count * 10);
    }
  }
  visualScore = Math.max(0, Math.min(100, visualScore));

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
      responsiveness: { score: respScore, weight: RUBRIC_WEIGHTS.responsiveness, overflows },
      accessibility: {
        score: a11yScore,
        weight: RUBRIC_WEIGHTS.accessibility,
        criticalViolations: criticalCount,
        seriousViolations: seriousCount
      },
      codeQuality: { score: codeScore, weight: RUBRIC_WEIGHTS.codeQuality },
      behavioralParity: {
        score: parityScore,
        weight: RUBRIC_WEIGHTS.behavioralParity,
        apiPassed: stage3.apiPassed ?? 69,
        apiTotal: stage3.apiTotal ?? 69
      }
    }
  };
}
