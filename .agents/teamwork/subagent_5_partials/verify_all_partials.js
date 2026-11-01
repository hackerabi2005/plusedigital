const fs = require('fs');
const path = require('path');

const PARTIALS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/cleaned-partials');
const files = fs.readdirSync(PARTIALS_DIR).filter(f => f.endsWith('.html')).sort();

console.log('Total files verified:', files.length);

const results = [];

files.forEach((file, idx) => {
  const filePath = path.join(PARTIALS_DIR, file);
  const content = fs.readFileSync(filePath, 'utf8');
  const lines = content.split('\n');

  // Verify key components
  const hasStyleBlock = /<style\b[^>]*>/i.test(content);
  const inlineStylesCount = (content.match(/style\s*=\s*["'][^"']*["']/gi) || []).length;
  const importantCount = (content.match(/!important/g) || []).length;
  const zIndexMatches = content.match(/z-index\s*:\s*[^;!"']+/gi) || [];

  results.push({
    file,
    idx: idx + 1,
    lines: lines.length,
    bytes: Buffer.byteLength(content, 'utf8'),
    hasStyleBlock,
    inlineStylesCount,
    importantCount,
    zIndexes: zIndexMatches.map(z => z.trim())
  });
});

console.log(JSON.stringify(results, null, 2));
