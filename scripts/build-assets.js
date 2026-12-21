/**
 * Builds Workers Static Assets (`public/`) and bundled Worker HTML/CSS templates (`src/generated/templates.js`).
 * Keeps `captured-public-assets/`, `ui/`, `cleaned-pages/`, and `cleaned-partials/` as single sources of truth.
 *
 * Build steps:
 * - Computes deterministic 8-char SHA-256 `UI_ASSET_HASH` over `ui/`.
 * - Rewrites all `/ui/*`, `/ui/pages/*`, and `/Content/images/dental/*` `?v=...` params to `?v=${uiAssetHash}`
 *   across built `public/` HTML/JS assets and compiled `PAGES` / `PARTIALS` templates.
 * - Runs a lightweight, zero-dependency, safe CSS minifier (preserves strings, `url(...)`, and `calc/min/max/clamp`).
 *   Note: `esbuild` / `lightningcss` are not installed in this repo; JS minification intentionally waits for
 *   `esbuild` rather than using risky regex stripping that could corrupt regex literals or template strings.
 * - Copies `ui/manifest.webmanifest` and `ui/sw.js` (with `__UI_ASSET_HASH__` stamped) to both `public/ui/` and
 *   `public/` (root scope `/`), with non-immutable Cache-Control rules in `public/_headers`.
 * - Prints an exact built asset size summary (raw & gzip for key bundles).
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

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

/**
 * Safe zero-dependency CSS minifier:
 * - Strips comments outside strings/url()
 * - Preserves string literals, url(...) bodies, and calc()/min()/max()/clamp() expressions verbatim
 * - Collapses whitespace runs and strips redundant spaces around `{`, `}`, `;`, `,` (never before `(` or `:`)
 * - Removes redundant trailing `;` before `}`
 */
function minifyCssSafe(raw) {
  const src = stripSourceMappingDirectives(raw);
  const len = src.length;
  let out = '';
  let i = 0;
  let quote = '';
  let inUrl = false;
  let urlParenDepth = 0;
  let mathParenDepth = 0;

  while (i < len) {
    const ch = src[i];
    const next = i + 1 < len ? src[i + 1] : '';

    // Inside string literal
    if (quote) {
      out += ch;
      if (ch === '\\' && next) {
        out += next;
        i += 2;
        continue;
      }
      if (ch === quote) quote = '';
      i++;
      continue;
    }

    // Inside url(...)
    if (inUrl) {
      if (ch === '"' || ch === "'") {
        quote = ch;
        out += ch;
        i++;
        continue;
      }
      out += ch;
      if (ch === '(') urlParenDepth++;
      else if (ch === ')') {
        urlParenDepth--;
        if (urlParenDepth <= 0) inUrl = false;
      }
      i++;
      continue;
    }

    // Strip block comments
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < len && !(src[i] === '*' && src[i + 1] === '/')) i++;
      i += 2;
      // Preserve token separation when comment sits between identifiers/numbers
      if (out.length > 0 && mathParenDepth === 0 && !/[\s{};,]/.test(out[out.length - 1])) {
        out += ' ';
      }
      continue;
    }

    // Enter string literal
    if (ch === '"' || ch === "'") {
      quote = ch;
      out += ch;
      i++;
      continue;
    }

    // Track math functions verbatim so `+` / `-` whitespace inside calc() is never altered
    if (mathParenDepth > 0) {
      out += ch;
      if (ch === '(') mathParenDepth++;
      else if (ch === ')') mathParenDepth--;
      i++;
      continue;
    }

    // Detect url(, calc(, min(, max(, clamp(
    if (/[a-zA-Z]/.test(ch)) {
      let j = i;
      while (j < len && /[a-zA-Z-]/.test(src[j])) j++;
      if (src[j] === '(') {
        const fnName = src.slice(i, j).toLowerCase();
        if (fnName === 'url') {
          out += src.slice(i, j + 1);
          inUrl = true;
          urlParenDepth = 1;
          i = j + 1;
          continue;
        }
        if (fnName === 'calc' || fnName === 'min' || fnName === 'max' || fnName === 'clamp') {
          out += src.slice(i, j + 1);
          mathParenDepth = 1;
          i = j + 1;
          continue;
        }
      }
    }

    // Collapse whitespace runs outside strings, url(), and math functions
    if (ch === ' ' || ch === '\t' || ch === '\r' || ch === '\n' || ch === '\f') {
      while (i < len && /\s/.test(src[i])) i++;
      const prevOut = out.length > 0 ? out[out.length - 1] : '';
      const nextCh = i < len ? src[i] : '';
      if (!prevOut || !nextCh) continue;
      if ('{};,'.includes(prevOut) || '{};,'.includes(nextCh)) continue;
      out += ' ';
      continue;
    }

    // Drop redundant trailing `;` right before `}`
    if (ch === '}' && out.length > 0 && out[out.length - 1] === ';') {
      out = out.slice(0, -1) + '}';
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out.trim();
}

