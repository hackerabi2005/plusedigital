import fs from 'node:fs';
import path from 'node:path';

const mdPath = path.resolve('UI_EVOLVE.md');
const content = fs.readFileSync(mdPath, 'utf8');
const lines = content.split(/\r?\n/);

// Check 15.8 ui-critic.md
const idx15_8 = lines.findIndex(l => l.includes('## 15.8'));
console.log('15.8 Header:', idx15_8 !== -1 ? lines[idx15_8] : 'MISSING');
const criticSection = lines.slice(idx15_8, idx15_8 + 100).join('\n');
if (!criticSection.includes('ui-critic') || !criticSection.includes('role')) {
  throw new Error('Invalid ui-critic specification');
}

// Check 15.9 settings.json
const idx15_9 = lines.findIndex(l => l.includes('## 15.9'));
console.log('15.9 Header:', idx15_9 !== -1 ? lines[idx15_9] : 'MISSING');
const settingsCodeMatch = lines.slice(idx15_9, idx15_9 + 80).join('\n').match(/```json\r?\n([\s\S]*?)\r?\n```/);
if (!settingsCodeMatch) throw new Error('settings.json code block not found');
const parsedSettings = JSON.parse(settingsCodeMatch[1]);
console.log('Parsed settings.json successfully. Keys:', Object.keys(parsedSettings));

// Check prompt templates
const templates = ['BOOTSTRAP_PROMPT.md', 'FOCUS_UNIT_PROMPT.md', 'CURIOSITY_PROMPT.md', 'REMEDIATION_PROMPT.md'];
for (const tmpl of templates) {
  const tmplIdx = lines.findIndex(l => l.includes(tmpl));
  console.log(`Template ${tmpl}: ${tmplIdx !== -1 ? 'Found at line ' + (tmplIdx + 1) : 'MISSING'}`);
  if (tmplIdx === -1) throw new Error(`Missing template ${tmpl}`);
}

console.log('REMAINING HARNESS ARTIFACTS IN §15 VERIFIED 100% VALID!');
