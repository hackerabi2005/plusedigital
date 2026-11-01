const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '../../..');

function getFiles(dir, ext) {
  let res = [];
  const fullDir = path.join(repoRoot, dir);
  if (!fs.existsSync(fullDir)) return res;
  fs.readdirSync(fullDir).forEach(f => {
    const full = path.join(fullDir, f);
    if (fs.statSync(full).isDirectory()) res = res.concat(getFiles(full, ext));
    else if (f.endsWith(ext)) res.push(full);
  });
  return res;
}

const paddings = {};
const margins = {};
const shadows = {};
const radiuses = {};
const zIndices = {};
const transitions = {};
const mediaQueries = {};

function recordProp(prop, val) {
  const p = prop.trim().toLowerCase();
  const v = val.trim().replace(/!important/gi, '').trim();

  if (p === 'margin' || p.startsWith('margin-')) {
    margins[v] = (margins[v] || 0) + 1;
  } else if (p === 'padding' || p.startsWith('padding-')) {
    paddings[v] = (paddings[v] || 0) + 1;
  } else if (p === 'box-shadow' || p === '-webkit-box-shadow') {
    shadows[v] = (shadows[v] || 0) + 1;
  } else if (p === 'border-radius' || p.startsWith('border-') && p.endsWith('-radius')) {
    radiuses[v] = (radiuses[v] || 0) + 1;
  } else if (p === 'z-index') {
    zIndices[v] = (zIndices[v] || 0) + 1;
  } else if (p === 'transition' || p === '-webkit-transition') {
    transitions[v] = (transitions[v] || 0) + 1;
  }
}

// 1. Scan CSS files
const cssFiles = getFiles('captured-public-assets/Content', '.css');
cssFiles.forEach(f => {
  const css = fs.readFileSync(f, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
  // Extract media queries
  const mqMatches = css.matchAll(/@media[^{]+\{/gi);
  for (const mq of mqMatches) {
    const q = mq[0].replace('@media', '').replace('{', '').trim();
    mediaQueries[q] = (mediaQueries[q] || 0) + 1;
  }
  // Extract declarations
  const declMatches = css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g);
  for (const m of declMatches) {
    recordProp(m[1], m[2]);
  }
});

// 2. Scan HTML files (style tags and inline styles)
const htmlFiles = getFiles('cleaned-pages', '.html').concat(getFiles('cleaned-partials', '.html'));
htmlFiles.forEach(f => {
  const html = fs.readFileSync(f, 'utf8');
  // <style>
  const styleMatches = html.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi);
  for (const sm of styleMatches) {
    const css = sm[1].replace(/\/\*[\s\S]*?\*\//g, '');
    const declMatches = css.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g);
    for (const m of declMatches) {
      recordProp(m[1], m[2]);
    }
  }
  // inline styles
  const inlineMatches = html.matchAll(/\bstyle\s*=\s*(["'])(.*?)\1/gi);
  for (const im of inlineMatches) {
    const decls = im[2].split(';').map(d => d.trim()).filter(Boolean);
    decls.forEach(d => {
      const idx = d.indexOf(':');
      if (idx !== -1) {
        recordProp(d.substring(0, idx), d.substring(idx + 1));
      }
    });
  }
});

// Also server.js
const serverContent = fs.readFileSync(path.join(repoRoot, 'server.js'), 'utf8');
const sMatches = serverContent.matchAll(/([\w-]+)\s*:\s*([^;{}]+)[;}]/g);
for (const m of sMatches) {
  recordProp(m[1], m[2]);
}

console.log('=== Z-INDEX VALUES IN WORKSPACE ===');
Object.entries(zIndices).sort((a,b) => {
  const numA = parseInt(a[0], 10) || 0;
  const numB = parseInt(b[0], 10) || 0;
  return numB - numA;
}).slice(0, 20).forEach(([z, c]) => console.log(`  z-index: ${z} (${c} occurrences)`));

console.log('\n=== TOP 15 BOX SHADOWS ===');
Object.entries(shadows).sort((a,b)=>b[1]-a[1]).slice(0, 15).forEach(([s, c]) => console.log(`  ${s}: ${c} occurrences`));

console.log('\n=== TOP 15 BORDER RADIUS VALUES ===');
Object.entries(radiuses).sort((a,b)=>b[1]-a[1]).slice(0, 15).forEach(([r, c]) => console.log(`  ${r}: ${c} occurrences`));

console.log('\n=== TOP 15 PADDINGS ===');
Object.entries(paddings).sort((a,b)=>b[1]-a[1]).slice(0, 15).forEach(([p, c]) => console.log(`  ${p}: ${c} occurrences`));

console.log('\n=== TOP 15 MARGINS ===');
Object.entries(margins).sort((a,b)=>b[1]-a[1]).slice(0, 15).forEach(([m, c]) => console.log(`  ${m}: ${c} occurrences`));

console.log('\n=== MEDIA QUERIES ===');
Object.entries(mediaQueries).sort((a,b)=>b[1]-a[1]).slice(0, 20).forEach(([mq, c]) => console.log(`  @media ${mq}: ${c} occurrences`));

fs.writeFileSync(path.join(__dirname, 'layout_tokens_raw.json'), JSON.stringify({
  zIndices,
  shadows,
  radiuses,
  paddings,
  margins,
  transitions,
  mediaQueries
}, null, 2));

console.log('\nWrote layout_tokens_raw.json');
