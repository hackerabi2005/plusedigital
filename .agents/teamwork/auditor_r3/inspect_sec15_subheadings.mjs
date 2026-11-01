import fs from 'node:fs';

const content = fs.readFileSync('UI_EVOLVE.md', 'utf8');
const lines = content.split(/\r?\n/);
let inSec15 = false;

lines.forEach((l, idx) => {
  if (/^#\s*§15/.test(l)) {
    inSec15 = true;
  }
  if (inSec15 && /^##+\s*/.test(l)) {
    console.log(`Line ${(idx + 1).toString().padStart(5)}: ${l}`);
  }
});
