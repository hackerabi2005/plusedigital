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
  parseStrictMoney,
  getActorMeta,
  hasPermission,
  canBulkExport,
  canAccessFinanceReports,
  canManageInventory,
  canManageExpenses,
  canDeleteFiles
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
const ALLOWED_EVENT_NAMES = new Set([
  'after_hours_booking_override',
  'appointment_booked',
  'appointment_updated',
  'book_next_slot',
  'book_recall',
  'book_slot',
  'check_in',
  'cmd_checkin',
  'complete_consultation',
  'condition_delete',
  'export_patients_csv',
  'gs_add_patient',
  'gs_book',
  'gs_consult',
  'gs_invoice',
  'gs_timings',
  'jump_next_open_day',
  'lab_upload',
  'nav_billing',
  'nav_calendar',
  'nav_dashboard',
  'nav_lab',
  'nav_patients',
  'nav_recalls',
  'nav_settings',
  'new_patient',
  'next_patient',
  'open_shortcuts',
  'patient_added',
  'patient_save',
  'patient_save_book',
  'patient_save_close',
  'quick_collect_saved',
  'recall_wa',
  'recall_whatsapp',
  'report_preset_overdue_lab',
  'report_preset_pending_dues',
  'report_preset_today_cash',
  'settings_delete',
  'settings_quick_add',
  'settings_save',
  'sign_out',
  'start_consultation',
  'status_step',
  'wa_receipt'
]);
// 900 events per auth.consumeRateLimit's 15-minute (900s) window = 60/min average per tenant.
const EVENTS_RATE_MAX_ATTEMPTS = 900;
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
  if (!/^[a-z][a-z0-9_.:-]{1,47}$/.test(eventName) || /\d{7,}/.test(eventName) || !ALLOWED_EVENT_NAMES.has(eventName)) {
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

const MAX_CSV_IMPORT_BYTES = 2 * 1024 * 1024;
const MAX_CSV_IMPORT_ROWS = 2000;
const CSV_IMPORT_TARGET_FIELDS = {
  patients: new Set(['fileNumber', 'firstName', 'lastName', 'fullName', 'mobile', 'gender', 'age', 'email', 'allergies', 'notes']),
  procedures: new Set(['code', 'name', 'cost', 'category', 'notes']),
  inventory: new Set(['sku', 'name', 'category', 'stock', 'unit', 'reorderLevel', 'unitCost', 'batchNo', 'expiryDate', 'supplier'])
};
const CSV_IMPORT_TARGETS = new Set(Object.keys(CSV_IMPORT_TARGET_FIELDS));
const PROCEDURES_SETTINGS_CATALOG = 'proceduresMasterList';

function parseRfc4180Csv(rawText) {
  let text = String(rawText || '');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      row.push(field);
      field = '';
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1;
      row.push(field);
      field = '';
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
    } else if (ch === '\n') {
      row.push(field);
      field = '';
      if (row.some((c) => String(c).trim() !== '')) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  if (inQuotes) {
    return { ok: false, error: 'CSV has an unclosed quoted field. Please re-export the file and try again.' };
  }
  row.push(field);
  if (row.some((c) => String(c).trim() !== '')) rows.push(row);
  if (!rows.length) return { ok: false, error: 'CSV file is empty.' };
  const headers = rows[0].map((h, idx) => String(h || '').trim() || `Column ${idx + 1}`);
  const dataRows = rows.slice(1);
  if (!dataRows.length) return { ok: false, error: 'CSV file has a header row but no data rows.' };
  if (dataRows.length > MAX_CSV_IMPORT_ROWS) {
    return { ok: false, error: `CSV exceeds the ${MAX_CSV_IMPORT_ROWS.toLocaleString()} row limit (${dataRows.length.toLocaleString()} rows found). Please split the file.` };
  }
  return { ok: true, headers, dataRows };
}

function normalizeCsvGender(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (!s) return '';
  if (s === '1' || s === 'm' || s === 'male' || s === 'man') return '1';
  if (s === '2' || s === 'f' || s === 'female' || s === 'woman') return '2';
  if (s === '3' || s === 'o' || s === 'other') return '3';
  return '';
}

function validateCsvEmail(raw) {
  const s = sec.clampString(raw || '', 120);
  if (!s) return { ok: true, value: '' };
  if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) return { ok: true, value: s };
  return { ok: false, error: 'Invalid email address' };
}

function sanitizeCsvAge(raw) {
  const s = String(raw || '').trim();
  if (!s) return null;
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > 130) return null;
  return Math.floor(n);
}

function resolveCsvMapping(headers, rawMapping, allowedKeys = CSV_IMPORT_TARGET_FIELDS.patients) {
  const cleanMap = new Map();
  if (!rawMapping || typeof rawMapping !== 'object' || Array.isArray(rawMapping)) return cleanMap;
  for (const key of Object.keys(rawMapping)) {
    if (!allowedKeys.has(key)) continue;
    const rawVal = rawMapping[key];
    if (rawVal === '' || rawVal === null || rawVal === undefined || rawVal === -1 || rawVal === '-1') continue;
    if (typeof rawVal === 'number' && Number.isInteger(rawVal) && rawVal >= 0 && rawVal < headers.length) {
      cleanMap.set(key, rawVal);
    } else if (typeof rawVal === 'string') {
      const trimmed = rawVal.trim();
      if (/^\d+$/.test(trimmed)) {
        const idx = parseInt(trimmed, 10);
        if (idx >= 0 && idx < headers.length) cleanMap.set(key, idx);
      } else {
        const found = headers.findIndex((h) => h.toLowerCase() === trimmed.toLowerCase());
        if (found >= 0) cleanMap.set(key, found);
      }
    }
  }
  return cleanMap;
}

