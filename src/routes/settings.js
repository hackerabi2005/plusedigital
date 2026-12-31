const store = require('../../lib/store');
const sec = require('../security');
const db = require('../db');
const {
  TOKENS_CSS,
  SETTINGS_SCHEMAS,
  SETTINGS_ROUTES,
  esc,
  createViews,
  readPage,
  sendHtml,
  sendPartialHtml,
  sendJson,
  parseBody,
  methodNotAllowed,
  PERMISSION_CATALOG,
  ROLE_DEFAULT_PERMISSIONS,
  sanitizePermissionsJson,
  resolveStaffPermissions,
  hasPermission,
  getActorMeta,
  canModifyCatalogOrLogo,
  canManageClinicLogo,
  canManageStaff
} = require('./shared');
const auth = require('../auth');
const mut = require('../mutations');
const { logAuditEvent } = require('../data/audit');

const MAX_CLINIC_LOGO_BYTES = 250 * 1024;
const MAX_CLINIC_LOGO_REQ_BYTES = 450 * 1024;
const MAX_CLINIC_LOGO_DIM = 2048;
const MAX_CLINIC_LOGO_PIXELS = MAX_CLINIC_LOGO_DIM * MAX_CLINIC_LOGO_DIM;
const ALLOWED_STAFF_ROLES = new Set(['doctor', 'associate', 'receptionist', 'admin']);
const ALLOWED_BILLING_UNITS = new Set(['tooth', 'quadrant', 'arch', 'visit', 'package']);