/**
 * Rewrites `/ui/*`, `/ui/pages/*`, and `/Content/images/dental/*` `?v=...` query params to `?v=${uiAssetHash}`.
 * Also handles dynamic JS concatenation like `'/Content/images/dental/' + folder + '/' + t + '.svg?v=44'`.
 */
function rewriteAssetVersions(content, uiAssetHash) {
  let out = String(content);
  // Direct static references under /ui/ (including /ui/pages/) and /Content/images/dental/
  out = out.replace(
    /(\/(?:ui|Content\/images\/dental)\/[^\s"'`<>?#)\\]+)\?v=[A-Za-z0-9._-]+/g,
    `$1?v=${uiAssetHash}`
  );
  // Dynamic string-concatenated dental image paths inside JS (e.g. '/Content/images/dental/' + folder + '/' + t + '.svg?v=44')
  out = out.replace(
    /(\/Content\/images\/dental\/[^;\r\n]*?\.(?:svg|png))\?v=[A-Za-z0-9._-]+/g,
    `$1?v=${uiAssetHash}`
  );
  // Service worker cache-version stamp
  out = out.replace(/__UI_ASSET_HASH__/g, uiAssetHash);
  return out;
}

function copyDirRecursive(src, dest, { stripSourceMaps = false, minifyCss = false, uiAssetHash = '', stats = null } = {}) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (/notosanstamil/i.test(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, destPath, { stripSourceMaps, minifyCss, uiAssetHash, stats });
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.css')) {
        const raw = fs.readFileSync(srcPath, 'utf8');
        const processed = minifyCss && !lower.endsWith('.min.css')
          ? minifyCssSafe(raw)
          : (stripSourceMaps ? stripSourceMappingDirectives(raw) : raw);
        fs.writeFileSync(destPath, processed, 'utf8');
        if (stats) {
          stats.cssRawBytes += Buffer.byteLength(raw, 'utf8');
          stats.cssOutBytes += Buffer.byteLength(processed, 'utf8');
        }
      } else if (lower.endsWith('.js') || lower.endsWith('.html')) {
        const raw = fs.readFileSync(srcPath, 'utf8');
        let processed = stripSourceMaps ? stripSourceMappingDirectives(raw) : raw;
        if (uiAssetHash) processed = rewriteAssetVersions(processed, uiAssetHash);
        fs.writeFileSync(destPath, processed, 'utf8');
        if (stats) stats.jsHtmlOutBytes += Buffer.byteLength(processed, 'utf8');
      } else {
        fs.copyFileSync(srcPath, destPath);
      }
      count++;
    }
  }
  return count;
}

