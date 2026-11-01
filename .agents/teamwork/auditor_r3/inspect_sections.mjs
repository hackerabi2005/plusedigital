import fs from 'node:fs';

const content = fs.readFileSync('UI_EVOLVE.md', 'utf8');
const lines = content.split(/\r?\n/);
const sections = [];

lines.forEach((l, idx) => {
  if (/^#{1,3}\s*§\d+/.test(l)) {
    sections.push({ line: idx + 1, header: l });
  }
});

for (let i = 0; i < sections.length; i++) {
  const nextLine = (i < sections.length - 1) ? sections[i + 1].line : lines.length;
  console.log(`${sections[i].header.padEnd(80)} | Lines ${sections[i].line}-${nextLine} (${nextLine - sections[i].line} lines)`);
}
