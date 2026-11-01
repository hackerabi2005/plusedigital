const fs = require('fs');
const path = require('path');

const root = 'c:\\Users\\Abish\\Desktop\\REA';
const pagesDir = path.join(root, 'cleaned-pages');
const partialsDir = path.join(root, 'cleaned-partials');

const pages = fs.readdirSync(pagesDir).filter(f => f.endsWith('.html'));
const partials = fs.readdirSync(partialsDir).filter(f => f.endsWith('.html'));

console.log('--- 1. SEMANTIC CHECKS ON 16 PAGES ---');
let totalH1 = 0;
let totalMain = 0;
let totalSkip = 0;
let lockedPages = 0;
let totalImgs = 0;
let missingAltImgs = 0;

pages.forEach(f => {
  const c = fs.readFileSync(path.join(pagesDir, f), 'utf8');
  const h1 = (c.match(/<h1[\s>]/gi) || []).length;
  const main = (c.match(/<main[\s>]/gi) || []).length;
  const skip = /skip/i.test(c) && /content/i.test(c);
  const locked = /user-scalable\s*=\s*no/i.test(c) || /maximum-scale\s*=\s*1(\.0)?/i.test(c);
  
  if (h1 > 0) totalH1++;
  if (main > 0) totalMain++;
  if (skip) totalSkip++;
  if (locked) lockedPages++;

  const imgs = c.match(/<img\b[^>]*>/gi) || [];
  totalImgs += imgs.length;
  imgs.forEach(img => {
    if (!/alt\s*=\s*["'][^"']*["']/i.test(img)) missingAltImgs++;
  });

  console.log(`${f}: h1=${h1}, main=${main}, skip=${skip}, zoomLocked=${locked}`);
});

console.log(`Summary: Pages with H1: ${totalH1}/16, Pages with Main: ${totalMain}/16, Pages with Skip: ${totalSkip}/16, Zoom locked: ${lockedPages}/16`);
console.log(`Total images in pages: ${totalImgs}, missing alt: ${missingAltImgs}`);

console.log('\n--- 2. ODONTOGRAM CHECK IN dc_section1.html ---');
const dc1 = fs.readFileSync(path.join(partialsDir, 'dc_section1.html'), 'utf8');
const dc1Lines = dc1.split('\n');
console.log('Line 705:', dc1Lines[704]);
console.log('Line 706:', dc1Lines[705]);
console.log('Line 707:', dc1Lines[706]);

const teethSpans = dc1.match(/<span\s+id="\d+"\s+class="tooth">/gi) || [];
console.log(`Total tooth elements (<span id="XX" class="tooth">): ${teethSpans.length}`);

console.log('\n--- 3. CHECKING SERVER.JS INJECTION SITES ---');
const serverJs = fs.readFileSync(path.join(root, 'server.js'), 'utf8');
const sendHtmlCalls = serverJs.match(/sendHtml\s*\(/g) || [];
console.log(`sendHtml call sites: ${sendHtmlCalls.length}`);
console.log(`server.js total lines: ${serverJs.split('\n').length}`);

console.log('\n--- 4. CHECKING TEMPLATE STRING REPLACEMENTS IN SERVER.JS ---');
const replaces = serverJs.match(/\.replace\s*\([^)]+\)/g) || [];
console.log(`Total .replace() calls in server.js: ${replaces.length}`);

console.log('\n--- 5. COUNTING !important DECLARATIONS ---');
const assetsDir = path.join(root, 'captured-public-assets');
function getFilesRecursive(dir, ext) {
  let results = [];
  const list = fs.readdirSync(dir);
  list.forEach(file => {
    const full = path.join(dir, file);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      results = results.concat(getFilesRecursive(full, ext));
    } else if (file.endsWith(ext)) {
      results.push(full);
    }
  });
  return results;
}

const cssFiles = getFilesRecursive(assetsDir, '.css');
let totalCssImportant = 0;
let cssBreakdown = [];
cssFiles.forEach(f => {
  const c = fs.readFileSync(f, 'utf8');
  const count = (c.match(/!important/gi) || []).length;
  totalCssImportant += count;
  cssBreakdown.push({ file: path.relative(root, f), count });
});

let pagesImportant = 0;
pages.forEach(f => {
  const c = fs.readFileSync(path.join(pagesDir, f), 'utf8');
  const count = (c.match(/!important/gi) || []).length;
  pagesImportant += count;
});

let partialsImportant = 0;
partials.forEach(f => {
  const c = fs.readFileSync(path.join(partialsDir, f), 'utf8');
  const count = (c.match(/!important/gi) || []).length;
  partialsImportant += count;
});

console.log(`CSS files in captured-public-assets: ${cssFiles.length} files, ${totalCssImportant} !important rules`);
console.log(`HTML pages !important rules (inline + embedded): ${pagesImportant}`);
console.log(`HTML partials !important rules (inline + embedded): ${partialsImportant}`);
console.log(`Total !important across repository: ${totalCssImportant + pagesImportant + partialsImportant}`);
