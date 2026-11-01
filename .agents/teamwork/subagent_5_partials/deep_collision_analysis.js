const fs = require('fs');
const path = require('path');

const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'partials_audit_data.json'), 'utf8'));

console.log('=== SUMMARY OF ALL 24 PARTIALS ===');
let totalLines = 0;
let totalBytes = 0;
let totalInlineStyles = 0;
let totalStyleBlocks = 0;
let totalImportant = 0;

const idOccurrences = {};
const classOccurrences = {};

for (const [file, m] of Object.entries(data)) {
  totalLines += m.lines;
  totalBytes += m.bytes;
  totalInlineStyles += m.inlineStylesCount;
  totalStyleBlocks += m.styleBlocksCount;
  totalImportant += m.importantCount;

  // Track ID occurrences
  m.ids.forEach(item => {
    if (!idOccurrences[item.id]) idOccurrences[item.id] = [];
    idOccurrences[item.id].push({ file, line: item.line });
  });

  // Track Class occurrences
  m.classes.forEach(c => {
    if (!classOccurrences[c]) classOccurrences[c] = [];
    classOccurrences[c].push(file);
  });
}

console.log(`Total Partials: 24`);
console.log(`Total Lines: ${totalLines}`);
console.log(`Total Bytes: ${totalBytes}`);
console.log(`Total Style Blocks: ${totalStyleBlocks}`);
console.log(`Total Inline Styles: ${totalInlineStyles}`);
console.log(`Total !important instances: ${totalImportant}`);

console.log('\n=== DUPLICATE IDs ACROSS MULTIPLE PARTIALS ===');
const multiId = Object.entries(idOccurrences).filter(([id, locs]) => locs.length > 1);
multiId.forEach(([id, locs]) => {
  const fileSet = new Set(locs.map(l => l.file));
  if (fileSet.size > 1) {
    console.log(`ID "#${id}" appears across ${fileSet.size} partials (${locs.length} total occurrences):`);
    locs.forEach(l => console.log(`   - ${l.file}:${l.line}`));
  }
});

console.log('\n=== DUPLICATE IDs WITHIN THE SAME PARTIAL ===');
for (const [file, m] of Object.entries(data)) {
  const counts = {};
  m.ids.forEach(item => {
    counts[item.id] = (counts[item.id] || 0) + 1;
  });
  const dupes = Object.entries(counts).filter(([id, cnt]) => cnt > 1);
  if (dupes.length > 0) {
    console.log(`${file} has duplicate IDs within itself:`);
    dupes.forEach(([id, cnt]) => console.log(`   - #${id} x${cnt}`));
  }
}

console.log('\n=== Z-INDEX VALUES DETECTED IN PARTIALS ===');
for (const [file, m] of Object.entries(data)) {
  if (m.zIndexMatches.length > 0) {
    console.log(`${file}:`);
    m.zIndexMatches.forEach(z => console.log(`   line ${z.line}: z-index: ${z.val}`));
  }
}

console.log('\n=== EMBEDDED <style> BLOCKS IN PARTIALS ===');
for (const [file, m] of Object.entries(data)) {
  if (m.styleBlocksCount > 0) {
    console.log(`${file} has ${m.styleBlocksCount} <style> tag(s):`);
    m.styleBlocks.forEach((b, idx) => {
      console.log(`   Block ${idx + 1} (lines ${b.startLine}-${b.endLine}):`);
      const snippet = b.cssText.trim().split('\n').slice(0, 5).join('\n   ');
      console.log(`   ${snippet}...`);
    });
  }
}

console.log('\n=== NOTABLE INLINE STYLES OVERRIDES & !important ===');
for (const [file, m] of Object.entries(data)) {
  if (m.importantCount > 0) {
    console.log(`${file} has ${m.importantCount} line(s) with !important:`);
    m.importantMatches.slice(0, 5).forEach(im => console.log(`   line ${im.line}: ${im.content.substring(0, 100)}`));
  }
}
