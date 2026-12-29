const store = require('../../lib/store');
const auth = require('../auth');
const sec = require('../security');
const messaging = require('../messaging');
const db = require('../db');
const mut = require('../mutations');
const { logAuditEvent } = require('../data/audit');
const {
  TOKENS_CSS,
  MAX_IMPORT_BYTES,
  MAX_MULTIPART_BYTES,
  MAX_UPLOAD_FILE_BYTES,
  MAX_THUMB_BYTES,
  D1_MAX_UPLOAD_FILE_BYTES,
  D1_MAX_THUMB_BYTES,
  TENANT_FILE_QUOTA_BYTES,
  esc,
  createViews,
  sendPartialHtml,
  sendJson,
  parseBody,
  isJsonRequest,
  toIsoDate,
  parseStrictMoney
} = require('./shared');

function bytesToBase64(bytes) {
  let bin = '';
  const chunk = 8192;
  for (let i = 0; i < bytes.length; i += chunk) {
    bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
  }
  return btoa(bin);
}

function base64ToBytes(b64) {
  const bin = atob(String(b64 || ''));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

const ALLOWED_EVENT_KEYS = new Set(['event', 'event_name', 'eventName', 'device', 'device_type', 'deviceType', 'bucket', 'screen_bucket', 'screenBucket']);
const ALLOWED_DEVICE_TYPES = new Set(['desktop', 'tablet', 'mobile', 'unknown']);
const ALLOWED_SCREEN_BUCKETS = new Set(['xs', 'sm', 'md', 'lg', 'xl', '<768', '768-1024', '1025-1439', '>=1440', 'unknown']);

function sanitizeUiEventPayload(rawBody) {
  if (!rawBody || typeof rawBody !== 'object' || Array.isArray(rawBody)) {
    return { ok: false, error: 'Invalid event payload.' };
  }
  for (const k of Object.keys(rawBody)) {
    if (!ALLOWED_EVENT_KEYS.has(k)) {
      return { ok: false, error: `Disallowed event field: ${sec.clampString(k, 32)}` };
    }
  }
  const eventName = String(rawBody.event ?? rawBody.event_name ?? rawBody.eventName ?? '').trim().toLowerCase();
  if (!/^[a-z][a-z0-9_.:-]{1,47}$/.test(eventName) || /\d{7,}/.test(eventName)) {
    return { ok: false, error: 'Invalid event name.' };
  }
  const rawDevice = String(rawBody.device ?? rawBody.device_type ?? rawBody.deviceType ?? 'unknown').trim().toLowerCase();
  if (!ALLOWED_DEVICE_TYPES.has(rawDevice)) {
    return { ok: false, error: 'Invalid device type.' };
  }
  const rawBucket = String(rawBody.bucket ?? rawBody.screen_bucket ?? rawBody.screenBucket ?? 'unknown').trim().toLowerCase();
  const screenBucket = ALLOWED_SCREEN_BUCKETS.has(rawBucket) ? rawBucket : 'unknown';
  return { ok: true, eventName, deviceType: rawDevice, screenBucket };
}

async function sha256Hex(bytes) {
  const hashBuf = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hashBuf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

function buildSafeContentDisposition(rawName, asAttachment = false) {
  const safeName = sec.sanitizeFilename(rawName || 'file').replace(/["\\;\r\n]/g, '_') || 'file';
  const asciiFallback = safeName.replace(/[^\x20-\x7E]/g, '_') || 'file';
  const mode = asAttachment ? 'attachment' : 'inline';
  return `${mode}; filename="${asciiFallback}"; filename*=UTF-8''${encodeURIComponent(safeName)}`;
}

async function handleMultipartPatientFileUpload({ request, env, d1, tenantId, patient, defaultKind = 'file', fd = null }) {
  if (!fd) {
    const cl = parseInt(request.headers.get('content-length') || '0', 10);
    if (Number.isFinite(cl) && cl > MAX_MULTIPART_BYTES) {
      return { status: 413, body: { ok: false, error: 'Upload exceeds 21 MB multipart request limit.' } };
    }
    try {
      fd = await request.formData();
    } catch {
      return { status: 400, body: { ok: false, error: 'Invalid multipart form-data upload.' } };
    }
  }

  let totalBytes = 0;
  for (const [, val] of fd.entries()) {
    if (typeof val === 'string') totalBytes += val.length;
    else if (val && typeof val.size === 'number') totalBytes += val.size;
  }
  if (totalBytes > MAX_MULTIPART_BYTES) {
    return { status: 413, body: { ok: false, error: 'Upload exceeds 21 MB multipart request limit.' } };
  }

  const useR2 = Boolean(env && env.CLINIC_FILES);
  const maxFileBytes = useR2 ? MAX_UPLOAD_FILE_BYTES : D1_MAX_UPLOAD_FILE_BYTES;
  const maxThumbBytes = useR2 ? MAX_THUMB_BYTES : D1_MAX_THUMB_BYTES;
  const maxFileLabel = useR2 ? '20 MB' : '1 MB';

  const fileEntry = fd.get('file');
  if (!fileEntry || typeof fileEntry === 'string' || typeof fileEntry.arrayBuffer !== 'function' || fileEntry.size <= 0) {
    return { status: 400, body: { ok: false, error: 'Please select a non-empty PNG, JPEG, WebP, or PDF file.' } };
  }
  if (fileEntry.size > maxFileBytes) {
    return { status: 413, body: { ok: false, error: `File exceeds the ${maxFileLabel} maximum file size.` } };
  }

  const bytes = new Uint8Array(await fileEntry.arrayBuffer());
  if (bytes.byteLength <= 0) {
    return { status: 400, body: { ok: false, error: 'Uploaded file is empty.' } };
  }
  if (bytes.byteLength > maxFileBytes) {
    return { status: 413, body: { ok: false, error: `File exceeds the ${maxFileLabel} maximum file size.` } };
  }

  const fmt = sec.detectSafeFileFormat(bytes, fileEntry.type, fileEntry.name);
  if (!fmt.ok) {
    return { status: 415, body: { ok: false, error: fmt.error } };
  }

  const usedBytes = await db.getTenantFileUsageBytes(d1, tenantId);
  if (usedBytes + bytes.byteLength > TENANT_FILE_QUOTA_BYTES) {
    return {
      status: 413,
      body: {
        ok: false,
        error: 'Clinic file storage quota (250 MB) exceeded. Delete unused files to free space.',
        usedBytes,
        quotaBytes: TENANT_FILE_QUOTA_BYTES
      }
    };
  }

  let thumbBytes = null;
  let thumbFmt = null;
  const thumbEntry = fd.get('thumb');
  if (thumbEntry && typeof thumbEntry !== 'string' && typeof thumbEntry.arrayBuffer === 'function' && thumbEntry.size > 0) {
    if (thumbEntry.size <= maxThumbBytes) {
      const tb = new Uint8Array(await thumbEntry.arrayBuffer());
      if (tb.byteLength <= maxThumbBytes) {
        const tf = sec.detectSafeFileFormat(tb, thumbEntry.type, thumbEntry.name || 'thumb.webp');
        if (!tf.ok || !tf.isImage) {
          return { status: 415, body: { ok: false, error: 'Thumbnail must be a valid PNG, JPEG, or WebP image.' } };
        }
        thumbBytes = tb;
        thumbFmt = tf;
      }
    } else if (useR2) {
      return { status: 413, body: { ok: false, error: 'Thumbnail exceeds 512 KB limit.' } };
    }
  }

  const sha256 = await sha256Hex(bytes);
  const fileId = db.newId();
  const r2Key = useR2 ? `t/${tenantId}/p/${patient.id}/${fileId}` : `d1:${fileId}`;
  const thumbR2Key = thumbBytes ? (useR2 ? `t/${tenantId}/p/${patient.id}/${fileId}-thumb` : `d1-thumb:${fileId}`) : '';

  if (useR2) {
    await env.CLINIC_FILES.put(r2Key, bytes, {
      httpMetadata: { contentType: fmt.mime },
      customMetadata: { tenantId, patientId: patient.id, fileId, sha256 }
    });
    if (thumbR2Key) {
      try {
        await env.CLINIC_FILES.put(thumbR2Key, thumbBytes, {
          httpMetadata: { contentType: thumbFmt.mime },
          customMetadata: { tenantId, patientId: patient.id, fileId }
        });
      } catch (thumbErr) {
        await db.deleteR2KeysSafe(env.CLINIC_FILES, [r2Key]);
        throw thumbErr;
      }
    }
  } else {
    const dataB64 = bytesToBase64(bytes);
    const thumbB64 = thumbBytes ? bytesToBase64(thumbBytes) : '';
    await d1.prepare(
      `INSERT INTO patient_file_blobs (tenant_id, file_id, patient_id, mime_type, data_b64, thumb_mime_type, thumb_b64, size_bytes, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, file_id) DO UPDATE SET
         mime_type = excluded.mime_type,
         data_b64 = excluded.data_b64,
         thumb_mime_type = excluded.thumb_mime_type,
         thumb_b64 = excluded.thumb_b64,
         size_bytes = excluded.size_bytes,
         updated_at = excluded.updated_at`
    ).bind(
      tenantId, fileId, String(patient.id), fmt.mime, dataB64,
      thumbFmt ? thumbFmt.mime : '', thumbB64, bytes.byteLength, new Date().toISOString()
    ).run();
  }

  const kind = sec.clampString(fd.get('kind') || defaultKind || 'file', 30).toLowerCase() === 'report' ? 'report' : 'file';
  const safeFileName = sec.sanitizeFilename(fileEntry.name || `upload.${fmt.ext}`);
  const title = sec.clampString(fd.get('title') || safeFileName || 'Clinical Record', 160);
  const category = sec.clampString(fd.get('category') || (kind === 'report' ? 'Report' : (fmt.isImage ? 'Radiograph' : 'Lab PDF')), 60);
  const tooth = sec.clampString(fd.get('tooth') || '', 60);
  const notes = sec.clampString(fd.get('notes') || '', 500);
  const entry = {
    id: fileId,
    kind,
    date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
    title,
    fileName: safeFileName,
    notes,
    mimeType: fmt.mime,
    uploadedAt: new Date().toISOString(),
    r2Key,
    thumbR2Key,
    sizeBytes: bytes.byteLength,
    sha256,
    category,
    tooth
  };

  let allFiles;
  try {
    allFiles = await mut.savePatientFile(d1, tenantId, patient.id, entry, true);
  } catch (dbErr) {
    if (useR2) {
      await db.deleteR2KeysSafe(env.CLINIC_FILES, [r2Key, thumbR2Key]);
    } else {
      await d1.prepare(`DELETE FROM patient_file_blobs WHERE tenant_id = ? AND file_id = ?`).bind(tenantId, fileId).run().catch(() => {});
    }
    throw dbErr;
  }

  const savedFile = allFiles.find((f) => f.id === fileId) || db.rowToFile({
    ...entry,
    patient_id: patient.id,
    file_name: safeFileName,
    mime_type: fmt.mime,
    uploaded_at: entry.uploadedAt,
    r2_key: r2Key,
    thumb_r2_key: thumbR2Key,
    size_bytes: bytes.byteLength
  });
  return {
    status: 200,
    body: {
      ok: true,
      message: 'File uploaded.',
      file: savedFile,
      items: allFiles,
      usedBytes: usedBytes + bytes.byteLength,
      quotaBytes: TENANT_FILE_QUOTA_BYTES
    }
  };
}

async function verifyDoctorReauth(d1, tenantId, rawPassword) {
  const pw = String(rawPassword || '');
  if (!pw) {
    return { ok: false, status: 400, error: 'Current password confirmation is required for this action. Existing clinic data was not modified.' };
  }
  const row = await d1.prepare(`SELECT password_hash FROM doctor_accounts WHERE id = ? LIMIT 1`).bind(tenantId).first();
  const valid = Boolean(row && await auth.verifyPassword(pw, row.password_hash));
  if (!valid) {
    return { ok: false, status: 403, error: 'Current password is incorrect. Existing clinic data was not modified.' };
  }
  return { ok: true };
}

async function handleOpsRoutes({ request, env, d1, tenantId, doctorMeta, pathname, query, method, finish }) {
  // D1 Store Backup/Import/Reset & JSON Data APIs (strictly scoped to tenantId!)
  if (pathname === '/api/local-store') {
    const [{ state, lastSavedAt }, bpRes] = await Promise.all([
      db.loadFullState(d1, tenantId, doctorMeta),
      d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tenantId).all()
    ]);
    const allBillPayments = (bpRes.results || []).map(db.rowToBillPayment);
    for (const pid of Object.keys(state.patientBills || {})) {
      state.patientBills[pid] = db.attachPaymentsToBills(state.patientBills[pid], allBillPayments);
    }
    state.billPayments = allBillPayments;
    state.r2Enabled = true;
    state.hasFileStorage = true;
    const counts = store.getStateCounts(state);
    if (String(query.download || '') === '1' || String(query.export || '') === '1') {
      await logAuditEvent(d1, tenantId, {
        actorId: doctorMeta.userId || tenantId,
        actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
        action: 'BACKUP_EXPORT',
        entityType: 'clinic_backup',
        entityId: tenantId,
        entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Backup',
        diff: { patients: counts.patients, appointments: counts.appointments, labOrders: counts.labOrders }
      });
    }
    return finish(sendJson({
      ok: true,
      version: 2,
      tenantId,
      savedAt: lastSavedAt,
      storePath: `dentagram-d1:${doctorMeta.loginId}`,
      r2Enabled: true,
      hasFileStorage: true,
      storageBackend: (env && env.CLINIC_FILES) ? 'r2' : 'd1',
      counts,
      messaging: messaging.getMessagingCapabilities(env),
      state
    }));
  }
  if (pathname === '/api/local-store/import' && method === 'POST') {
    const cl = parseInt(request.headers.get('content-length') || '0', 10);
    if (Number.isFinite(cl) && cl > MAX_IMPORT_BYTES) {
      return finish(sendJson({ ok: false, error: 'Payload too large (max 25 MB).' }, 413));
    }
    const rawText = await request.text();
    if (rawText.length > MAX_IMPORT_BYTES) {
      return finish(sendJson({ ok: false, error: 'Payload too large (max 25 MB).' }, 413));
    }
    if (!rawText.trim()) {
      return finish(sendJson({ ok: false, error: 'Backup file is empty. Existing clinic data was not modified.' }, 400));
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return finish(sendJson({ ok: false, error: 'Invalid JSON backup file. Existing clinic data was not modified.' }, 400));
    }
    const clean = sec.stripProtoPollution(parsed);
    if (!clean || typeof clean !== 'object' || Array.isArray(clean)) {
      return finish(sendJson({ ok: false, error: 'Invalid Dentagram clinic backup format. Existing clinic data was not modified.' }, 400));
    }
    const confirmPw = clean.currentPassword ?? clean.confirmPassword ?? clean.password ?? request.headers.get('x-confirm-password') ?? '';
    const reauth = await verifyDoctorReauth(d1, tenantId, confirmPw);
    if (!reauth.ok) {
      return finish(sendJson({ ok: false, error: reauth.error }, reauth.status));
    }
    const target = (clean.state && typeof clean.state === 'object' && !Array.isArray(clean.state)) ? clean.state : clean;
    const hasValidSchema = Array.isArray(target.patients) && Array.isArray(target.appointments)
      && (target.patientBills === undefined || (target.patientBills && typeof target.patientBills === 'object' && !Array.isArray(target.patientBills)));
    if (!hasValidSchema) {
      return finish(sendJson({ ok: false, error: 'Invalid Dentagram clinic backup file (missing patients/appointments). Existing clinic data was not modified.' }, 400));
    }
    try {
      await db.replaceFullState(d1, tenantId, target, doctorMeta, env && env.CLINIC_FILES);
    } catch (err) {
      if (err && typeof err.status === 'number' && err.status >= 400 && err.status < 500) {
        return finish(sendJson({ ok: false, error: err.message }, err.status));
      }
      throw err;
    }
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'BACKUP_IMPORT',
      entityType: 'clinic_backup',
      entityId: tenantId,
      entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Backup',
      diff: { patients: counts.patients, appointments: counts.appointments, labOrders: counts.labOrders, currentPassword: confirmPw }
    });
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/reset' && method === 'POST') {
    const body = await parseBody(request);
    const confirmPw = body.currentPassword ?? body.confirmPassword ?? body.password ?? request.headers.get('x-confirm-password') ?? '';
    const reauth = await verifyDoctorReauth(d1, tenantId, confirmPw);
    if (!reauth.ok) {
      return finish(sendJson({ ok: false, error: reauth.error }, reauth.status));
    }
    await db.replaceFullState(d1, tenantId, store.createEmptyState(doctorMeta), doctorMeta, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'WORKSPACE_RESET',
      entityType: 'clinic_data',
      entityId: tenantId,
      entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Workspace',
      diff: { patients: counts.patients, appointments: counts.appointments }
    });
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/clear-patients' && method === 'POST') {
    const body = await parseBody(request);
    const confirmPw = body.currentPassword ?? body.confirmPassword ?? body.password ?? request.headers.get('x-confirm-password') ?? '';
    const reauth = await verifyDoctorReauth(d1, tenantId, confirmPw);
    if (!reauth.ok) {
      return finish(sendJson({ ok: false, error: reauth.error }, reauth.status));
    }
    const beforeMeta = await db.getDbCountsAndSavedAt(d1, tenantId);
    await db.clearPatientsData(d1, tenantId, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'CLEAR_PATIENTS',
      entityType: 'patients',
      entityId: tenantId,
      entityLabel: 'All patient records cleared',
      diff: {
        clearedPatients: beforeMeta.counts ? beforeMeta.counts.patients : 0,
        clearedAppointments: beforeMeta.counts ? beforeMeta.counts.appointments : 0,
        remainingPatients: counts.patients
      }
    });
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }

  // R2 Files APIs
  const patientFilesApiMatch = pathname.match(/^\/api\/patients\/([^/]+)\/files$/);
  if (patientFilesApiMatch) {
    const rawPid = decodeURIComponent(patientFilesApiMatch[1] || '');
    const patient = await db.getPatientRowByRawId(d1, tenantId, rawPid);
    if (!patient) return finish(sendJson({ ok: false, error: 'Patient not found.' }, 404));
    if (method === 'GET') {
      const [items, usedBytes] = await Promise.all([
        db.listPatientFiles(d1, tenantId, patient.id),
        db.getTenantFileUsageBytes(d1, tenantId)
      ]);
      const kindFilter = String(query.kind || '').trim().toLowerCase();
      const reportCount = items.filter((f) => f.kind === 'report').length;
      const fileCount = items.length - reportCount;
      const filtered = kindFilter === 'report'
        ? items.filter((f) => f.kind === 'report')
        : (kindFilter === 'file' ? items.filter((f) => f.kind !== 'report') : items);
      return finish(sendJson({
        ok: true,
        patientId: patient.id,
        r2Enabled: true,
        hasFileStorage: true,
        storageBackend: (env && env.CLINIC_FILES) ? 'r2' : 'd1',
        quotaBytes: TENANT_FILE_QUOTA_BYTES,
        usedBytes,
        fileCount,
        reportCount,
        items: filtered
      }));
    }
    if (method === 'POST') {
      const ct = String(request.headers.get('content-type') || '').toLowerCase();
      if (!ct.includes('multipart/form-data')) {
        return finish(sendJson({ ok: false, error: 'Multipart form-data upload with a file is required.' }, 400));
      }
      const res = await handleMultipartPatientFileUpload({ request, env, d1, tenantId, patient, defaultKind: 'file' });
      return finish(sendJson(res.body, res.status));
    }
    return finish(sendJson({ ok: false, error: 'Method not allowed.' }, 405));
  }

  const fileStreamMatch = pathname.match(/^\/api\/files\/([^/]+)\/(content|thumb)$/);
  if (fileStreamMatch && (method === 'GET' || method === 'HEAD')) {
    const fileId = sec.clampString(decodeURIComponent(fileStreamMatch[1] || ''), 100);
    const mode = fileStreamMatch[2];
    const file = fileId ? await db.getPatientFileById(d1, tenantId, fileId) : null;
    if (!file) return finish(sendJson({ ok: false, error: 'File not found.' }, 404));

    const isThumb = mode === 'thumb';
    const isImage = String(file.mimeType || '').toLowerCase().startsWith('image/');
    const r2Key = isThumb ? (file.thumbR2Key || (isImage ? file.r2Key : '')) : file.r2Key;
    if (!r2Key) {
      return finish(sendJson({ ok: false, error: isThumb ? 'Thumbnail not available.' : 'Binary content is not available for this legacy reference.' }, 404));
    }

    const allowedContentTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'application/pdf']);
    let bodyPayload = null;
    let bodySize = null;
    let candidateCt = '';

    if (r2Key.startsWith('d1:') || r2Key.startsWith('d1-thumb:')) {
      const blobRow = await d1.prepare(
        `SELECT mime_type, data_b64, thumb_mime_type, thumb_b64 FROM patient_file_blobs WHERE tenant_id = ? AND file_id = ? LIMIT 1`
      ).bind(tenantId, file.id).first();
      if (!blobRow) {
        return finish(sendJson({ ok: false, error: 'File object not found in storage.' }, 404));
      }
      const useThumbBlob = isThumb && Boolean(blobRow.thumb_b64);
      const b64Str = useThumbBlob ? blobRow.thumb_b64 : blobRow.data_b64;
      if (!b64Str) {
        return finish(sendJson({ ok: false, error: isThumb ? 'Thumbnail not available.' : 'File object not found in storage.' }, 404));
      }
      const decoded = base64ToBytes(b64Str);
      bodyPayload = decoded;
      bodySize = decoded.byteLength;
      candidateCt = useThumbBlob
        ? String(blobRow.thumb_mime_type || 'image/webp').toLowerCase()
        : String(file.mimeType || blobRow.mime_type || '').toLowerCase();
    } else {
      if (!env || !env.CLINIC_FILES) {
        return finish(sendJson({ ok: false, error: 'Clinic file storage is temporarily unavailable.' }, 503));
      }
      const obj = await env.CLINIC_FILES.get(r2Key);
      if (!obj) return finish(sendJson({ ok: false, error: 'File object not found in storage.' }, 404));
      bodyPayload = obj.body;
      bodySize = typeof obj.size === 'number' ? obj.size : null;
      candidateCt = isThumb
        ? String((obj.httpMetadata && obj.httpMetadata.contentType) || (file.thumbR2Key ? 'image/webp' : file.mimeType) || '').toLowerCase()
        : String(file.mimeType || (obj.httpMetadata && obj.httpMetadata.contentType) || '').toLowerCase();
    }

    const contentType = allowedContentTypes.has(candidateCt) ? candidateCt : 'application/octet-stream';
    const isDownload = !isThumb && String(query.download || '') === '1';
    const isPdfInline = !isThumb && !isDownload && contentType === 'application/pdf';
    const dispName = buildSafeContentDisposition(file.fileName || file.title || 'file', isDownload);

    const headers = new Headers();
    headers.set('Content-Type', contentType);
    headers.set('Content-Disposition', dispName);
    headers.set('X-Content-Type-Options', 'nosniff');
    headers.set('Cache-Control', 'private, no-store, no-cache, must-revalidate');
    headers.set('Pragma', 'no-cache');
    if (typeof bodySize === 'number') headers.set('Content-Length', String(bodySize));

    const resp = new Response(method === 'HEAD' ? null : bodyPayload, { status: 200, headers });
    return finish(resp, {
      isHtml: false,
      noStore: true,
      frameOptions: isPdfInline ? 'SAMEORIGIN' : 'DENY',
      csp: isPdfInline ? "default-src 'none'; frame-ancestors 'self'" : ''
    });
  }

  const fileDeleteMatch = pathname.match(/^\/api\/files\/([^/]+)\/delete$/);
  if (fileDeleteMatch && method === 'POST') {
    const fileId = sec.clampString(decodeURIComponent(fileDeleteMatch[1] || ''), 100);
    const delRes = await mut.deletePatientFile(d1, tenantId, fileId, env && env.CLINIC_FILES);
    if (!delRes.ok) return finish(sendJson({ ok: false, error: delRes.error }, delRes.status || 404));
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'DELETE',
      entityType: 'patient_file',
      entityId: delRes.id,
      entityLabel: `Patient #${delRes.patientId || ''}`,
      diff: { patientId: delRes.patientId || '' }
    });
    const usedBytes = await db.getTenantFileUsageBytes(d1, tenantId);
    return finish(sendJson({
      ok: true,
      deletedId: delRes.id,
      patientId: delRes.patientId,
      usedBytes,
      quotaBytes: TENANT_FILE_QUOTA_BYTES
    }));
  }

  // First-party privacy-safe aggregate UI telemetry
  if (pathname === '/api/events' && method === 'POST') {
    const body = await parseBody(request, 2048);
    const clean = sanitizeUiEventPayload(body);
    if (!clean.ok) return finish(sendJson({ ok: false, error: clean.error }, 400));
    const eventDate = toIsoDate(store.getClinicTodayDDMMYYYY(env));
    await d1.prepare(
      `INSERT INTO ui_events (tenant_id, event_name, event_date, device_type, screen_bucket, count)
       VALUES (?, ?, ?, ?, ?, 1)
       ON CONFLICT(tenant_id, event_date, event_name, device_type, screen_bucket)
       DO UPDATE SET count = ui_events.count + 1`
    ).bind(tenantId, clean.eventName, eventDate, clean.deviceType, clean.screenBucket).run();
    return finish(sendJson({ ok: true, recorded: true }, 202));
  }

  // Expenses & Inventory CRUD
  if (pathname === '/expense/add' && method === 'POST') {
    const body = await parseBody(request);
    const amtCheck = parseStrictMoney(body.amount, 'Expense amount', { allowZero: false });
    if (!amtCheck.ok) {
      if (isJsonRequest(request, query)) return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      return finish(sendPartialHtml(`<div class="ui-alert ui-alert-danger mt-2" role="alert">${esc(amtCheck.error)}</div>`, 400));
    }
    const list = await mut.saveExpense(d1, tenantId, {
      id: db.newId(),
      date: store.normalizeDateDDMMYYYY(body.date || store.getClinicTodayDDMMYYYY(env), env),
      category: sec.clampString(body.category || 'Clinic Operations', 100),
      vendor: sec.clampString(body.vendor || 'Local Vendor', 120),
      amount: amtCheck.value,
      mode: sec.clampString(body.mode || 'UPI', 40),
      notes: sec.clampString(body.notes || '', 300)
    }, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/expense/update' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    let validatedAmount = undefined;
    if (body.amount !== undefined) {
      const amtCheck = parseStrictMoney(body.amount, 'Expense amount', { allowZero: false });
      if (!amtCheck.ok) {
        return finish(sendJson({ ok: false, error: amtCheck.error }, 400));
      }
      validatedAmount = amtCheck.value;
    }
    const nextDate = body.date !== undefined
      ? (String(body.date).trim() ? store.normalizeDateDDMMYYYY(body.date, env) : '')
      : undefined;
    const list = await mut.updateExpense(d1, tenantId, id, {
      date: nextDate,
      category: body.category,
      vendor: body.vendor,
      amount: validatedAmount,
      mode: body.mode,
      notes: body.notes
    }, true);
    if (!list) return finish(sendJson({ ok: false, error: 'Expense not found' }, 404));
    if (list.error) return finish(sendJson({ ok: false, error: list.error }, 400));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/expense/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    const list = await mut.deleteExpense(d1, tenantId, id, true);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'DELETE',
      entityType: 'expense',
      entityId: id,
      entityLabel: 'Expense entry removed',
      diff: { expenseId: id }
    });
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.expensesList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildExpensesTableHtml(true)));
  }
  if (pathname === '/inventory/add' && method === 'POST') {
    const body = await parseBody(request);
    const itemName = sec.clampString(body.name || '', 120);
    if (!itemName) return finish(sendJson({ ok: false, error: 'Inventory item name is required.' }, 400));
    let stock = 0;
    if (body.stock !== undefined && String(body.stock).trim() !== '') {
      const parsedStock = Number(String(body.stock).trim());
      if (!Number.isFinite(parsedStock) || parsedStock < 0 || parsedStock > 1000000) {
        return finish(sendJson({ ok: false, error: 'Stock quantity must be a valid non-negative number.' }, 400));
      }
      stock = Math.floor(parsedStock);
    }
    let reorderLevel = 5;
    if (body.reorderLevel !== undefined && String(body.reorderLevel).trim() !== '') {
      const parsedReorder = Number(String(body.reorderLevel).trim());
      if (Number.isFinite(parsedReorder) && parsedReorder >= 0 && parsedReorder <= 1000000) {
        reorderLevel = Math.floor(parsedReorder);
      }
    }
    let unitCost = 0;
    const rawUnitCost = body.unitCost ?? body.unit_cost ?? body.cost;
    if (rawUnitCost !== undefined && String(rawUnitCost).trim() !== '') {
      const costCheck = parseStrictMoney(rawUnitCost, 'Unit cost', { allowZero: true, allowEmptyZero: true });
      if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
      unitCost = costCheck.value;
    }
    const rawExpiry = sec.clampString(body.expiryDate ?? body.expiry_date ?? body.expiry ?? '', 20);
    const expiryDate = rawExpiry ? store.normalizeDateDDMMYYYY(rawExpiry, env) : '';
    const batchNo = sec.clampString(body.batchNo ?? body.batch_no ?? body.batch ?? '', 60);
    const supplierName = sec.clampString(body.supplierName ?? body.supplier_name ?? body.supplier ?? '', 120);
    const list = await mut.saveInventory(d1, tenantId, {
      id: db.newId(),
      sku: sec.clampString(body.sku || '', 40),
      name: itemName,
      category: sec.clampString(body.category || 'Consumables', 80),
      stock,
      unit: sec.clampString(body.unit || 'Units', 40),
      reorderLevel,
      unitCost,
      batchNo,
      expiryDate,
      supplierName,
      status: stock <= 0 ? 'Out of Stock' : (stock <= reorderLevel ? 'Low Stock' : 'In Stock')
    }, true);
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }
  if (pathname === '/inventory/update' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (body.name !== undefined && String(body.name).trim() === '') {
      return finish(sendJson({ ok: false, error: 'Item name is required.' }, 400));
    }
    if (body.sku !== undefined && String(body.sku).trim() !== '') {
      await d1.prepare(`UPDATE inventory SET sku = ? WHERE tenant_id = ? AND id = ?`).bind(sec.clampString(body.sku, 40), tenantId, id).run();
    }
    const updateFields = {
      name: body.name,
      category: body.category,
      stock: body.stock,
      delta: body.delta,
      unit: body.unit,
      reorderLevel: body.reorderLevel
    };
    const rawUpdCost = body.unitCost ?? body.unit_cost ?? body.cost;
    if (rawUpdCost !== undefined) {
      if (String(rawUpdCost).trim() === '') {
        updateFields.unitCost = 0;
      } else {
        const costCheck = parseStrictMoney(rawUpdCost, 'Unit cost', { allowZero: true, allowEmptyZero: true });
        if (!costCheck.ok) return finish(sendJson({ ok: false, error: costCheck.error }, 400));
        updateFields.unitCost = costCheck.value;
      }
    }
    const rawUpdBatch = body.batchNo ?? body.batch_no ?? body.batch;
    if (rawUpdBatch !== undefined) updateFields.batchNo = sec.clampString(rawUpdBatch, 60);
    const rawUpdExpiry = body.expiryDate ?? body.expiry_date ?? body.expiry;
    if (rawUpdExpiry !== undefined) {
      const s = sec.clampString(rawUpdExpiry, 20);
      updateFields.expiryDate = s ? store.normalizeDateDDMMYYYY(s, env) : '';
    }
    const rawUpdSupplier = body.supplierName ?? body.supplier_name ?? body.supplier;
    if (rawUpdSupplier !== undefined) updateFields.supplierName = sec.clampString(rawUpdSupplier, 120);
    const list = await mut.updateInventory(d1, tenantId, id, updateFields, true);
    if (!list) return finish(sendJson({ ok: false, error: 'Inventory item not found' }, 404));
    if (list.error) return finish(sendJson({ ok: false, error: list.error }, 400));
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }
  if (pathname === '/inventory/delete' && method === 'POST') {
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    const list = await mut.deleteInventory(d1, tenantId, id, true);
    await logAuditEvent(d1, tenantId, {
      actorId: doctorMeta.userId || tenantId,
      actorName: doctorMeta.name || doctorMeta.loginId || 'Doctor',
      action: 'DELETE',
      entityType: 'inventory',
      entityId: id,
      entityLabel: 'Inventory item removed',
      diff: { inventoryId: id }
    });
    const state = db.createBlankStateSkeleton(doctorMeta);
    state.inventoryList = list;
    return finish(sendPartialHtml(createViews(state, TOKENS_CSS, env).buildInventoryTableHtml()));
  }

  return null;
}

module.exports = {
  sanitizeUiEventPayload,
  sha256Hex,
  buildSafeContentDisposition,
  handleMultipartPatientFileUpload,
  handleOpsRoutes
};
