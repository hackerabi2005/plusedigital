const fs = require('fs');
const path = require('path');

const rootDir = path.join(__dirname, '..', '..', '..');
const pagesDir = path.join(rootDir, 'cleaned-pages');
const partialsDir = path.join(rootDir, 'cleaned-partials');

const pages = fs.readdirSync(pagesDir);
const partials = fs.readdirSync(partialsDir);

const ajaxCalls = [];
const modalTriggers = [];
const jqueryPatterns = {
  ajax: 0,
  modal: 0,
  dataTable: 0,
  fullCalendar: 0,
  zingchart: 0,
  datepicker: 0,
  timepicker: 0,
  sweetalert: 0
};

function analyzeFile(filePath, isPage) {
  const content = fs.readFileSync(filePath, 'utf8');
  const relName = path.basename(filePath);

  // Ajax calls
  const ajaxRegex = /\$\.(ajax|get|post)\s*\(\s*\{?[\s\S]*?(?:url\s*:\s*['"`]([^'"`]+)['"`]|['"`]([^'"`]+)['"`])/gi;
  let m;
  while ((m = ajaxRegex.exec(content)) !== null) {
    const url = m[2] || m[3];
    if (url && !url.startsWith('data:')) {
      ajaxCalls.push({ file: relName, isPage, url: url.split('?')[0], match: m[0].slice(0, 80) });
    }
  }

  // Also check direct fetch or url mentions in scripts
  const urlRegex = /(?:url:\s*['"`](\/[^'"`\?]+)|action=['"`](\/[^'"`\?]+))/gi;
  while ((m = urlRegex.exec(content)) !== null) {
    const u = m[1] || m[2];
    ajaxCalls.push({ file: relName, isPage, url: u, match: 'url/action' });
  }

  // Modals: data-toggle="modal", data-target="#id", $('#id').modal()
  const modalRegex = /(?:data-toggle=["']modal["']\s+data-target=["']#([^"']+)["']|\$\(['"]#([^'"]+)['"]\)\.modal\()/gi;
  while ((m = modalRegex.exec(content)) !== null) {
    modalTriggers.push({ file: relName, target: m[1] || m[2] });
  }

  // Pattern counts
  if (/\$\.(ajax|get|post)/i.test(content)) jqueryPatterns.ajax++;
  if (/\.modal\(/i.test(content) || /data-toggle=["']modal["']/i.test(content)) jqueryPatterns.modal++;
  if (/dataTable/i.test(content)) jqueryPatterns.dataTable++;
  if (/fullCalendar/i.test(content)) jqueryPatterns.fullCalendar++;
  if (/zingchart/i.test(content)) jqueryPatterns.zingchart++;
  if (/datepicker/i.test(content) || /dobPicker/i.test(content)) jqueryPatterns.datepicker++;
  if (/timepicker/i.test(content)) jqueryPatterns.timepicker++;
  if (/Swal\./i.test(content) || /sweetalert/i.test(content)) jqueryPatterns.sweetalert++;
}

pages.forEach(p => analyzeFile(path.join(pagesDir, p), true));
partials.forEach(p => analyzeFile(path.join(partialsDir, p), false));

console.log('=== JQUERY & PLUGIN USAGE PATTERNS (file count) ===');
console.log(JSON.stringify(jqueryPatterns, null, 2));

console.log('\n=== MODAL TRIGGERS (' + modalTriggers.length + ' instances) ===');
const uniqueModals = new Set(modalTriggers.map(m => m.target).filter(Boolean));
console.log('Unique Modal IDs (' + uniqueModals.size + '):', Array.from(uniqueModals).sort());

// Unique endpoints called from frontend
const endpointMap = {};
ajaxCalls.forEach(c => {
  const norm = c.url.toLowerCase();
  if (norm.startsWith('/') && !norm.startsWith('/content') && !norm.startsWith('/scripts')) {
    endpointMap[norm] = endpointMap[norm] || new Set();
    endpointMap[norm].add(c.file);
  }
});

console.log('\n=== FRONTEND API CALLS (' + Object.keys(endpointMap).length + ' unique endpoints) ===');
Object.keys(endpointMap).sort().forEach(e => {
  console.log(`${e} <- [${Array.from(endpointMap[e]).join(', ')}]`);
});
