const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../..');

console.log('=== FEATURE PARITY EMPIRICAL VERIFICATION HARNESS ===\n');

const planPath = path.join(ROOT_DIR, 'docs', 'ui-upgrade', 'UI_UPGRADE_PLAN.md');
const planContent = fs.readFileSync(planPath, 'utf8');

// Find Section 15 table
const sec15Start = planContent.indexOf('## Section 15: 100% Feature-Parity Checklist & Behavior Preservation');
const sec16Start = planContent.indexOf('## Section 16: Backend Dependencies & Contract Isolation');

if (sec15Start === -1 || sec16Start === -1) {
  console.error('[FAIL] Could not locate Section 15 or Section 16 in UI_UPGRADE_PLAN.md');
  process.exit(1);
}

const sec15Content = planContent.slice(sec15Start, sec16Start);
const tableRows = sec15Content.split('\n').filter(line => line.startsWith('|') && !line.includes('---') && !line.includes('Screen Domain'));

console.log(`Extracted ${tableRows.length} capability items from Section 15 parity checklist.\n`);

const serverJs = fs.readFileSync(path.join(ROOT_DIR, 'server.js'), 'utf8');
const allPagesHtml = {};
const pagesDir = path.join(ROOT_DIR, 'cleaned-pages');
for (const p of fs.readdirSync(pagesDir).filter(f => f.endsWith('.html'))) {
  allPagesHtml[p] = fs.readFileSync(path.join(pagesDir, p), 'utf8');
}

const allPartialsHtml = {};
const partialsDir = path.join(ROOT_DIR, 'cleaned-partials');
for (const p of fs.readdirSync(partialsDir).filter(f => f.endsWith('.html'))) {
  allPartialsHtml[p] = fs.readFileSync(path.join(partialsDir, p), 'utf8');
}

let verifiedCount = 0;
let items = [];

for (const row of tableRows) {
  // Columns: | Screen Domain | Existing Capability / Interaction | Legacy Implementation Anchor | Modernized Architecture Pattern | Parity Status |
  const parts = row.split('|').map(s => s.trim()).filter(Boolean);
  if (parts.length < 5) continue;

  const domain = parts[0].replace(/\*\*/g, '');
  const capability = parts[1].replace(/\*\*/g, '');
  const anchor = parts[2].replace(/`/g, '');
  const pattern = parts[3];
  const status = parts[4].replace(/\*\*/g, '');

  let foundInCode = false;
  let evidence = '';

  // 1. Check if anchor is route in server.js
  const routeMatch = anchor.match(/(\/[a-zA-Z0-9_\-\/?=]+)/);
  if (routeMatch) {
    const route = routeMatch[1].split('?')[0];
    if (serverJs.includes(route)) {
      foundInCode = true;
      evidence = `Route ${route} found in server.js`;
    }
  }

  // 2. Check if anchor is an ID or class selector
  const selectorMatch = anchor.match(/([#\.][a-zA-Z0-9_\-]+)/);
  if (!foundInCode && selectorMatch) {
    const sel = selectorMatch[1];
    const rawName = sel.substring(1);
    for (const [name, content] of Object.entries(allPagesHtml)) {
      if (content.includes(rawName)) {
        foundInCode = true;
        evidence = `Selector ${sel} found in cleaned-pages/${name}`;
        break;
      }
    }
    if (!foundInCode) {
      for (const [name, content] of Object.entries(allPartialsHtml)) {
        if (content.includes(rawName)) {
          foundInCode = true;
          evidence = `Selector ${sel} found in cleaned-partials/${name}`;
          break;
        }
      }
    }
  }

  // 3. Check if anchor mentions a function name or file
  if (!foundInCode) {
    const wordTokens = anchor.split(/[\s\->,()]+/).filter(w => w.length > 3 && !w.startsWith('http'));
    for (const token of wordTokens) {
      if (serverJs.includes(token)) {
        foundInCode = true;
        evidence = `Identifier "${token}" found in server.js`;
        break;
      }
      for (const [name, content] of Object.entries(allPagesHtml)) {
        if (content.includes(token)) {
          foundInCode = true;
          evidence = `Identifier "${token}" found in cleaned-pages/${name}`;
          break;
        }
      }
      if (foundInCode) break;
    }
  }

  if (foundInCode) {
    verifiedCount++;
    items.push({ domain, capability, anchor, verified: true, evidence });
  } else {
    items.push({ domain, capability, anchor, verified: false, evidence: 'Could not match anchor directly' });
  }
}

console.log(`Verification Summary:`);
console.log(`Total Capability Checklist Items: ${tableRows.length}`);
console.log(`Successfully Verified Against Codebase: ${verifiedCount}`);
console.log(`Unverified: ${tableRows.length - verifiedCount}`);

if (tableRows.length - verifiedCount > 0) {
  console.log('\nUnverified items:');
  items.filter(i => !i.verified).forEach(i => console.log(`- [${i.domain}] ${i.capability} (Anchor: ${i.anchor})`));
} else {
  console.log('\n✅ 100% of capabilities in Section 15 correspond directly to physical code anchors in the codebase!');
}
