const DOCTOR_COOKIE_NAME = 'PulseAuth';
const ADMIN_COOKIE_NAME = 'DentagramAdmin';
const DOCTOR_SESSION_TTL = 7 * 24 * 60 * 60;
const ADMIN_SESSION_TTL = 8 * 60 * 60;
const PBKDF2_ITERATIONS = 100000;
const RATE_WINDOW_SECONDS = 15 * 60;
const RATE_MAX_ATTEMPTS = 8;
const RATE_ACCOUNT_WIDE_MAX_ATTEMPTS = 30;
const RATE_LOCK_SECONDS = 15 * 60;

// Dummy hash used to equalize timing when a login ID is not found
const DUMMY_PBKDF2_HASH = 'pbkdf2$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA';

const encoder = new TextEncoder();
const decoder = new TextDecoder();

// Cache imported HMAC CryptoKeys per isolate (bounded to 4 entries for safe rotation).
const hmacKeyCache = new Map();

function toBase64Url(bytes) {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str) {
  const pad = str.length % 4 === 0 ? '' : '='.repeat(4 - (str.length % 4));
  const b64 = String(str).replace(/-/g, '+').replace(/_/g, '/') + pad;
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

async function timingSafeStringEqual(a, b) {
  const [ha, hb] = await Promise.all([
    crypto.subtle.digest('SHA-256', encoder.encode(String(a || ''))),
    crypto.subtle.digest('SHA-256', encoder.encode(String(b || '')))
  ]);
  return crypto.subtle.timingSafeEqual(ha, hb);
}

function importHmacKey(secret, domain = 'doctor') {
  const cacheKey = `${domain}:${String(secret)}`;
  let cached = hmacKeyCache.get(cacheKey);
  if (!cached) {
    cached = crypto.subtle.importKey(
      'raw',
      encoder.encode(`${domain}|${String(secret)}`),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign', 'verify']
    );
    if (hmacKeyCache.size >= 8) hmacKeyCache.clear();
    hmacKeyCache.set(cacheKey, cached);
  }
  return cached;
}

async function hashPassword(plain) {
  const salt = new Uint8Array(16);
  crypto.getRandomValues(salt);
  const keyMat = await crypto.subtle.importKey('raw', encoder.encode(String(plain || '')), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    keyMat,
    256
  );
  return `pbkdf2$${PBKDF2_ITERATIONS}$${toBase64Url(salt)}$${toBase64Url(new Uint8Array(bits))}`;
}

async function verifyPassword(plain, storedHash) {
  const raw = String(storedHash || '');
  const parts = raw.split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  if (!Number.isFinite(iterations) || iterations < 10000 || iterations > 300000) return false;
  try {
    const salt = fromBase64Url(parts[2]);
    const expected = fromBase64Url(parts[3]);
    const keyMat = await crypto.subtle.importKey('raw', encoder.encode(String(plain || '')), 'PBKDF2', false, ['deriveBits']);
    const bits = await crypto.subtle.deriveBits(
      { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
      keyMat,
      expected.byteLength * 8
    );
    const actual = new Uint8Array(bits);
    if (actual.byteLength !== expected.byteLength) return false;
    return crypto.subtle.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

function getCookieValue(cookieHeader, name) {
  if (!cookieHeader) return '';
  const raw = String(cookieHeader);
  let start = 0;
  while (start < raw.length) {
    let end = raw.indexOf(';', start);
    if (end === -1) end = raw.length;
    const eq = raw.indexOf('=', start);
    if (eq > start && eq < end) {
      const k = raw.slice(start, eq).trim();
      if (k === name) return raw.slice(eq + 1, end).trim();
    }
    start = end + 1;
  }
  return '';
}

async function signPayload(payload, secret, domain) {
  const bodyB64 = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret, domain);
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(bodyB64));
  return `${bodyB64}.${toBase64Url(new Uint8Array(sig))}`;
}

async function verifySignedPayload(token, secret, domain) {
  if (!token || !secret) return null;
  const dot = String(token).indexOf('.');
  if (dot <= 0) return null;
  const bodyB64 = token.slice(0, dot);
  const sigB64 = token.slice(dot + 1);
  if (!bodyB64 || !sigB64) return null;
  try {
    const key = await importHmacKey(secret, domain);
    const sigBytes = fromBase64Url(sigB64);
    const ok = await crypto.subtle.verify('HMAC', key, sigBytes, encoder.encode(bodyB64));
    if (!ok) return null;
    const payload = JSON.parse(decoder.decode(fromBase64Url(bodyB64)));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

const OWNER_ROLES = new Set(['owner', 'admin', 'clinic_admin', 'doctor / clinic admin']);
const DOCTOR_ROLES = new Set(['doctor', 'owner', 'admin', 'clinic_admin', 'doctor / clinic admin', 'associate', 'specialist']);

function parseStaffPermissions(raw) {
  if (!raw) return {};
  let obj = raw;
  if (typeof obj === 'string') {
    const s = obj.trim();
    if (!s) return {};
    try { obj = JSON.parse(s); } catch { return {}; }
  }
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return {};
  const out = {};
  for (const [k, v] of Object.entries(obj)) {
    if (!k || k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
    if (typeof v === 'boolean') out[k] = v;
    else if (v === 1 || v === '1' || v === 'true') out[k] = true;
    else if (v === 0 || v === '0' || v === 'false') out[k] = false;
  }
  return out;
}

function getActorMeta(doctorAccount, session = null) {
  const acc = doctorAccount || {};
  const isStaff = Boolean((session && session.staffId) || acc.staffId || acc.isStaff);
  const staffId = isStaff ? String((session && session.staffId) || acc.staffId || '') : '';
  const rawRole = isStaff
    ? String((session && session.role) || acc.staffRole || acc.role || 'receptionist')
    : String((session && session.role) || acc.role || 'doctor');
  const normRole = rawRole.trim().toLowerCase().replace(/\s+/g, ' ');
  const isOwner = !isStaff && (normRole === 'doctor' || OWNER_ROLES.has(normRole));
  const isDoctor = DOCTOR_ROLES.has(normRole);
  const isReceptionist = normRole === 'receptionist' || normRole === 'frontdesk' || normRole === 'front desk' || normRole === 'staff' || normRole === 'assistant';
  const id = isStaff ? staffId : String(acc.id || acc.userId || (session && session.tid) || '');
  const name = isStaff
    ? String((session && (session.staffName || session.name)) || acc.staffName || acc.name || 'Staff')
    : String(acc.doctorName || acc.doctor_name || acc.name || acc.loginId || acc.login_id || 'Doctor');
  const staffPermissions = isStaff
    ? parseStaffPermissions(
        acc.staffPermissions !== undefined
          ? acc.staffPermissions
          : (session && session.staffPermissions !== undefined ? session.staffPermissions : acc.permissionsJson)
      )
    : {};
  return { id, name, role: rawRole, isOwner, isDoctor, isReceptionist, staffId, isStaff, staffPermissions };
}

async function createSessionToken(account, secret, extra = null) {
  const tid = String((extra && extra.tenantId) || account.id);
  const isStaff = Boolean(extra && extra.staffId);
  const staffId = isStaff ? String(extra.staffId) : '';
  const staffName = isStaff ? String(extra.staffName || extra.name || '') : '';
  const name = isStaff
    ? (staffName || 'Staff')
    : String((extra && extra.name) || account.doctorName || account.doctor_name || account.loginId || account.login_id || 'Doctor');
  const payload = {
    tid,
    tenantId: tid,
    userId: isStaff ? staffId : String((extra && extra.userId) || account.id),
    name,
    loginId: String(account.loginId || account.login_id || ''),
    role: String((extra && extra.role) || account.role || (isStaff ? 'receptionist' : 'doctor')),
    ...(isStaff ? { staffId, staffName } : {}),
    tv: Number((extra && extra.tv !== undefined) ? extra.tv : (account.tokenVersion ?? account.token_version ?? 1)),
    exp: Math.floor(Date.now() / 1000) + DOCTOR_SESSION_TTL
  };
  return signPayload(payload, secret, 'doctor');
}

async function verifySessionToken(token, secret) {
  const p = await verifySignedPayload(token, secret, 'doctor');
  if (!p || !p.tid) return null;
  return p;
}

async function getAuthenticatedSession(request, env) {
  const secret = env && env.AUTH_SECRET;
  if (!secret) return null;
  const token = getCookieValue(request.headers.get('Cookie'), DOCTOR_COOKIE_NAME);
  if (!token) return null;
  return verifySessionToken(token, secret);
}

async function adminPasswordFingerprint(adminPw, secret) {
  const key = await importHmacKey(secret, 'admin-pwfp');
  const sig = await crypto.subtle.sign('HMAC', key, encoder.encode(String(adminPw || '')));
  const bytes = new Uint8Array(sig);
  let hex = '';
  for (let i = 0; i < 8; i++) hex += bytes[i].toString(16).padStart(2, '0');
  return hex;
}

async function getAdminTokenVersion(d1) {
  if (!d1) return null;
  try {
    const row = await d1.prepare(
      `SELECT value_json FROM clinic_meta WHERE tenant_id = '__admin__' AND key = 'admin_token_version' LIMIT 1`
    ).first();
    if (!row) return 1;
    const v = parseInt(JSON.parse(row.value_json), 10);
    return Number.isFinite(v) && v >= 1 ? v : null;
  } catch {
    return null;
  }
}

async function bumpAdminTokenVersion(d1) {
  if (!d1) return 1;
  const res = await d1.prepare(
    `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES ('__admin__', 'admin_token_version', '2')
     ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = CAST(CAST(clinic_meta.value_json AS INTEGER) + 1 AS TEXT)
     RETURNING value_json`
  ).first();
  return res ? (parseInt(res.value_json, 10) || 2) : 2;
}

async function createAdminSessionToken(env, tokenVersion = 1) {
  const secret = env && env.AUTH_SECRET;
  const adminPw = (env && (env.ADMIN_PASSWORD || env.CLINIC_PASSWORD)) || '';
  const payload = {
    admin: true,
    atv: Number(tokenVersion) || 1,
    pwfp: await adminPasswordFingerprint(adminPw, secret),
    exp: Math.floor(Date.now() / 1000) + ADMIN_SESSION_TTL
  };
  return signPayload(payload, secret, 'admin');
}

async function getAuthenticatedAdmin(request, env, d1 = null) {
  const secret = env && env.AUTH_SECRET;
  const adminPw = (env && (env.ADMIN_PASSWORD || env.CLINIC_PASSWORD)) || '';
  if (!secret || !adminPw) return null;
  const token = getCookieValue(request.headers.get('Cookie'), ADMIN_COOKIE_NAME);
  if (!token) return null;
  const p = await verifySignedPayload(token, secret, 'admin');
  if (!p || p.admin !== true) return null;
  const expectedFp = await adminPasswordFingerprint(adminPw, secret);
  if (!p.pwfp || !(await timingSafeStringEqual(String(p.pwfp), expectedFp))) return null;
  if (d1) {
    const curTv = await getAdminTokenVersion(d1);
    if (curTv === null || Number(p.atv || 1) !== curTv) return null;
  }
  return p;
}

async function verifyAdminPassword(password, env) {
  const expected = (env && (env.ADMIN_PASSWORD || env.CLINIC_PASSWORD)) || '';
  if (!expected || !env || !env.AUTH_SECRET) {
    return { ok: false, misconfigured: true };
  }
  const ok = await timingSafeStringEqual(String(password || ''), expected);
  return { ok };
}

async function verifyDoctorCredentials(d1, loginInput, password, env) {
  if (!env || !env.AUTH_SECRET) {
    return { ok: false, misconfigured: true };
  }
  const ident = String(loginInput || '').trim();
  const pw = String(password || '');
  if (!ident || !pw) return { ok: false };

  const row = await d1.prepare(
    `SELECT * FROM doctor_accounts
     WHERE login_id = ? COLLATE NOCASE OR (email != '' AND email = ? COLLATE NOCASE)
     LIMIT 1`
  ).bind(ident, ident).first();

  if (!row) {
    // Equalize timing against PBKDF2 so Login ID enumeration is prevented
    await verifyPassword(pw, DUMMY_PBKDF2_HASH);
    return { ok: false };
  }

  const valid = await verifyPassword(pw, row.password_hash);
  if (!valid) return { ok: false };
  if (String(row.status || 'Active').toLowerCase() !== 'active') {
    return { ok: false, suspended: true };
  }
  return { ok: true, account: row };
}

async function verifyStaffCredentials(d1, loginInput, password, env, clinicLoginId = '') {
  if (!env || !env.AUTH_SECRET) {
    return { ok: false, misconfigured: true };
  }
  const rawIdent = String(loginInput || '').trim();
  const pw = String(password || '');
  if (!rawIdent || !pw) return { ok: false };

  let explicitClinic = String(clinicLoginId || '').trim();
  let staffEmail = rawIdent;
  const colonIdx = rawIdent.indexOf(':');
  if (colonIdx > 0 && colonIdx < rawIdent.length - 1) {
    explicitClinic = explicitClinic || rawIdent.slice(0, colonIdx).trim();
    staffEmail = rawIdent.slice(colonIdx + 1).trim();
  }
  if (!staffEmail || !staffEmail.includes('@')) {
    await verifyPassword(pw, DUMMY_PBKDF2_HASH);
    return { ok: false };
  }

  let rows = [];
  if (explicitClinic) {
    const res = await d1.prepare(
      `SELECT s.*, da.id AS parent_id, da.login_id AS parent_login_id, da.status AS parent_status, da.doctor_name AS parent_doctor_name
       FROM staff_accounts s
       JOIN doctor_accounts da ON da.id = s.tenant_id
       WHERE lower(da.login_id) = lower(?) AND lower(s.email) = lower(?)
       LIMIT 2`
    ).bind(explicitClinic, staffEmail).all();
    rows = res.results || [];
  } else {
    const res = await d1.prepare(
      `SELECT s.*, da.id AS parent_id, da.login_id AS parent_login_id, da.status AS parent_status, da.doctor_name AS parent_doctor_name
       FROM staff_accounts s
       JOIN doctor_accounts da ON da.id = s.tenant_id
       WHERE lower(s.email) = lower(?)
       LIMIT 2`
    ).bind(staffEmail).all();
    rows = res.results || [];
  }

  // Require clinicCode:email if the same staff email exists in multiple clinics
  if (rows.length !== 1) {
    await verifyPassword(pw, DUMMY_PBKDF2_HASH);
    return { ok: false };
  }
  const row = rows[0];
  const valid = await verifyPassword(pw, row.password_hash);
  if (!valid) return { ok: false };
  if (Number(row.is_active) === 0 || String(row.parent_status || 'Active').toLowerCase() !== 'active') {
    return { ok: false, suspended: true };
  }
  return {
    ok: true,
    isStaff: true,
    account: {
      id: String(row.tenant_id),
      login_id: String(row.parent_login_id || ''),
      loginId: String(row.parent_login_id || ''),
      doctor_name: String(row.parent_doctor_name || ''),
      status: String(row.parent_status || 'Active'),
      profile_completed: 1
    },
    staff: {
      id: String(row.id),
      tenantId: String(row.tenant_id),
      email: String(row.email || ''),
      fullName: String(row.full_name || ''),
      role: String(row.role || 'receptionist'),
      commissionPct: Number(row.commission_pct || 0),
      isActive: true,
      tokenVersion: Number(row.token_version || 1),
      permissions: parseStaffPermissions(row.permissions_json)
    }
  };
}

async function verifyActiveStaffSession(d1, session) {
  if (!d1 || !session || !session.tid || !session.staffId) return null;
  let row = null;
  try {
    row = await d1.prepare(
      `SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json
       FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`
    ).bind(String(session.tid), String(session.staffId)).first();
  } catch {
    row = await d1.prepare(
      `SELECT id, email, full_name, role, commission_pct, is_active, token_version
       FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`
    ).bind(String(session.tid), String(session.staffId)).first();
  }
  if (!row || Number(row.is_active) === 0) return null;
  if (Number(row.token_version || 1) !== Number(session.tv || 0)) return null;
  return {
    id: String(row.id),
    email: String(row.email || ''),
    fullName: String(row.full_name || ''),
    role: String(row.role || 'receptionist'),
    commissionPct: Number(row.commission_pct || 0),
    tokenVersion: Number(row.token_version || 1),
    permissions: parseStaffPermissions(row.permissions_json)
  };
}

async function checkRateLimit(d1, keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!list.length) return { allowed: true, retryAfter: 0 };
  const now = Math.floor(Date.now() / 1000);
  const placeholders = list.map(() => '?').join(', ');
  const res = await d1.prepare(
    `SELECT key, count, window_start, locked_until FROM login_attempts WHERE key IN (${placeholders})`
  ).bind(...list).all();
  let maxRetry = 0;
  for (const r of res.results || []) {
    const lockedUntil = Number(r.locked_until || 0);
    if (lockedUntil > now) {
      maxRetry = Math.max(maxRetry, lockedUntil - now);
    }
  }
  return maxRetry > 0 ? { allowed: false, retryAfter: maxRetry } : { allowed: true, retryAfter: 0 };
}

async function recordFailedLogin(d1, keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!list.length) return;
  const now = Math.floor(Date.now() / 1000);
  const stmts = list.map((k) =>
    d1.prepare(
      `INSERT INTO login_attempts (key, count, window_start, locked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE WHEN (? - login_attempts.window_start) > ? THEN 1 ELSE login_attempts.count + 1 END,
         window_start = CASE WHEN (? - login_attempts.window_start) > ? THEN ? ELSE login_attempts.window_start END,
         locked_until = CASE
           WHEN (CASE WHEN (? - login_attempts.window_start) > ? THEN 1 ELSE login_attempts.count + 1 END) >= ?
           THEN ? + ?
           ELSE login_attempts.locked_until
         END`
    ).bind(
      k, now,
      now, RATE_WINDOW_SECONDS,
      now, RATE_WINDOW_SECONDS, now,
      now, RATE_WINDOW_SECONDS, RATE_MAX_ATTEMPTS, now, RATE_LOCK_SECONDS
    )
  );
  await d1.batch(stmts);
}

async function consumeRateLimit(d1, entries) {
  const list = (Array.isArray(entries) ? entries : [entries])
    .map((e) => (typeof e === 'string'
      ? { key: e, maxAttempts: RATE_MAX_ATTEMPTS }
      : (e && e.key ? { key: String(e.key), maxAttempts: Number(e.maxAttempts) || RATE_MAX_ATTEMPTS } : null)))
    .filter((e) => e && e.key);
  if (!list.length) return { allowed: true, retryAfter: 0, exceededKeys: [] };
  const now = Math.floor(Date.now() / 1000);
  const stmts = list.map((entry) =>
    d1.prepare(
      `INSERT INTO login_attempts (key, count, window_start, locked_until)
       VALUES (?, 1, ?, 0)
       ON CONFLICT(key) DO UPDATE SET
         count = CASE
           WHEN login_attempts.locked_until > ? THEN login_attempts.count
           WHEN (? - login_attempts.window_start) > ? THEN 1
           ELSE login_attempts.count + 1
         END,
         window_start = CASE
           WHEN login_attempts.locked_until > ? THEN login_attempts.window_start
           WHEN (? - login_attempts.window_start) > ? THEN ?
           ELSE login_attempts.window_start
         END,
         locked_until = CASE
           WHEN login_attempts.locked_until > ? THEN login_attempts.locked_until
           WHEN (CASE WHEN (? - login_attempts.window_start) > ? THEN 1 ELSE login_attempts.count + 1 END) > ? THEN ? + ?
           ELSE 0
         END
       RETURNING key, count, locked_until`
    ).bind(
      entry.key, now,
      now, now, RATE_WINDOW_SECONDS,
      now, now, RATE_WINDOW_SECONDS, now,
      now, now, RATE_WINDOW_SECONDS, entry.maxAttempts, now, RATE_LOCK_SECONDS
    )
  );
  const results = await d1.batch(stmts);
  let maxRetry = 0;
  const exceededKeys = [];
  for (let i = 0; i < results.length; i++) {
    const row = results[i] && results[i].results && results[i].results[0];
    if (!row) continue;
    const lockedUntil = Number(row.locked_until || 0);
    const count = Number(row.count || 0);
    if (lockedUntil > now || count > list[i].maxAttempts) {
      maxRetry = Math.max(maxRetry, lockedUntil > now ? (lockedUntil - now) : RATE_LOCK_SECONDS);
      exceededKeys.push({ key: list[i].key, count, maxAttempts: list[i].maxAttempts });
    }
  }
  return maxRetry > 0
    ? { allowed: false, retryAfter: maxRetry, exceededKeys }
    : { allowed: true, retryAfter: 0, exceededKeys: [] };
}

async function releaseRateLimitAttempt(d1, keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!list.length) return;
  const stmts = list.map((k) =>
    d1.prepare(`UPDATE login_attempts SET count = MAX(0, count - 1) WHERE key = ?`).bind(k)
  );
  await d1.batch(stmts);
}

async function clearRateLimit(d1, keys) {
  const list = (Array.isArray(keys) ? keys : [keys]).filter(Boolean);
  if (!list.length) return;
  const stmts = list.map((k) => d1.prepare(`DELETE FROM login_attempts WHERE key = ?`).bind(k));
  await d1.batch(stmts);
}

function buildSessionCookie(token, isHttps) {
  return `${DOCTOR_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${DOCTOR_SESSION_TTL}${isHttps ? '; Secure' : ''}`;
}

function buildClearCookie(isHttps) {
  return `${DOCTOR_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`;
}

function buildAdminSessionCookie(token, isHttps) {
  return `${ADMIN_COOKIE_NAME}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${ADMIN_SESSION_TTL}${isHttps ? '; Secure' : ''}`;
}

function buildAdminClearCookie(isHttps) {
  return `${ADMIN_COOKIE_NAME}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${isHttps ? '; Secure' : ''}`;
}

const LOGIN_FLASH_COOKIE = 'DentagramLoginFlash';

async function buildLoginFlashCookie(payload, isHttps, secret) {
  const data = {
    error: String((payload && payload.error) || ''),
    u: String((payload && payload.u) || ''),
    exp: Math.floor(Date.now() / 1000) + 60
  };
  const encoded = secret
    ? await signPayload(data, secret, 'flash')
    : toBase64Url(encoder.encode(JSON.stringify(data)));
  return `${LOGIN_FLASH_COOKIE}=${encoded}; Path=/account/login; HttpOnly; SameSite=Lax; Max-Age=60${isHttps ? '; Secure' : ''}`;
}

function buildClearLoginFlashCookie(isHttps) {
  return `${LOGIN_FLASH_COOKIE}=; Path=/account/login; HttpOnly; SameSite=Lax; Max-Age=0${isHttps ? '; Secure' : ''}`;
}

async function parseLoginFlashCookie(request, secret) {
  const raw = getCookieValue(request.headers.get('Cookie'), LOGIN_FLASH_COOKIE);
  if (!raw || !secret) return null;
  const parsed = await verifySignedPayload(raw, secret, 'flash');
  if (!parsed || typeof parsed !== 'object') return null;
  return {
    error: String(parsed.error || ''),
    u: String(parsed.u || '')
  };
}

function generateStrongPassword(length = 12) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789@#%';
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

module.exports = {
  COOKIE_NAME: DOCTOR_COOKIE_NAME,
  ADMIN_COOKIE_NAME,
  RATE_MAX_ATTEMPTS,
  RATE_ACCOUNT_WIDE_MAX_ATTEMPTS,
  getCookieValue,
  hashPassword,
  verifyPassword,
  timingSafeStringEqual,
  createSessionToken,
  verifySessionToken,
  getAuthenticatedSession,
  adminPasswordFingerprint,
  getAdminTokenVersion,
  bumpAdminTokenVersion,
  createAdminSessionToken,
  getAuthenticatedAdmin,
  verifyAdminPassword,
  verifyDoctorCredentials,
  verifyStaffCredentials,
  verifyActiveStaffSession,
  getActorMeta,
  checkRateLimit,
  recordFailedLogin,
  consumeRateLimit,
  releaseRateLimitAttempt,
  clearRateLimit,
  buildSessionCookie,
  buildClearCookie,
  buildAdminSessionCookie,
  buildAdminClearCookie,
  buildLoginFlashCookie,
  buildClearLoginFlashCookie,
  parseLoginFlashCookie,
  generateStrongPassword
};
