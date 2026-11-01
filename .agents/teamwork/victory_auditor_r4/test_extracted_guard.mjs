import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

const startIdx = lines.findIndex(l => l.includes('## 15.7 .claude/hooks/guard.mjs'));
if (startIdx === -1) throw new Error('15.7 header not found');

let codeStart = -1;
for (let i = startIdx; i < lines.length; i++) {
  if (lines[i].trim().startsWith('```')) {
    codeStart = i + 1;
    break;
  }
}

let codeEnd = -1;
for (let i = codeStart; i < lines.length; i++) {
  if (lines[i].trim() === '```') {
    codeEnd = i;
    break;
  }
}

console.log(`Extracting lines ${codeStart} to ${codeEnd} (${codeEnd - codeStart} lines)`);
const code = lines.slice(codeStart, codeEnd).join('\n');

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_guard.mjs');
fs.writeFileSync(outPath, code, 'utf8');

// Run extracted guard.mjs --selftest
const selftestRes = spawnSync(process.execPath, [outPath, '--selftest'], { encoding: 'utf8' });
console.log('Extracted guard.mjs --selftest exit code:', selftestRes.status);
const passMatch = selftestRes.stdout.match(/Self-Test Results:\s*(\d+)\s*PASSED,\s*(\d+)\s*FAILED/);
if (passMatch) {
  console.log(`Passed: ${passMatch[1]}, Failed: ${passMatch[2]}`);
  if (parseInt(passMatch[2], 10) !== 0 || parseInt(passMatch[1], 10) !== 37) {
    throw new Error('Selftest failed or did not match expected 37 tests');
  }
} else {
  throw new Error('Selftest output missing summary');
}

console.log('EXTRACTED GUARD.MJS VERIFIED 100% CLEAN AND COMPLIANT (37/37 PASS)!');
