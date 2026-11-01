import fs from 'node:fs';

const content = fs.readFileSync('UI_EVOLVE.md', 'utf8');

const targetFiles = [
  { needle: '15.1 loop.mjs', name: 'loop.mjs' },
  { needle: '15.2 gate.mjs', name: 'gate.mjs' },
  { needle: '15.3 revert.mjs', name: 'revert.mjs' },
  { needle: '15.4 score.mjs', name: 'score.mjs' },
  { needle: '15.5 capture.mjs', name: 'capture.mjs' },
  { needle: '15.6 diff.mjs', name: 'diff.mjs' },
  { needle: '15.7 .claude/hooks/guard.mjs', name: 'guard.mjs' }
];

for (const tf of targetFiles) {
  const pos = content.indexOf(tf.needle);
  const sub = content.substring(pos);
  const blockMatch = sub.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
  const code = blockMatch[1];
  console.log(`\n======================================================`);
  console.log(`FILE: ${tf.name}`);
  console.log(`======================================================`);
  
  // Find all function declarations / arrow functions / classes
  const fnMatches = code.match(/(?:async\s+)?function\s+([a-zA-Z0-9_$]+)|(?:const|let|var)\s+([a-zA-Z0-9_$]+)\s*=\s*(?:async\s*)?\([^)]*\)\s*=>/g);
  console.log('Defined Functions/Handlers:', fnMatches ? fnMatches.slice(0, 15) : 'None');
  
  // Look for imports and dependencies
  const importMatches = code.match(/import\s+[^;]+from\s+['"][^'"]+['"]/g);
  console.log('Imports:', importMatches);
}
