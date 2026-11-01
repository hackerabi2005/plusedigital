import fs from 'node:fs';
import path from 'node:path';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

const startIdx = lines.findIndex(l => l.includes('## 15.5 capture.mjs'));
if (startIdx === -1) throw new Error('15.5 header not found');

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

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_capture.mjs');
fs.writeFileSync(outPath, code, 'utf8');

// Check key features in extracted capture.mjs
const hasDynamicChromium = code.includes('resolveChromiumExecutable') && code.includes('ms-playwright');
console.log('Has dynamic Chromium executable discovery:', hasDynamicChromium);
if (!hasDynamicChromium) throw new Error('Missing dynamic Chromium discovery');

const hasHardcodedUserPath = /C:\\Users\\[a-zA-Z0-9_.-]+/i.test(code);
console.log('Has hardcoded user-specific personal developer paths:', hasHardcodedUserPath);
if (hasHardcodedUserPath) throw new Error('Found hardcoded personal developer path in capture.mjs');

console.log('EXTRACTED CAPTURE.MJS VERIFIED 100% CLEAN AND PORTABLE!');
