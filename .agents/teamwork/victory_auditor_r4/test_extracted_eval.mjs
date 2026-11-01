import fs from 'node:fs';
import path from 'node:path';

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_score.mjs');
const scoreMod = await import('./extracted_score.mjs');

console.log('Exported methods:', Object.keys(scoreMod));

// Test 1: All pass
const allPass = scoreMod.calculateScores({
  stages: {
    stage1_syntax: { passed: true },
    stage2_security: { passed: true },
    stage3_parity: { passed: true, apiPassed: 69, apiTotal: 69 },
    stage4_browser: { passed: true, overflows: 0, criticalViolations: 0, seriousViolations: 0 },
    stage5_diff: { passed: true }
  }
});
console.log('All Pass Composite Score:', allPass.overall);
if (allPass.overall !== 100) throw new Error(`Expected 100, got ${allPass.overall}`);

// Test 2: All fail
const allFail = scoreMod.calculateScores({
  stages: {
    stage1_syntax: { passed: false, errorCount: 5 },
    stage2_security: { passed: false, violationsCount: 2 },
    stage3_parity: { passed: false, apiPassed: 0, apiTotal: 69, errors: ['err'] },
    stage4_browser: { passed: false, overflows: 3, criticalViolations: 5, seriousViolations: 4 },
    stage5_diff: { passed: false }
  }
});
console.log('All Fail Composite Score:', allFail.overall);
if (allFail.overall >= 50) throw new Error(`Expected < 50, got ${allFail.overall}`);

// Test 3: Partial Parity
const partial = scoreMod.calculateScores({
  stages: {
    stage1_syntax: { passed: true },
    stage2_security: { passed: true },
    stage3_parity: { passed: false, apiPassed: 35, apiTotal: 69, errors: [] },
    stage4_browser: { passed: true, overflows: 0 },
    stage5_diff: { passed: true }
  }
});
console.log('Partial Parity Behavioral Parity Dimension:', partial.dimensions.behavioralParity.score);
if (partial.dimensions.behavioralParity.score !== 51) {
  throw new Error(`Expected 51, got ${partial.dimensions.behavioralParity.score}`);
}

console.log('EXTRACTED SCORE.MJS VERIFIED 100% CLEAN AND FUNCTIONAL!');
