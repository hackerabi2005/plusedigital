const { requireTenantId, newId, safeJsonParse } = require('./core');

const HIDDEN = '[hidden]';
const SECRET_KEY_RE = /(password|passwd|secret|token|api_?key|auth_?key|salt|hash|merchant_?key|private_?key|credential)/i;
const PHONE_KEY_RE = /(^|_)(mobile|phone|tel|contact|whatsapp)$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const MAX_TEXT_LEN = 200;
const MAX_DIFF_BYTES = 4000;

function maskPhone(val) {
  const s = String(val || '');
  const digits = s.replace(/\D/g, '');
  if (digits.length < 7) return s;
  return `****${digits.slice(-4)}`;
}

function clipText(s) {
  return s.length > MAX_TEXT_LEN ? `${s.slice(0, MAX_TEXT_LEN)}…` : s;
}

function maskAuditValue(key, val, depth = 0) {
  if (depth > 6) return '[nested]';
  const k = String(key || '');
  if (typeof val !== 'boolean' && SECRET_KEY_RE.test(k)) {
    return (val === null || val === undefined || val === '') ? val : HIDDEN;
  }
  if (val === null || val === undefined) return null;
  if (typeof val === 'boolean' || typeof val === 'number') {
    if (typeof val === 'number' && !Number.isFinite(val)) return null;
    return val;
  }
  if (typeof val === 'string') {
    if (/^\s*data:/i.test(val)) return '[file]';
    if (PHONE_KEY_RE.test(k)) return maskPhone(val);
    return clipText(val);
  }
  if (Array.isArray(val)) {
    return val.slice(0, 25).map((item) => maskAuditValue(k, item, depth + 1));
  }
  if (typeof val === 'object') {
    const out = {};
    let count = 0;
    for (const [ek, ev] of Object.entries(val)) {
      if (FORBIDDEN_KEYS.has(ek)) continue;
      if (count >= 40) break;
      out[ek] = maskAuditValue(ek, ev, depth + 1);
      count += 1;
    }
    return out;
  }
  return clipText(String(val));
}

function sanitizeAuditDiff(diff) {
  if (!diff || typeof diff !== 'object') return '{}';
  const masked = maskAuditValue('', diff, 0);
  try {
    const str = JSON.stringify(masked);
    if (str.length <= MAX_DIFF_BYTES) return str;
    return JSON.stringify({ truncated: true, fields: Object.keys(masked).slice(0, 20) });
  } catch {
    return '{}';
  }
}

function normalizeAuditAction(raw) {
  const s = String(raw || 'UPDATE').trim().toUpperCase().replace(/[^A-Z0-9_]/g, '_');
  return s.slice(0, 40) || 'UPDATE';
}

function normalizeAuditEntity(raw) {
  const s = String(raw || 'record').trim().toLowerCase().replace(/[^a-z0-9_]/g, '_');
  return s.slice(0, 60) || 'record';
}

