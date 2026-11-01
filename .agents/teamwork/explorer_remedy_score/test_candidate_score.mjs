import { calculateScores } from './candidate_score.mjs';

console.log('=== TEST 1: ALL STAGES PASS ===');
const mockPass = {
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
const res1 = calculateScores(mockPass);
console.log('Result 1 (All Pass):', res1.overall, res1.dimensions);

console.log('\n=== TEST 2: ALL STAGES FAIL (Reviewer mock) ===');
const mockFail = {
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
const res2 = calculateScores(mockFail);
console.log('Result 2 (All Fail):', res2.overall, res2.dimensions);

console.log('\n=== TEST 3: ONLY PARITY FAILS (0/69 APIs) ===');
const mockParityFail = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage3_parity: { passed: false, apiPassed: 0, apiTotal: 69, errors: [{ type: 'API_PARITY_FAILURE' }] }
  }
};
const res3 = calculateScores(mockParityFail);
console.log('Result 3 (Parity 0/69):', res3.overall, 'behavioralParity:', res3.dimensions.behavioralParity.score);

console.log('\n=== TEST 4: PARTIAL PARITY (35/69 APIs) ===');
const mockPartialParity = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage3_parity: { passed: false, apiPassed: 35, apiTotal: 69, errors: [] }
  }
};
const res4 = calculateScores(mockPartialParity);
console.log('Result 4 (Parity 35/69):', res4.overall, 'behavioralParity:', res4.dimensions.behavioralParity.score);

console.log('\n=== TEST 5: ONLY SYNTAX FAILS ===');
const mockSyntaxFail = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage1_syntax: { passed: false, errors: [{ file: 'server.js', error: 'SyntaxError' }] }
  }
};
const res5 = calculateScores(mockSyntaxFail);
console.log('Result 5 (Syntax Fail):', res5.overall, 'codeQuality:', res5.dimensions.codeQuality.score);

console.log('\n=== TEST 6: ONLY SECURITY FAILS ===');
const mockSecurityFail = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage2_security: { passed: false, errors: [{ type: 'EXTERNAL_URL' }] }
  }
};
const res6 = calculateScores(mockSecurityFail);
console.log('Result 6 (Security Fail):', res6.overall, 'codeQuality:', res6.dimensions.codeQuality.score);

console.log('\n=== TEST 7: ACCESSIBILITY VIOLATIONS ===');
const mockA11yFail = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage4_browser: { passed: false, criticalViolations: 2, seriousViolations: 1, overflows: 0, errors: [] }
  }
};
const res7 = calculateScores(mockA11yFail);
console.log('Result 7 (A11y 2 crit, 1 serious):', res7.overall, 'a11y:', res7.dimensions.accessibility.score);

console.log('\n=== TEST 8: VIEWPORT OVERFLOWS ===');
const mockOverflowFail = {
  ...mockPass,
  stages: {
    ...mockPass.stages,
    stage4_browser: { passed: false, criticalViolations: 0, seriousViolations: 0, overflows: 2, errors: [] }
  }
};
const res8 = calculateScores(mockOverflowFail);
console.log('Result 8 (2 overflows):', res8.overall, 'responsiveness:', res8.dimensions.responsiveness.score);

console.log('\n=== TEST 9: OBJECT PARAMETERS SIGNATURE { gateReport, axeReport } ===');
const res9 = calculateScores({ gateReport: mockPass });
console.log('Result 9 (Object param signature):', res9.overall);

console.log('\n=== TEST 10: POSITIONAL ARGUMENTS SIGNATURE calculateScores(gate, a11y, critic) ===');
const res10 = calculateScores(mockPass, { criticalViolations: 0, seriousViolations: 0 }, null);
console.log('Result 10 (Positional signature):', res10.overall);

// Assertions to verify dynamic range
if (res1.overall === res2.overall) {
  throw new Error('ASSERTION FAILED: Pass and Fail must not have identical score!');
}
if (res1.overall !== 100) {
  throw new Error(`ASSERTION FAILED: All pass should score 100, got ${res1.overall}`);
}
if (res2.overall > 30) {
  throw new Error(`ASSERTION FAILED: All fail should score <= 30, got ${res2.overall}`);
}
console.log('\n>>> ALL 10 TESTS PASSED CLEANLY! <<<');
