const fs = require('fs');
const path = require('path');

const PARTIALS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/cleaned-partials');
const CSS_DIR = path.resolve('c:/Users/Abish/Desktop/REA/captured-public-assets/Content');

const cssFiles = [
  'Site_min.css',
  'bootstrap/css/AdminLTE.css',
  'bootstrap/css/bootstrap.css',
  'assets/bootstrap-material-design.css',
  'assets/fullcalendar.css'
];

// Let's load the CSS files and check how classes from partials are defined in CSS files
const cssContents = {};
cssFiles.forEach(cf => {
  const p = path.join(CSS_DIR, cf);
  if (fs.existsSync(p)) {
    cssContents[cf] = fs.readFileSync(p, 'utf8');
  }
});

const data = JSON.parse(fs.readFileSync(path.resolve(__dirname, 'detailed_partials_breakdown.json'), 'utf8'));

// Check each partial's style blocks
console.log('=== DETAILED EMBEDDED STYLE BLOCKS IN PARTIALS ===');
data.forEach(p => {
  if (p.styleBlocks.length > 0) {
    console.log(`\n--- ${p.file} (${p.styleBlocks.length} style blocks) ---`);
    p.styleBlocks.forEach((sb, idx) => {
      console.log(`Block ${idx + 1} (lines ${sb.startLine}-${sb.endLine}):`);
      console.log(sb.content.trim());
    });
  }
});

// Check pseudo class in class attribute
console.log('\n=== PSEUDO CLASS IN CLASS ATTRIBUTES (SYNTAX ERRORS) ===');
data.forEach(p => {
  if (p.pseudoClassInClassAttribute.length > 0) {
    console.log(`${p.file}:`);
    p.pseudoClassInClassAttribute.forEach(pc => {
      console.log(`  Line ${pc.line}: class="${pc.className}"`);
    });
  }
});

// Check z-index declarations in partials
console.log('\n=== Z-INDEX DECLARATIONS IN PARTIALS ===');
data.forEach(p => {
  if (p.zIndexes.length > 0) {
    console.log(`${p.file}:`);
    p.zIndexes.forEach(zi => {
      console.log(`  Line ${zi.line}: ${zi.val}`);
    });
  }
});

// Check modals in partials
console.log('\n=== MODALS IN PARTIALS ===');
data.forEach(p => {
  if (p.modals.length > 0) {
    console.log(`${p.file}:`);
    p.modals.forEach(m => {
      console.log(`  Line ${m.line}: ${m.snippet}`);
    });
  }
});
