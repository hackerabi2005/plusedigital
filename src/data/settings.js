const store = require('../../lib/store');
const {
  requireTenantId,
  safeJsonParse,
  touchSavedAtStmt,
  parseSettingsRows,
  selectCatalogStmt
} = require('./core');

async function saveTenantCurrency(db, tenantId, { currencyCode } = {}) {
  const tid = requireTenantId(tenantId);
  const code = store.normalizeCurrencyCode(currencyCode);
  // Do not persist client-supplied exchange rates; historical bills stay in their original currency
  const payload = JSON.stringify({ code, rates: {} });
  await db.batch([
    db.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'currency', ?)
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
    ).bind(tid, payload),
    touchSavedAtStmt(db, tid)
  ]);
  return { code, rates: {} };
}

async function saveSettingsEntry(d1, tenantId, catalog, entry, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json)
       VALUES (?, ?, ?, COALESCE((SELECT MAX(sort_order) FROM settings_items WHERE tenant_id = ? AND catalog = ?), -1) + 1, ?)`
    ).bind(tid, catalog, String(entry.id), tid, catalog, JSON.stringify(entry)),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
  const res = await d1.batch(stmts);
  return returnList ? parseSettingsRows(res[2].results) : null;
}

async function updateSettingsEntry(d1, tenantId, catalog, targetId, cols, body, returnList = false) {
  const tid = requireTenantId(tenantId);
  const idStr = String(targetId);
  const row = await d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ? LIMIT 1`).bind(tid, catalog, idStr).first();
  if (!row) {
    if (!returnList) return false;
    const allRows = (await selectCatalogStmt(d1, tid, catalog).all()).results || [];
    return { updated: false, list: parseSettingsRows(allRows) };
  }
  const parsed = safeJsonParse(row.data_json, {});
  for (const [, field] of cols) {
    if (body[field] !== undefined) {
      parsed[field] = String(body[field]).trim();
    }
  }
  const stmts = [
    d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = ? AND id = ?`).bind(
      JSON.stringify(parsed), tid, catalog, String(row.id)
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
  const res = await d1.batch(stmts);
  return returnList ? { updated: true, list: parseSettingsRows(res[2].results) } : true;
}

async function deleteSettingsEntry(d1, tenantId, catalog, targetId, { protectLastAdmin = false, returnList = false } = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(targetId);
  if (protectLastAdmin || /^\d+$/.test(idStr)) {
    const rows = (await selectCatalogStmt(d1, tid, catalog).all()).results || [];
    if (protectLastAdmin && rows.length <= 1) {
      return { deleted: false, blocked: true, list: parseSettingsRows(rows) };
    }
    let match = rows.find((r) => String(r.id) === idStr);
    if (!match && /^\d+$/.test(idStr)) {
      const n = parseInt(idStr, 10);
      if (n >= 0 && n < rows.length) match = rows[n];
    }
    if (!match) {
      return returnList ? { deleted: false, blocked: false, list: parseSettingsRows(rows) } : false;
    }
    const stmts = [
      d1.prepare(`DELETE FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ?`).bind(tid, catalog, String(match.id)),
      touchSavedAtStmt(d1, tid)
    ];
    if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
    const res = await d1.batch(stmts);
    return returnList ? { deleted: true, blocked: false, list: parseSettingsRows(res[2].results) } : true;
  }

  const stmts = [
    d1.prepare(`DELETE FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ?`).bind(tid, catalog, idStr),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
  const res = await d1.batch(stmts);
  const changes = Number((res[0].meta && res[0].meta.changes) || 0);
  return returnList ? { deleted: changes > 0, blocked: false, list: parseSettingsRows(res[2].results) } : changes > 0;
}

async function upsertVideo(d1, tenantId, v) {
  const tid = requireTenantId(tenantId);
  const res = await d1.batch([
    d1.prepare(
      `INSERT INTO videos (tenant_id, id, title, category, summary, duration, embed_url) VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         title = excluded.title,
         category = excluded.category,
         summary = excluded.summary,
         duration = excluded.duration,
         embed_url = excluded.embed_url`
    ).bind(
      tid, String(v.id), String(v.title), String(v.category), String(v.summary || ''), String(v.duration || '3:00'), String(v.embedUrl || '')
    ),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COUNT(*) AS cnt FROM videos WHERE tenant_id = ?`).bind(tid)
  ]);
  return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
}

async function deleteVideo(d1, tenantId, id, returnCount = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [];
  if (id) {
    stmts.push(d1.prepare(`DELETE FROM videos WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)), touchSavedAtStmt(d1, tid));
  }
  if (returnCount) stmts.push(d1.prepare(`SELECT COUNT(*) AS cnt FROM videos WHERE tenant_id = ?`).bind(tid));
  if (!stmts.length) return 0;
  const res = await d1.batch(stmts);
  if (returnCount) {
    const last = res[res.length - 1];
    return Number((last.results && last.results[0] && last.results[0].cnt) || 0);
  }
  return null;
}

async function convertTenantCurrencyAmounts(d1, tenantId, _fromCode, _toCode, _customRates = null) {
  requireTenantId(tenantId);
  // ponytail: do not rewrite stored historical bill/ledger amounts on currency change; display-only conversion deferred
  return { converted: false, rate: 1 };
}

module.exports = {
  saveTenantCurrency,
  saveSettingsEntry,
  updateSettingsEntry,
  deleteSettingsEntry,
  upsertVideo,
  deleteVideo,
  convertTenantCurrencyAmounts
};
