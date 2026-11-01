import { runQualityGate } from './extracted/gate.mjs';
import { calculateScores } from './extracted/score.mjs';

// Simulate a gate report produced by gate.mjs
const mockGateReportFromGate = {
  timestamp: new Date().toISOString(),
  iteration: 1,
  unit: 'TEST',
  allStagesPassed: true,
  stages: {
    stage1_syntax: { passed: true, errors: [] },
    stage2_security: { passed: true, errors: [] },
    stage3_parity: { passed: true, apiPassed: 69, apiTotal: 69, errors: [] },
    stage4_browser: { passed: true, criticalViolations: 0, seriousViolations: 0, overflows: 0, errors: [] },
    stage5_diff: { passed: true, errors: [] }
  }
};

const scores1 = calculateScores({ gateReport: mockGateReportFromGate });
console.log('Scores when all stages PASSED in gate.mjs:', scores1);

// Now simulate when all stages FAILED in gate.mjs
const mockGateReportFailed = {
  timestamp: new Date().toISOString(),
  iteration: 1,
  unit: 'TEST',
  allStagesPassed: false,
  stages: {
    stage1_syntax: { passed: false, errors: [{ file: 'server.js', error: 'syntax err' }] },
    stage2_security: { passed: false, errors: [{ type: 'EXTERNAL_URL' }] },
    stage3_parity: { passed: false, apiPassed: 0, apiTotal: 69, errors: [] },
    stage4_browser: { passed: false, criticalViolations: 10, seriousViolations: 10, overflows: 5, errors: [] },
    stage5_diff: { passed: false, errors: [{ type: 'VISUAL_REGRESSION' }] }
  }
};

const scores2 = calculateScores({ gateReport: mockGateReportFailed });
console.log('Scores when all stages FAILED in gate.mjs:', scores2);
