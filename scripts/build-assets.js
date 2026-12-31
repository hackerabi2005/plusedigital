/**
 * Builds Workers Static Assets (`public/`) and bundled Worker HTML/CSS templates (`src/generated/templates.js`).
 * Keeps `captured-public-assets/`, `ui/`, `cleaned-pages/`, and `cleaned-partials/` as single sources of truth.
 *
 * Build steps:
 * - Computes deterministic 8-char SHA-256 `UI_ASSET_HASH` over all files under `ui/` (including `ui/css/*`, `ui/flows/*`,
 *   `ui/pages/*`, `ui/tokens.css`, etc.).
 * - Rewrites all `/ui/*`, `/ui/pages/*`, and `/Content/images/dental/*` `?v=...` params to `?v=${uiAssetHash}`
 *   across built `public/` HTML/JS assets (before minification) and compiled `PAGES` / `PARTIALS` templates.
 * - Uses `esbuild` (installed via `npm ci`) to concatenate & minify `ui/css/*.css` -> `public/ui/ui.css`,
 *   bundle & minify `ui/flows/index.js` -> `public/ui/ui-flows.js` (IIFE, `es2020`), and minify `ui/tokens.css`
 *   plus all non-`.min.js` UI scripts. Falls back cleanly to `minifyCssSafe` (and unminified JS) when `esbuild`
 *   is unavailable, and falls back to `ui/ui.css` / `ui/ui-flows.js` if split directories are not yet present.
 * - Copies `ui/htmx.min.js` directly without re-minifying, and copies `ui/manifest.webmanifest` and `ui/sw.js`
 *   (unminified, with `__UI_ASSET_HASH__` stamped) to both `public/ui/` and `public/` (root scope `/`),
 *   with non-immutable Cache-Control rules in `public/_headers`.
 * - Verifies balanced CSS braces and zero `esbuild` warnings, and prints raw/minified/gzip size metrics.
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

function loadEsbuild() {
  try {
    return require('esbuild');
  } catch (err) {
    if (err && err.code === 'MODULE_NOT_FOUND' && /['"]esbuild['"]/.test(String(err.message))) {
      return null;
    }
    throw err;
  }
}

/**
 * Verifies balanced `{` / `}` braces outside CSS comments, strings, and url(...).
 */
function checkBalancedCss(css, label) {
  let depth = 0;
  let quote = '';
  let inUrl = false;
  let urlDepth = 0;
  for (let i = 0; i < css.length; i++) {
    const ch = css[i];
    const next = i + 1 < css.length ? css[i + 1] : '';
    if (quote) {
      if (ch === '\\' && next) { i++; continue; }
      if (ch === quote) quote = '';
      continue;
    }
    if (inUrl) {
      if (ch === '"' || ch === "'") { quote = ch; continue; }
      if (ch === '(') urlDepth++;
      else if (ch === ')') {
        urlDepth--;
        if (urlDepth <= 0) inUrl = false;
      }
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < css.length && !(css[i] === '*' && css[i + 1] === '/')) i++;
      i++;
      continue;
    }
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    if ((ch === 'u' || ch === 'U') && css.slice(i, i + 4).toLowerCase() === 'url(') {
      inUrl = true;
      urlDepth = 1;
      i += 3;
      continue;
    }
    if (ch === '{') depth++;
    else if (ch === '}') {
      depth--;
      if (depth < 0) throw new Error(`Unbalanced CSS (unexpected "}") in ${label}`);
    }
  }
  if (depth !== 0) throw new Error(`Unbalanced CSS (unclosed "{", depth=${depth}) in ${label}`);
}

function recordWarnings(warnings, label, list) {
  if (!list || !list.length) return;
  for (const w of list) warnings.push({ label, text: w.text || String(w), location: w.location || null });
}

function minifyCss(raw, label, esbuild, warnings) {
  const src = stripSourceMappingDirectives(raw);
  let out;
  if (esbuild) {
    const res = esbuild.transformSync(src, {
      loader: 'css',
      minify: true,
      legalComments: 'none',
      sourcefile: label
    });
    recordWarnings(warnings, label, res.warnings);
    out = res.code;
  } else {
    out = minifyCssSafe(src);
  }
  checkBalancedCss(out, label);
  return out;
}