function readFilesMap(dirPath, uiAssetHash = '') {
  const out = {};
  if (!fs.existsSync(dirPath)) return out;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    if (entry.isFile()) {
      const raw = fs.readFileSync(path.join(dirPath, entry.name), 'utf8');
      out[entry.name] = uiAssetHash ? rewriteAssetVersions(raw, uiAssetHash) : raw;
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

function sumDirBytes(dirPath) {
  if (!fs.existsSync(dirPath)) return 0;
  let total = 0;
  for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
    const full = path.join(dirPath, entry.name);
    total += entry.isDirectory() ? sumDirBytes(full) : fs.statSync(full).size;
  }
  return total;
}

function formatKiB(bytes) {
  return `${(bytes / 1024).toFixed(2)} KiB`;
}

function main() {
  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(GEN_DIR, { recursive: true });

  const uiDir = path.join(ROOT, 'ui');
  const uiAssetHash = computeUiAssetHash(uiDir);
  const stats = { cssRawBytes: 0, cssOutBytes: 0, jsHtmlOutBytes: 0 };

  const capturedCount = copyDirRecursive(path.join(ROOT, 'captured-public-assets'), PUBLIC_DIR, {
    stripSourceMaps: true,
    minifyCss: true,
    uiAssetHash,
    stats
  });
  const uiCount = copyDirRecursive(uiDir, path.join(PUBLIC_DIR, 'ui'), {
    stripSourceMaps: true,
    minifyCss: true,
    uiAssetHash,
    stats
  });

  // Also copy manifest.webmanifest and stamped sw.js to public/ root for `/` SW scope
  let pwaRootCount = 0;
  const manifestSrc = path.join(uiDir, 'manifest.webmanifest');
  if (fs.existsSync(manifestSrc)) {
    fs.copyFileSync(manifestSrc, path.join(PUBLIC_DIR, 'manifest.webmanifest'));
    pwaRootCount++;
  }
  const swSrc = path.join(uiDir, 'sw.js');
  if (fs.existsSync(swSrc)) {
    const swOut = rewriteAssetVersions(stripSourceMappingDirectives(fs.readFileSync(swSrc, 'utf8')), uiAssetHash);
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sw.js'), swOut, 'utf8');
    pwaRootCount++;
  }

  // Long-lived immutable caching for versioned UI bundles, WASM, fonts, vendor libraries, and odontogram SVGs;
  // explicit non-immutable rules for SW and PWA manifest placed after /ui/* with `! Cache-Control` detach.
  const staticHeaders = [
    '/*',
    '  X-Content-Type-Options: nosniff',
    '  Referrer-Policy: strict-origin-when-cross-origin',
    '',
    '/ui/*',
    '  Cache-Control: public, max-age=31536000, immutable',
    '',
    '/ui/sw.js',
    '  ! Cache-Control',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    '',
    '/sw.js',
    '  Cache-Control: no-cache, no-store, must-revalidate',
    '  Service-Worker-Allowed: /',
    '',
    '/ui/manifest.webmanifest',
    '  ! Cache-Control',
    '  Cache-Control: public, max-age=3600',
    '  Content-Type: application/manifest+json',
    '',
    '/manifest.webmanifest',
    '  Cache-Control: public, max-age=3600',
    '  Content-Type: application/manifest+json',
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

  const pages = readFilesMap(path.join(ROOT, 'cleaned-pages'), uiAssetHash);
  const partials = readFilesMap(path.join(ROOT, 'cleaned-partials'), uiAssetHash);
  const tokensCssPath = path.join(uiDir, 'tokens.css');
  const tokensCss = fs.existsSync(tokensCssPath) ? minifyCssSafe(fs.readFileSync(tokensCssPath, 'utf8')) : '';
  const staticBasenameMap = buildStaticIndex(path.join(ROOT, 'captured-public-assets'));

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

  const templatesOutPath = path.join(GEN_DIR, 'templates.js');
  fs.writeFileSync(templatesOutPath, bundleSource, 'utf8');

  // Exact built asset size summary
  const publicTotalBytes = sumDirBytes(PUBLIC_DIR);
  const publicUiBytes = sumDirBytes(path.join(PUBLIC_DIR, 'ui'));
  const publicUiPagesBytes = sumDirBytes(path.join(PUBLIC_DIR, 'ui', 'pages'));
  const templatesBytes = Buffer.byteLength(bundleSource, 'utf8');
  const uiCssBuf = fs.existsSync(path.join(PUBLIC_DIR, 'ui', 'ui.css'))
    ? fs.readFileSync(path.join(PUBLIC_DIR, 'ui', 'ui.css'))
    : Buffer.alloc(0);
  const tokensCssBuf = fs.existsSync(path.join(PUBLIC_DIR, 'ui', 'tokens.css'))
    ? fs.readFileSync(path.join(PUBLIC_DIR, 'ui', 'tokens.css'))
    : Buffer.alloc(0);
  const uiFlowsBuf = fs.existsSync(path.join(PUBLIC_DIR, 'ui', 'ui-flows.js'))
    ? fs.readFileSync(path.join(PUBLIC_DIR, 'ui', 'ui-flows.js'))
    : Buffer.alloc(0);
  const cssSavedBytes = Math.max(0, stats.cssRawBytes - stats.cssOutBytes);
  const cssSavedPct = stats.cssRawBytes > 0 ? ((cssSavedBytes / stats.cssRawBytes) * 100).toFixed(1) : '0.0';

  console.log(
    `Built ${capturedCount + uiCount + pwaRootCount} static assets into public/ ` +
    `(${capturedCount} captured, ${uiCount} ui/, ${pwaRootCount} root PWA) ` +
    `and ${Object.keys(pages).length} pages + ${Object.keys(partials).length} partials ` +
    `into src/generated/templates.js (UI_ASSET_HASH=${uiAssetHash})`
  );
  console.log('--- Built Asset Size Summary ---');
  console.log(`  public/ total            : ${formatKiB(publicTotalBytes)}`);
  console.log(`  public/ui/ total         : ${formatKiB(publicUiBytes)}`);
  console.log(`  public/ui/pages/ total   : ${formatKiB(publicUiPagesBytes)}`);
  console.log(`  public/ui/tokens.css     : ${formatKiB(tokensCssBuf.length)} (gzip ${formatKiB(zlib.gzipSync(tokensCssBuf).length)})`);
  console.log(`  public/ui/ui.css         : ${formatKiB(uiCssBuf.length)} (gzip ${formatKiB(zlib.gzipSync(uiCssBuf).length)})`);
  console.log(`  public/ui/ui-flows.js    : ${formatKiB(uiFlowsBuf.length)} (gzip ${formatKiB(zlib.gzipSync(uiFlowsBuf).length)}, unminified — awaits esbuild)`);
  console.log(`  CSS minification savings : ${formatKiB(stats.cssRawBytes)} -> ${formatKiB(stats.cssOutBytes)} (-${formatKiB(cssSavedBytes)}, -${cssSavedPct}%)`);
  console.log(`  src/generated/templates  : ${formatKiB(templatesBytes)} (gzip ${formatKiB(zlib.gzipSync(bundleSource).length)})`);
}

main();
