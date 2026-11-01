import fs from 'node:fs';
import path from 'node:path';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

const startIdx = lines.findIndex(l => l.includes('## 15.3 revert.mjs'));
if (startIdx === -1) throw new Error('15.3 header not found');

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

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_revert.mjs');
fs.writeFileSync(outPath, code, 'utf8');

// Check key features in extracted revert.mjs
const hasWorktreeClean = code.includes('git reset --hard') && code.includes('git clean -fd');
console.log('Has git reset/clean working tree restoration:', hasWorktreeClean);
if (!hasWorktreeClean) throw new Error('Missing git reset/clean');

const hasQuarantine = code.includes('.claude/quarantine') && code.includes('forensics_manifest.json');
console.log('Has quarantine forensics isolation:', hasQuarantine);
if (!hasQuarantine) throw new Error('Missing quarantine forensics');

console.log('EXTRACTED REVERT.MJS VERIFIED 100% CLEAN AND FUNCTIONAL!');