function parseCsvNonNegInt(raw, fallback, label, max = 1000000) {
  const s = String(raw || '').trim().replace(/,/g, '');
  if (!s) return { ok: true, value: fallback };
  const n = Number(s);
  if (!Number.isFinite(n) || n < 0 || n > max) {
    return { ok: false, error: `Invalid ${label}` };
  }
  return { ok: true, value: Math.floor(n) };
}

function parseCsvExpiryDate(raw, env) {
  const s = String(raw || '').trim();
  if (!s) return { ok: true, value: '' };
  if (!/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(s) && !/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return { ok: false, error: 'Invalid expiry date' };
  }
  const norm = store.normalizeDateDDMMYYYY(s, env);
  if (!store.isValidCalendarDateDDMMYYYY(norm, { minYear: 1990, maxYear: 2100 })) {
    return { ok: false, error: 'Invalid expiry date' };
  }
  return { ok: true, value: norm };
}

async function runBatchedStatements(d1, stmts, chunkSize = 40) {
  for (let i = 0; i < stmts.length; i += chunkSize) {
    const chunk = stmts.slice(i, i + chunkSize);
    if (chunk.length) await d1.batch(chunk);
  }
}

async function handleCatalogCsvImport({ d1, tenantId, actor, doctorMeta, env, target, parsed, colMap, dryRun, fileName, getCell, finish }) {
  const currencyCode = doctorMeta && doctorMeta.currencyCode;

  if (target === 'procedures') {
    if (!colMap.has('name')) {
      return finish(sendJson({ ok: false, error: 'Please map Procedure Name before importing.' }, 400));
    }
    if (!colMap.has('cost')) {
      return finish(sendJson({ ok: false, error: 'Please map Cost before importing.' }, 400));
    }

    const existingRes = await d1.prepare(
      `SELECT id, sort_order, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`
    ).bind(tenantId, PROCEDURES_SETTINGS_CATALOG).all();
    const existingRows = existingRes.results || [];
    const existingNames = new Set();
    let maxSortOrder = -1;
    for (const row of existingRows) {
      const so = Number(row.sort_order);
      if (Number.isFinite(so) && so > maxSortOrder) maxSortOrder = so;
      const item = db.safeJsonParse(row.data_json, null);
      const nameKey = item && item.name ? String(item.name).trim().toLowerCase() : '';
      if (nameKey) existingNames.add(nameKey);
    }

    const seenBatchNames = new Set();
    const validRows = [];
    const preview = [];
    let duplicateCount = 0;
    let skippedCount = 0;

    for (let i = 0; i < parsed.dataRows.length; i += 1) {
      const r = parsed.dataRows[i];
      const rawCode = sec.clampString(getCell(r, 'code'), 40);
      const name = sec.clampString(getCell(r, 'name'), 160);
      const rawCost = getCell(r, 'cost');
      const category = sec.clampString(getCell(r, 'category'), 80) || 'General Dentistry';
      const notes = sec.clampString(getCell(r, 'notes'), 240);
      const costCheck = parseStrictMoney(rawCost, 'Cost', { allowZero: true });
      const formattedCost = costCheck.ok
        ? store.formatMoney(store.roundForCurrency(costCheck.value, currencyCode), currencyCode)
        : '';
      const nameKey = name.toLowerCase();

      let status = 'import';
      let reason = 'Ready';
      if (!name) {
        status = 'skip';
        reason = 'Missing procedure name';
        skippedCount += 1;
      } else if (!costCheck.ok) {
        status = 'skip';
        reason = costCheck.error;
        skippedCount += 1;
      } else if (existingNames.has(nameKey)) {
        status = 'duplicate';
        reason = 'Procedure already exists';
        duplicateCount += 1;
      } else if (seenBatchNames.has(nameKey)) {
        status = 'duplicate';
        reason = 'Duplicate procedure in file';
        duplicateCount += 1;
      } else {
        seenBatchNames.add(nameKey);
        const code = rawCode || `PROC-${String(existingRows.length + validRows.length + 1).padStart(3, '0')}`;
        validRows.push({
          id: db.newId(),
          code,
          name,
          category,
          cost: formattedCost,
          notes,
          status: 'Active'
        });
      }

      if (preview.length < 25) {
        preview.push({
          rowNumber: i + 2,
          code: rawCode || 'Auto',
          name: name || '—',
          category,
          cost: formattedCost || rawCost || '—',
          status,
          reason
        });
      }
    }

    if (dryRun) {
      return finish(sendJson({
        ok: true,
        target,
        dryRun: true,
        headers: parsed.headers,
        totalRows: parsed.dataRows.length,
        validCount: validRows.length,
        duplicateCount,
        skippedCount,
        preview
      }));
    }

    let importedCount = 0;
    if (validRows.length > 0) {
      const insertStmts = validRows.map((entry, idx) => d1.prepare(
        `INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json)
         VALUES (?, ?, ?, ?, ?)`
      ).bind(tenantId, PROCEDURES_SETTINGS_CATALOG, String(entry.id), maxSortOrder + idx + 1, JSON.stringify(entry)));
      insertStmts.push(db.touchSavedAtStmt(d1, tenantId));
      await runBatchedStatements(d1, insertStmts);
      importedCount = validRows.length;
    }

    await logAuditEvent(d1, tenantId, {
      actorId: (actor && actor.id) || tenantId,
      actorName: (actor && actor.name) || 'Doctor',
      action: 'CSV_IMPORT',
      entityType: 'procedures',
      entityId: tenantId,
      entityLabel: fileName,
      diff: {
        target,
        totalRows: parsed.dataRows.length,
        importedCount,
        duplicateCount,
        skippedCount
      }
    });

    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    return finish(sendJson({
      ok: true,
      target,
      dryRun: false,
      totalRows: parsed.dataRows.length,
      importedCount,
      duplicateCount,
      skippedCount,
      counts,
      savedAt: lastSavedAt
    }));
  }

  // target === 'inventory'
  if (!colMap.has('name')) {
    return finish(sendJson({ ok: false, error: 'Please map Item Name before importing.' }, 400));
  }

  const existingRes = await d1.prepare(`SELECT sku, name FROM inventory WHERE tenant_id = ?`).bind(tenantId).all();
  const existingSkus = new Set();
  const existingNames = new Set();
  for (const row of existingRes.results || []) {
    const skuKey = String(row.sku || '').trim().toLowerCase();
    const nameKey = String(row.name || '').trim().toLowerCase();
    if (skuKey) existingSkus.add(skuKey);
    if (nameKey) existingNames.add(nameKey);
  }

  const seenBatchSkus = new Set();
  const seenBatchNames = new Set();
  const validRows = [];
  const preview = [];
  let duplicateCount = 0;
  let skippedCount = 0;
  let autoSkuCount = 0;

  for (let i = 0; i < parsed.dataRows.length; i += 1) {
    const r = parsed.dataRows[i];
    const sku = sec.clampString(getCell(r, 'sku'), 40);
    const name = sec.clampString(getCell(r, 'name'), 120);
    const category = sec.clampString(getCell(r, 'category'), 80) || 'Consumables';
    const stockCheck = parseCsvNonNegInt(getCell(r, 'stock'), 0, 'stock quantity');
    const unit = sec.clampString(getCell(r, 'unit'), 40) || 'Units';
    const reorderCheck = parseCsvNonNegInt(getCell(r, 'reorderLevel'), 5, 'reorder level');
    const rawUnitCost = getCell(r, 'unitCost');
    const costCheck = rawUnitCost
      ? parseStrictMoney(rawUnitCost, 'Unit cost', { allowZero: true })
      : { ok: true, value: 0 };
    const batchNo = sec.clampString(getCell(r, 'batchNo'), 60);
    const expiryCheck = parseCsvExpiryDate(getCell(r, 'expiryDate'), env);
    const supplierName = sec.clampString(getCell(r, 'supplier'), 120);
    const skuKey = sku.toLowerCase();
    const nameKey = name.toLowerCase();

    let status = 'import';
    let reason = 'Ready';
    if (!name) {
      status = 'skip';
      reason = 'Missing item name';
      skippedCount += 1;
    } else if (!stockCheck.ok) {
      status = 'skip';
      reason = stockCheck.error;
      skippedCount += 1;
    } else if (!reorderCheck.ok) {
      status = 'skip';
      reason = reorderCheck.error;
      skippedCount += 1;
    } else if (!costCheck.ok) {
      status = 'skip';
      reason = costCheck.error;
      skippedCount += 1;
    } else if (!expiryCheck.ok) {
      status = 'skip';
      reason = expiryCheck.error;
      skippedCount += 1;
    } else if (skuKey && existingSkus.has(skuKey)) {
      status = 'duplicate';
      reason = 'SKU already exists';
      duplicateCount += 1;
    } else if (existingNames.has(nameKey)) {
      status = 'duplicate';
      reason = 'Item name already exists';
      duplicateCount += 1;
    } else if (skuKey && seenBatchSkus.has(skuKey)) {
      status = 'duplicate';
      reason = 'Duplicate SKU in file';
      duplicateCount += 1;
    } else if (seenBatchNames.has(nameKey)) {
      status = 'duplicate';
      reason = 'Duplicate item name in file';
      duplicateCount += 1;
    } else {
      if (skuKey) seenBatchSkus.add(skuKey);
      else autoSkuCount += 1;
      seenBatchNames.add(nameKey);
      const stock = stockCheck.value;
      const reorderLevel = reorderCheck.value;
      validRows.push({
        id: db.newId(),
        sku,
        name,
        category,
        stock,
        unit,
        reorderLevel,
        unitCost: costCheck.value,
        batchNo,
        expiryDate: expiryCheck.value,
        supplierName,
        status: stock <= 0 ? 'Out of Stock' : (stock <= reorderLevel ? 'Low Stock' : 'In Stock')
      });
    }

    if (preview.length < 25) {
      preview.push({
        rowNumber: i + 2,
        sku: sku || 'Auto',
        name: name || '—',
        category,
        stock: stockCheck.ok ? String(stockCheck.value) : (getCell(r, 'stock') || '—'),
        unit,
        unitCost: costCheck.ok && costCheck.value > 0
          ? store.formatMoney(store.roundForCurrency(costCheck.value, currencyCode), currencyCode)
          : (rawUnitCost || '—'),
        status,
        reason
      });
    }
  }

  if (dryRun) {
    return finish(sendJson({
      ok: true,
      target,
      dryRun: true,
      headers: parsed.headers,
      totalRows: parsed.dataRows.length,
      validCount: validRows.length,
      duplicateCount,
      skippedCount,
      preview
    }));
  }

  let importedCount = 0;
  if (validRows.length > 0) {
    let nextAutoSku = 1;
    if (autoSkuCount > 0) {
      const seqRes = await d1.batch([
        d1.prepare(
          `INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'inventory_sku', ?)
           ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = id_sequences.next_val + ?
           RETURNING next_val`
        ).bind(tenantId, autoSkuCount, autoSkuCount)
      ]);
      const lastSku = Number((seqRes[0].results && seqRes[0].results[0] && seqRes[0].results[0].next_val) || autoSkuCount);
      nextAutoSku = lastSku - autoSkuCount + 1;
    }

    const insertStmts = validRows.map((it) => {
      const resolvedSku = it.sku || `INV-${String(nextAutoSku++).padStart(3, '0')}`;
      return d1.prepare(
        `INSERT INTO inventory (tenant_id, id, sku, name, category, stock, unit, reorder_level, status, unit_cost, batch_no, expiry_date, supplier_name)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tenantId, String(it.id), resolvedSku, it.name, it.category, it.stock, it.unit,
        it.reorderLevel, it.status, it.unitCost, it.batchNo, it.expiryDate, it.supplierName
      );
    });
    insertStmts.push(db.touchSavedAtStmt(d1, tenantId));
    await runBatchedStatements(d1, insertStmts);
    importedCount = validRows.length;
  }

  await logAuditEvent(d1, tenantId, {
    actorId: (actor && actor.id) || tenantId,
    actorName: (actor && actor.name) || 'Doctor',
    action: 'CSV_IMPORT',
    entityType: 'inventory',
    entityId: tenantId,
    entityLabel: fileName,
    diff: {
      target,
      totalRows: parsed.dataRows.length,
      importedCount,
      duplicateCount,
      skippedCount
    }
  });

  const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
  return finish(sendJson({
    ok: true,
    target,
    dryRun: false,
    totalRows: parsed.dataRows.length,
    importedCount,
    duplicateCount,
    skippedCount,
    counts,
    savedAt: lastSavedAt
  }));
}

function buildCsvPatientInsertStmt(d1, tenantId, p) {
  return d1.prepare(
    `INSERT INTO patients (
      tenant_id, id, file_number, title, first_name, last_name, full_name, gender, mobile, email,
      location_id, location_name, added_date, avatar, color, active, dob, age,
      marital_status, children, phone, fax, address1, address2, country, state, city,
      region, zip, patient_group, note, referred_by, allergies, medical_history,
      blood_group, occupation, emergency_contact, notes, last_visit_date
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    tenantId,
    String(p.id),
    String(p.fileNumber || ''),
    String(p.title || ''),
    String(p.firstName || ''),
    String(p.lastName || ''),
    String(p.fullName || ''),
    p.gender === undefined || p.gender === null ? '' : String(p.gender),
    String(p.mobile || ''),
    String(p.email || ''),
    String(p.locationId || 'loc-1'),
    String(p.locationName || 'Main Clinic'),
    String(p.addedDate || ''),
    String(p.avatar || ''),
    'var(--ui-teal)',
    1,
    '',
    p.age === null ? null : Number(p.age),
    '',
    0,
    '',
    '',
    '',
    '',
    'India',
    '',
    '',
    '',
    '',
    'Regular Patients',
    '',
    '',
    String(p.allergies || ''),
    '',
    '',
    '',
    '',
    String(p.notes || ''),
    ''
  );
}

async function handleOpsRoutes({ request, env, d1, tenantId, doctorAccount, doctorMeta, pathname, query, method, finish }) {
  const actor = getActorMeta(doctorAccount);
  // D1 Store Backup/Import/Reset & JSON Data APIs (strictly scoped to tenantId!)
  if (pathname === '/api/local-store') {
    if (!canBulkExport(actor)) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner or admin may export clinic backups.' }, 403));
    }
    const includeFiles = String(query.includeFiles || '') === '1';
    const [{ state, lastSavedAt }, bpRes] = await Promise.all([
      db.loadFullState(d1, tenantId, doctorMeta, { includeFiles }),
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
        actorId: actor.id || tenantId,
        actorName: actor.name || 'Doctor',
        action: 'BACKUP_EXPORT',
        entityType: 'clinic_backup',
        entityId: tenantId,
        entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Backup',
        diff: { patients: counts.patients, appointments: counts.appointments, labOrders: counts.labOrders, includeFiles }
      });
    }
    return finish(sendJson({
      ok: true,
      version: includeFiles ? 3 : 2,
      includeFiles,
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
    if (!canBulkExport(actor)) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner or admin may import clinic backups.' }, 403));
    }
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
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BACKUP_IMPORT',
      entityType: 'clinic_backup',
      entityId: tenantId,
      entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Backup',
      diff: { patients: counts.patients, appointments: counts.appointments, labOrders: counts.labOrders, currentPassword: confirmPw }
    });
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/reset' && method === 'POST') {
    if (!canBulkExport(actor)) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner or admin may reset clinic data.' }, 403));
    }
    const body = await parseBody(request);
    const confirmPw = body.currentPassword ?? body.confirmPassword ?? body.password ?? request.headers.get('x-confirm-password') ?? '';
    const reauth = await verifyDoctorReauth(d1, tenantId, confirmPw);
    if (!reauth.ok) {
      return finish(sendJson({ ok: false, error: reauth.error }, reauth.status));
    }
    await db.replaceFullState(d1, tenantId, store.createEmptyState(doctorMeta), doctorMeta, env && env.CLINIC_FILES);
    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'WORKSPACE_RESET',
      entityType: 'clinic_data',
      entityId: tenantId,
      entityLabel: doctorMeta.clinicName || doctorMeta.loginId || 'Clinic Workspace',
      diff: { patients: counts.patients, appointments: counts.appointments }
    });
    return finish(sendJson({ ok: true, savedAt: lastSavedAt, counts }));
  }
  if (pathname === '/api/local-store/clear-patients' && method === 'POST') {
    if (!canBulkExport(actor)) {
      return finish(sendJson({ ok: false, error: 'Only the clinic owner or admin may clear patient records.' }, 403));
    }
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
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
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
      if (!hasPermission(actor, 'files_upload')) {
        return finish(sendJson({ ok: false, error: 'You do not have permission to upload patient files.' }, 403));
      }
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
    if (!canDeleteFiles(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete patient files.' }, 403));
    }
    const fileId = sec.clampString(decodeURIComponent(fileDeleteMatch[1] || ''), 100);
    const delRes = await mut.deletePatientFile(d1, tenantId, fileId, env && env.CLINIC_FILES);
    if (!delRes.ok) return finish(sendJson({ ok: false, error: delRes.error }, delRes.status || 404));
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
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

  // Append-only 3-step CSV import: patients (default), procedures, inventory (max 2 MB / 2,000 rows, tenant-scoped)
  if (pathname === '/api/import/csv' && method === 'POST') {
    const ct = String(request.headers.get('content-type') || '').toLowerCase();
    let csvText = '';
    let rawMapping = null;
    let dryRun = true;
    let target = 'patients';
    let fileName = '';

    if (ct.includes('multipart/form-data')) {
      const cl = parseInt(request.headers.get('content-length') || '0', 10);
      if (Number.isFinite(cl) && cl > MAX_CSV_IMPORT_BYTES + 262144) {
        return finish(sendJson({ ok: false, error: 'CSV file exceeds the 2 MB limit.' }, 413));
      }
      let fd;
      try {
        fd = await request.formData();
      } catch {
        return finish(sendJson({ ok: false, error: 'Invalid file upload.' }, 400));
      }
      const fileEntry = fd.get('file');
      if (!fileEntry || typeof fileEntry === 'string' || typeof fileEntry.text !== 'function') {
        return finish(sendJson({ ok: false, error: 'Please select a CSV file.' }, 400));
      }
      if (fileEntry.size > MAX_CSV_IMPORT_BYTES) {
        return finish(sendJson({ ok: false, error: 'CSV file exceeds the 2 MB limit.' }, 413));
      }
      target = String(fd.get('target') || 'patients').trim().toLowerCase() || 'patients';
      fileName = sec.sanitizeFilename(fileEntry.name || `${target}.csv`);
      csvText = await fileEntry.text();
      const mapRaw = fd.get('mapping');
      if (typeof mapRaw === 'string' && mapRaw.trim()) {
        try { rawMapping = sec.stripProtoPollution(JSON.parse(mapRaw)); } catch { rawMapping = null; }
      }
      dryRun = String(fd.get('dryRun') ?? 'true').toLowerCase() !== 'false';
    } else {
      const cl = parseInt(request.headers.get('content-length') || '0', 10);
      if (Number.isFinite(cl) && cl > MAX_CSV_IMPORT_BYTES * 1.5) {
        return finish(sendJson({ ok: false, error: 'CSV payload exceeds the 2 MB limit.' }, 413));
      }
      const rawBody = await request.text();
      if (rawBody.length > MAX_CSV_IMPORT_BYTES * 1.5) {
        return finish(sendJson({ ok: false, error: 'CSV payload exceeds the 2 MB limit.' }, 413));
      }
      let parsedBody;
      try {
        parsedBody = sec.stripProtoPollution(JSON.parse(rawBody));
      } catch {
        return finish(sendJson({ ok: false, error: 'Invalid CSV import request.' }, 400));
      }
      target = String((parsedBody && parsedBody.target) || 'patients').trim().toLowerCase() || 'patients';
      csvText = String((parsedBody && parsedBody.csvText) || '');
      rawMapping = parsedBody && parsedBody.mapping;
      dryRun = !(parsedBody && parsedBody.dryRun === false);
      fileName = sec.sanitizeFilename((parsedBody && parsedBody.fileName) || `${target}.csv`);
    }

    if (!CSV_IMPORT_TARGETS.has(target)) {
      return finish(sendJson({ ok: false, error: 'Unsupported import target. Choose patients, procedures, or inventory.' }, 400));
    }
    const importPerm = target === 'patients' ? 'bulk_export' : (target === 'procedures' ? 'catalog_edit' : 'inventory_manage');
    if (!hasPermission(actor, importPerm)) {
      return finish(sendJson({ ok: false, error: `You do not have permission to import ${target}.` }, 403));
    }

    const csvByteLen = new TextEncoder().encode(csvText).byteLength;
    if (csvByteLen > MAX_CSV_IMPORT_BYTES) {
      return finish(sendJson({ ok: false, error: 'CSV file exceeds the 2 MB limit.' }, 413));
    }

    const parsed = parseRfc4180Csv(csvText);
    if (!parsed.ok) return finish(sendJson({ ok: false, error: parsed.error }, 400));

    const colMap = resolveCsvMapping(parsed.headers, rawMapping, CSV_IMPORT_TARGET_FIELDS[target]);
    const getCell = (row, key) => {
      if (!colMap.has(key)) return '';
      const idx = colMap.get(key);
      return idx >= 0 && idx < row.length ? String(row[idx] || '').trim() : '';
    };

    if (target !== 'patients') {
      return handleCatalogCsvImport({ d1, tenantId, actor, doctorMeta, env, target, parsed, colMap, dryRun, fileName, getCell, finish });
    }

    if (!colMap.has('firstName') && !colMap.has('fullName')) {
      return finish(sendJson({ ok: false, error: 'Please map First Name (or Full Name) before importing.' }, 400));
    }

    const dialCode = String((doctorMeta && doctorMeta.dialCode) || '91').replace(/\D/g, '').slice(0, 4) || '91';
    const existingRes = await d1.prepare(`SELECT mobile, file_number FROM patients WHERE tenant_id = ?`).bind(tenantId).all();
    const existingMobiles = new Set();
    const existingFileNumbers = new Set();
    for (const r of existingRes.results || []) {
      const m = store.normalizePhone(r.mobile || '', dialCode);
      if (m.length >= 10) existingMobiles.add(m);
      const fn = String(r.file_number || '').trim().toLowerCase();
      if (fn) existingFileNumbers.add(fn);
    }

    const seenBatchMobiles = new Set();
    const seenBatchFileNumbers = new Set();
    const validRows = [];
    const preview = [];
    let duplicateCount = 0;
    let skippedCount = 0;
    let warningCount = 0;

    const locs = (doctorMeta && Array.isArray(doctorMeta.locations) && doctorMeta.locations.length) ? doctorMeta.locations : [{ id: 'loc-1', name: 'Main Clinic' }];
    const defaultLocId = String(locs[0].id || 'loc-1');
    const defaultLocName = String(locs[0].name || 'Main Clinic');
    const todayDmy = store.getClinicTodayDDMMYYYY(env);

    for (let i = 0; i < parsed.dataRows.length; i += 1) {
      const r = parsed.dataRows[i];
      const rawFileNumber = sec.clampString(getCell(r, 'fileNumber'), 40);
      const fileNumKey = rawFileNumber.toLowerCase();
      let firstName = sec.clampString(getCell(r, 'firstName'), 80);
      let lastName = sec.clampString(getCell(r, 'lastName'), 80);
      if (!firstName && colMap.has('fullName')) {
        const fullRaw = sec.clampString(getCell(r, 'fullName'), 160);
        if (fullRaw) {
          const parts = fullRaw.split(/\s+/);
          firstName = parts[0] || '';
          if (!lastName && parts.length > 1) lastName = parts.slice(1).join(' ');
        }
      }
      const rawMobile = getCell(r, 'mobile');
      const normMobile = store.normalizePhone(rawMobile, dialCode);
      const rawGender = getCell(r, 'gender');
      const gender = normalizeCsvGender(rawGender);
      const genderTrimmedLow = rawGender.trim().toLowerCase();
      const isKnownUnspecified = !genderTrimmedLow || /^(?:n\/a|na|none|unknown|unspecified|other\/unknown|prefer not to say|-|--)$/.test(genderTrimmedLow);
      const hasUnknownGender = Boolean(rawGender && !gender && !isKnownUnspecified);
      const age = sanitizeCsvAge(getCell(r, 'age'));
      const rawEmail = sec.clampString(getCell(r, 'email'), 120);
      const emailCheck = validateCsvEmail(rawEmail);
      const allergies = sec.clampString(getCell(r, 'allergies'), 500);
      const notes = sec.clampString(getCell(r, 'notes'), 1000);
      const displayName = `${firstName}${lastName ? ' ' + lastName : ''}`.trim();

      const rowErrors = [];
      if (!firstName) rowErrors.push('Missing name');
      if (rawMobile) {
        if (normMobile.length < 10) {
          rowErrors.push(normMobile.length > 0 ? `Invalid mobile (${normMobile.length} digits, need >=10)` : 'Invalid mobile (<10 digits)');
        } else if (normMobile.length > 15) {
          rowErrors.push('Invalid mobile (>15 digits)');
        }
      }
      if (!emailCheck.ok) rowErrors.push(emailCheck.error);

      let status = 'import';
      let reason = 'Ready';
      if (rowErrors.length > 0) {
        status = 'skip';
        reason = rowErrors.join('; ');
        skippedCount += 1;
      } else if (normMobile.length >= 10 && existingMobiles.has(normMobile)) {
        status = 'duplicate';
        reason = 'Mobile already registered';
        duplicateCount += 1;
      } else if (normMobile.length >= 10 && seenBatchMobiles.has(normMobile)) {
        status = 'duplicate';
        reason = 'Duplicate mobile in file';
        duplicateCount += 1;
      } else if (fileNumKey && existingFileNumbers.has(fileNumKey)) {
        status = 'duplicate';
        reason = 'File # already registered';
        duplicateCount += 1;
      } else if (fileNumKey && seenBatchFileNumbers.has(fileNumKey)) {
        status = 'duplicate';
        reason = 'Duplicate File # in file';
        duplicateCount += 1;
      } else {
        if (normMobile.length >= 10) seenBatchMobiles.add(normMobile);
        if (fileNumKey) seenBatchFileNumbers.add(fileNumKey);
        if (hasUnknownGender) {
          warningCount += 1;
          reason = 'Unknown gender left unspecified';
        }
        const title = gender === '2' ? 'Ms.' : (gender === '1' ? 'Mr.' : '');
        validRows.push({
          fileNumber: rawFileNumber,
          title,
          firstName,
          lastName,
          fullName: `${title ? title + ' ' : ''}${displayName}`.trim(),
          gender,
          mobile: normMobile.length >= 10 ? normMobile : '',
          email: emailCheck.value,
          age,
          allergies,
          notes,
          locationId: defaultLocId,
          locationName: defaultLocName,
          addedDate: todayDmy,
          avatar: firstName[0] ? firstName[0].toUpperCase() : 'P'
        });
      }

      if (preview.length < 25) {
        preview.push({
          rowNumber: i + 2,
          fileNumber: rawFileNumber || 'Auto',
          name: displayName || '—',
          mobile: rawMobile || '—',
          email: rawEmail || '—',
          gender: gender === '2' ? 'Female' : (gender === '1' ? 'Male' : (gender === '3' ? 'Other' : 'Unspecified')),
          age: age === null ? '' : String(age),
          status,
          reason
        });
      }
    }

    if (dryRun) {
      return finish(sendJson({
        ok: true,
        target: 'patients',
        dryRun: true,
        headers: parsed.headers,
        totalRows: parsed.dataRows.length,
        validCount: validRows.length,
        duplicateCount,
        skippedCount,
        warningCount,
        preview
      }));
    }

    let importedCount = 0;
    if (validRows.length > 0) {
      const n = validRows.length;
      const autoFileCount = validRows.filter((p) => !p.fileNumber).length;
      let maxImportedNumericFile = 0;
      for (const p of validRows) {
        if (p.fileNumber && /^\d{1,7}$/.test(p.fileNumber)) {
          const fnVal = parseInt(p.fileNumber, 10);
          if (fnVal > maxImportedNumericFile) maxImportedNumericFile = fnVal;
        }
      }

      const seqBatch = [
        d1.prepare(
          `INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'patient_id', ?)
           ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = id_sequences.next_val + ?
           RETURNING next_val`
        ).bind(tenantId, 2224000 + n, n)
      ];
      if (autoFileCount > 0) {
        seqBatch.push(
          d1.prepare(
            `INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'file_number', ?)
             ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = id_sequences.next_val + ?
             RETURNING next_val`
          ).bind(tenantId, 1000 + autoFileCount, autoFileCount)
        );
      }
      const seqRes = await d1.batch(seqBatch);
      const lastPid = Number((seqRes[0].results && seqRes[0].results[0] && seqRes[0].results[0].next_val) || (2224000 + n));
      const lastFile = autoFileCount > 0
        ? Number((seqRes[1].results && seqRes[1].results[0] && seqRes[1].results[0].next_val) || (1000 + autoFileCount))
        : 0;
      const startPid = lastPid - n + 1;
      let nextAutoFile = autoFileCount > 0 ? (lastFile - autoFileCount + 1) : 1001;

      const insertStmts = validRows.map((p, idx) => {
        let resolvedFile = p.fileNumber;
        if (!resolvedFile) {
          while (existingFileNumbers.has(String(nextAutoFile)) || seenBatchFileNumbers.has(String(nextAutoFile))) {
            nextAutoFile += 1;
          }
          resolvedFile = String(nextAutoFile);
          nextAutoFile += 1;
          seenBatchFileNumbers.add(resolvedFile);
        }
        return buildCsvPatientInsertStmt(d1, tenantId, {
          ...p,
          id: String(startPid + idx),
          fileNumber: resolvedFile
        });
      });

      const highestFileUsed = Math.max(autoFileCount > 0 ? (nextAutoFile - 1) : 0, maxImportedNumericFile);
      if (highestFileUsed > lastFile && highestFileUsed > 0) {
        insertStmts.push(
          d1.prepare(
            `INSERT INTO id_sequences (tenant_id, name, next_val) VALUES (?, 'file_number', ?)
             ON CONFLICT(tenant_id, name) DO UPDATE SET next_val = MAX(id_sequences.next_val, excluded.next_val)`
          ).bind(tenantId, highestFileUsed)
        );
      }
      insertStmts.push(db.touchSavedAtStmt(d1, tenantId));

      for (let i = 0; i < insertStmts.length; i += 40) {
        const chunk = insertStmts.slice(i, i + 40);
        if (chunk.length) await d1.batch(chunk);
      }
      importedCount = n;
    }

    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'CSV_IMPORT',
      entityType: 'patients',
      entityId: tenantId,
      entityLabel: fileName,
      diff: {
        target: 'patients',
        totalRows: parsed.dataRows.length,
        importedCount,
        duplicateCount,
        skippedCount
      }
    });

    const { counts, lastSavedAt } = await db.getDbCountsAndSavedAt(d1, tenantId);
    return finish(sendJson({
      ok: true,
      target: 'patients',
      dryRun: false,
      totalRows: parsed.dataRows.length,
      importedCount,
      duplicateCount,
      skippedCount,
      counts,
      savedAt: lastSavedAt
    }));
  }

  // First-party privacy-safe aggregate UI telemetry
  if (pathname === '/api/events' && method === 'POST') {
    const rl = await auth.consumeRateLimit(d1, [{ key: `ui_events:${tenantId}`, maxAttempts: EVENTS_RATE_MAX_ATTEMPTS }]);
    if (!rl.allowed) {
      const resp = sendJson({ ok: false, error: 'Too many events. Please slow down.', retryAfter: rl.retryAfter }, 429);
      resp.headers.set('Retry-After', String(Math.max(1, Number(rl.retryAfter) || 60)));
      return finish(resp);
    }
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
    if (!canManageExpenses(actor)) {
      return finish(sendJson({ ok: false, error: 'Unauthorized to record clinic expenses.' }, 403));
    }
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
    if (!canManageExpenses(actor)) {
      return finish(sendJson({ ok: false, error: 'Unauthorized to modify clinic expenses.' }, 403));
    }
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
    if (!canManageExpenses(actor)) {
      return finish(sendJson({ ok: false, error: 'Unauthorized to delete clinic expenses.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    const list = await mut.deleteExpense(d1, tenantId, id, true);
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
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
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to add inventory items.' }, 403));
    }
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
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to update inventory items.' }, 403));
    }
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
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete inventory items.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    const list = await mut.deleteInventory(d1, tenantId, id, true);
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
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

  // Sterilization / Autoclave & Biomedical Waste compliance logs (tenant-scoped)
  if (pathname === '/compliance/logs' && method === 'GET') {
    const [stRes, wlRes] = await d1.batch([
      d1.prepare(`SELECT * FROM sterilization_logs WHERE tenant_id = ? ORDER BY log_date DESC, created_at DESC LIMIT 200`).bind(tenantId),
      d1.prepare(`SELECT * FROM biomedical_waste_logs WHERE tenant_id = ? ORDER BY log_date DESC, created_at DESC LIMIT 200`).bind(tenantId)
    ]);
    return finish(sendJson({
      ok: true,
      sterilizationLogs: (stRes.results || []).map(db.rowToSterilizationLog),
      biomedicalWasteLogs: (wlRes.results || []).map(db.rowToBiomedicalWasteLog)
    }));
  }
  if (pathname === '/compliance/sterilization/save' && method === 'POST') {
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to modify sterilization logs.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80) || db.newId();
    const logDate = store.normalizeDateDDMMYYYY(body.logDate || body.log_date || body.date || store.getClinicTodayDDMMYYYY(env), env);
    const cycleNo = sec.clampString(body.cycleNo || body.cycle_no || '', 40);
    if (!cycleNo) return finish(sendJson({ ok: false, error: 'Cycle number is required.' }, 400));
    const tempC = sec.clampString(body.tempC ?? body.temp_c ?? '', 20);
    const durationMin = sec.clampString(body.durationMin ?? body.duration_min ?? '', 20);
    const pressurePsi = sec.clampString(body.pressurePsi ?? body.pressure_psi ?? '', 20);
    const rawInd = String(body.indicatorStatus ?? body.indicator_status ?? 'Pass').trim().toLowerCase();
    const indicatorStatus = rawInd === 'fail' ? 'Fail' : (rawInd === 'pending' ? 'Pending' : 'Pass');
    const operatorName = sec.clampString(body.operatorName ?? body.operator_name ?? actor.name ?? '', 100);
    const notes = sec.clampString(body.notes || '', 300);
    const now = new Date().toISOString();
    await d1.prepare(
      `INSERT INTO sterilization_logs (tenant_id, id, log_date, cycle_no, temp_c, duration_min, pressure_psi, indicator_status, operator_name, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         log_date = excluded.log_date, cycle_no = excluded.cycle_no, temp_c = excluded.temp_c,
         duration_min = excluded.duration_min, pressure_psi = excluded.pressure_psi,
         indicator_status = excluded.indicator_status, operator_name = excluded.operator_name, notes = excluded.notes`
    ).bind(tenantId, id, logDate, cycleNo, tempC, durationMin, pressurePsi, indicatorStatus, operatorName, notes, now).run();
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'STERILIZATION_LOG_SAVE',
      entityType: 'sterilization_log',
      entityId: id,
      entityLabel: `Cycle ${cycleNo} (${indicatorStatus})`,
      diff: { logDate, cycleNo, indicatorStatus }
    });
    const row = await d1.prepare(`SELECT * FROM sterilization_logs WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
    return finish(sendJson({ ok: true, log: db.rowToSterilizationLog(row) }));
  }
  if (pathname === '/compliance/sterilization/delete' && method === 'POST') {
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete sterilization logs.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Log ID is required.' }, 400));
    await d1.prepare(`DELETE FROM sterilization_logs WHERE tenant_id = ? AND id = ?`).bind(tenantId, id).run();
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'STERILIZATION_LOG_DELETE',
      entityType: 'sterilization_log',
      entityId: id,
      entityLabel: `Cycle log ${id}`,
      diff: { deletedId: id }
    });
    return finish(sendJson({ ok: true, deletedId: id }));
  }
  if (pathname === '/compliance/waste/save' && method === 'POST') {
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to modify biomedical waste logs.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80) || db.newId();
    const logDate = store.normalizeDateDDMMYYYY(body.logDate || body.log_date || body.date || store.getClinicTodayDDMMYYYY(env), env);
    const numNonNeg = (v) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 ? Math.min(10000, Math.round(n * 1000) / 1000) : 0;
    };
    const yellowKg = numNonNeg(body.yellowKg ?? body.yellow_kg);
    const redKg = numNonNeg(body.redKg ?? body.red_kg);
    const whiteKg = numNonNeg(body.whiteKg ?? body.white_kg);
    const blueKg = numNonNeg(body.blueKg ?? body.blue_kg);
    const agencyName = sec.clampString(body.agencyName ?? body.agency_name ?? '', 120);
    const receiptNo = sec.clampString(body.receiptNo ?? body.receipt_no ?? '', 80);
    const staffName = sec.clampString(body.staffName ?? body.staff_name ?? actor.name ?? '', 100);
    const notes = sec.clampString(body.notes || '', 300);
    const now = new Date().toISOString();
    await d1.prepare(
      `INSERT INTO biomedical_waste_logs (tenant_id, id, log_date, yellow_kg, red_kg, white_kg, blue_kg, agency_name, receipt_no, staff_name, notes, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         log_date = excluded.log_date, yellow_kg = excluded.yellow_kg, red_kg = excluded.red_kg,
         white_kg = excluded.white_kg, blue_kg = excluded.blue_kg, agency_name = excluded.agency_name,
         receipt_no = excluded.receipt_no, staff_name = excluded.staff_name, notes = excluded.notes`
    ).bind(tenantId, id, logDate, yellowKg, redKg, whiteKg, blueKg, agencyName, receiptNo, staffName, notes, now).run();
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BMW_LOG_SAVE',
      entityType: 'biomedical_waste_log',
      entityId: id,
      entityLabel: `BMW ${logDate}`,
      diff: { logDate, yellowKg, redKg, whiteKg, blueKg, receiptNo }
    });
    const row = await d1.prepare(`SELECT * FROM biomedical_waste_logs WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tenantId, id).first();
    return finish(sendJson({ ok: true, log: db.rowToBiomedicalWasteLog(row) }));
  }
  if (pathname === '/compliance/waste/delete' && method === 'POST') {
    if (!canManageInventory(actor)) {
      return finish(sendJson({ ok: false, error: 'You do not have permission to delete biomedical waste logs.' }, 403));
    }
    const body = await parseBody(request);
    const id = sec.clampString(body.id || '', 80);
    if (!id) return finish(sendJson({ ok: false, error: 'Log ID is required.' }, 400));
    await d1.prepare(`DELETE FROM biomedical_waste_logs WHERE tenant_id = ? AND id = ?`).bind(tenantId, id).run();
    await logAuditEvent(d1, tenantId, {
      actorId: actor.id || tenantId,
      actorName: actor.name || 'Doctor',
      action: 'BMW_LOG_DELETE',
      entityType: 'biomedical_waste_log',
      entityId: id,
      entityLabel: `BMW log ${id}`,
      diff: { deletedId: id }
    });
    return finish(sendJson({ ok: true, deletedId: id }));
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
