const fs = require('fs');
const path = require('path');

const repoRoot = path.resolve(__dirname, '../../..');

// Helper to recurse files
function getFiles(dir, ext) {
  let res = [];
  if (!fs.existsSync(dir)) return res;
  const list = fs.readdirSync(dir);
  for (const f of list) {
    const full = path.join(dir, f);
    const stat = fs.statSync(full);
    if (stat.isDirectory()) {
      res = res.concat(getFiles(full, ext));
    } else if (f.endsWith(ext)) {
      res.push(full);
    }
  }
  return res;
}

// Strip comments from CSS
function stripComments(css) {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

// Tokenize and count rules, selectors, declarations, !important, etc.
function analyzeCssText(cssText) {
  const clean = stripComments(cssText);
  let importantCount = 0;
  let ruleCount = 0;
  const selectors = new Set();
  let declarationCount = 0;
  const colors = {};
  const fontFamilies = {};
  const fontSizes = {};
  const fontWeights = {};
  const lineHeights = {};
  let idSelectorCount = 0;
  let deepSelectorCount = 0;
  const mediaQueries = [];

  // Count !important
  const importantMatches = clean.match(/!important/gi);
  if (importantMatches) importantCount = importantMatches.length;

  // Extract media queries
  const mediaMatches = clean.match(/@media[^{]+\{/gi);
  if (mediaMatches) {
    mediaMatches.forEach(m => mediaQueries.push(m.trim()));
  }

  // Parse blocks
  // Regex to match selector { declarations }
  // We can use a parser loop handling nested braces (for @media)
  let depth = 0;
  let buffer = '';
  let currentSelector = '';

  for (let i = 0; i < clean.length; i++) {
    const char = clean[i];
    if (char === '{') {
      if (depth === 0) {
        currentSelector = buffer.trim();
        buffer = '';
      } else if (depth === 1 && currentSelector.startsWith('@media')) {
        // nested rule inside media query
        // we can track it
      }
      depth++;
    } else if (char === '}') {
      depth--;
      if (depth === 0) {
        // End of rule or media block
        if (!currentSelector.startsWith('@')) {
          ruleCount++;
          // Split compound selectors
          currentSelector.split(',').forEach(sel => {
            const s = sel.trim().replace(/\s+/g, ' ');
            if (s) {
              selectors.add(s);
              if (s.includes('#')) idSelectorCount++;
              const parts = s.split(/[\s>+~]+/);
              if (parts.length >= 4) deepSelectorCount++;
            }
          });
          // Declarations inside buffer
          const decls = buffer.split(';').map(d => d.trim()).filter(Boolean);
          decls.forEach(decl => {
            declarationCount++;
            parseDeclaration(decl, colors, fontFamilies, fontSizes, fontWeights, lineHeights);
          });
        } else if (currentSelector.startsWith('@media')) {
          // Inside media query, parse rules
          parseInnerRules(buffer, selectors, colors, fontFamilies, fontSizes, fontWeights, lineHeights, (r, d, id, deep) => {
            ruleCount += r;
            declarationCount += d;
            idSelectorCount += id;
            deepSelectorCount += deep;
          });
        }
        buffer = '';
        currentSelector = '';
      } else if (depth === 1 && currentSelector.startsWith('@media')) {
        // Handled in parseInnerRules
      }
    } else {
      buffer += char;
    }
  }

  // Also extract colors directly from raw clean text to catch all color usages
  extractColorsFromText(clean, colors);

  return {
    importantCount,
    ruleCount,
    uniqueSelectorCount: selectors.size,
    selectors: Array.from(selectors),
    declarationCount,
    idSelectorCount,
    deepSelectorCount,
    colors,
    fontFamilies,
    fontSizes,
    fontWeights,
    lineHeights,
    mediaQueryCount: mediaQueries.length
  };
}

function parseInnerRules(innerCss, selectors, colors, fontFamilies, fontSizes, fontWeights, lineHeights, cb) {
  let rCount = 0;
  let dCount = 0;
  let idCount = 0;
  let deepCount = 0;

  // Simple rule matching inside media query
  const ruleRe = /([^{}]+)\{([^{}]+)\}/g;
  let match;
  while ((match = ruleRe.exec(innerCss)) !== null) {
    const selPart = match[1].trim();
    const declPart = match[2].trim();
    if (!selPart.startsWith('@')) {
      rCount++;
      selPart.split(',').forEach(sel => {
        const s = sel.trim().replace(/\s+/g, ' ');
        if (s) {
          selectors.add(s);
          if (s.includes('#')) idCount++;
          const parts = s.split(/[\s>+~]+/);
          if (parts.length >= 4) deepCount++;
        }
      });
      const decls = declPart.split(';').map(d => d.trim()).filter(Boolean);
      decls.forEach(decl => {
        dCount++;
        parseDeclaration(decl, colors, fontFamilies, fontSizes, fontWeights, lineHeights);
      });
    }
  }
  cb(rCount, dCount, idCount, deepCount);
}

function parseDeclaration(decl, colors, fontFamilies, fontSizes, fontWeights, lineHeights) {
  const colonIdx = decl.indexOf(':');
  if (colonIdx === -1) return;
  const prop = decl.substring(0, colonIdx).trim().toLowerCase();
  const val = decl.substring(colonIdx + 1).replace(/!important/gi, '').trim();

  if (prop === 'font-family') {
    fontFamilies[val] = (fontFamilies[val] || 0) + 1;
  } else if (prop === 'font-size') {
    fontSizes[val] = (fontSizes[val] || 0) + 1;
  } else if (prop === 'font-weight') {
    fontWeights[val] = (fontWeights[val] || 0) + 1;
  } else if (prop === 'line-height') {
    lineHeights[val] = (lineHeights[val] || 0) + 1;
  }
}

function extractColorsFromText(text, colorMap) {
  // Hex colors #fff, #ffffff, #ffffff80
  const hexMatches = text.match(/#([0-9a-fA-F]{3,8})\b/g);
  if (hexMatches) {
    hexMatches.forEach(h => {
      const lower = h.toLowerCase();
      // Filter out non-colors like #1, #menu
      if (/^#[0-9a-f]{3}$|^#[0-9a-f]{6}$|^#[0-9a-f]{8}$/.test(lower)) {
        colorMap[lower] = (colorMap[lower] || 0) + 1;
      }
    });
  }

  // rgb/rgba
  const rgbMatches = text.match(/rgba?\([^)]+\)/gi);
  if (rgbMatches) {
    rgbMatches.forEach(rgb => {
      const cleanRgb = rgb.toLowerCase().replace(/\s+/g, ' ');
      colorMap[cleanRgb] = (colorMap[cleanRgb] || 0) + 1;
    });
  }
}

// 1. Analyze all 39 CSS files
const cssFiles = getFiles(path.join(repoRoot, 'captured-public-assets/Content'), '.css');
console.log(`Found ${cssFiles.length} CSS files in captured-public-assets/Content`);

let totalCssBytes = 0;
let totalCssLines = 0;
let totalCssRules = 0;
let totalCssDeclarations = 0;
let totalCssImportants = 0;
let totalCssIdSelectors = 0;
let totalCssDeepSelectors = 0;
const globalSelectors = new Set();
const globalColors = {};
const globalFontFamilies = {};
const globalFontSizes = {};
const globalFontWeights = {};

const fileSummaries = [];

cssFiles.forEach(file => {
  const rel = path.relative(repoRoot, file).replace(/\\/g, '/');
  const raw = fs.readFileSync(file, 'utf8');
  const size = fs.statSync(file).size;
  const lines = raw.split('\n').length;
  totalCssBytes += size;
  totalCssLines += lines;

  const res = analyzeCssText(raw);
  totalCssRules += res.ruleCount;
  totalCssDeclarations += res.declarationCount;
  totalCssImportants += res.importantCount;
  totalCssIdSelectors += res.idSelectorCount;
  totalCssDeepSelectors += res.deepSelectorCount;

  res.selectors.forEach(s => globalSelectors.add(s));
  Object.entries(res.colors).forEach(([c, n]) => globalColors[c] = (globalColors[c] || 0) + n);
  Object.entries(res.fontFamilies).forEach(([f, n]) => globalFontFamilies[f] = (globalFontFamilies[f] || 0) + n);
  Object.entries(res.fontSizes).forEach(([s, n]) => globalFontSizes[s] = (globalFontSizes[s] || 0) + n);
  Object.entries(res.fontWeights).forEach(([w, n]) => globalFontWeights[w] = (globalFontWeights[w] || 0) + n);

  fileSummaries.push({
    file: rel,
    size,
    lines,
    rules: res.ruleCount,
    selectors: res.uniqueSelectorCount,
    decls: res.declarationCount,
    importants: res.importantCount,
    idSelectors: res.idSelectorCount,
    mediaQueries: res.mediaQueryCount
  });
});

console.log('=== CSS FILES QUANTITATIVE SUMMARY ===');
console.log(`Total CSS files: ${cssFiles.length}`);
console.log(`Total CSS bytes: ${totalCssBytes.toLocaleString()} bytes`);
console.log(`Total CSS lines: ${totalCssLines.toLocaleString()} lines`);
console.log(`Total rules in CSS files: ${totalCssRules.toLocaleString()}`);
console.log(`Total declarations in CSS files: ${totalCssDeclarations.toLocaleString()}`);
console.log(`Total unique selectors in CSS files: ${globalSelectors.size.toLocaleString()}`);
console.log(`Total !important instances in CSS files: ${totalCssImportants.toLocaleString()}`);
console.log(`Total ID selectors in CSS files: ${totalCssIdSelectors.toLocaleString()}`);
console.log(`Total deep selectors (depth>=4) in CSS files: ${totalCssDeepSelectors.toLocaleString()}`);

// 2. Analyze <style> tags in cleaned-pages, cleaned-partials, server.js
function extractStyleTags(dir) {
  const files = getFiles(path.join(repoRoot, dir), '.html');
  const styles = [];
  files.forEach(f => {
    const rel = path.relative(repoRoot, f).replace(/\\/g, '/');
    const content = fs.readFileSync(f, 'utf8');
    const matches = content.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi);
    for (const match of matches) {
      styles.push({ file: rel, css: match[1] });
    }
  });
  return styles;
}

const cleanedStyles = extractStyleTags('cleaned-pages').concat(extractStyleTags('cleaned-partials'));
// Server.js GLOBAL_LAYOUT_FIX
const serverContent = fs.readFileSync(path.join(repoRoot, 'server.js'), 'utf8');
const serverMatch = serverContent.match(/const GLOBAL_LAYOUT_FIX = `\s*<style[^>]*>([\s\S]*?)<\/style>\s*`;/);
if (serverMatch) {
  cleanedStyles.push({ file: 'server.js', css: serverMatch[1] });
}

let styleTagRules = 0;
let styleTagDecls = 0;
let styleTagImportants = 0;
const styleTagSelectors = new Set();

cleanedStyles.forEach(s => {
  const res = analyzeCssText(s.css);
  styleTagRules += res.ruleCount;
  styleTagDecls += res.declarationCount;
  styleTagImportants += res.importantCount;
  res.selectors.forEach(sel => {
    styleTagSelectors.add(sel);
    globalSelectors.add(sel);
  });
  Object.entries(res.colors).forEach(([c, n]) => globalColors[c] = (globalColors[c] || 0) + n);
  Object.entries(res.fontFamilies).forEach(([f, n]) => globalFontFamilies[f] = (globalFontFamilies[f] || 0) + n);
  Object.entries(res.fontSizes).forEach(([sz, n]) => globalFontSizes[sz] = (globalFontSizes[sz] || 0) + n);
  Object.entries(res.fontWeights).forEach(([w, n]) => globalFontWeights[w] = (globalFontWeights[w] || 0) + n);
});

console.log('\n=== INLINE <style> TAGS SUMMARY (including server.js) ===');
console.log(`Total <style> tags analyzed: ${cleanedStyles.length}`);
console.log(`Total rules in <style> tags: ${styleTagRules.toLocaleString()}`);
console.log(`Total declarations in <style> tags: ${styleTagDecls.toLocaleString()}`);
console.log(`Total unique selectors in <style> tags: ${styleTagSelectors.size.toLocaleString()}`);
console.log(`Total !important in <style> tags: ${styleTagImportants.toLocaleString()}`);

// 3. Analyze inline style="..." attributes
let totalInlineAttrs = 0;
let totalInlineDecls = 0;
let totalInlineImportants = 0;
const inlineColors = {};

['cleaned-pages', 'cleaned-partials'].forEach(d => {
  const files = getFiles(path.join(repoRoot, d), '.html');
  files.forEach(f => {
    const content = fs.readFileSync(f, 'utf8');
    const matches = content.matchAll(/\bstyle\s*=\s*(["'])(.*?)\1/gi);
    for (const match of matches) {
      totalInlineAttrs++;
      const val = match[2];
      if (/!important/i.test(val)) totalInlineImportants++;
      const decls = val.split(';').map(x => x.trim()).filter(Boolean);
      totalInlineDecls += decls.length;
      decls.forEach(d => {
        parseDeclaration(d, inlineColors, globalFontFamilies, globalFontSizes, globalFontWeights, {});
      });
      extractColorsFromText(val, inlineColors);
      extractColorsFromText(val, globalColors);
    }
  });
});

console.log('\n=== INLINE style="..." ATTRIBUTES SUMMARY ===');
console.log(`Total inline style="..." instances: ${totalInlineAttrs.toLocaleString()}`);
console.log(`Total inline declarations: ${totalInlineDecls.toLocaleString()}`);
console.log(`Total !important in inline style attributes: ${totalInlineImportants.toLocaleString()}`);

// Combined Grand Total
console.log('\n=== GRAND TOTAL QUANTITATIVE BASELINE ===');
console.log(`Total CSS files: ${cssFiles.length}`);
console.log(`Total combined rules: ${(totalCssRules + styleTagRules).toLocaleString()}`);
console.log(`Total combined unique selectors: ${globalSelectors.size.toLocaleString()}`);
console.log(`Total combined declarations: ${(totalCssDeclarations + styleTagDecls + totalInlineDecls).toLocaleString()}`);
console.log(`Total combined !important instances: ${(totalCssImportants + styleTagImportants + totalInlineImportants).toLocaleString()}`);
console.log(`Total inline style attributes: ${totalInlineAttrs.toLocaleString()}`);
console.log(`Total embedded <style> tags: ${cleanedStyles.length}`);

// Write JSON summary for deep reference
fs.writeFileSync(path.join(__dirname, 'css_metrics.json'), JSON.stringify({
  files: fileSummaries,
  totals: {
    cssFileCount: cssFiles.length,
    cssTotalBytes: totalCssBytes,
    cssTotalLines: totalCssLines,
    cssRules: totalCssRules,
    cssDeclarations: totalCssDeclarations,
    cssUniqueSelectors: globalSelectors.size,
    cssImportants: totalCssImportants,
    styleTagCount: cleanedStyles.length,
    styleTagRules,
    styleTagDeclarations: styleTagDecls,
    styleTagImportants,
    inlineStyleAttributes: totalInlineAttrs,
    inlineStyleDeclarations: totalInlineDecls,
    inlineStyleImportants: totalInlineImportants,
    grandTotalRules: totalCssRules + styleTagRules,
    grandTotalDeclarations: totalCssDeclarations + styleTagDecls + totalInlineDecls,
    grandTotalImportants: totalCssImportants + styleTagImportants + totalInlineImportants
  },
  topColors: Object.entries(globalColors).sort((a,b) => b[1]-a[1]).slice(0, 100),
  topFontFamilies: Object.entries(globalFontFamilies).sort((a,b) => b[1]-a[1]),
  topFontSizes: Object.entries(globalFontSizes).sort((a,b) => b[1]-a[1]).slice(0, 50),
  topFontWeights: Object.entries(globalFontWeights).sort((a,b) => b[1]-a[1])
}, null, 2));

console.log('\nWrote css_metrics.json successfully.');