function storedLogoToBytes(raw) {
  if (!raw) return new Uint8Array(0);
  if (raw instanceof Uint8Array) return raw;
  if (raw instanceof ArrayBuffer) return new Uint8Array(raw);
  if (Array.isArray(raw)) return new Uint8Array(raw);
  if (typeof raw === 'string') {
    const bin = atob(raw);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  return new Uint8Array(0);
}

async function computeLogoEtag(bytes) {
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  const hex = Array.from(new Uint8Array(hashBuf))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return hex.slice(0, 16);
}

function parseImageDimensions(bytes, mime) {
  if (!(bytes instanceof Uint8Array)) return null;
  const len = bytes.byteLength;
  if (mime === 'image/png') {
    if (len < 33) return null;
    const view = new DataView(bytes.buffer, bytes.byteOffset, len);
    const chunkLen = view.getUint32(8, false);
    if (
      chunkLen !== 13 ||
      bytes[12] !== 0x49 || bytes[13] !== 0x48 || bytes[14] !== 0x44 || bytes[15] !== 0x52
    ) {
      return null;
    }
    const width = view.getUint32(16, false);
    const height = view.getUint32(20, false);
    return (width > 0 && height > 0) ? { width, height } : null;
  }
  if (mime === 'image/jpeg') {
    if (len < 11 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null;
    let i = 2;
    while (i < len) {
      if (bytes[i] !== 0xff) return null;
      while (i < len && bytes[i] === 0xff) i++;
      if (i >= len) return null;
      const marker = bytes[i++];
      if (marker === 0xd9 || marker === 0xda) return null;
      if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue;
      if (marker === 0x00 || i + 2 > len) return null;
      const segLen = (bytes[i] << 8) | bytes[i + 1];
      if (segLen < 2 || i + segLen > len) return null;
      if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
        if (segLen < 7) return null;
        const height = (bytes[i + 3] << 8) | bytes[i + 4];
        const width = (bytes[i + 5] << 8) | bytes[i + 6];
        return (width > 0 && height > 0) ? { width, height } : null;
      }
      i += segLen;
    }
    return null;
  }
  return null;
}

function validateClinicLogoBytes(bytes, declaredMime = '', fileName = '') {
  if (!bytes || bytes.byteLength <= 0) {
    return { ok: false, error: 'Please select a non-empty PNG or JPG clinic logo.' };
  }
  if (bytes.byteLength > MAX_CLINIC_LOGO_BYTES) {
    return { ok: false, error: 'Clinic logo must be 250 KB or smaller.' };
  }
  const fmt = sec.detectSafeFileFormat(bytes, declaredMime, fileName);
  if (!fmt.ok) {
    return { ok: false, error: fmt.error };
  }
  if (fmt.mime !== 'image/png' && fmt.mime !== 'image/jpeg') {
    return { ok: false, error: 'Only PNG and JPG/JPEG clinic logos are supported.' };
  }
  const dims = parseImageDimensions(bytes, fmt.mime);
  if (!dims || dims.width <= 0 || dims.height <= 0) {
    return { ok: false, error: 'Invalid or unreadable PNG/JPEG image header.' };
  }
  if (
    dims.width > MAX_CLINIC_LOGO_DIM ||
    dims.height > MAX_CLINIC_LOGO_DIM ||
    dims.width * dims.height > MAX_CLINIC_LOGO_PIXELS
  ) {
    return { ok: false, error: `Clinic logo dimensions must be ${MAX_CLINIC_LOGO_DIM}x${MAX_CLINIC_LOGO_DIM} pixels or smaller.` };
  }
  return { ok: true, mime: fmt.mime };
}

function matchesIfNoneMatch(headerVal, rawEtag) {
  const raw = String(headerVal || '').trim();
  if (!raw || !rawEtag) return false;
  if (raw === '*') return true;
  const target = String(rawEtag).replace(/^W\//i, '').replace(/^"+|"+$/g, '');
  return raw.split(',').some((part) => {
    const cleaned = part.trim().replace(/^W\//i, '').replace(/^"+|"+$/g, '');
    return cleaned === target;
  });
}

const SETTINGS_TAB_CAT = {
  users: 'clinic', locations: 'clinic', timings: 'clinic',
  fees: 'tariffs', procedures: 'tariffs', groups: 'tariffs', billing: 'tariffs',
  medical: 'formulary', remedies: 'formulary', packageremedies: 'formulary', consents: 'formulary',
  suppliers: 'labs', referral: 'labs'
};

const SETTINGS_REQUIRED = {
  users: ['name', 'role'],
  locations: ['name'],
  fees: ['name', 'amount'],
  timings: ['day', 'slot1'],
  consents: ['title'],
  groups: ['name'],
  procedures: ['name', 'cost'],
  medical: ['name'],
  suppliers: ['name'],
  remedies: ['name'],
  packageremedies: ['name'],
  referral: ['name']
};

const SETTINGS_AUTO_CODE_PREFIX = {
  procedures: 'PROC',
  locations: 'BRN',
  fees: 'FEE',
  consents: 'CON'
};

async function handleSettingsRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, parsedUrl, pathname, query, method, activeKey, finish }) {
  const defaultDoctorId = String((doctorAccount && doctorAccount.id) || tenantId);
  const defaultDoctorName = String((doctorMeta && doctorMeta.name) || (doctorAccount && doctorAccount.doctorName) || '');

  async function resolveRxKitDoctorContext(rawDoctorId) {
    const userRows = (await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'users' ORDER BY sort_order ASC, rowid ASC`).bind(tenantId).all()).results || [];
    const users = userRows.map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    if (!users.some((u) => String(u.id) === defaultDoctorId)) {
      users.unshift({ id: defaultDoctorId, name: defaultDoctorName || 'Primary Doctor', role: 'Doctor / Clinic Admin', status: 'Active' });
    }
    const reqId = sec.clampString(rawDoctorId || '', 80);
    const matched = reqId ? users.find((u) => String(u.id) === reqId) : null;
    const doctorId = matched ? String(matched.id) : defaultDoctorId;
    const doctorName = (matched && matched.name) ? String(matched.name) : defaultDoctorName;
    return { users, doctorId, doctorName };
  }

  async function buildPackageRemediesState(rawDoctorId) {
    const ctx = await resolveRxKitDoctorContext(rawDoctorId);
    const kits = await db.listDoctorRxKits(d1, tenantId, ctx.doctorId);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.users = ctx.users;
    state.packageRemediesList = kits;
    state.selectedRxKitDoctorId = ctx.doctorId;
    state.selectedRxKitDoctorName = ctx.doctorName;
    return { state, ...ctx, kits };
  }
  if (pathname === '/api/clinic-logo' || pathname === '/api/clinic-logo/delete') {
    if (pathname === '/api/clinic-logo' && (method === 'GET' || method === 'HEAD')) {
      const meta = await d1.prepare(
        `SELECT mime_type, etag, updated_at FROM clinic_logos WHERE tenant_id = ? LIMIT 1`
      ).bind(tenantId).first();
      if (!meta || !meta.etag) {
        return finish(sendJson({ ok: false, error: 'Clinic logo not found' }, 404));
      }
      const rawEtag = String(meta.etag || '').trim();
      const etagHeader = `"${rawEtag}"`;
      const cacheHeaders = {
        'Cache-Control': 'private, max-age=3600, must-revalidate',
        'Vary': 'Cookie',
        'ETag': etagHeader
      };
      if (matchesIfNoneMatch(request.headers.get('If-None-Match'), rawEtag)) {
        return finish(new Response(null, { status: 304, headers: cacheHeaders }), { isHtml: false, noStore: false });
      }
      const row = await d1.prepare(
        `SELECT mime_type, data, etag FROM clinic_logos WHERE tenant_id = ? LIMIT 1`
      ).bind(tenantId).first();
      if (!row || !row.data) {
        return finish(sendJson({ ok: false, error: 'Clinic logo not found' }, 404));
      }
      const bytes = storedLogoToBytes(row.data);
      const mime = String(row.mime_type || meta.mime_type || 'image/png');
      const freshEtag = String(row.etag || rawEtag).trim();
      const resp = new Response(method === 'HEAD' ? null : bytes, {
        status: 200,
        headers: {
          ...cacheHeaders,
          'ETag': `"${freshEtag}"`,
          'Content-Type': mime,
          'Content-Length': String(bytes.byteLength)
        }
      });
      return finish(resp, { isHtml: false, noStore: false });
    }

    if (
      (pathname === '/api/clinic-logo' && method === 'DELETE') ||
      (pathname === '/api/clinic-logo/delete' && method === 'POST')
    ) {
      const actor = getActorMeta(doctorAccount);
      if (!canManageClinicLogo(actor)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized owner or staff member with clinic logo permission may modify the clinic logo.' }, 403));
      }
      await d1.prepare(`DELETE FROM clinic_logos WHERE tenant_id = ?`).bind(tenantId).run();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'CLINIC_LOGO_DELETE',
        entityType: 'clinic_logo',
        entityId: tenantId,
        entityLabel: doctorMeta.clinicName || 'Clinic Logo',
        diff: { hasClinicLogo: false }
      });
      return finish(sendJson({ ok: true, hasClinicLogo: false, clinicLogoUrl: '' }));
    }

    if (pathname === '/api/clinic-logo' && method === 'POST') {
      const actor = getActorMeta(doctorAccount);
      if (!canManageClinicLogo(actor)) {
        return finish(sendJson({ ok: false, error: 'Only an authorized owner or staff member with clinic logo permission may modify the clinic logo.' }, 403));
      }
      const cl = parseInt(request.headers.get('content-length') || '0', 10);
      if (Number.isFinite(cl) && cl > MAX_CLINIC_LOGO_REQ_BYTES) {
        return finish(sendJson({ ok: false, error: 'Clinic logo must be 250 KB or smaller.' }, 400));
      }
      const ct = String(request.headers.get('content-type') || '').toLowerCase();
      let bytes = null;
      let declaredMime = '';
      let fileName = '';

      if (ct.includes('multipart/form-data')) {
        let fd;
        try {
          fd = await request.formData();
        } catch {
          return finish(sendJson({ ok: false, error: 'Invalid multipart upload.' }, 400));
        }
        const entry = fd.get('logo') || fd.get('file');
        if (!entry || typeof entry === 'string' || typeof entry.arrayBuffer !== 'function') {
          return finish(sendJson({ ok: false, error: 'Please select a PNG or JPG clinic logo file.' }, 400));
        }
        if (entry.size > MAX_CLINIC_LOGO_BYTES) {
          return finish(sendJson({ ok: false, error: 'Clinic logo must be 250 KB or smaller.' }, 400));
        }
        bytes = new Uint8Array(await entry.arrayBuffer());
        declaredMime = String(entry.type || '');
        fileName = String(entry.name || '');
      } else if (ct.includes('application/json')) {
        const body = await parseBody(request, MAX_CLINIC_LOGO_REQ_BYTES);
        const rawB64 = String(body.dataBase64 || body.data || '').trim();
        if (!rawB64) {
          return finish(sendJson({ ok: false, error: 'Missing logo data.' }, 400));
        }
        const stripped = rawB64.replace(/^data:[^;]+;base64,/i, '');
        try {
          bytes = storedLogoToBytes(stripped);
        } catch {
          return finish(sendJson({ ok: false, error: 'Invalid base64 logo payload.' }, 400));
        }
        declaredMime = String(body.mimeType || body.contentType || '');
        fileName = String(body.fileName || '');
      } else {
        const buf = await request.arrayBuffer();
        bytes = new Uint8Array(buf);
        declaredMime = ct.split(';')[0].trim();
        fileName = String(request.headers.get('x-file-name') || '');
      }

      const check = validateClinicLogoBytes(bytes, declaredMime, fileName);
      if (!check.ok) {
        return finish(sendJson({ ok: false, error: check.error }, 400));
      }
      const etag = await computeLogoEtag(bytes);
      const now = new Date().toISOString();
      await d1.prepare(
        `INSERT INTO clinic_logos (tenant_id, mime_type, data, etag, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id) DO UPDATE SET
           mime_type = excluded.mime_type,
           data = excluded.data,
           etag = excluded.etag,
           updated_at = excluded.updated_at`
      ).bind(tenantId, check.mime, bytes, etag, now).run();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'CLINIC_LOGO_UPDATE',
        entityType: 'clinic_logo',
        entityId: tenantId,
        entityLabel: doctorMeta.clinicName || 'Clinic Logo',
        diff: {
          hasClinicLogo: true,
          etag,
          mimeType: check.mime,
          sizeBytes: bytes.byteLength
        }
      });
      return finish(sendJson({
        ok: true,
        hasClinicLogo: true,
        etag,
        mimeType: check.mime,
        sizeBytes: bytes.byteLength,
        clinicLogoUrl: `/api/clinic-logo?v=${encodeURIComponent(etag)}`
      }));
    }

    return finish(methodNotAllowed('GET, HEAD, POST, DELETE'));
  }

  // Doctor signature / clinic seal API (separate from clinic_logos, keyed by doctor_key)
  if (pathname === '/api/clinic-signature' || pathname === '/api/clinic-signature/delete') {
    const rawKey = sec.clampString(query.doctorKey || query.doctor_key || 'default', 80).replace(/[^a-zA-Z0-9._-]/g, '') || 'default';
    if (pathname === '/api/clinic-signature' && (method === 'GET' || method === 'HEAD')) {
      const meta = await d1.prepare(
        `SELECT mime_type, etag, updated_at FROM clinic_signatures WHERE tenant_id = ? AND doctor_key = ? LIMIT 1`
      ).bind(tenantId, rawKey).first();
      if (!meta || !meta.etag) {
        return finish(sendJson({ ok: false, error: 'Clinic signature not found' }, 404));
      }
      const rawEtag = String(meta.etag || '').trim();
      const cacheHeaders = {
        'Cache-Control': 'private, max-age=3600, must-revalidate',
        'Vary': 'Cookie',
        'ETag': `"${rawEtag}"`
      };
      if (matchesIfNoneMatch(request.headers.get('If-None-Match'), rawEtag)) {
        return finish(new Response(null, { status: 304, headers: cacheHeaders }), { isHtml: false, noStore: false });
      }
      const row = await d1.prepare(
        `SELECT mime_type, data, etag FROM clinic_signatures WHERE tenant_id = ? AND doctor_key = ? LIMIT 1`
      ).bind(tenantId, rawKey).first();
      if (!row || !row.data) {
        return finish(sendJson({ ok: false, error: 'Clinic signature not found' }, 404));
      }
      const bytes = storedLogoToBytes(row.data);
      const mime = String(row.mime_type || meta.mime_type || 'image/png');
      return finish(new Response(method === 'HEAD' ? null : bytes, {
        status: 200,
        headers: {
          ...cacheHeaders,
          'ETag': `"${String(row.etag || rawEtag).trim()}"`,
          'Content-Type': mime,
          'Content-Length': String(bytes.byteLength)
        }
      }), { isHtml: false, noStore: false });
    }

    const actor = getActorMeta(doctorAccount);
    const canManageAnySignature = canManageClinicLogo(actor);
    const canManageOwnSignature = hasPermission(actor, 'own_signature') && Boolean(actor.isStaff && actor.staffId);
    const checkSignatureAccess = (targetKey) => {
      if (canManageAnySignature) return true;
      if (canManageOwnSignature && targetKey === actor.staffId) return true;
      return false;
    };

    if (
      (pathname === '/api/clinic-signature' && method === 'DELETE') ||
      (pathname === '/api/clinic-signature/delete' && method === 'POST')
    ) {
      let delKey = rawKey;
      if (method === 'POST') {
        const b = await parseBody(request).catch(() => ({}));
        if (b && (b.doctorKey || b.doctor_key)) {
          delKey = sec.clampString(b.doctorKey || b.doctor_key, 80).replace(/[^a-zA-Z0-9._-]/g, '') || 'default';
        }
      }
      if (!checkSignatureAccess(delKey)) {
        return finish(sendJson({ ok: false, error: 'You are not authorized to modify this signature.' }, 403));
      }
      await d1.prepare(`DELETE FROM clinic_signatures WHERE tenant_id = ? AND doctor_key = ?`).bind(tenantId, delKey).run();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'CLINIC_SIGNATURE_DELETE',
        entityType: 'clinic_signature',
        entityId: `${tenantId}:${delKey}`,
        entityLabel: delKey,
        diff: { hasSignature: false, doctorKey: delKey }
      });
      return finish(sendJson({ ok: true, hasSignature: false, doctorKey: delKey, clinicSignatureUrl: '' }));
    }

    if (pathname === '/api/clinic-signature' && method === 'POST') {
      const cl = parseInt(request.headers.get('content-length') || '0', 10);
      if (Number.isFinite(cl) && cl > MAX_CLINIC_LOGO_REQ_BYTES) {
        return finish(sendJson({ ok: false, error: 'Signature image must be 250 KB or smaller.' }, 400));
      }
      const ct = String(request.headers.get('content-type') || '').toLowerCase();
      let bytes = null;
      let declaredMime = '';
      let fileName = '';
      let doctorKey = rawKey;
      if (ct.includes('multipart/form-data')) {
        let fd;
        try { fd = await request.formData(); } catch { return finish(sendJson({ ok: false, error: 'Invalid multipart upload.' }, 400)); }
        const fk = fd.get('doctorKey') || fd.get('doctor_key');
        if (fk) doctorKey = sec.clampString(fk, 80).replace(/[^a-zA-Z0-9._-]/g, '') || 'default';
        if (!checkSignatureAccess(doctorKey)) {
          return finish(sendJson({ ok: false, error: 'You are not authorized to modify this signature.' }, 403));
        }
        const entry = fd.get('signature') || fd.get('logo') || fd.get('file');
        if (!entry || typeof entry === 'string' || typeof entry.arrayBuffer !== 'function') {
          return finish(sendJson({ ok: false, error: 'Please select a PNG or JPG signature image.' }, 400));
        }
        if (entry.size > MAX_CLINIC_LOGO_BYTES) {
          return finish(sendJson({ ok: false, error: 'Signature image must be 250 KB or smaller.' }, 400));
        }
        bytes = new Uint8Array(await entry.arrayBuffer());
        declaredMime = String(entry.type || '');
        fileName = String(entry.name || '');
      } else if (ct.includes('application/json')) {
        const body = await parseBody(request, MAX_CLINIC_LOGO_REQ_BYTES);
        if (body.doctorKey || body.doctor_key) {
          doctorKey = sec.clampString(body.doctorKey || body.doctor_key, 80).replace(/[^a-zA-Z0-9._-]/g, '') || 'default';
        }
        if (!checkSignatureAccess(doctorKey)) {
          return finish(sendJson({ ok: false, error: 'You are not authorized to modify this signature.' }, 403));
        }
        const rawB64 = String(body.dataBase64 || body.data || '').trim();
        if (!rawB64) return finish(sendJson({ ok: false, error: 'Missing signature image data.' }, 400));
        const stripped = rawB64.replace(/^data:[^;]+;base64,/i, '');
        try { bytes = storedLogoToBytes(stripped); } catch { return finish(sendJson({ ok: false, error: 'Invalid base64 signature payload.' }, 400)); }
        declaredMime = String(body.mimeType || body.contentType || '');
        fileName = String(body.fileName || '');
      } else {
        if (!checkSignatureAccess(doctorKey)) {
          return finish(sendJson({ ok: false, error: 'You are not authorized to modify this signature.' }, 403));
        }
        bytes = new Uint8Array(await request.arrayBuffer());
        declaredMime = ct.split(';')[0].trim();
        fileName = String(request.headers.get('x-file-name') || '');
      }
      const check = validateClinicLogoBytes(bytes, declaredMime, fileName);
      if (!check.ok) return finish(sendJson({ ok: false, error: check.error }, 400));
      const etag = await computeLogoEtag(bytes);
      const now = new Date().toISOString();
      await d1.prepare(
        `INSERT INTO clinic_signatures (tenant_id, doctor_key, mime_type, data, etag, updated_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(tenant_id, doctor_key) DO UPDATE SET
           mime_type = excluded.mime_type,
           data = excluded.data,
           etag = excluded.etag,
           updated_at = excluded.updated_at`
      ).bind(tenantId, doctorKey, check.mime, bytes, etag, now).run();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'CLINIC_SIGNATURE_UPDATE',
        entityType: 'clinic_signature',
        entityId: `${tenantId}:${doctorKey}`,
        entityLabel: doctorKey,
        diff: { hasSignature: true, doctorKey, etag, mimeType: check.mime, sizeBytes: bytes.byteLength }
      });
      return finish(sendJson({
        ok: true,
        hasSignature: true,
        doctorKey,
        etag,
        mimeType: check.mime,
        sizeBytes: bytes.byteLength,
        clinicSignatureUrl: `/api/clinic-signature?doctorKey=${encodeURIComponent(doctorKey)}&v=${encodeURIComponent(etag)}`
      }));
    }

    return finish(methodNotAllowed('GET, HEAD, POST, DELETE'));
  }

  // Tenant staff login accounts CRUD (gated by staff_manage; never exposes password hashes/salts)
  if (pathname === '/api/staff' || pathname === '/api/staff/save' || pathname === '/api/staff/toggle' || pathname === '/api/staff/delete') {
    const actor = getActorMeta(doctorAccount);
    if (!canManageStaff(actor)) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner or admin may manage staff login accounts.' }, 403));
    }
    const formatStaffOut = (row) => {
      const s = db.rowToStaffAccount(row);
      if (!s) return null;
      const effectivePermissions = resolveStaffPermissions({ isStaff: true, role: s.role, staffPermissions: s.permissions });
      const defaults = ROLE_DEFAULT_PERMISSIONS[String(s.role || 'receptionist').toLowerCase()] || ROLE_DEFAULT_PERMISSIONS.receptionist;
      const customOverrideCount = Object.keys(s.permissions || {}).filter((k) => defaults[k] !== s.permissions[k]).length;
      return { ...s, effectivePermissions, customOverrideCount };
    };
    if (pathname === '/api/staff' && method === 'GET') {
      const res = await d1.prepare(
        `SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json, created_at
         FROM staff_accounts WHERE tenant_id = ? ORDER BY created_at DESC, rowid DESC`
      ).bind(tenantId).all();
      const staff = (res.results || []).map(formatStaffOut);
      return finish(sendJson({
        ok: true,
        count: staff.length,
        staff,
        permissionCatalog: PERMISSION_CATALOG,
        roleDefaults: ROLE_DEFAULT_PERMISSIONS
      }));
    }
    if (pathname === '/api/staff/save' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 80);
      const email = sec.clampString(body.email || '', 120).toLowerCase();
      const fullName = sec.clampString(body.fullName || body.name || '', 120);
      const rawRole = String(body.role || 'receptionist').trim().toLowerCase();
      const role = ALLOWED_STAFF_ROLES.has(rawRole) ? rawRole : '';
      const pctNum = Number(body.commissionPct ?? body.commission_pct ?? 0);
      const commissionPct = Number.isFinite(pctNum) ? Math.min(100, Math.max(0, Math.round(pctNum * 100) / 100)) : 0;
      const password = String(body.password || '');
      const hasPermsInput = body.permissions !== undefined || body.permissionsJson !== undefined;
      const cleanPerms = hasPermsInput
        ? sanitizePermissionsJson(body.permissions !== undefined ? body.permissions : body.permissionsJson)
        : null;
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        return finish(sendJson({ ok: false, error: 'Valid staff email address is required.' }, 400));
      }
      if (!fullName) return finish(sendJson({ ok: false, error: 'Staff full name is required.' }, 400));
      if (actor.isStaff && (rawRole === 'owner' || rawRole === 'clinic_admin')) {
        return finish(sendJson({ ok: false, error: 'Staff accounts cannot assign owner or clinic_admin roles.' }, 403));
      }
      if (!role) return finish(sendJson({ ok: false, error: 'Role must be doctor, associate, receptionist, or admin.' }, 400));
      // Prevent non-owner privilege escalation via role defaults or explicit overrides
      if (actor.isStaff) {
        const actorEffective = resolveStaffPermissions(actor);
        if (!actor.isAdmin && role === 'admin') {
          return finish(sendJson({ ok: false, error: 'Only the clinic owner or an admin may assign the admin role.' }, 403));
        }
        const targetEffective = resolveStaffPermissions({ isStaff: true, role, staffPermissions: cleanPerms || {} });
        for (const [k, v] of Object.entries(targetEffective)) {
          if (v === true && !actorEffective[k]) {
            return finish(sendJson({ ok: false, error: `You cannot grant permission "${k}" that you do not hold.` }, 403));
          }
        }
      }
      if (id) {
        const existing = await d1.prepare(`SELECT id, email, role, token_version, permissions_json FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
        if (!existing) return finish(sendJson({ ok: false, error: 'Staff account not found.' }, 404));
        if (actor.isStaff && !actor.isAdmin) {
          const existingRole = String(existing.role || '').trim().toLowerCase();
          if (existingRole === 'admin') {
            return finish(sendJson({ ok: false, error: 'Only the clinic owner or an admin may modify an admin account.' }, 403));
          }
          const actorEffective = resolveStaffPermissions(actor);
          const existingEffective = resolveStaffPermissions({ isStaff: true, role: existingRole, staffPermissions: db.safeJsonParse(existing.permissions_json, {}) });
          for (const [k, v] of Object.entries(existingEffective)) {
            if (v === true && !actorEffective[k]) {
              return finish(sendJson({ ok: false, error: 'You cannot modify a staff account holding permissions you do not have.' }, 403));
            }
          }
        }
        const dup = await d1.prepare(`SELECT id FROM staff_accounts WHERE tenant_id = ? AND lower(email) = lower(?) AND id != ? LIMIT 1`).bind(tenantId, email, id).first();
        if (dup) return finish(sendJson({ ok: false, error: 'Another staff account already uses that email.' }, 409));
        const nextPermsJson = cleanPerms !== null ? JSON.stringify(cleanPerms) : String(existing.permissions_json || '{}');
        if (password) {
          if (password.length < 8 || password.length > 128) {
            return finish(sendJson({ ok: false, error: 'Password must be between 8 and 128 characters.' }, 400));
          }
          const hash = await auth.hashPassword(password);
          await d1.prepare(
            `UPDATE staff_accounts SET email = ?, full_name = ?, role = ?, commission_pct = ?, permissions_json = ?, password_hash = ?, password_salt = '', token_version = token_version + 1 WHERE tenant_id = ? AND id = ?`
          ).bind(email, fullName, role, commissionPct, nextPermsJson, hash, tenantId, id).run();
        } else {
          await d1.prepare(
            `UPDATE staff_accounts SET email = ?, full_name = ?, role = ?, commission_pct = ?, permissions_json = ? WHERE tenant_id = ? AND id = ?`
          ).bind(email, fullName, role, commissionPct, nextPermsJson, tenantId, id).run();
        }
        const saved = await d1.prepare(`SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json, created_at FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
        await logAuditEvent(d1, tenantId, {
          actorId: actor.id || tenantId,
          actorName: actor.name || 'Doctor',
          action: 'STAFF_UPDATE',
          entityType: 'staff_account',
          entityId: id,
          entityLabel: `${fullName} (${role})`,
          diff: { email, role, commissionPct, passwordReset: Boolean(password), permissionsUpdated: cleanPerms !== null }
        });
        return finish(sendJson({ ok: true, staff: formatStaffOut(saved) }));
      }
      if (password.length < 8 || password.length > 128) {
        return finish(sendJson({ ok: false, error: 'Password must be between 8 and 128 characters for a new staff login.' }, 400));
      }
      const dup = await d1.prepare(`SELECT id FROM staff_accounts WHERE tenant_id = ? AND lower(email) = lower(?) LIMIT 1`).bind(tenantId, email).first();
      if (dup) return finish(sendJson({ ok: false, error: 'A staff account with that email already exists.' }, 409));
      const staffId = `stf_${db.newId()}`;
      const hash = await auth.hashPassword(password);
      const now = new Date().toISOString();
      const permsJson = JSON.stringify(cleanPerms || {});
      await d1.prepare(
        `INSERT INTO staff_accounts (tenant_id, id, email, full_name, role, password_hash, password_salt, commission_pct, permissions_json, is_active, token_version, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, 1, 1, ?)`
      ).bind(tenantId, staffId, email, fullName, role, hash, commissionPct, permsJson, now).run();
      const created = await d1.prepare(`SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json, created_at FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, staffId).first();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'STAFF_CREATE',
        entityType: 'staff_account',
        entityId: staffId,
        entityLabel: `${fullName} (${role})`,
        diff: { email, role, commissionPct }
      });
      return finish(sendJson({ ok: true, staff: formatStaffOut(created) }, 201));
    }
    if (pathname === '/api/staff/toggle' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 80);
      if (!id) return finish(sendJson({ ok: false, error: 'Staff ID is required.' }, 400));
      const existing = await d1.prepare(`SELECT id, full_name, role, permissions_json, is_active FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
      if (!existing) return finish(sendJson({ ok: false, error: 'Staff account not found.' }, 404));
      if (actor.isStaff && !actor.isAdmin) {
        const existingRole = String(existing.role || '').trim().toLowerCase();
        if (existingRole === 'admin') {
          return finish(sendJson({ ok: false, error: 'Only the clinic owner or an admin may enable or disable an admin account.' }, 403));
        }
        const actorEffective = resolveStaffPermissions(actor);
        const existingEffective = resolveStaffPermissions({ isStaff: true, role: existingRole, staffPermissions: db.safeJsonParse(existing.permissions_json, {}) });
        for (const [k, v] of Object.entries(existingEffective)) {
          if (v === true && !actorEffective[k]) {
            return finish(sendJson({ ok: false, error: 'You cannot modify a staff account holding permissions you do not have.' }, 403));
          }
        }
      }
      const nextActive = body.isActive !== undefined
        ? (store.parseBool(body.isActive, true) ? 1 : 0)
        : (Number(existing.is_active) === 0 ? 1 : 0);
      if (actor.isStaff && id === actor.staffId && nextActive === 0) {
        return finish(sendJson({ ok: false, error: 'You cannot disable your own staff account.' }, 403));
      }
      await d1.prepare(
        `UPDATE staff_accounts SET is_active = ?, token_version = token_version + ? WHERE tenant_id = ? AND id = ?`
      ).bind(nextActive, nextActive === 0 ? 1 : 0, tenantId, id).run();
      const updated = await d1.prepare(`SELECT id, email, full_name, role, commission_pct, is_active, token_version, permissions_json, created_at FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'STAFF_STATUS',
        entityType: 'staff_account',
        entityId: id,
        entityLabel: `${existing.full_name} (${existing.role})`,
        diff: { isActive: Boolean(nextActive) }
      });
      return finish(sendJson({ ok: true, staff: formatStaffOut(updated) }));
    }
    if (pathname === '/api/staff/delete' && method === 'POST') {
      const body = await parseBody(request);
      const id = sec.clampString(body.id || '', 80);
      if (!id) return finish(sendJson({ ok: false, error: 'Staff ID is required.' }, 400));
      const existing = await d1.prepare(`SELECT id, full_name, email, role, permissions_json FROM staff_accounts WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
      if (!existing) return finish(sendJson({ ok: false, error: 'Staff account not found.' }, 404));
      if (actor.isStaff && id === actor.staffId) {
        return finish(sendJson({ ok: false, error: 'You cannot delete your own staff account.' }, 403));
      }
      if (actor.isStaff && !actor.isAdmin) {
        const existingRole = String(existing.role || '').trim().toLowerCase();
        if (existingRole === 'admin') {
          return finish(sendJson({ ok: false, error: 'Only the clinic owner or an admin may delete an admin account.' }, 403));
        }
        const actorEffective = resolveStaffPermissions(actor);
        const existingEffective = resolveStaffPermissions({ isStaff: true, role: existingRole, staffPermissions: db.safeJsonParse(existing.permissions_json, {}) });
        for (const [k, v] of Object.entries(existingEffective)) {
          if (v === true && !actorEffective[k]) {
            return finish(sendJson({ ok: false, error: 'You cannot delete a staff account holding permissions you do not have.' }, 403));
          }
        }
      }
      await d1.prepare(`DELETE FROM staff_accounts WHERE tenant_id = ? AND id = ?`).bind(tenantId, id).run();
      await logAuditEvent(d1, tenantId, {
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'STAFF_DELETE',
        entityType: 'staff_account',
        entityId: id,
        entityLabel: String(existing.full_name || existing.email || id),
        diff: { deletedId: id }
      });
      return finish(sendJson({ ok: true, deletedId: id }));
    }
    return finish(methodNotAllowed('GET, POST'));
  }

  if (pathname === '/api/settings/counts' && method === 'GET') {
    const [cntRes, savedRow, kitCntRow] = await d1.batch([
      d1.prepare(`SELECT catalog, COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? GROUP BY catalog`).bind(tenantId),
      d1.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'savedAt' LIMIT 1`).bind(tenantId),
      d1.prepare(`SELECT COUNT(*) AS cnt FROM doctor_rx_kits WHERE tenant_id = ? AND doctor_id = ?`).bind(tenantId, defaultDoctorId)
    ]);
    const catMap = {};
    for (const r of (cntRes.results || [])) {
      catMap[String(r.catalog)] = Number(r.cnt || 0);
    }
    catMap.packageRemediesList = Number((kitCntRow && kitCntRow.results && kitCntRow.results[0] && kitCntRow.results[0].cnt) || 0);
    const byTab = {};
    const byStoreKey = {};
    const counts = {};
    let total = 0;
    for (const [tabKey, schema] of Object.entries(SETTINGS_SCHEMAS)) {
      const n = Number(catMap[schema.stateKey] || 0);
      byTab[tabKey] = n;
      byStoreKey[schema.stateKey] = n;
      counts[tabKey] = n;
      counts[schema.stateKey] = n;
      total += n;
    }
    const savedAt = savedRow.results && savedRow.results[0] ? db.safeJsonParse(savedRow.results[0].value_json, null) : null;
    return finish(sendJson({ ok: true, counts, byTab, byStoreKey, total, updatedAt: savedAt }));
  }

  async function loadBillingSettings() {
    try {
      const row = await d1.prepare(`SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'billing_settings' LIMIT 1`).bind(tenantId).first();
      return row ? db.safeJsonParse(row.value_json, {}) : {};
    } catch {
      return {};
    }
  }

  if ((pathname === '/home/settings' || pathname === '/settings') && method === 'GET') {
    const reqTab = String(query.tab || '').trim().toLowerCase();
    const initKey = reqTab === 'billing' ? 'billing' : (SETTINGS_SCHEMAS[reqTab] ? reqTab : 'users');
    let state;
    if (initKey === 'billing') {
      state = db.createBlankStateSkeleton(doctorMeta);
      state.billingSettings = await loadBillingSettings();
    } else if (initKey === 'packageremedies') {
      ({ state } = await buildPackageRemediesState(query.doctorId));
    } else {
      const schema = SETTINGS_SCHEMAS[initKey];
      const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
      state = db.createBlankStateSkeleton(doctorMeta);
      state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    }
    const views = createViews(state, TOKENS_CSS, env);
    const panelHtml = views.buildSettingsTabPanelHtml ? views.buildSettingsTabPanelHtml(initKey) : views.buildSettingsTableFragment(initKey);
    const initCat = SETTINGS_TAB_CAT[initKey] || 'clinic';
    let html = readPage('settings.html');
    html = html
      .replace(/<button\b([^>]*class="ui-settings-cat[^"]*"[^>]*)>/gi, (full, attrs) => {
        const cm = attrs.match(/data-settings-cat="([^"]+)"/i);
        if (!cm) return full;
        const active = cm[1].toLowerCase() === initCat;
        let next = attrs.replace(/\bis-active\b/g, '').replace(/\s+aria-selected="(?:true|false)"/gi, '').replace(/\s{2,}/g, ' ').trim();
        next = next.replace(/class="([^"]*)"/, (_, c) => `class="${c.trim()}${active ? ' is-active' : ''}"`);
        return `<button ${next} aria-selected="${active ? 'true' : 'false'}">`;
      })
      .replace(/<button\b([^>]*class="ui-settings-tab[^"]*"[^>]*)>/gi, (full, attrs) => {
        const km = attrs.match(/data-settings-key="([^"]+)"/i);
        const cm = attrs.match(/data-settings-cat="([^"]+)"/i);
        if (!km) return full;
        const active = km[1].toLowerCase() === initKey;
        const inCat = cm && cm[1].toLowerCase() === initCat;
        let next = attrs
          .replace(/\bis-active\b/g, '')
          .replace(/\s+aria-selected="(?:true|false)"/gi, '')
          .replace(/\s+hidden(?=\s|$)/gi, '')
          .replace(/\s{2,}/g, ' ').trim();
        next = next.replace(/class="([^"]*)"/, (_, c) => `class="${c.trim()}${active ? ' is-active' : ''}"`);
        return `<button ${next} aria-selected="${active ? 'true' : 'false'}"${inCat ? '' : ' hidden'}>`;
      })
      .replace(/(<div id="settingsWorkspacePanel"[^>]*>)[\s\S]*?(<\/div>\s*<\/div>\s*<\/div>\s*<!--new Design End-->)/i, (_, openTag, closeTail) => {
        const tableUrl = `/settings/${encodeURIComponent(initKey)}/table`;
        const updatedOpen = openTag
          .replace(/\s+hx-get="[^"]*"/gi, '')
          .replace(/\s+hx-swap="[^"]*"/gi, '')
          .replace(/\s+data-initial-tab="[^"]*"/i, '')
          .replace(/\s+data-loaded-url="[^"]*"/i, '')
          .replace(/>$/, ` data-initial-tab="${esc(initKey)}" data-loaded-url="${tableUrl}">`);
        return `${updatedOpen}${panelHtml}${closeTail}`;
      });
    return finish(sendHtml(html, 200, activeKey, doctorMeta));
  }

  if (SETTINGS_ROUTES[pathname]) {
    const key = SETTINGS_ROUTES[pathname];
    const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
    let state;
    if (key === 'packageremedies') {
      ({ state } = await buildPackageRemediesState(query.doctorId));
    } else {
      const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
      state = db.createBlankStateSkeleton(doctorMeta);
      state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    }
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendHtml(views.renderSettingsSubPage(key, readPage), 200, activeKey, doctorMeta));
  }

  const settingsTableMatch = pathname.match(/^\/settings\/([a-z]+)\/table$/);
  if (settingsTableMatch && method === 'GET') {
    const key = settingsTableMatch[1];
    if (key === 'billing') {
      const state = db.createBlankStateSkeleton(doctorMeta);
      state.billingSettings = await loadBillingSettings();
      const views = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(views.buildSettingsTabPanelHtml('billing')));
    }
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    let state;
    if (key === 'packageremedies') {
      ({ state } = await buildPackageRemediesState(query.doctorId));
    } else {
      const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, schema.stateKey).all();
      state = db.createBlankStateSkeleton(doctorMeta);
      state[schema.stateKey] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
    }
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendPartialHtml(views.buildSettingsTabPanelHtml ? views.buildSettingsTabPanelHtml(key) : views.buildSettingsTableFragment(key)));
  }

  const settingsRowEditMatch = parsedUrl.pathname.replace(/\/+$/, '').match(/^\/settings\/([a-z]+)\/row\/([^/]+)\/edit$/i);
  if (settingsRowEditMatch && method === 'GET') {
    const key = settingsRowEditMatch[1].toLowerCase();
    let rowId = settingsRowEditMatch[2];
    try { rowId = decodeURIComponent(rowId); } catch {}
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    let state;
    let resolvedId = String(rowId);
    if (key === 'packageremedies') {
      const ctx = await resolveRxKitDoctorContext(query.doctorId);
      const kit = await db.getDoctorRxKitById(d1, tenantId, String(rowId), ctx.doctorId);
      if (!kit) return finish(sendJson({ error: 'Quick Apply Kit not found for this doctor' }, 404));
      state = db.createBlankStateSkeleton(doctorMeta);
      state.packageRemediesList = [kit];
      state.selectedRxKitDoctorId = ctx.doctorId;
      resolvedId = kit.id;
    } else {
      const row = await d1.prepare(
        `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ? LIMIT 1`
      ).bind(tenantId, schema.stateKey, String(rowId)).first();
      if (!row) return finish(sendJson({ error: 'Settings entry not found' }, 404));
      const parsed = db.safeJsonParse(row.data_json, { id: String(row.id) });
      if (parsed && parsed.id === undefined) parsed.id = String(row.id);
      state = db.createBlankStateSkeleton(doctorMeta);
      state[schema.stateKey] = [parsed];
      resolvedId = String(row.id);
    }
    const views = createViews(state, TOKENS_CSS, env);
    if (typeof views.buildSettingsInlineEditRowHtml !== 'function') {
      return finish(sendJson({ error: 'Inline editor unavailable' }, 404));
    }
    return finish(sendPartialHtml(views.buildSettingsInlineEditRowHtml(key, resolvedId)));
  }

  const settingsRowMatch = parsedUrl.pathname.replace(/\/+$/, '').match(/^\/settings\/([a-z]+)\/row\/([^/]+)$/i);
  if (settingsRowMatch && method === 'GET') {
    const key = settingsRowMatch[1].toLowerCase();
    let rowId = settingsRowMatch[2];
    try { rowId = decodeURIComponent(rowId); } catch {}
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    let state;
    let resolvedId = String(rowId);
    if (key === 'packageremedies') {
      const ctx = await resolveRxKitDoctorContext(query.doctorId);
      const kit = await db.getDoctorRxKitById(d1, tenantId, String(rowId), ctx.doctorId);
      if (!kit) return finish(sendJson({ error: 'Quick Apply Kit not found for this doctor' }, 404));
      state = db.createBlankStateSkeleton(doctorMeta);
      state.packageRemediesList = [kit];
      state.selectedRxKitDoctorId = ctx.doctorId;
      resolvedId = kit.id;
    } else {
      const row = await d1.prepare(
        `SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ? LIMIT 1`
      ).bind(tenantId, schema.stateKey, String(rowId)).first();
      if (!row) return finish(sendJson({ error: 'Settings entry not found' }, 404));
      const parsed = db.safeJsonParse(row.data_json, { id: String(row.id) });
      if (parsed && parsed.id === undefined) parsed.id = String(row.id);
      state = db.createBlankStateSkeleton(doctorMeta);
      state[schema.stateKey] = [parsed];
      resolvedId = String(row.id);
    }
    const views = createViews(state, TOKENS_CSS, env);
    if (typeof views.buildSettingsReadOnlyRowHtml === 'function') {
      return finish(sendPartialHtml(views.buildSettingsReadOnlyRowHtml(key, resolvedId)));
    }
    const tableHtml = views.buildSettingsTableFragment(key);
    const tbodyMatch = tableHtml.match(/<tbody>\s*(<tr[\s\S]*?<\/tr>)\s*<\/tbody>/i);
    if (!tbodyMatch) return finish(sendJson({ error: 'Row renderer unavailable' }, 500));
    return finish(sendPartialHtml(tbodyMatch[1]));
  }

  // Settings CRUD endpoints (strictly tenant-scoped)
  const settingsMatch = pathname.match(/^\/settings\/([a-z]+)\/(add|update|delete)$/);
  if (settingsMatch && method === 'POST') {
    const [, key, action] = settingsMatch;
    if (!canModifyCatalogOrLogo(getActorMeta(doctorAccount))) {
      return finish(sendJson({ ok: false, error: 'Only a clinic owner, doctor, or admin may modify clinic settings.' }, 403));
    }
    const schema = SETTINGS_SCHEMAS[key];
    if (!schema) return finish(sendJson({ error: 'Unknown settings catalog' }, 404));
    const body = await parseBody(request);
    const catalog = schema.stateKey;
    const wantsJson = (request.headers.get('accept') || '').includes('application/json') && !request.headers.get('hx-request');

    if (key === 'packageremedies') {
      const ctx = await resolveRxKitDoctorContext(body.doctorId || query.doctorId);
      const sendKitErr = async (msg) => {
        if (wantsJson) return finish(sendJson({ ok: false, error: msg }, 400));
        const { state } = await buildPackageRemediesState(ctx.doctorId);
        const views = createViews(state, TOKENS_CSS, env);
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error mb-2" role="alert">${esc(msg)}</div>${views.buildSettingsTableFragment(key)}`, 200));
      };
      if (action === 'add' || action === 'update') {
        const name = sec.clampString(body.name ?? '', 120);
        const rawItems = body.medicines !== undefined ? body.medicines : (body.items ?? '');
        const parsedMeds = db.parseRxKitItems(rawItems);
        if (!name) return sendKitErr('Kit Name is required.');
        if (!parsedMeds.length) return sendKitErr('Items (at least one medicine) is required.');
        const saved = await mut.saveDoctorRxKit(d1, tenantId, {
          id: action === 'update' ? sec.clampString(body.id ?? '', 80) : undefined,
          doctorId: ctx.doctorId,
          doctorName: ctx.doctorName,
          name,
          medicines: parsedMeds,
          indications: sec.clampString(body.indications ?? '', 240)
        });
        if (!saved) return sendKitErr('Could not save Quick Apply Kit for this doctor.');
        if (action === 'update') {
          const act = getActorMeta(doctorAccount);
          await logAuditEvent(d1, tenantId, {
            actorId: act.id || tenantId,
            actorName: act.name || 'Doctor',
            action: 'SETTINGS_UPDATE',
            entityType: 'settings_packageremedies',
            entityId: saved.id || sec.clampString(body.id ?? '', 80),
            entityLabel: saved.name || name,
            diff: { catalog: key, doctorId: ctx.doctorId, itemCount: parsedMeds.length }
          });
        }
      } else if (action === 'delete') {
        const targetId = sec.clampString(body.id ?? '', 80);
        const deleted = await mut.deleteDoctorRxKit(d1, tenantId, targetId, ctx.doctorId);
        if (deleted) {
          const act = getActorMeta(doctorAccount);
          await logAuditEvent(d1, tenantId, {
            actorId: act.id || tenantId,
            actorName: act.name || 'Doctor',
            action: 'SETTINGS_DELETE',
            entityType: 'settings_packageremedies',
            entityId: targetId,
            entityLabel: `packageremedies:${targetId}`,
            diff: { catalog: key, doctorId: ctx.doctorId, deletedId: targetId }
          });
        }
      }
      const { state, kits } = await buildPackageRemediesState(ctx.doctorId);
      if (wantsJson) return finish(sendJson({ ok: true, doctorId: ctx.doctorId, count: kits.length, items: kits }));
      const views = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(views.buildSettingsTableFragment(key)));
    }

    let list = [];

    const requiredFields = SETTINGS_REQUIRED[key] || [schema.cols[0][1]];
    const fieldLabel = (f) => {
      const col = schema.cols.find(([, field]) => field === f);
      return col ? col[0] : f;
    };
    const sendSettingsErr = async (msg) => {
      if (wantsJson) return finish(sendJson({ ok: false, error: msg }, 400));
      const rows = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tenantId, catalog).all();
      const state = db.createBlankStateSkeleton(doctorMeta);
      state[catalog] = (rows.results || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
      const views = createViews(state, TOKENS_CSS, env);
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error mb-2" role="alert">${esc(msg)}</div>${views.buildSettingsTableFragment(key)}`, 200));
    };

    if (action === 'add') {
      const entry = { id: db.newId() };
      for (const [, field] of schema.cols) {
        entry[field] = sec.clampString(body[field] ?? '', 240);
      }
      if (SETTINGS_AUTO_CODE_PREFIX[key] && !entry.code && (entry.name || entry.title)) {
        const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = ?`).bind(tenantId, catalog).first();
        entry.code = `${SETTINGS_AUTO_CODE_PREFIX[key]}-${String(Number((cntRow && cntRow.cnt) || 0) + 1).padStart(3, '0')}`;
      }
      for (const reqField of requiredFields) {
        if (!entry[reqField]) return sendSettingsErr(`${fieldLabel(reqField)} is required.`);
      }
      if (key === 'fees' || key === 'procedures') {
        const moneyField = key === 'fees' ? 'amount' : 'cost';
        const rawMoney = String(entry[moneyField] || '').replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
        const num = Number(rawMoney);
        if (!rawMoney || !Number.isFinite(num) || num < 0) {
          return sendSettingsErr(`${fieldLabel(moneyField)} must be a valid non-negative amount.`);
        }
        entry[moneyField] = store.formatMoney(store.roundForCurrency(num, doctorMeta.currencyCode), doctorMeta.currencyCode);
      }
      if (key === 'procedures') {
        const rawUnit = String(body.billingUnit ?? body.billing_unit ?? 'tooth').trim().toLowerCase();
        entry.billingUnit = ALLOWED_BILLING_UNITS.has(rawUnit) ? rawUnit : 'tooth';
        if (body.hsnSac !== undefined || body.hsn_sac !== undefined) {
          entry.hsnSac = sec.clampString(body.hsnSac ?? body.hsn_sac ?? '', 20);
        }
        if (body.gstRate !== undefined || body.gst_rate !== undefined) {
          const g = Number(body.gstRate ?? body.gst_rate);
          entry.gstRate = (String(body.gstRate ?? body.gst_rate ?? '').trim() !== '' && Number.isFinite(g) && g >= 0 && g <= 28) ? g : null;
        }
      }
      if (!entry.status && schema.cols.some(([, f]) => f === 'status')) entry.status = 'Active';
      list = await mut.saveSettingsEntry(d1, tenantId, catalog, entry, true);
    } else if (action === 'update') {
      const targetId = sec.clampString(body.id ?? '', 80);
      if (SETTINGS_AUTO_CODE_PREFIX[key] && !String(body.code || '').trim() && String(body.name || body.title || '').trim()) {
        const cntRow = await d1.prepare(`SELECT COUNT(*) AS cnt FROM settings_items WHERE tenant_id = ? AND catalog = ?`).bind(tenantId, catalog).first();
        body.code = `${SETTINGS_AUTO_CODE_PREFIX[key]}-${String(Number((cntRow && cntRow.cnt) || 0) + 1).padStart(3, '0')}`;
      }
      for (const reqField of requiredFields) {
        if (body[reqField] !== undefined && !String(body[reqField]).trim()) {
          return sendSettingsErr(`${fieldLabel(reqField)} cannot be blank.`);
        }
      }
      if (key === 'fees' || key === 'procedures') {
        const moneyField = key === 'fees' ? 'amount' : 'cost';
        if (body[moneyField] !== undefined) {
          const rawMoney = String(body[moneyField] || '').replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
          const num = Number(rawMoney);
          if (!rawMoney || !Number.isFinite(num) || num < 0) {
            return sendSettingsErr(`${fieldLabel(moneyField)} must be a valid non-negative amount.`);
          }
          body[moneyField] = store.formatMoney(store.roundForCurrency(num, doctorMeta.currencyCode), doctorMeta.currencyCode);
        }
      }
      if (key === 'procedures' && (body.billingUnit !== undefined || body.billing_unit !== undefined)) {
        const rawUnit = String(body.billingUnit ?? body.billing_unit ?? '').trim().toLowerCase();
        body.billingUnit = ALLOWED_BILLING_UNITS.has(rawUnit) ? rawUnit : 'tooth';
      }
      if (key === 'procedures' && (body.hsnSac !== undefined || body.hsn_sac !== undefined)) {
        body.hsnSac = sec.clampString(body.hsnSac ?? body.hsn_sac ?? '', 20);
      }
      if (key === 'procedures' && (body.gstRate !== undefined || body.gst_rate !== undefined)) {
        const gRaw = String(body.gstRate ?? body.gst_rate ?? '').trim();
        const g = Number(gRaw);
        body.gstRate = (gRaw !== '' && Number.isFinite(g) && g >= 0 && g <= 28) ? g : null;
      }
      const procCols = key === 'procedures'
        ? [
            ...schema.cols,
            ...(body.billingUnit !== undefined && !schema.cols.some(([, f]) => f === 'billingUnit') ? [['Billing Unit', 'billingUnit']] : []),
            ...(body.hsnSac !== undefined && !schema.cols.some(([, f]) => f === 'hsnSac') ? [['HSN/SAC', 'hsnSac']] : []),
            ...(body.gstRate !== undefined && !schema.cols.some(([, f]) => f === 'gstRate') ? [['GST %', 'gstRate']] : [])
          ]
        : schema.cols;
      const res = await mut.updateSettingsEntry(d1, tenantId, catalog, targetId, procCols, body, true);
      list = res.list;
      if (res.updated) {
        const updatedItem = list.find((it) => String(it.id) === targetId);
        const updatedFields = {};
        for (const [, field] of schema.cols) {
          if (body[field] !== undefined) updatedFields[field] = body[field];
        }
        const act = getActorMeta(doctorAccount);
        await logAuditEvent(d1, tenantId, {
          actorId: act.id || tenantId,
          actorName: act.name || 'Doctor',
          action: 'SETTINGS_UPDATE',
          entityType: `settings_${key}`,
          entityId: targetId,
          entityLabel: (updatedItem && (updatedItem.name || updatedItem.title || updatedItem.day)) || `${key}:${targetId}`,
          diff: { catalog: key, ...updatedFields }
        });
      }
    } else if (action === 'delete') {
      const targetId = sec.clampString(body.id ?? '', 80);
      const res = await mut.deleteSettingsEntry(d1, tenantId, catalog, targetId, { protectLastAdmin: key === 'users', returnList: true });
      if (res.blocked) {
        if (wantsJson) return finish(sendJson({ error: 'Cannot delete the last clinic administrator.' }, 400));
        const state = db.createBlankStateSkeleton(doctorMeta);
        state[catalog] = res.list;
        const views = createViews(state, TOKENS_CSS, env);
        return finish(sendPartialHtml(`<div class="ui-alert ui-alert-error mb-2" role="alert">Cannot delete the last clinic administrator.</div>${views.buildSettingsTableFragment(key)}`));
      }
      list = res.list;
      if (res.deleted) {
        const act = getActorMeta(doctorAccount);
        await logAuditEvent(d1, tenantId, {
          actorId: act.id || tenantId,
          actorName: act.name || 'Doctor',
          action: 'SETTINGS_DELETE',
          entityType: `settings_${key}`,
          entityId: targetId,
          entityLabel: `${key}:${targetId}`,
          diff: { catalog: key, deletedId: targetId }
        });
      }
    }

    if (catalog === 'locationsList') {
      await db.updateDoctorProfile(d1, tenantId, { branches: list });
    }

    if (wantsJson) return finish(sendJson({ ok: true, count: list.length, items: list }));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state[catalog] = list;
    const views = createViews(state, TOKENS_CSS, env);
    return finish(sendPartialHtml(views.buildSettingsTableFragment(key)));
  }

  return null;
}

module.exports = { handleSettingsRoutes };
