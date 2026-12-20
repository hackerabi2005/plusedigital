/**
 * Builds Workers Static Assets (`public/`) and bundled Worker HTML/CSS templates (`src/generated/templates.js`).
 * Keeps `captured-public-assets/`, `ui/`, `cleaned-pages/`, and `cleaned-partials/` as single sources of truth.
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const PUBLIC_DIR = path.join(ROOT, 'public');
const GEN_DIR = path.join(ROOT, 'src', 'generated');

/**
 * Strips dangling sourceMappingURL comments so browsers/DevTools do not request missing .map files.
 */
function stripSourceMappingDirectives(content) {
  return String(content)
    .replace(/(?:^|[ \t]*)\/\*[#@]\s*sourceMappingURL=[^*\r\n]*\*\/[ \t]*(?:\r?\n)?/gm, '')
    .replace(/^[ \t]*\/\/[#@]\s*sourceMappingURL=[^\r\n]*(?:\r?\n)?/gm, '');
}

function copyDirRecursive(src, dest, { stripSourceMaps = false } = {}) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (/notosanstamil/i.test(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, destPath, { stripSourceMaps });
    } else if (entry.isFile()) {
      if (stripSourceMaps && /\.(?:css|js)$/i.test(entry.name)) {
        const raw = fs.readFileSync(srcPath, 'utf8');
        fs.writeFileSync(destPath, stripSourceMappingDirectives(raw), 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
      count++;
    }
  }
  return count;
}

function readFilesMap(dirPath) {
  const out = {};
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isFile()) {
      out[entry.name] = fs.readFileSync(path.join(dirPath, entry.name), 'utf8');
    }
  }
  return out;
}

function buildStaticIndex(dirPath, prefix = '') {
  const index = {};
  if (!fs.existsSync(dirPath)) return index;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      Object.assign(index, buildStaticIndex(full, rel));
    } else if (entry.isFile()) {
      const base = entry.name.toLowerCase();
      if (!index[base]) index[base] = `/${rel}`;
    }
  }
  return index;
}

function collectFilesSorted(dirPath, prefix = '') {
  const files = [];
  if (!fs.existsSync(dirPath)) return files;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    const full = path.join(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectFilesSorted(full, rel));
    } else if (entry.isFile()) {
      files.push({ rel, full });
    }
  }
  return files.sort((a, b) => (a.rel < b.rel ? -1 : a.rel > b.rel ? 1 : 0));
}

function computeUiAssetHash(dirPath) {
  const hash = crypto.createHash('sha256');
  for (const { rel, full } of collectFilesSorted(dirPath)) {
    hash.update(rel);
    hash.update('\0');
    hash.update(fs.readFileSync(full));
    hash.update('\0');
  }
  return hash.digest('hex').slice(0, 8);
}

function main() {
  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(GEN_DIR, { recursive: true });

  const capturedCount = copyDirRecursive(path.join(ROOT, 'captured-public-assets'), PUBLIC_DIR, { stripSourceMaps: true });
  const uiCount = copyDirRecursive(path.join(ROOT, 'ui'), path.join(PUBLIC_DIR, 'ui'), { stripSourceMaps: true });

  // Long-lived immutable caching for versioned UI bundles, WASM, fonts, vendor libraries, and odontogram SVGs
  const staticHeaders = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    '/ui/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/webfonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/ui/fonts/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/images/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/vendors/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/bootstrap/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/Content/assets/*',
    '  Cache-Control: public, max-age=86400',
    ''
  ].join('\n');
  fs.writeFileSync(path.join(PUBLIC_DIR, '_headers'), staticHeaders, 'utf8');

  const pages = readFilesMap(path.join(ROOT, 'cleaned-pages'));
  const partials = readFilesMap(path.join(ROOT, 'cleaned-partials'));
  const tokensCssPath = path.join(ROOT, 'ui', 'tokens.css');
  const tokensCss = fs.existsSync(tokensCssPath) ? fs.readFileSync(tokensCssPath, 'utf8') : '';
  const staticBasenameMap = buildStaticIndex(path.join(ROOT, 'captured-public-assets'));
  const uiAssetHash = computeUiAssetHash(path.join(ROOT, 'ui'));

  const bundleSource = [
    '// Auto-generated by scripts/build-assets.js. Do not edit manually.',
    `const PAGES = ${JSON.stringify(pages)};`,
    `const PARTIALS = ${JSON.stringify(partials)};`,
    `const TOKENS_CSS = ${JSON.stringify(tokensCss)};`,
    `const STATIC_BASENAME_MAP = ${JSON.stringify(staticBasenameMap)};`,
    `const UI_ASSET_HASH = ${JSON.stringify(uiAssetHash)};`,
    'module.exports = { PAGES, PARTIALS, TOKENS_CSS, STATIC_BASENAME_MAP, UI_ASSET_HASH };',
    ''
  ].join('\n');

  fs.writeFileSync(path.join(GEN_DIR, 'templates.js'), bundleSource, 'utf8');
  console.log(`Built ${capturedCount + uiCount} static assets into public/ and ${Object.keys(pages).length} pages + ${Object.keys(partials).length} partials into src/generated/templates.js (UI_ASSET_HASH=${uiAssetHash})`);
}

main();
