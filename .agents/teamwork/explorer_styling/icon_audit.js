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

const htmlFiles = getFiles('cleaned-pages', '.html').concat(getFiles('cleaned-partials', '.html'));
const faIcons = {};
const glyphicons = {};
const matIcons = {};
const imgIcons = {};
const svgIcons = {};
const iconLocations = [];

htmlFiles.forEach(file => {
  const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
  const content = fs.readFileSync(file, 'utf8');
  const lines = content.split('\n');

  lines.forEach((line, idx) => {
    const lineNum = idx + 1;

    // FA icons
    const faMatches = line.matchAll(/\b(fa[srlbd]?\s+fa-[\w-]+|fa-[\w-]+)/g);
    for (const m of faMatches) {
      const icon = m[0].trim();
      faIcons[icon] = (faIcons[icon] || 0) + 1;
      if (!iconLocations.some(l => l.type === 'fa' && l.name === icon)) {
        iconLocations.push({ type: 'fa', name: icon, file: rel, line: lineNum });
      }
    }

    // Glyphicons
    const glyphMatches = line.matchAll(/\bglyphicon\s+glyphicon-[\w-]+/g);
    for (const m of glyphMatches) {
      const icon = m[0].trim();
      glyphicons[icon] = (glyphicons[icon] || 0) + 1;
      if (!iconLocations.some(l => l.type === 'glyphicon' && l.name === icon)) {
        iconLocations.push({ type: 'glyphicon', name: icon, file: rel, line: lineNum });
      }
    }

    // Material icons
    const matMatches = line.matchAll(/<i[^>]*class=["']material-icons["'][^>]*>([\w_]+)<\/i>/g);
    for (const m of matMatches) {
      const icon = m[1].trim();
      matIcons[icon] = (matIcons[icon] || 0) + 1;
      if (!iconLocations.some(l => l.type === 'material' && l.name === icon)) {
        iconLocations.push({ type: 'material', name: icon, file: rel, line: lineNum });
      }
    }

    // Img icons
    const imgMatches = line.matchAll(/<img[^>]+src=["']([^"']+\.(?:png|svg|ico|gif))["'][^>]*>/gi);
    for (const m of imgMatches) {
      const src = m[1].trim();
      imgIcons[src] = (imgIcons[src] || 0) + 1;
      if (!iconLocations.some(l => l.type === 'img' && l.name === src)) {
        iconLocations.push({ type: 'img', name: src, file: rel, line: lineNum });
      }
    }
  });

  // Inline SVGs
  const svgMatches = content.matchAll(/<svg[^>]*>([\s\S]*?)<\/svg>/gi);
  for (const m of svgMatches) {
    svgIcons[rel] = (svgIcons[rel] || 0) + 1;
  }
});

console.log('=== FONT AWESOME ICONS (' + Object.keys(faIcons).length + ' unique) ===');
Object.entries(faIcons).sort((a,b)=>b[1]-a[1]).slice(0, 30).forEach(([i, c]) => console.log(`  ${i}: ${c} occurrences`));

console.log('\n=== GLYPHICONS (' + Object.keys(glyphicons).length + ' unique) ===');
Object.entries(glyphicons).sort((a,b)=>b[1]-a[1]).forEach(([i, c]) => console.log(`  ${i}: ${c} occurrences`));

console.log('\n=== MATERIAL ICONS (' + Object.keys(matIcons).length + ' unique) ===');
Object.entries(matIcons).sort((a,b)=>b[1]-a[1]).forEach(([i, c]) => console.log(`  ${i}: ${c} occurrences`));

console.log('\n=== IMAGE ICONS / ASSETS (' + Object.keys(imgIcons).length + ' unique) ===');
Object.entries(imgIcons).sort((a,b)=>b[1]-a[1]).slice(0, 25).forEach(([i, c]) => console.log(`  ${i}: ${c} occurrences`));

console.log('\n=== INLINE SVGs ===');
Object.entries(svgIcons).forEach(([f, c]) => console.log(`  ${f}: ${c} SVGs`));

fs.writeFileSync(path.join(__dirname, 'icon_metrics.json'), JSON.stringify({
  faIcons,
  glyphicons,
  matIcons,
  imgIcons,
  svgIcons,
  iconLocations
}, null, 2));

console.log('\nWrote icon_metrics.json');
