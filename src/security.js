// Dentagram — Centralized Security Hardening (CSP, CSRF, Sanitization, Formula Injection Defense)

const CSP_POLICY = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'",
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

function applySecurityHeaders(response, isHttps, { isHtml = false, noStore = false } = {}) {
  if (!response) return response;
  try {
    const h = response.headers;
    h.set('X-Content-Type-Options', 'nosniff');
    h.set('X-Frame-Options', 'DENY');
    h.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    h.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    h.set('X-Robots-Tag', 'noindex, nofollow');
    if (isHtml) {
      h.set('Content-Security-Policy', CSP_POLICY);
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
    headers.set('X-Frame-Options', 'DENY');
    headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
    headers.set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    headers.set('X-Robots-Tag', 'noindex, nofollow');
    if (isHtml) headers.set('Content-Security-Policy', CSP_POLICY);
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

  // Non-browser clients (curl, server-to-server) send neither Origin nor Referer; cookie auth still applies.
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
  sanitizeLoginId
};
