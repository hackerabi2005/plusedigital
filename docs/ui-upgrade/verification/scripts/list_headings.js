const fs = require('fs');
const path = require('path');

const pagesDir = 'cleaned-pages';
const files = fs.readdirSync(pagesDir).filter(f => f.endsWith('.html'));

files.forEach(f => {
  const content = fs.readFileSync(path.join(pagesDir, f), 'utf8');
  const headings = content.match(/<h[1-6]\b[^>]*>.*?<\/h[1-6]>/gis) || [];
  console.log('=== ' + f + ' (' + headings.length + ' headings) ===');
  headings.slice(0, 5).forEach(h => console.log('  ' + h.replace(/\s+/g, ' ').substring(0, 80)));
});
