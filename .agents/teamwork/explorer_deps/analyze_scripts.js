const fs = require('fs');
const path = require('path');

const pagesDir = path.join(__dirname, '..', '..', '..', 'cleaned-pages');
const pages = fs.readdirSync(pagesDir);

const cssMap = {};
const jsMap = {};
const externalUrls = new Set();

pages.forEach(p => {
  const content = fs.readFileSync(path.join(pagesDir, p), 'utf8');
  
  // CSS
  const cssRegex = /<link[^>]+href=["']([^"']+\.css[^"']*)["'][^>]*>/gi;
  let match;
  while ((match = cssRegex.exec(content)) !== null) {
    const raw = match[1];
    const clean = raw.split('?')[0];
    if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('//')) {
      externalUrls.add(clean);
    }
    cssMap[clean] = cssMap[clean] || [];
    cssMap[clean].push(p);
  }

  // JS
  const jsRegex = /<script[^>]+src=["']([^"']+\.js[^"']*)["'][^>]*>/gi;
  while ((match = jsRegex.exec(content)) !== null) {
    const raw = match[1];
    const clean = raw.split('?')[0];
    if (clean.startsWith('http://') || clean.startsWith('https://') || clean.startsWith('//')) {
      externalUrls.add(clean);
    }
    jsMap[clean] = jsMap[clean] || [];
    jsMap[clean].push(p);
  }
});

console.log('=== CSS REFERENCES (' + Object.keys(cssMap).length + ' unique) ===');
Object.keys(cssMap).sort().forEach(k => {
  console.log(`${cssMap[k].length.toString().padStart(2)} pages: ${k}`);
});

console.log('\n=== JS REFERENCES (' + Object.keys(jsMap).length + ' unique) ===');
Object.keys(jsMap).sort().forEach(k => {
  console.log(`${jsMap[k].length.toString().padStart(2)} pages: ${k}`);
});

console.log('\n=== EXTERNAL / CDN URLS (' + externalUrls.size + ' found) ===');
externalUrls.forEach(u => console.log('  ' + u));
