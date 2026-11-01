import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const content = fs.readFileSync('UI_EVOLVE.md', 'utf8');
const stagingDir = path.resolve('.agents/teamwork/auditor_r3/extracted');
fs.mkdirSync(stagingDir, { recursive: true });

const targetFiles = [
  { needle: '15.1 loop.mjs', relPath: 'loop.mjs', type: 'mjs' },
  { needle: '15.2 gate.mjs', relPath: 'gate.mjs', type: 'mjs' },
  { needle: '15.3 revert.mjs', relPath: 'revert.mjs', type: 'mjs' },
  { needle: '15.4 score.mjs', relPath: 'score.mjs', type: 'mjs' },
  { needle: '15.5 capture.mjs', relPath: 'capture.mjs', type: 'mjs' },
  { needle: '15.6 diff.mjs', relPath: 'diff.mjs', type: 'mjs' },
  { needle: '15.7 .claude/hooks/guard.mjs', relPath: '.claude/hooks/guard.mjs', type: 'mjs' },
  { needle: '15.8 .claude/agents/ui-critic.md', relPath: '.claude/agents/ui-critic.md', type: 'md' },
  { needle: '15.9 .claude/settings.json', relPath: '.claude/settings.json', type: 'json' }
];

console.log('Extracting §15 files to', stagingDir);

for (const tf of targetFiles) {
  const pos = content.indexOf(tf.needle);
  if (pos === -1) {
    console.error(`ERROR: Needle "${tf.needle}" not found`);
    continue;
  }
  const sub = content.substring(pos);
  const blockMatch = sub.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
  if (!blockMatch) {
    console.error(`ERROR: No code block for "${tf.needle}"`);
    continue;
  }
  const code = blockMatch[1];
  const outPath = path.join(stagingDir, tf.relPath);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, code, 'utf8');
  console.log(`Extracted: ${tf.relPath} (${code.length} chars, ${code.split(/\r?\n/).length} lines)`);
}

console.log('\n--- Independent Syntax & Execution Checks ---');

for (const tf of targetFiles) {
  const filePath = path.join(stagingDir, tf.relPath);
  if (tf.type === 'mjs') {
    const checkRes = spawnSync(process.execPath, ['--check', filePath], { encoding: 'utf8' });
    if (checkRes.status === 0) {
      console.log(`[PASS node --check] ${tf.relPath}`);
    } else {
      console.error(`[FAIL node --check] ${tf.relPath}:\n${checkRes.stderr}`);
    }
  } else if (tf.type === 'json') {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      console.log(`[PASS JSON.parse]   ${tf.relPath} (keys: ${Object.keys(parsed).join(', ')})`);
    } catch (e) {
      console.error(`[FAIL JSON.parse]   ${tf.relPath}: ${e.message}`);
    }
  } else if (tf.type === 'md') {
    const txt = fs.readFileSync(filePath, 'utf8');
    console.log(`[PASS Markdown]     ${tf.relPath} (${txt.length} chars)`);
  }
}

// Now test guard.mjs --selftest directly
console.log('\n--- Running guard.mjs --selftest directly ---');
const guardPath = path.join(stagingDir, '.claude/hooks/guard.mjs');
const guardSelftest = spawnSync(process.execPath, [guardPath, '--selftest'], { encoding: 'utf8' });
console.log(guardSelftest.stdout.trim());
if (guardSelftest.stderr) console.error('Stderr:', guardSelftest.stderr);
console.log('Guard selftest exit code:', guardSelftest.status);

// Now test CLI --help on all executable scripts
console.log('\n--- Testing CLI --help flags ---');
const scriptsWithHelp = ['loop.mjs', 'gate.mjs', 'revert.mjs', 'score.mjs', 'capture.mjs', 'diff.mjs'];
for (const s of scriptsWithHelp) {
  const sp = path.join(stagingDir, s);
  const helpRes = spawnSync(process.execPath, [sp, '--help'], { encoding: 'utf8' });
  const firstLine = (helpRes.stdout || '').split(/\r?\n/)[0];
  console.log(`[--help test] ${s.padEnd(15)} -> Exit: ${helpRes.status}, First line: "${firstLine}"`);
}
