import fs from 'node:fs';
import path from 'node:path';

const content = fs.readFileSync('c:\\Users\\Abish\\Desktop\\REA\\UI_EVOLVE.md', 'utf8');
const sec15Idx = content.search(/^#{1,3}\s*(?:§|Section\s*)?\s*15[\.\:\s\—\-]/im);
if (sec15Idx === -1) {
  console.error('Section 15 not found!');
  process.exit(1);
}
const sec15Content = content.substring(sec15Idx);

const harnessFiles = [
  { path: 'loop.mjs' },
  { path: 'gate.mjs' },
  { path: 'revert.mjs' },
  { path: 'score.mjs' },
  { path: 'capture.mjs' },
  { path: 'diff.mjs' },
  { path: '.claude/hooks/guard.mjs' },
  { path: '.claude/agents/ui-critic.md' },
  { path: '.claude/settings.json' }
];

const targetDir = 'c:\\Users\\Abish\\Desktop\\REA\\.agents\\teamwork\\reviewer_harness_r3\\extracted';
fs.mkdirSync(targetDir, { recursive: true });

for (const hf of harnessFiles) {
  const needle = path.basename(hf.path);
  const headerRegex = new RegExp(`##\\s*15\\.[0-9]+[^\\n]*${needle.replace('.', '\\.')}`, 'i');
  const match = sec15Content.match(headerRegex);
  const pos = match ? match.index : sec15Content.indexOf(needle);
  if (pos === -1) {
    console.error(`Missing: ${hf.path}`);
    continue;
  }
  const chunk = sec15Content.substring(pos);
  const blockMatch = chunk.match(/```(?:[a-zA-Z0-9_-]+)?\r?\n([\s\S]*?)\r?\n```/);
  if (!blockMatch) {
    console.error(`No block for: ${hf.path}`);
    continue;
  }
  const outPath = path.join(targetDir, hf.path);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, blockMatch[1], 'utf8');
  console.log(`Extracted: ${hf.path} (${blockMatch[1].length} bytes)`);
}
