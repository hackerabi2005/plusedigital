import fs from 'node:fs';
import path from 'node:path';

const content = fs.readFileSync('UI_EVOLVE.md', 'utf8');

const targetFiles = [
  { needle: '15.1 loop.mjs', name: 'loop.mjs' },
  { needle: '15.2 gate.mjs', name: 'gate.mjs' },
  { needle: '15.3 revert.mjs', name: 'revert.mjs' },
  { needle: '15.4 score.mjs', name: 'score.mjs' },
  { needle: '15.5 capture.mjs', name: 'capture.mjs' },
  { needle: '15.6 diff.mjs', name: 'diff.mjs' },
  { needle: '15.7 .claude/hooks/guard.mjs', name: 'guard.mjs' },
  { needle: '15.8 .claude/agents/ui-critic.md', name: 'ui-critic.md' },
  { needle: '15.9 .claude/settings.json', name: 'settings.json' },
  { needle: 'Template 1: Bootstrap Prompt', name: 'BOOTSTRAP_PROMPT.md' },
  { needle: 'Template 2: Focus Unit Iteration Prompt', name: 'FOCUS_UNIT_PROMPT.md' },
  { needle: 'Template 3: Curiosity Engine Exploration Prompt', name: 'CURIOSITY_PROMPT.md' },
  { needle: 'Template 4: Remediation Prompt', name: 'REMEDIATION_PROMPT.md' }
];

console.log('--- Code Block Extraction & Facade Audit ---');

for (const tf of targetFiles) {
  const pos = content.indexOf(tf.needle);
  if (pos === -1) {
    console.error(`ERROR: Needle "${tf.needle}" not found in UI_EVOLVE.md`);
    continue;
  }
  const sub = content.substring(pos);
  const blockMatch = sub.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
  if (!blockMatch) {
    console.error(`ERROR: No code block found after needle "${tf.needle}"`);
    continue;
  }
  const code = blockMatch[1];
  const lines = code.split(/\r?\n/);
  
  // Check for facade patterns:
  // 1. NotImplemented
  // 2. return true / return false / return {} / return 0 alone in function
  // 3. Stub functions: function xyz() {}
  const stubRegex = /function\s+([a-zA-Z0-9_$]+)\s*\([^)]*\)\s*\{\s*(?:\/\/[^\n]*)?\s*\}/g;
  const notImplementedRegex = /NotImplemented|not\s+implemented|to\s+be\s+implemented|dummy|mock/i;
  
  const stubs = [];
  let m;
  while ((m = stubRegex.exec(code)) !== null) {
    stubs.push(m[1]);
  }

  const notImplementedMatches = [];
  lines.forEach((line, lidx) => {
    if (notImplementedRegex.test(line)) {
      notImplementedMatches.push({ line: lidx + 1, text: line.trim() });
    }
  });

  console.log(`[${tf.name}] Chars: ${code.length}, Lines: ${lines.length}, Empty Functions: ${stubs.length}, NI Matches: ${notImplementedMatches.length}`);
  if (stubs.length > 0) {
    console.log(`  Stubs found:`, stubs);
  }
  if (notImplementedMatches.length > 0) {
    console.log(`  Not implemented patterns:`, notImplementedMatches);
  }
}
