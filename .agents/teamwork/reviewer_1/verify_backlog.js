const fs = require('fs');

const content = fs.readFileSync('docs/ui-upgrade/backlog.csv', 'utf8');
const lines = content.trim().split(/\r?\n/);

console.log('--- RFC 4180 Column Count Check ---');
lines.forEach((l, idx) => {
  const parts = [];
  let cur = '', inQ = false;
  for (let i = 0; i < l.length; i++) {
    const c = l[i];
    if (c === '"') {
      if (inQ && l[i+1] === '"') { cur += '"'; i++; }
      else { inQ = !inQ; }
    } else if (c === ',' && !inQ) {
      parts.push(cur);
      cur = '';
    } else {
      cur += c;
    }
  }
  parts.push(cur);
  if (parts.length !== 9) {
    console.log(`Line ${idx+1} has ${parts.length} columns (expected 9): "${l}"`);
  }
});
