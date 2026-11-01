const fs = require('fs');
const path = require('path');

function getAllFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  for (const file of files) {
    const fullPath = path.join(dir, file);
    const stat = fs.statSync(fullPath);
    if (stat.isDirectory()) {
      getAllFiles(fullPath, fileList);
    } else {
      fileList.push(fullPath);
    }
  }
  return fileList;
}

const allFiles = getAllFiles('docs/ui-upgrade');

const citationRegex = /`?([a-zA-Z0-9_\-\.\/]+\.(?:js|json|html|css|ejs)):(\d+)(?:-(\d+))?`?/g;

let citations = [];

allFiles.forEach(docFile => {
  const text = fs.readFileSync(docFile, 'utf8');
  let match;
  while ((match = citationRegex.exec(text)) !== null) {
    const targetFile = match[1];
    const startLine = parseInt(match[2], 10);
    const endLine = match[3] ? parseInt(match[3], 10) : startLine;
    citations.push({
      docFile,
      targetFile,
      startLine,
      endLine,
      fullMatch: match[0]
    });
  }
});

const searchDirs = [
  '.',
  'cleaned-pages',
  'cleaned-partials',
  'captured-pages',
  'captured-public-assets',
  'captured-public-assets/Content',
  'captured-public-assets/Content/css',
  'captured-public-assets/Content/plugins'
];

function findFile(relPath) {
  for (const d of searchDirs) {
    const p = path.resolve(d, relPath);
    if (fs.existsSync(p) && fs.statSync(p).isFile()) return p;
    // Also try basename if relPath has directories or not
    const base = path.basename(relPath);
    const pBase = path.resolve(d, base);
    if (fs.existsSync(pBase) && fs.statSync(pBase).isFile()) return pBase;
  }
  return null;
}

let verified = 0;
let unresolvedFiles = 0;
let outOfRange = 0;
const unresolvedList = new Set();

citations.forEach(c => {
  const full = findFile(c.targetFile);
  if (!full) {
    unresolvedFiles++;
    unresolvedList.add(c.targetFile);
    return;
  }
  const lines = fs.readFileSync(full, 'utf8').split('\n');
  if (c.startLine > lines.length || c.endLine > lines.length) {
    console.log(`[OUT OF RANGE] in ${c.docFile}: ${c.targetFile}:${c.startLine}-${c.endLine} (actual length: ${lines.length} at ${full})`);
    outOfRange++;
  } else {
    verified++;
  }
});

console.log(`Total citations examined: ${citations.length}`);
console.log(`Successfully resolved & line-verified: ${verified}`);
console.log(`Out of range line citations: ${outOfRange}`);
console.log(`Unresolved files count: ${unresolvedFiles}`);
if (unresolvedList.size > 0) {
  console.log('Unresolved file names:', Array.from(unresolvedList));
}
