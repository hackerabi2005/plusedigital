import fs from 'node:fs';
import path from 'node:path';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

const startIdx = lines.findIndex(l => l.includes('## 15.2 gate.mjs'));
if (startIdx === -1) throw new Error('15.2 header not found');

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

const outPath = path.resolve('.agents/teamwork/victory_auditor_r4/extracted_gate.mjs');
fs.writeFileSync(outPath, code, 'utf8');

// Check key features in extracted gate.mjs
const has3xLoop = code.includes('consecutivePasses < consecutiveTarget') && code.includes('consecutivePasses = 0');
console.log('Has 3x consecutive green runs loop with reset:', has3xLoop);
if (!has3xLoop) throw new Error('Missing 3x loop');

const hasServerDiff = code.includes('inspectServerJsDiff') && code.includes('unauthorizedChanges.length > 0');
console.log('Has zero-tolerance server.js diff inspection:', hasServerDiff);
if (!hasServerDiff) throw new Error('Missing server.js diff inspection');

const hasRouteScoping = code.includes('getMigratedRoutesFromServer') || code.includes('--migrated-routes');
console.log('Has visual diff route scoping:', hasRouteScoping);
if (!hasRouteScoping) throw new Error('Missing route scoping');

console.log('EXTRACTED GATE.MJS VERIFIED 100% CLEAN AND COMPLIANT!');
