const http = require('http');

const ASSETS_TO_CHECK = [
  { path: '/Content/ui/tokens.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '--ui-color-teal-600' },
  { path: '/content/ui/tokens.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '--ui-color-neutral-0' },
  { path: '/Content/ui/components.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '.ui-btn-primary' },
  { path: '/content/ui/components.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '.ui-table' },
  { path: '/Content/ui/shell.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '.ui-header' },
  { path: '/content/ui/shell.css', expectedMime: 'text/css', minBytes: 1000, mustContain: '.ui-sidebar' },
  { path: '/Content/ui/icons/icons.svg', expectedMime: 'image/svg+xml', minBytes: 500, mustContain: 'icon-dashboard' },
  { path: '/content/ui/icons/icons.svg', expectedMime: 'image/svg+xml', minBytes: 500, mustContain: 'icon-tooth' },
  { path: '/Content/ui/icons/LICENSE.txt', minBytes: 100, mustContain: 'MIT License' },
  { path: '/content/ui/icons/license.txt', minBytes: 100, mustContain: 'Permission is hereby granted' }
];

async function checkAsset(item) {
  return new Promise((resolve, reject) => {
    http.get(`http://localhost:3000${item.path}`, (res) => {
      let data = '';
      res.on('data', chunk => { data += chunk; });
      res.on('end', () => {
        const statusCode = res.statusCode;
        const contentType = res.headers['content-type'] || '';
        const size = Buffer.byteLength(data, 'utf8');

        // Check 1: HTTP 200
        if (statusCode !== 200) {
          return resolve({ path: item.path, pass: false, error: `Expected 200, got ${statusCode}` });
        }

        // Check 2: Non-empty (> 0 bytes) and minBytes threshold
        if (size <= 0 || size < (item.minBytes || 1)) {
          return resolve({ path: item.path, pass: false, error: `Size too small: ${size} bytes (minimum ${item.minBytes || 1})` });
        }

        // Check 3: Not fallback string
        if (data === '/* empty static css */' || data === '/* empty static js */') {
          return resolve({ path: item.path, pass: false, error: `Detected empty fallback trap string: "${data}"` });
        }

        // Check 4: MIME type check if specified
        if (item.expectedMime && !contentType.includes(item.expectedMime)) {
          return resolve({ path: item.path, pass: false, error: `Expected MIME ${item.expectedMime}, got ${contentType}` });
        }

        // Check 5: Must contain content snippet
        if (item.mustContain && !data.includes(item.mustContain)) {
          return resolve({ path: item.path, pass: false, error: `Missing required content snippet: "${item.mustContain}"` });
        }

        return resolve({ path: item.path, pass: true, size, contentType });
      });
    }).on('error', err => {
      resolve({ path: item.path, pass: false, error: err.message });
    });
  });
}

async function run() {
  console.log('=== VERIFYING NEWLY INTRODUCED FOUNDATION ASSETS (ANTI-EMPTY-200 TRAP) ===');
  let failures = 0;

  for (const asset of ASSETS_TO_CHECK) {
    const res = await checkAsset(asset);
    if (res.pass) {
      console.log(`✓ [PASS] [HTTP 200] [${res.size} bytes] [${res.contentType}] ${res.path}`);
    } else {
      console.error(`✗ [FAIL] ${res.path}: ${res.error}`);
      failures++;
    }
  }

  console.log('==========================================================================');
  if (failures === 0) {
    console.log(`ALL ${ASSETS_TO_CHECK.length}/${ASSETS_TO_CHECK.length} FOUNDATION ASSETS VERIFIED: NON-EMPTY HTTP 200 VALID.`);
    process.exit(0);
  } else {
    console.error(`FAILED: ${failures} asset(s) failed verification.`);
    process.exit(1);
  }
}

run();
