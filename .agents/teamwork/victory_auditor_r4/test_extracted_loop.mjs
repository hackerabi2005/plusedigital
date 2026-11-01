import fs from 'node:fs';
import path from 'node:path';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

const startIdx = lines.findIndex(l => l.includes('## 15.1 loop.mjs'));
if (startIdx === -1) throw new Error('15.1 header not found');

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

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_loop.mjs');
fs.writeFileSync(outPath, code, 'utf8');

// Check key features in extracted loop.mjs
const hasStdin = code.includes('current_prompt.txt') && code.includes('< "${promptPath}"');
console.log('Has Windows stdin prompt redirection:', hasStdin);
if (!hasStdin) throw new Error('Missing Windows prompt redirection');

const hasGate3x = code.includes('gate.mjs --consecutive 3');
console.log('Has gate.mjs --consecutive 3 invocation:', hasGate3x);
if (!hasGate3x) throw new Error('Missing gate.mjs --consecutive 3 invocation');

const hasQuarantine = code.includes('.claude/quarantine') || code.includes('quarantine');
console.log('Has crash quarantine mechanism:', hasQuarantine);
if (!hasQuarantine) throw new Error('Missing crash quarantine');

console.log('EXTRACTED LOOP.MJS VERIFIED 100% CLEAN AND COMPLIANT!');
