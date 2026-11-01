const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '../../..');

function analyzeInlineStyles(dirs) {
  let totalStyleTags = 0;
  let totalInlineAttributes = 0;
  const styleTagDetails = [];
  const inlineAttrDetails = [];
  const propertyUsage = {};
  const perFileStats = {};

  dirs.forEach(dirName => {
    const dirPath = path.join(repoRoot, dirName);
    if (!fs.existsSync(dirPath)) return;
    const files = fs.readdirSync(dirPath).filter(f => f.endsWith('.html'));

    files.forEach(f => {
      const filePath = path.join(dirPath, f);
      const relPath = path.relative(repoRoot, filePath).replace(/\\/g, '/');
      const content = fs.readFileSync(filePath, 'utf8');
      const lines = content.split('\n');

      let fileStyleTags = 0;
      let fileInlineAttrs = 0;

      // Find <style> tags with line numbers
      let inStyleTag = false;
      let styleStartLine = 0;
      let styleBuffer = [];

      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lineNum = i + 1;

        if (line.includes('<style')) {
          inStyleTag = true;
          styleStartLine = lineNum;
          styleBuffer = [line];
          if (line.includes('</style>')) {
            inStyleTag = false;
            totalStyleTags++;
            fileStyleTags++;
            styleTagDetails.push({
              file: relPath,
              startLine: styleStartLine,
              endLine: lineNum,
              snippet: styleBuffer.join('\n').substring(0, 150)
            });
            styleBuffer = [];
          }
        } else if (inStyleTag) {
          styleBuffer.push(line);
          if (line.includes('</style>')) {
            inStyleTag = false;
            totalStyleTags++;
            fileStyleTags++;
            styleTagDetails.push({
              file: relPath,
              startLine: styleStartLine,
              endLine: lineNum,
              snippet: styleBuffer.join('\n').substring(0, 150)
            });
            styleBuffer = [];
          }
        }

        // Find style="..." attributes
        const attrMatches = line.matchAll(/\bstyle\s*=\s*(["'])(.*?)\1/gi);
        for (const match of attrMatches) {
          totalInlineAttributes++;
          fileInlineAttrs++;
          const styleVal = match[2];
          inlineAttrDetails.push({
            file: relPath,
            line: lineNum,
            style: styleVal
          });
          // Count properties
          const decls = styleVal.split(';').map(d => d.trim()).filter(Boolean);
          decls.forEach(d => {
            const prop = d.split(':')[0].trim().toLowerCase();
            if (prop) {
              propertyUsage[prop] = (propertyUsage[prop] || 0) + 1;
            }
          });
        }
      }

      perFileStats[relPath] = {
        styleTags: fileStyleTags,
        inlineAttrs: fileInlineAttrs
      };
    });
  });

  return {
    totalStyleTags,
    totalInlineAttributes,
    styleTagDetails,
    inlineAttrDetails,
    propertyUsage,
    perFileStats
  };
}

const cleanedAnalysis = analyzeInlineStyles(['cleaned-pages', 'cleaned-partials']);
console.log('=== CLEANED PAGES & PARTIALS INLINE STYLE AUDIT ===');
console.log('Total <style> tags:', cleanedAnalysis.totalStyleTags);
console.log('Total inline style="..." attributes:', cleanedAnalysis.totalInlineAttributes);
console.log('\nTop 15 inline CSS properties used:');
Object.entries(cleanedAnalysis.propertyUsage)
  .sort((a, b) => b[1] - a[1])
  .slice(0, 15)
  .forEach(([p, c]) => console.log(`  ${p}: ${c} instances`));

console.log('\nPer-file inline style counts:');
Object.entries(cleanedAnalysis.perFileStats)
  .sort((a, b) => b[1].inlineAttrs - a[1].inlineAttrs)
  .forEach(([f, s]) => console.log(`  ${f}: ${s.inlineAttrs} inline styles, ${s.styleTags} <style> tags`));

console.log('\nAll <style> tags in cleaned pages & partials:');
cleanedAnalysis.styleTagDetails.forEach(s => {
  console.log(`  ${s.file}:${s.startLine}-${s.endLine}`);
});

// Also check captured-pages
const capturedAnalysis = analyzeInlineStyles(['captured-pages', 'captured-partials']);
console.log('\n=== CAPTURED PAGES & PARTIALS INLINE STYLE AUDIT ===');
console.log('Total <style> tags in captured:', capturedAnalysis.totalStyleTags);
console.log('Total inline style="..." in captured:', capturedAnalysis.totalInlineAttributes);
