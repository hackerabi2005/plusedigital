const fs = require('fs');
const path = require('path');

function getAllFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

const allFiles = getAllFiles('docs/ui-upgrade');

const patterns = [
  { name: 'SSN', regex: /\b\d{3}-\d{2}-\d{4}\b/g },
  { name: 'Private Key', regex: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'AWS Key', regex: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'Generic Secret/Key Assignment', regex: /(api_key|apikey|secret_key|private_key|password|passwd|token)\s*[:=]\s*['"][A-Za-z0-9_\-\.]{8,}['"]/gi },
  { name: 'Email Address', regex: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,7}\b/g },
  { name: 'Phone Number (US)', regex: /\b(?:\+?1[-. ]?)?\(?([0-9]{3})\)?[-. ]?([0-9]{3})[-. ]?([0-9]{4})\b/g },
  { name: 'Phone Number (India/intl 10-digit)', regex: /\b[6-9]\d{9}\b/g }
];

console.log('Scanning ' + allFiles.length + ' files in docs/ui-upgrade...');

let findings = [];

allFiles.forEach(file => {
  const text = fs.readFileSync(file, 'utf8');
  patterns.forEach(p => {
    let match;
    p.regex.lastIndex = 0;
    while ((match = p.regex.exec(text)) !== null) {
      findings.push({ file: file, type: p.name, match: match[0], index: match.index });
    }
  });
});

console.log('Total findings:', findings.length);
findings.forEach(f => {
  console.log(`[FLAG] ${f.type} in ${f.file}: ${f.match}`);
});
