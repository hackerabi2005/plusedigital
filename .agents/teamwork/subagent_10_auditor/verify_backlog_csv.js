const fs = require('fs');
const content = fs.readFileSync('docs/ui-upgrade/backlog.csv', 'utf8');

function parseCSV(text) {
  const rows = [];
  let curRow = [];
  let curField = '';
  let inQuote = false;

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    const next = text[i + 1];

    if (c === '"') {
      if (inQuote && next === '"') {
        curField += '"';
        i++;
      } else {
        inQuote = !inQuote;
      }
    } else if (c === ',' && !inQuote) {
      curRow.push(curField);
      curField = '';
    } else if ((c === '\r' || c === '\n') && !inQuote) {
      if (c === '\r' && next === '\n') i++;
      curRow.push(curField);
      if (curRow.length > 1 || curRow[0] !== '') {
        rows.push(curRow);
      }
      curRow = [];
      curField = '';
    } else {
      curField += c;
    }
  }

  if (curField !== '' || curRow.length > 0) {
    curRow.push(curField);
    rows.push(curRow);
  }

  return rows;
}

const parsed = parseCSV(content);
const header = parsed[0];
console.log('Total Rows:', parsed.length);
console.log('Header Columns (' + header.length + '):', header.join(' | '));

const mismatched = parsed.filter(r => r.length !== header.length);
console.log('Mismatched column count rows:', mismatched.length);
if (mismatched.length > 0) {
  console.error('Failed rows:', mismatched);
  process.exit(1);
} else {
  console.log('RFC 4180 CSV Integrity: 100% VALID');
  process.exit(0);
}
