// Dentagram — Centralized Security Hardening (CSP, CSRF, Sanitization, Formula Injection Defense)

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://player.vimeo.com",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'"
].join('; ');

const ALLOWED_EMBED_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
  'youtube-nocookie.com',
  'vimeo.com',
  'player.vimeo.com'
]);

const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

function applySecurityHeaders(response, isHttps, { isHtml = false, noStore = false, frameOptions = 'DENY', csp = '' } = {}) {
  if (!response) return response;
  const resolvedCsp = csp || (isHtml ? CSP_POLICY : '');
  const resolvedFrame = frameOptions || 'DENY';
  try {
    const h = response.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('X-Frame-Options', resolvedFrame);
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    h.set('X-Robots-Tag', 'noindex, nofollow');
    if (resolvedCsp) {
      h.set('Content-Security-Policy', resolvedCsp);
    }
    if (noStore) {
      h.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      h.set('Pragma', 'no-cache');
    }
    if (isHttps) {
      h.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }
    return response;
  } catch {
    const headers = new Headers(response.headers);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('X-Frame-Options', resolvedFrame);
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (resolvedCsp) headers.set('Content-Security-Policy', resolvedCsp);
    if (noStore) {
      headers.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      headers.set('Pragma', 'no-cache');
    }
    if (isHttps) headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
}

function isSameOriginMutation(request, parsedUrl) {
  const method = request.method.toUpperCase();
  if (method === 'GET' || method === 'HEAD' || method === 'OPTIONS') return true;

  const fetchSite = String(request.headers.get('Sec-Fetch-Site') || '').trim().toLowerCase();
  if (fetchSite === 'cross-site') return false;

  const origin = String(request.headers.get('Origin') || '').trim();
  if (origin) {
    if (origin === 'null') return false;
    return origin.toLowerCase() === parsedUrl.origin.toLowerCase();
  }

  const referer = String(request.headers.get('Referer') || '').trim();
  if (referer) {
    try {
      return new URL(referer).origin.toLowerCase() === parsedUrl.origin.toLowerCase();
    } catch {
      return false;
    }
  }

  if (fetchSite === 'same-origin') return true;

  // Fail closed when a session cookie is sent without Origin, Referer, or Sec-Fetch-Site: same-origin.
  const cookie = String(request.headers.get('Cookie') || '');
  if (/(?:^|;\s*)(?:PulseAuth|DentagramAdmin)=/.test(cookie)) return false;
  return true;
}

function stripProtoPollution(val, depth = 0) {
  if (depth > 8 || val === null || typeof val !== 'object') return val;
  if (Array.isArray(val)) return val.map((item) => stripProtoPollution(item, depth + 1));
  const out = {};
  for (const [k, v] of Object.entries(val)) {
    if (FORBIDDEN_KEYS.has(k)) continue;
    out[k] = stripProtoPollution(v, depth + 1);
  }
  return out;
}

function clampString(val, maxLen = 500) {
  const s = String(val ?? '').trim();
  return s.length > maxLen ? s.slice(0, maxLen) : s;
}

function safeNumber(val, { min = 0, max = 100000000, fallback = 0 } = {}) {
  const n = Number(val);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function sanitizeFilename(raw) {
  const cleaned = String(raw || '')
    .replace(/[\r\n\0]/g, '')
    .replace(/[/\\]+/g, '_')
    .replace(/\.\.+/g, '.')
    .trim();
  return clampString(cleaned || 'attachment', 140);
}

function sanitizeEmbedUrl(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  try {
    const u = new URL(s);
    if (u.protocol !== 'https:') return '';
    if (!ALLOWED_EMBED_HOSTS.has(u.hostname.toLowerCase())) return '';
    return u.toString();
  } catch {
    return '';
  }
}

function safeCsvCell(v) {
  let s = String(v ?? '');
  // Neutralize Excel / Google Sheets CSV formula injection (DDE / macro formulas)
  if (/^[\s]*[=+\-@\t\r]/.test(s)) {
    s = `'${s}`;
  }
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function getClientIp(request) {
  const cfIp = request.headers.get('CF-Connecting-IP');
  if (cfIp) return clampString(cfIp, 64);
  const xff = request.headers.get('X-Forwarded-For');
  if (xff) return clampString(xff.split(',')[0], 64);
  return 'local';
}

function sanitizeLoginId(raw) {
  return String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9._@-]/g, '')
    .slice(0, 64);
}

const UNSAFE_UPLOAD_EXTS = new Set([
  'svg', 'svgz', 'html', 'htm', 'xhtml', 'xml', 'js', 'mjs', 'cjs', 'ts',
  'php', 'asp', 'aspx', 'jsp', 'py', 'rb', 'sh', 'bat', 'cmd', 'ps1',
  'exe', 'dll', 'msi', 'scr', 'com', 'vbs', 'hta', 'jar', 'swf'
]);

const UNSAFE_UPLOAD_MIMES = new Set([
  'image/svg+xml', 'text/html', 'application/xhtml+xml', 'text/javascript',
  'application/javascript', 'application/x-javascript', 'text/xml', 'application/xml',
  'application/x-msdownload', 'application/x-executable', 'application/x-sh',
  'text/x-script', 'application/x-httpd-php'
]);

const MIME_ALIAS_MAP = {
  'image/jpg': 'image/jpeg',
  'image/pjpeg': 'image/jpeg',
  'image/x-png': 'image/png'
};

function detectSafeFileFormat(bytes, declaredMime = '', fileName = '') {
  let buf = null;
  if (bytes instanceof Uint8Array) {
    buf = bytes;
  } else if (bytes instanceof ArrayBuffer) {
    buf = new Uint8Array(bytes);
  } else if (ArrayBuffer.isView(bytes)) {
    buf = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }
  if (!buf || buf.byteLength < 5) {
    return { ok: false, error: 'File is empty or too small to be a valid image or PDF.' };
  }

  const rawMime = String(declaredMime || '').split(';')[0].trim().toLowerCase();
  const normMime = MIME_ALIAS_MAP[rawMime] || rawMime;
  const cleanName = String(fileName || '').trim();
  const extMatch = cleanName.toLowerCase().match(/\.([a-z0-9]+)$/);
  const ext = extMatch ? extMatch[1] : '';

  if (UNSAFE_UPLOAD_EXTS.has(ext) || UNSAFE_UPLOAD_MIMES.has(normMime)) {
    return { ok: false, error: 'SVG, HTML, script, XML, and executable files are blocked for security.' };
  }

  let detected = null;
  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.byteLength >= 8 &&
    buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
    buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a
  ) {
    detected = { mime: 'image/png', exts: ['png'], isImage: true };
  } else if (buf.byteLength >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    // JPEG: FF D8 FF
    detected = { mime: 'image/jpeg', exts: ['jpg', 'jpeg'], isImage: true };
  } else if (
    buf.byteLength >= 12 &&
    buf[0] === 0x52 && buf[1] === 0x49 && buf[2] === 0x46 && buf[3] === 0x46 &&
    buf[8] === 0x57 && buf[9] === 0x45 && buf[10] === 0x42 && buf[11] === 0x50
  ) {
    // WebP: RIFF....WEBP
    detected = { mime: 'image/webp', exts: ['webp'], isImage: true };
  } else if (
    buf.byteLength >= 5 &&
    buf[0] === 0x25 && buf[1] === 0x50 && buf[2] === 0x44 && buf[3] === 0x46 && buf[4] === 0x2d
  ) {
    // PDF: %PDF-
    detected = { mime: 'application/pdf', exts: ['pdf'], isImage: false };
  }

  if (!detected) {
    const headLen = Math.min(buf.byteLength, 256);
    let headStr = '';
    for (let i = 0; i < headLen; i++) headStr += String.fromCharCode(buf[i]);
    const headLower = headStr.trimStart().toLowerCase();
    if (
      headLower.startsWith('<svg') || headLower.startsWith('<!doctype') ||
      headLower.startsWith('<html') || headLower.startsWith('<script') ||
      headLower.startsWith('<?xml') || headStr.startsWith('MZ') ||
      headStr.startsWith('\x7fELF') || headStr.startsWith('#!')
    ) {
      return { ok: false, error: 'SVG, HTML, script, or executable content is not permitted.' };
    }
    return { ok: false, error: 'Unsupported file format. Only valid PNG, JPEG, WebP, and PDF files are allowed.' };
  }

  if (ext && !detected.exts.includes(ext)) {
    return { ok: false, error: `File extension (.${ext}) does not match actual ${detected.mime} content.` };
  }
  if (normMime && normMime !== 'application/octet-stream' && normMime !== detected.mime) {
    return { ok: false, error: `Declared MIME type (${normMime}) does not match actual ${detected.mime} content.` };
  }

  return { ok: true, mime: detected.mime, ext: detected.exts[0], isImage: detected.isImage };
}

module.exports = {
  CSP_POLICY,
  applySecurityHeaders,
  isSameOriginMutation,
  stripProtoPollution,
  clampString,
  safeNumber,
  sanitizeFilename,
  sanitizeEmbedUrl,
  safeCsvCell,
  getClientIp,
  sanitizeLoginId,
  detectSafeFileFormat
};
