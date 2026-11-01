const fs = require('fs');
const path = require('path');

function scanDir(dir) {
  let results = [];
  const files = fs.readdirSync(dir);
  for (const f of files) {
    const full = path.join(dir, f);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(scanDir(full));
    } else {
      results.push(full);
    }
  }
  return results;
}

const allFiles = scanDir('docs/ui-upgrade');
console.log('Scanning files:', allFiles.length);

const secretPatterns = [
  /password\s*[:=]\s*["'][^"']+["']/i,
  /api[_-]?key\s*[:=]\s*["'][^"']+["']/i,
  /secret[_-]?key\s*[:=]\s*["'][^"']+["']/i,
  /bearer\s+[a-zA-Z0-9_\-\.]{20,}/i,
  /AKIA[0-9A-Z]{16}/,
  /ghp_[0-9a-zA-Z]{36}/
];

let secretMatches = 0;
for (const file of allFiles) {
  const content = fs.readFileSync(file, 'utf8');
  for (const pat of secretPatterns) {
    const match = content.match(pat);
    if (match) {
      console.log(`Potential secret in ${file}: ${match[0]}`);
      secretMatches++;
    }
  }
}
console.log('Total secret matches:', secretMatches);
