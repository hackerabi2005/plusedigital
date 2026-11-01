// ui-loop/assets.js - copies the self-hosted font and builds ui/icons.svg from Tabler icons.
// 1) npm install --save-dev @fontsource/atkinson-hyperlegible-next @tabler/icons
// 2) add icon names to ICONS below when you need more, then: node ui-loop/assets.js
const fs = require('fs');
const path = require('path');

const ICONS = ['home', 'calendar', 'users', 'user', 'search', 'flask', 'chart-bar', 'settings', 'logout', 'bell', 'plus', 'x', 'check',
  'alert-triangle', 'clock', 'phone', 'file-invoice', 'message-circle', 'dental', 'share', 'video', 'help'];

const fontSrc = path.join('node_modules', '@fontsource', 'atkinson-hyperlegible-next', 'files');
fs.mkdirSync(path.join('ui', 'fonts'), { recursive: true });
for (const w of [400, 600, 700]) {
  const f = 'atkinson-hyperlegible-next-latin-' + w + '-normal.woff2';
  fs.copyFileSync(path.join(fontSrc, f), path.join('ui', 'fonts', f));
}

const symbols = [];
for (const n of ICONS) {
  const file = path.join('node_modules', '@tabler', 'icons', 'icons', 'outline', n + '.svg');
  if (!fs.existsSync(file)) { console.log('icon not found, skipped: ' + n); continue; }
  const inner = fs.readFileSync(file, 'utf8').replace(/^[\s\S]*?<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '').trim();
  symbols.push('<symbol id="' + n + '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + inner + '</symbol>');
}
fs.writeFileSync(path.join('ui', 'icons.svg'), '<svg xmlns="http://www.w3.org/2000/svg">\n' + symbols.join('\n') + '\n</svg>\n');
console.log('fonts copied to ui/fonts, ui/icons.svg built with ' + symbols.length + ' icons');
console.log('Use an icon:  <svg class="ui-icon" aria-hidden="true"><use href="/ui/icons.svg#calendar"></use></svg>');
