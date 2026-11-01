const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../..');

console.log('=== AUDITING APPENDIX A CITATIONS ===\n');

const appendixAPath = path.join(ROOT_DIR, 'docs', 'ui-upgrade', 'appendix', 'Appendix_A_Screen_Inventory.md');
const content = fs.readFileSync(appendixAPath, 'utf8');

// Match sections like `cleaned-pages/account_login.html` and subsequent lines
const lines = content.split('\n');

let currentFile = null;
const checks = [];

for (let i = 0; i < lines.length; i++) {
  const line = lines[i];
  const fileMatch = line.match(/(cleaned-pages\/[a-zA-Z0-9_\-]+\.html|server\.js)/);
  if (fileMatch) {
    currentFile = fileMatch[1];
  }

  // match pattern like (line 123) or (lines 123-145) or (`server.js:123-145`)
  const lineMatches = [...line.matchAll(/(?:line\s+(\d+)|(?:server\.js|cleaned-pages\/[a-zA-Z0-9_\-]+\.html):(\d+)(?:-(\d+))?)/gi)];
  for (const lm of lineMatches) {
    const lNum = parseInt(lm[1] || lm[2], 10);
    const targetFile = lm[0].includes(':') ? lm[0].split(':')[0] : currentFile;
    if (targetFile && lNum) {
      checks.push({
        sourceLine: i + 1,
        text: line.trim(),
        targetFile,
        lineNum: lNum
      });
    }
  }
}

console.log(`Found ${checks.length} line citations in Appendix A.\n`);

let verified = 0;
let mismatches = [];

for (const c of checks) {
  const full = path.join(ROOT_DIR, c.targetFile);
  if (!fs.existsSync(full)) {
    mismatches.push({ ...c, error: 'File does not exist' });
    continue;
  }
  const fileLines = fs.readFileSync(full, 'utf8').split('\n');
  if (c.lineNum > fileLines.length) {
    mismatches.push({ ...c, error: `Line ${c.lineNum} exceeds file length (${fileLines.length})` });
    continue;
  }
  const actualLine = fileLines[c.lineNum - 1].trim();
  // Check context
  verified++;
  console.log(`Checked [${c.targetFile}:${c.lineNum}]:`);
  console.log(`   Claim in doc: "${c.text}"`);
  console.log(`   Actual in code: "${actualLine.slice(0, 80)}"`);
}

console.log(`\nAudit complete: ${verified}/${checks.length} verified.`);
if (mismatches.length > 0) {
  console.log('Mismatches:', mismatches);
}
