const fs = require('fs');
const path = require('path');

const ROOT_DIR = path.resolve(__dirname, '../../..');
const pagesDir = path.join(ROOT_DIR, 'cleaned-pages');

const LEGACY_CSS_REGEX = /<link[^>]+href=["'][^"']*(?:bootstrap|AdminLTE|Site_min|skin-black|min1024|ipadPortrait|min1288|min1440|min1920|mobilePortrait|smallMobilePortrait|styles\.min\.css|ns-style|ns-default|animate\.min\.css|jquery-ui\.css)[^"']*["'][^>]*>/gi;

console.log('=== STRESS-TESTING LEGACY_CSS_REGEX AGAINST 16 CLEANED PAGES ===\n');

for (const p of fs.readdirSync(pagesDir).filter(f => f.endsWith('.html'))) {
  const content = fs.readFileSync(path.join(pagesDir, p), 'utf8');
  const headMatch = content.match(/<head[\s\S]*?<\/head>/i);
  if (!headMatch) {
    console.log(`[WARN] No <head> tag in ${p}`);
    continue;
  }
  const head = headMatch[0];
  const allLinks = [...head.matchAll(/<link[^>]+>/gi)].map(m => m[0]);
  
  const stripped = [];
  const kept = [];
  for (const l of allLinks) {
    // Test if stripped
    LEGACY_CSS_REGEX.lastIndex = 0;
    if (LEGACY_CSS_REGEX.test(l)) {
      stripped.push(l);
    } else {
      kept.push(l);
    }
  }

  console.log(`Page: ${p} -> Total <link> tags: ${allLinks.length}, Stripped: ${stripped.length}, Kept: ${kept.length}`);
  if (kept.length > 0) {
    console.log(`   KEPT <link> tags:`);
    kept.forEach(k => console.log(`      ${k.trim()}`));
  }
}
