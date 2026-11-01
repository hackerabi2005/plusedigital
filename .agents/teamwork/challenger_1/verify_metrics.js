const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../..');

console.log('=== EMPIRICAL VERIFICATION HARNESS ===\n');

// 1. Verify Page & Partial Counts and Line Totals
const cleanedPagesDir = path.join(ROOT_DIR, 'cleaned-pages');
const cleanedPartialsDir = path.join(ROOT_DIR, 'cleaned-partials');

const pages = fs.readdirSync(cleanedPagesDir).filter(f => f.endsWith('.html'));
const partials = fs.readdirSync(cleanedPartialsDir).filter(f => f.endsWith('.html'));

let pageLines = 0;
let pageBytes = 0;
for (const p of pages) {
  const content = fs.readFileSync(path.join(cleanedPagesDir, p), 'utf8');
  pageLines += content.split('\n').length;
  pageBytes += Buffer.byteLength(content, 'utf8');
}

let partialLines = 0;
let partialBytes = 0;
for (const p of partials) {
  const content = fs.readFileSync(path.join(cleanedPartialsDir, p), 'utf8');
  partialLines += content.split('\n').length;
  partialBytes += Buffer.byteLength(content, 'utf8');
}

console.log(`[PAGES] Found ${pages.length} pages: ${pageLines} lines, ${pageBytes} bytes (${(pageBytes / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`[PARTIALS] Found ${partials.length} partials: ${partialLines} lines, ${partialBytes} bytes (${(partialBytes / (1024 * 1024)).toFixed(2)} MB)`);
console.log(`[COMBINED] Total HTML templates: ${pages.length + partials.length}, Total lines: ${pageLines + partialLines}\n`);

// 2. Verify CSS Files in captured-public-assets/Content/
const contentDir = path.join(ROOT_DIR, 'captured-public-assets', 'Content');
let cssFiles = [];
function findCssFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findCssFiles(full);
    } else if (entry.name.endsWith('.css')) {
      cssFiles.push(full);
    }
  }
}
findCssFiles(contentDir);

let cssLines = 0;
let cssBytes = 0;
for (const c of cssFiles) {
  const content = fs.readFileSync(c, 'utf8');
  cssLines += content.split('\n').length;
  cssBytes += Buffer.byteLength(content, 'utf8');
}

console.log(`[CSS FILES] Found ${cssFiles.length} CSS files under captured-public-assets/Content/: ${cssLines} lines, ${cssBytes} bytes (${(cssBytes / (1024 * 1024)).toFixed(2)} MB)\n`);

// 3. Verify Specific Citations
const specificCitations = [
  {
    desc: 'GLOBAL_LAYOUT_FIX definition',
    file: 'server.js',
    startLine: 238,
    endLine: 258,
    expectedContent: 'GLOBAL_LAYOUT_FIX'
  },
  {
    desc: 'sendHtml() function',
    file: 'server.js',
    startLine: 260,
    endLine: 268,
    expectedContent: 'function sendHtml'
  },
  {
    desc: 'ZingChart render call in Dashboard',
    file: 'cleaned-pages/home_index.html',
    startLine: 1364,
    endLine: 1369,
    expectedContent: 'zingchart.render'
  },
  {
    desc: 'FullCalendar v2.3.2 header comment',
    file: 'captured-public-assets/Content/assets/fullcalendar.js',
    startLine: 2,
    endLine: 2,
    expectedContent: 'FullCalendar v2.3.2'
  },
  {
    desc: 'paymentFormLayout modal in appointment_list.html',
    file: 'cleaned-pages/appointment_list.html',
    startLine: 991,
    endLine: 991,
    expectedContent: 'id="paymentFormLayout"'
  },
  {
    desc: 'dialogDoctor modal in dental_consultation.html',
    file: 'cleaned-pages/dental_consultation.html',
    startLine: 941,
    endLine: 941,
    expectedContent: 'id="dialogDoctor"'
  }
];

console.log('=== VERIFYING SPECIFIC CITATIONS ===');
for (const cit of specificCitations) {
  const fullPath = path.join(ROOT_DIR, cit.file);
  if (!fs.existsSync(fullPath)) {
    console.error(`[FAIL] File missing: ${cit.file}`);
    continue;
  }
  const lines = fs.readFileSync(fullPath, 'utf8').split('\n');
  const slice = lines.slice(cit.startLine - 1, cit.endLine).join('\n');
  const matched = slice.includes(cit.expectedContent);
  if (matched) {
    console.log(`[PASS] ${cit.file}:${cit.startLine}-${cit.endLine} (${cit.desc}) -> VERIFIED: matches "${cit.expectedContent}"`);
  } else {
    console.error(`[FAIL] ${cit.file}:${cit.startLine}-${cit.endLine} (${cit.desc}) -> MISMATCH. Content was:\n${slice.slice(0, 100)}...`);
  }
}

// 4. Citation Extractor and Validator across docs/ui-upgrade/
console.log('\n=== SCANNING ALL CITATIONS IN docs/ui-upgrade/ ===');
const docsDir = path.join(ROOT_DIR, 'docs', 'ui-upgrade');
const docFiles = [];
function findMdFiles(dir) {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      findMdFiles(full);
    } else if (entry.name.endsWith('.md')) {
      docFiles.push(full);
    }
  }
}
findMdFiles(docsDir);

const citationRegex = /`([a-zA-Z0-9_\-\./\\]+\.(?:html|js|css|json|md)):(\d+)(?:-(\d+))?`/g;

let totalCitations = 0;
let validCitations = 0;
let invalidFileCitations = 0;
let outOfRangeCitations = 0;
const invalidList = [];

for (const docFile of docFiles) {
  const relDoc = path.relative(ROOT_DIR, docFile);
  const content = fs.readFileSync(docFile, 'utf8');
  let match;
  while ((match = citationRegex.exec(content)) !== null) {
    totalCitations++;
    const refFile = match[1];
    const startL = parseInt(match[2], 10);
    const endL = match[3] ? parseInt(match[3], 10) : startL;

    // Resolve file
    let candidatePath = path.join(ROOT_DIR, refFile);
    if (!fs.existsSync(candidatePath)) {
      // Try resolving relative to captured-public-assets or cleaned-pages or .agents
      const alternatePaths = [
        path.join(ROOT_DIR, 'captured-public-assets', refFile),
        path.join(ROOT_DIR, 'captured-public-assets', 'Content', refFile),
        path.join(ROOT_DIR, 'cleaned-pages', refFile),
        path.join(ROOT_DIR, 'cleaned-partials', refFile),
        path.join(ROOT_DIR, '.agents', 'teamwork', 'explorer_styling', refFile),
        path.join(ROOT_DIR, '.agents', 'teamwork', 'explorer_components', refFile),
        path.join(ROOT_DIR, '.agents', 'teamwork', 'explorer_deps', refFile),
        path.join(ROOT_DIR, '.agents', 'teamwork', 'explorer_a11y', refFile),
        path.join(ROOT_DIR, '.agents', 'teamwork', 'explorer_screens', refFile)
      ];
      const found = alternatePaths.find(p => fs.existsSync(p));
      if (found) {
        candidatePath = found;
      }
    }

    if (!fs.existsSync(candidatePath)) {
      invalidFileCitations++;
      invalidList.push({ doc: relDoc, citation: match[0], reason: 'File does not exist' });
    } else {
      const fileLines = fs.readFileSync(candidatePath, 'utf8').split('\n').length;
      if (startL > fileLines) {
        outOfRangeCitations++;
        invalidList.push({ doc: relDoc, citation: match[0], reason: `Line ${startL} exceeds total lines (${fileLines}) in ${path.relative(ROOT_DIR, candidatePath)}` });
      } else {
        validCitations++;
      }
    }
  }
}

console.log(`Total citation instances sampled: ${totalCitations}`);
console.log(`Valid citations: ${validCitations}`);
console.log(`Missing file citations: ${invalidFileCitations}`);
console.log(`Out-of-range line citations: ${outOfRangeCitations}`);
if (invalidList.length > 0) {
  console.log(`Sample invalid citations (up to 10):`, invalidList.slice(0, 10));
} else {
  console.log('✅ ALL SAMPLED CITATIONS RESOLVE TO REAL FILES AND VALID LINE RANGES!');
}