function minifyJs(raw, label, esbuild, warnings) {
  const src = stripSourceMappingDirectives(raw);
  if (!esbuild) return src;
  const res = esbuild.transformSync(src, {
    loader: 'js',
    minify: true,
    target: ['es2020'],
    legalComments: 'none',
    sourcefile: label
  });
  recordWarnings(warnings, label, res.warnings);
  return res.code;
}

function copyDirRecursive(src, dest, {
  stripSourceMaps = false,
  minifyCssAssets = false,
  minifyJsAssets = false,
  uiAssetHash = '',
  esbuild = null,
  warnings = [],
  skipRelPaths = null,
  skipRelPrefixes = [],
  baseSrc = src,
  stats = null
} = {}) {
  if (!fs.existsSync(src)) return 0;
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (/notosanstamil/i.test(entry.name)) continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    const rel = path.relative(baseSrc, srcPath).replace(/\\/g, '/');
    if (skipRelPaths && skipRelPaths.has(rel)) continue;
    if (skipRelPrefixes.some((p) => rel === p || rel.startsWith(`${p}/`))) continue;
    if (entry.isDirectory()) {
      count += copyDirRecursive(srcPath, destPath, {
        stripSourceMaps,
        minifyCssAssets,
        minifyJsAssets,
        uiAssetHash,
        esbuild,
        warnings,
        skipRelPaths,
        skipRelPrefixes,
        baseSrc,
        stats
      });
    } else if (entry.isFile()) {
      const lower = entry.name.toLowerCase();
      if (lower.endsWith('.css')) {
        const raw = fs.readFileSync(srcPath, 'utf8');
        const processed = minifyCssAssets && !lower.endsWith('.min.css')
          ? minifyCss(raw, rel, esbuild, warnings)
          : (stripSourceMaps ? stripSourceMappingDirectives(raw) : raw);
        fs.writeFileSync(destPath, processed, 'utf8');
        if (stats) {
          stats.cssRawBytes += Buffer.byteLength(raw, 'utf8');
          stats.cssOutBytes += Buffer.byteLength(processed, 'utf8');
        }
      } else if (lower.endsWith('.min.js')) {
        fs.copyFileSync(srcPath, destPath);
        if (stats) {
          const size = fs.statSync(srcPath).size;
          stats.jsHtmlOutBytes += size;
        }
      } else if (lower.endsWith('.js')) {
        const raw = fs.readFileSync(srcPath, 'utf8');
        let prepared = stripSourceMaps ? stripSourceMappingDirectives(raw) : raw;
        if (uiAssetHash) prepared = rewriteAssetVersions(prepared, uiAssetHash);
        const processed = minifyJsAssets ? minifyJs(prepared, rel, esbuild, warnings) : prepared;
        fs.writeFileSync(destPath, processed, 'utf8');
        if (stats) {
          stats.jsRawBytes += Buffer.byteLength(raw, 'utf8');
          stats.jsOutBytes += Buffer.byteLength(processed, 'utf8');
          stats.jsHtmlOutBytes += Buffer.byteLength(processed, 'utf8');
        }
      } else if (lower.endsWith('.html')) {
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
  const textExtRe = /\.(?:js|mjs|cjs|css|html|webmanifest|json|svg|txt)$/i;
  for (const { rel, full } of collectFilesSorted(dirPath)) {
    hash.update(rel);
    hash.update('\0');
    const raw = fs.readFileSync(full);
    if (textExtRe.test(rel)) {
      hash.update(raw.toString('utf8').replace(/\r\n/g, '\n'), 'utf8');
    } else {
      hash.update(raw);
    }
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

function collectCssInputs(uiDir) {
  const cssDir = path.join(uiDir, 'css');
  const cssModules = collectFilesSorted(cssDir).filter((f) => f.rel.toLowerCase().endsWith('.css'));
  const hasBaseModules = cssModules.some((f) => !/^9\d-/.test(path.posix.basename(f.rel)));
  const legacyUiCss = path.join(uiDir, 'ui.css');
  if (hasBaseModules) {
    return cssModules.map((f) => ({ rel: `css/${f.rel}`, full: f.full }));
  }
  const inputs = [];
  if (fs.existsSync(legacyUiCss)) {
    inputs.push({ rel: 'ui.css', full: legacyUiCss });
  }
  for (const f of cssModules) {
    inputs.push({ rel: `css/${f.rel}`, full: f.full });
  }
  return inputs;
}

function buildUiCssBundle(uiDir, esbuild, warnings) {
  const inputs = collectCssInputs(uiDir);
  if (!inputs.length) return { code: '', rawBytes: 0, fileCount: 0, files: [] };
  const parts = inputs.map((f) => stripSourceMappingDirectives(fs.readFileSync(f.full, 'utf8')));
  const concatRaw = parts.join('\n');
  const rawBytes = Buffer.byteLength(concatRaw, 'utf8');
  const code = minifyCss(concatRaw, 'ui/ui.css', esbuild, warnings);
  return { code, rawBytes, fileCount: inputs.length, files: inputs.map((f) => f.rel) };
}

async function buildUiFlowsBundle(uiDir, uiAssetHash, esbuild, warnings) {
  const flowsDir = path.join(uiDir, 'flows');
  const flowsEntry = path.join(flowsDir, 'index.js');
  const legacyFlowsPath = path.join(uiDir, 'ui-flows.js');
  if (fs.existsSync(flowsEntry)) {
    if (!esbuild) {
      throw new Error('esbuild is required to bundle ui/flows/index.js (run npm ci)');
    }
    const LAZY_CHUNKS = new Set(['qr-pdf-lite.js', 'rx-india-data.js']);
    const flowFiles = collectFilesSorted(flowsDir).filter((f) => f.rel.toLowerCase().endsWith('.js') && !LAZY_CHUNKS.has(path.basename(f.rel)));
    const rawBytes = flowFiles.reduce((sum, f) => sum + fs.statSync(f.full).size, 0);
    const uiDirResolved = path.resolve(uiDir) + path.sep;
    const rewritePlugin = {
      name: 'dentagram-rewrite-asset-versions',
      setup(build) {
        build.onLoad({ filter: /\.js$/ }, (args) => {
          const resolved = path.resolve(args.path);
          if (!resolved.startsWith(uiDirResolved)) return null;
          const raw = fs.readFileSync(resolved, 'utf8');
          return {
            contents: rewriteAssetVersions(stripSourceMappingDirectives(raw), uiAssetHash),
            loader: 'js',
            resolveDir: path.dirname(resolved)
          };
        });
      }
    };
    const res = await esbuild.build({
      entryPoints: [flowsEntry],
      bundle: true,
      write: false,
      format: 'iife',
      minify: true,
      charset: 'utf8',
      target: ['es2020'],
      legalComments: 'none',
      platform: 'browser',
      logLevel: 'silent',
      plugins: [rewritePlugin]
    });
    recordWarnings(warnings, 'ui/flows/index.js', res.warnings);
    return {
      code: res.outputFiles[0].text,
      rawBytes,
      mode: `bundled+minified via esbuild iife (${flowFiles.length} modules)`
    };
  }
  if (fs.existsSync(legacyFlowsPath)) {
    const raw = fs.readFileSync(legacyFlowsPath, 'utf8');
    const rawBytes = Buffer.byteLength(raw, 'utf8');
    const prepared = rewriteAssetVersions(stripSourceMappingDirectives(raw), uiAssetHash);
    const code = minifyJs(prepared, 'ui/ui-flows.js', esbuild, warnings);
    return {
      code,
      rawBytes,
      mode: esbuild ? 'minified via esbuild (legacy ui/ui-flows.js)' : 'unminified (esbuild unavailable)'
    };
  }
  throw new Error('Missing both ui/flows/index.js and ui/ui-flows.js');
}

async function buildStandaloneFlowChunk(uiDir, filename, uiAssetHash, esbuild, warnings) {
  const srcPath = path.join(uiDir, 'flows', filename);
  if (!fs.existsSync(srcPath)) return null;
  const raw = fs.readFileSync(srcPath, 'utf8');
  const rawBytes = Buffer.byteLength(raw, 'utf8');
  if (!esbuild) {
    return { code: rewriteAssetVersions(stripSourceMappingDirectives(raw), uiAssetHash), rawBytes };
  }
  const res = await esbuild.build({
    entryPoints: [srcPath],
    bundle: true,
    write: false,
    format: 'iife',
    minify: true,
    charset: 'utf8',
    target: ['es2020'],
    legalComments: 'none',
    platform: 'browser',
    logLevel: 'silent'
  });
  recordWarnings(warnings, `ui/flows/${filename}`, res.warnings);
  return { code: rewriteAssetVersions(res.outputFiles[0].text, uiAssetHash), rawBytes };
}

async function main() {
  fs.rmSync(PUBLIC_DIR, { recursive: true, force: true });
  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(GEN_DIR, { recursive: true });

  const esbuild = loadEsbuild();
  const warnings = [];
  const uiDir = path.join(ROOT, 'ui');
  const publicUiDir = path.join(PUBLIC_DIR, 'ui');
  const uiAssetHash = computeUiAssetHash(uiDir);
  const stats = { cssRawBytes: 0, cssOutBytes: 0, jsRawBytes: 0, jsOutBytes: 0, jsHtmlOutBytes: 0 };

  const capturedCount = copyDirRecursive(path.join(ROOT, 'captured-public-assets'), PUBLIC_DIR, {
    stripSourceMaps: true,
    minifyCssAssets: true,
    minifyJsAssets: true,
    uiAssetHash,
    esbuild,
    warnings,
    stats
  });
  let uiCount = copyDirRecursive(uiDir, publicUiDir, {
    stripSourceMaps: true,
    minifyCssAssets: true,
    minifyJsAssets: true,
    uiAssetHash,
    esbuild,
    warnings,
    skipRelPaths: new Set(['ui.css', 'ui-flows.js', 'tokens.css', 'sw.js']),
    skipRelPrefixes: ['css', 'flows'],
    stats
  });

  // Concatenate & minify ui/css/*.css (or fallback ui/ui.css) -> public/ui/ui.css
  const uiCssBundle = buildUiCssBundle(uiDir, esbuild, warnings);
  const uiCssBuf = Buffer.from(uiCssBundle.code, 'utf8');
  fs.writeFileSync(path.join(publicUiDir, 'ui.css'), uiCssBuf);
  stats.cssRawBytes += uiCssBundle.rawBytes;
  stats.cssOutBytes += uiCssBuf.length;
  uiCount++;

  // Bundle & minify ui/flows/index.js (or fallback ui/ui-flows.js) -> public/ui/ui-flows.js
  const uiFlowsBundle = await buildUiFlowsBundle(uiDir, uiAssetHash, esbuild, warnings);
  const uiFlowsBuf = Buffer.from(uiFlowsBundle.code, 'utf8');
  fs.writeFileSync(path.join(publicUiDir, 'ui-flows.js'), uiFlowsBuf);
  stats.jsRawBytes += uiFlowsBundle.rawBytes;
  stats.jsOutBytes += uiFlowsBuf.length;
  stats.jsHtmlOutBytes += uiFlowsBuf.length;
  uiCount++;

  // Emit lazy-loaded standalone chunks (never statically imported into ui-flows.js)
  const lazyChunks = ['qr-pdf-lite.js', 'rx-india-data.js'];
  const lazyChunkMetrics = [];
  for (const chunkName of lazyChunks) {
    const built = await buildStandaloneFlowChunk(uiDir, chunkName, uiAssetHash, esbuild, warnings);
    if (!built) continue;
    const buf = Buffer.from(built.code, 'utf8');
    fs.writeFileSync(path.join(publicUiDir, chunkName), buf);
    stats.jsRawBytes += built.rawBytes;
    stats.jsOutBytes += buf.length;
    stats.jsHtmlOutBytes += buf.length;
    lazyChunkMetrics.push({ name: chunkName, raw: built.rawBytes, out: buf.length, gz: zlib.gzipSync(buf).length });
    uiCount++;
  }

  // Minify ui/tokens.css once and reuse for both public/ui/tokens.css and templates.js
  const tokensCssPath = path.join(uiDir, 'tokens.css');
  let tokensCss = '';
  let tokensRawBytes = 0;
  let tokensCssBuf = Buffer.alloc(0);
  if (fs.existsSync(tokensCssPath)) {
    const tokensRaw = fs.readFileSync(tokensCssPath, 'utf8');
    tokensRawBytes = Buffer.byteLength(tokensRaw, 'utf8');
    tokensCss = minifyCss(tokensRaw, 'ui/tokens.css', esbuild, warnings);
    tokensCssBuf = Buffer.from(tokensCss, 'utf8');
    fs.writeFileSync(path.join(publicUiDir, 'tokens.css'), tokensCssBuf);
    stats.cssRawBytes += tokensRawBytes;
    stats.cssOutBytes += tokensCssBuf.length;
    uiCount++;
  }

  // Stamp ui/sw.js without minifying; copy manifest.webmanifest and stamped sw.js to both public/ui/ and public/ root
  let pwaRootCount = 0;
  const manifestSrc = path.join(uiDir, 'manifest.webmanifest');
  if (fs.existsSync(manifestSrc)) {
    fs.copyFileSync(manifestSrc, path.join(PUBLIC_DIR, 'manifest.webmanifest'));
    pwaRootCount++;
  }
  const swSrc = path.join(uiDir, 'sw.js');
  if (fs.existsSync(swSrc)) {
    const swOut = rewriteAssetVersions(stripSourceMappingDirectives(fs.readFileSync(swSrc, 'utf8')), uiAssetHash);
    fs.writeFileSync(path.join(publicUiDir, 'sw.js'), swOut, 'utf8');
    fs.writeFileSync(path.join(PUBLIC_DIR, 'sw.js'), swOut, 'utf8');
    uiCount++;
    pwaRootCount++;
  }

  if (warnings.length) {
    for (const w of warnings) {
      const loc = w.location ? ` (${w.location.file}:${w.location.line}:${w.location.column})` : '';
      console.error(`esbuild warning [${w.label}]${loc}: ${w.text}`);
    }
    throw new Error(`Build produced ${warnings.length} esbuild warning(s)`);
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
  const publicUiBytes = sumDirBytes(publicUiDir);
  const publicUiPagesBytes = sumDirBytes(path.join(publicUiDir, 'pages'));
  const templatesBytes = Buffer.byteLength(bundleSource, 'utf8');
  const cssSavedBytes = Math.max(0, stats.cssRawBytes - stats.cssOutBytes);
  const cssSavedPct = stats.cssRawBytes > 0 ? ((cssSavedBytes / stats.cssRawBytes) * 100).toFixed(1) : '0.0';
  const jsSavedBytes = Math.max(0, stats.jsRawBytes - stats.jsOutBytes);
  const jsSavedPct = stats.jsRawBytes > 0 ? ((jsSavedBytes / stats.jsRawBytes) * 100).toFixed(1) : '0.0';

  console.log(
    `Built ${capturedCount + uiCount + pwaRootCount} static assets into public/ ` +
    `(${capturedCount} captured, ${uiCount} ui/, ${pwaRootCount} root PWA) ` +
    `and ${Object.keys(pages).length} pages + ${Object.keys(partials).length} partials ` +
    `into src/generated/templates.js (UI_ASSET_HASH=${uiAssetHash}, ` +
    `minifier=${esbuild ? `esbuild ${esbuild.version}` : 'fallback'})`
  );
  console.log('--- Built Asset Size Summary ---');
  console.log(`  public/ total            : ${formatKiB(publicTotalBytes)}`);
  console.log(`  public/ui/ total         : ${formatKiB(publicUiBytes)}`);
  console.log(`  public/ui/pages/ total   : ${formatKiB(publicUiPagesBytes)}`);
  console.log(`  public/ui/tokens.css     : ${formatKiB(tokensRawBytes)} -> ${formatKiB(tokensCssBuf.length)} (gzip ${formatKiB(zlib.gzipSync(tokensCssBuf).length)})`);
  console.log(`  public/ui/ui.css         : ${formatKiB(uiCssBundle.rawBytes)} -> ${formatKiB(uiCssBuf.length)} (gzip ${formatKiB(zlib.gzipSync(uiCssBuf).length)}, ${uiCssBundle.fileCount} file(s))`);
  console.log(`  public/ui/ui-flows.js    : ${formatKiB(uiFlowsBundle.rawBytes)} -> ${formatKiB(uiFlowsBuf.length)} (gzip ${formatKiB(zlib.gzipSync(uiFlowsBuf).length)}, ${uiFlowsBundle.mode})`);
  for (const m of lazyChunkMetrics) {
    console.log(`  public/ui/${m.name.padEnd(15)}: ${formatKiB(m.raw)} -> ${formatKiB(m.out)} (gzip ${formatKiB(m.gz)}, lazy iife)`);
  }
  console.log(`  CSS minification savings : ${formatKiB(stats.cssRawBytes)} -> ${formatKiB(stats.cssOutBytes)} (-${formatKiB(cssSavedBytes)}, -${cssSavedPct}%)`);
  console.log(`  JS minification savings  : ${formatKiB(stats.jsRawBytes)} -> ${formatKiB(stats.jsOutBytes)} (-${formatKiB(jsSavedBytes)}, -${jsSavedPct}%)`);
  console.log(`  src/generated/templates  : ${formatKiB(templatesBytes)} (gzip ${formatKiB(zlib.gzipSync(bundleSource).length)})`);
  console.log(`  esbuild warnings         : ${warnings.length}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
