const { escapeHtml: esc } = require('./store');

const UI_ASSET_VER = '5';
const UI_HEAD = [
  `<link rel="stylesheet" href="/ui/tokens.css?v=${UI_ASSET_VER}">`,
  `<link rel="stylesheet" href="/ui/ui.css?v=${UI_ASSET_VER}">`,
  '<script src="/ui/htmx.min.js" defer></script>',
  `<script src="/ui/pulse-wasm.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-a11y.js?v=${UI_ASSET_VER}" defer></script>`,
  `<script src="/ui/ui-flows.js?v=${UI_ASSET_VER}" defer></script>`
].join('');

function normalizeHtml(html) {
  let out = String(html || '');
  // Strip dead IE9 html5shim conditional comments and direct script tags
  out = out.replace(/<!--\[if\s+lt\s+IE\s+9\]>[\s\S]*?html5shim\.googlecode\.com[\s\S]*?<!\[endif\]-->/gi, '');
  out = out.replace(/<script[^>]+html5shim\.googlecode\.com[^>]*>\s*<\/script>/gi, '');
  // Strip legacy duplicate /Content/ui/(shell|components|page-*).css links at serve time
  out = out.replace(/<link\b[^>]*href=["'][^"']*\/Content\/ui\/(shell|components|page-[^"']+)\.css(?:\?[^"']*)?["'][^>]*>\s*/gi, '');
  // Inject canonical UI_HEAD if this is a full HTML document
  if (out.includes('</head>') && !out.includes('/ui/ui.css')) {
    out = out.replace('</head>', `${UI_HEAD}\n</head>`);
  }
  return out;
}

function renderNotFoundHtml(pathname) {
  const safePath = esc(pathname || '/');
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Page Not Found — Dr. Naveena Ramnath Dental Clinic</title>
  ${UI_HEAD}
  <style>
    body.ui-404-body {
      margin: 0;
      min-height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
      background: var(--ui-bg, #F6F8F8);
      color: var(--ui-ink, #12211F);
      font-family: var(--ui-font, "Atkinson Hyperlegible Next", system-ui, sans-serif);
      padding: 24px;
    }
    .ui-404-card {
      width: 100%;
      max-width: 520px;
      background: var(--ui-surface, #FFFFFF);
      border: 1px solid var(--ui-line, rgba(18, 33, 31, 0.12));
      border-radius: 12px;
      padding: 32px;
    }
    .ui-404-code {
      display: inline-block;
      font-size: 13px;
      font-weight: 600;
      color: #0B6466;
      background: #E0F0EE;
      border-radius: 999px;
      padding: 4px 12px;
      margin-bottom: 12px;
      font-variant-numeric: tabular-nums;
    }
    .ui-404-title {
      margin: 0 0 10px 0;
      font-size: 24px;
      font-weight: 600;
      line-height: 1.25;
      color: #12211F;
    }
    .ui-404-desc {
      margin: 0 0 20px 0;
      font-size: 14px;
      line-height: 1.6;
      color: #3E504D;
    }
    .ui-404-path {
      display: inline-block;
      padding: 2px 6px;
      border-radius: 6px;
      background: #F0F5F4;
      color: #12211F;
      font-size: 13px;
      word-break: break-all;
    }
    .ui-404-actions {
      display: flex;
      flex-wrap: wrap;
      gap: 10px;
    }
    .ui-404-btn-primary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: 8px;
      background: #0B6466;
      color: #FFFFFF;
      text-decoration: none;
      font-size: 14px;
      font-weight: 600;
    }
    .ui-404-btn-primary:hover, .ui-404-btn-primary:focus-visible {
      background: #085153;
      color: #FFFFFF;
    }
    .ui-404-btn-secondary {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-height: 44px;
      padding: 10px 18px;
      border-radius: 8px;
      background: #FFFFFF;
      color: #12211F;
      border: 1px solid rgba(18, 33, 31, 0.22);
      text-decoration: none;
      font-size: 14px;
      font-weight: 500;
    }
    .ui-404-btn-secondary:hover, .ui-404-btn-secondary:focus-visible {
      background: #F0F7F6;
      color: #12211F;
    }
  </style>
</head>
<body class="ui-404-body">
  <main id="main-content" role="main" class="ui-404-card">
    <span class="ui-404-code">HTTP 404</span>
    <h1 class="ui-404-title">Page Not Found</h1>
    <p class="ui-404-desc">
      The requested route <code class="ui-404-path">${safePath}</code> does not exist in Dr. Naveena Ramnath Dental Clinic.
    </p>
    <div class="ui-404-actions">
      <a href="/home/index" class="ui-404-btn-primary">Return to Dashboard</a>
      <a href="/home/search" class="ui-404-btn-secondary">Patient Search</a>
      <a href="/calendar/index" class="ui-404-btn-secondary">Calendar</a>
    </div>
  </main>
</body>
</html>`;
}

module.exports = { UI_HEAD, normalizeHtml, renderNotFoundHtml };
