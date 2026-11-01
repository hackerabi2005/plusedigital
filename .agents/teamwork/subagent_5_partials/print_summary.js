const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'detailed_partials_breakdown.json'), 'utf8'));

console.log('Index | Template | Lines | Bytes | Styles | Inlines | z-index | !imp | PseudoInClass');
console.log('---|---|---|---|---|---|---|---|---');
data.forEach(p => {
  console.log(`${p.index} | \`${p.file}\` | ${p.lineCount} | ${p.byteSize} | ${p.styleBlocks.length} | ${p.inlineStyles.length} | ${p.zIndexes.length} | ${p.importants.length} | ${p.pseudoClassInClassAttribute.length}`);
});
