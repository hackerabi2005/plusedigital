const fs = require('fs');
const path = require('path');

const PARTIALS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/cleaned-partials');
const CSS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/captured-public-assets/Content');

const files = fs.readdirSync(PARTIALS_DIR).filter(f => f.endsWith('.html'));

console.log(`Found ${files.length} partial files in ${PARTIALS_DIR}:`);
files.forEach((f, idx) => console.log(`${idx + 1}. ${f}`));

const partialMetrics = {};

for (const file of files) {
  const fullPath = path.join(PARTIALS_DIR, file);
  const content = fs.readFileSync(fullPath, 'utf8');
  const lines = content.split('\n');

  // Extract <style> blocks
  const styleBlocks = [];
  const styleRegex = /<style\b[^>]*>([\s\S]*?)<\/style>/gi;
  let match;
  while ((match = styleRegex.exec(content)) !== null) {
    const startIdx = match.index;
    const endIdx = styleRegex.lastIndex;
    const startLine = content.substring(0, startIdx).split('\n').length;
    const endLine = content.substring(0, endIdx).split('\n').length;
    styleBlocks.push({
      startLine,
      endLine,
      cssText: match[1]
    });
  }

  // Extract inline styles
  const inlineStyles = [];
  const inlineRegex = /style\s*=\s*["']([^"']*)["']/gi;
  lines.forEach((line, lineIdx) => {
    let m;
    while ((m = inlineRegex.exec(line)) !== null) {
      inlineStyles.push({
        line: lineIdx + 1,
        style: m[1]
      });
    }
  });

  // Extract classes
  const classes = new Set();
  const classRegex = /class\s*=\s*["']([^"']*)["']/gi;
  lines.forEach((line) => {
    let m;
    while ((m = classRegex.exec(line)) !== null) {
      m[1].split(/\s+/).filter(Boolean).forEach(c => classes.add(c));
    }
  });

  // Extract IDs
  const ids = [];
  const idRegex = /id\s*=\s*["']([^"']*)["']/gi;
  lines.forEach((line, lineIdx) => {
    let m;
    while ((m = idRegex.exec(line)) !== null) {
      ids.push({ id: m[1], line: lineIdx + 1 });
    }
  });

  // Check for z-index
  const zIndexMatches = [];
  const zRegex = /z-index\s*:\s*([^;!"]+)/gi;
  lines.forEach((line, lineIdx) => {
    let m;
    while ((m = zRegex.exec(line)) !== null) {
      zIndexMatches.push({ line: lineIdx + 1, val: m[1].trim() });
    }
  });

  // Check for !important
  const importantMatches = [];
  lines.forEach((line, lineIdx) => {
    if (line.includes('!important')) {
      importantMatches.push({ line: lineIdx + 1, content: line.trim() });
    }
  });

  partialMetrics[file] = {
    lines: lines.length,
    bytes: Buffer.byteLength(content, 'utf8'),
    styleBlocksCount: styleBlocks.length,
    styleBlocks,
    inlineStylesCount: inlineStyles.length,
    inlineStyles,
    classesCount: classes.size,
    classes: Array.from(classes),
    idsCount: ids.length,
    ids,
    zIndexMatches,
    importantCount: importantMatches.length,
    importantMatches
  };
}

fs.writeFileSync(
  path.resolve(__dirname, 'partials_audit_data.json'),
  JSON.stringify(partialMetrics, null, 2)
);

console.log('\nAudit data generated successfully.');