async function logAuditEvent(d1, tenantId, entry = {}) {
  try {
    const tid = requireTenantId(tenantId);
    const id = `aud_${newId()}`;
    const actorId = String(entry.actorId || '').trim().slice(0, 80);
    const actorName = String(entry.actorName || '').trim().slice(0, 120) || 'System';
    const action = normalizeAuditAction(entry.action);
    const entityType = normalizeAuditEntity(entry.entityType);
    const entityId = String(entry.entityId || '').trim().slice(0, 80);
    const entityLabel = String(entry.entityLabel || '').trim().slice(0, 160);
    const diffJson = sanitizeAuditDiff(entry.diff || {});
    const createdAt = entry.createdAt ? String(entry.createdAt).slice(0, 40) : new Date().toISOString();

    await d1.prepare(
      `INSERT INTO audit_logs (tenant_id, id, actor_id, actor_name, action, entity_type, entity_id, entity_label, diff_json, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(tid, id, actorId, actorName, action, entityType, entityId, entityLabel, diffJson, createdAt).run();
    return { ok: true, id };
  } catch (err) {
    console.error(JSON.stringify({
      message: 'audit log write skipped',
      error: err && err.message ? err.message : String(err)
    }));
    return { ok: false };
  }
}

function rowToAuditLog(r) {
  const diff = safeJsonParse(r.diff_json, {});
  return {
    id: String(r.id),
    actorId: String(r.actor_id || ''),
    actorName: String(r.actor_name || 'System'),
    action: String(r.action || ''),
    entityType: String(r.entity_type || ''),
    entityId: String(r.entity_id || ''),
    entityLabel: String(r.entity_label || ''),
    diff: (diff && typeof diff === 'object' && !Array.isArray(diff)) ? diff : {},
    createdAt: String(r.created_at || '')
  };
}

function nextIsoDay(isoDate) {
  const [y, m, d] = isoDate.split('-').map((n) => parseInt(n, 10));
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

async function listAuditLogs(d1, tenantId, opts = {}) {
  const tid = requireTenantId(tenantId);
  const limit = Math.min(2000, Math.max(1, parseInt(opts.limit || '50', 10) || 50));
  const offset = Math.max(0, parseInt(opts.offset || '0', 10) || 0);
  const action = String(opts.action || '').trim().toUpperCase();
  const entityType = String(opts.entityType || '').trim().toLowerCase();
  const q = String(opts.q || '').trim().toLowerCase();
  const fromIso = String(opts.fromIso || '').trim();
  const toIso = String(opts.toIso || '').trim();

  const where = ['tenant_id = ?'];
  const binds = [tid];
  if (action && action !== 'ALL') {
    where.push('action = ?');
    binds.push(normalizeAuditAction(action));
  }
  if (entityType && entityType !== 'all') {
    where.push('entity_type = ?');
    binds.push(normalizeAuditEntity(entityType));
  }
  if (fromIso && /^\d{4}-\d{2}-\d{2}$/.test(fromIso)) {
    where.push('created_at >= ?');
    binds.push(fromIso);
  }
  if (toIso && /^\d{4}-\d{2}-\d{2}$/.test(toIso)) {
    where.push('created_at < ?');
    binds.push(nextIsoDay(toIso));
  }
  if (q) {
    const like = `%${q}%`;
    where.push('(lower(actor_name) LIKE ? OR lower(entity_label) LIKE ? OR lower(entity_id) LIKE ? OR lower(action) LIKE ? OR lower(entity_type) LIKE ?)');
    binds.push(like, like, like, like, like);
  }
  const whereSql = where.join(' AND ');

  const stmts = [
    d1.prepare(`SELECT COUNT(*) AS cnt FROM audit_logs WHERE ${whereSql}`).bind(...binds),
    d1.prepare(`SELECT * FROM audit_logs WHERE ${whereSql} ORDER BY created_at DESC, rowid DESC LIMIT ? OFFSET ?`).bind(...binds, limit, offset)
  ];
  const includeFacets = offset === 0;
  if (includeFacets) {
    stmts.push(
      d1.prepare(`SELECT DISTINCT action FROM audit_logs WHERE tenant_id = ? ORDER BY action ASC`).bind(tid),
      d1.prepare(`SELECT DISTINCT entity_type FROM audit_logs WHERE tenant_id = ? ORDER BY entity_type ASC`).bind(tid)
    );
  }
  const [countRes, rowsRes, actionsRes, entitiesRes] = await d1.batch(stmts);

  const total = Number((countRes.results && countRes.results[0] && countRes.results[0].cnt) || 0);
  const items = (rowsRes.results || []).map(rowToAuditLog);
  const actions = includeFacets
    ? (actionsRes.results || []).map((r) => String(r.action || '')).filter(Boolean)
    : [];
  const entityTypes = includeFacets
    ? (entitiesRes.results || []).map((r) => String(r.entity_type || '')).filter(Boolean)
    : [];
  return { total, limit, offset, items, actions, entityTypes };
}

module.exports = {
  HIDDEN,
  maskAuditValue,
  sanitizeAuditDiff,
  logAuditEvent,
  listAuditLogs
};
