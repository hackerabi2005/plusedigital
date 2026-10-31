const fs = require('fs');
const path = require('path');

const pagesDir = 'cleaned-pages';
const files = fs.readdirSync(pagesDir).filter(f => f.endsWith('.html'));

files.forEach(f => {
  const content = fs.readFileSync(path.join(pagesDir, f), 'utf8');
  if (f === 'account_login.html') {
    const startIdx = content.indexOf('<div class="login-section">');
    console.log(f, 'start:', startIdx);
    return;
  }
  const m = content.match(/<div[^>]*class=["'][^"']*content-wrapper[^"']*["'][^>]*>/i);
  if (!m) {
    console.log(f, 'NO WRAPPER');
    return;
  }
  const startIdx = m.index;
  let depth = 0;
  let endIdx = -1;
  const tagRegex = /<\/?div\b[^>]*>/gi;
  tagRegex.lastIndex = startIdx;
  let tagMatch;
  while ((tagMatch = tagRegex.exec(content)) !== null) {
    if (tagMatch[0].startsWith('</')) {
      depth--;
      if (depth === 0) {
        endIdx = tagMatch.index;
        break;
      }
    } else if (!tagMatch[0].endsWith('/>')) {
      depth++;
    }
  }
  const startLine = content.substring(0, startIdx).split('\n').length;
  const endLine = endIdx !== -1 ? content.substring(0, endIdx).split('\n').length : -1;
  console.log(f.padEnd(26), 'startLine:', String(startLine).padEnd(6), 'endLine:', String(endLine).padEnd(6), 'totalLines:', content.split('\n').length);
});
