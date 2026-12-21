const store = require('../../lib/store');
const {
  requireTenantId,
  safeJsonParse,
  touchSavedAtStmt,
  parseSettingsRows,
  selectCatalogStmt
} = require('./core');

async function saveTenantCurrency(db, tenantId, { currencyCode, rates = null } = {}) {
  const tid = requireTenantId(tenantId);
  const code = store.normalizeCurrencyCode(currencyCode);
  const cleanRates = {};
  if (rates && typeof rates === 'object') {
    for (const [k, v] of Object.entries(rates)) {
      const up = String(k || '').trim().toUpperCase();
      const num = Number(v);
      if (store.isSupportedCurrency(up) && Number.isFinite(num) && num > 0) cleanRates[up] = num;
    }
  }
  const payload = JSON.stringify({ code, rates: cleanRates });
  await db.batch([
    db.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'currency', ?)
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
    ).bind(tid, payload),
    touchSavedAtStmt(db, tid)
  ]);
  return { code, rates: cleanRates };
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

async function convertTenantCurrencyAmounts(d1, tenantId, fromCode, toCode, customRates = null) {
  const tid = requireTenantId(tenantId);
  const from = store.normalizeCurrencyCode(fromCode);
  const to = store.normalizeCurrencyCode(toCode);
  const conv = store.convertCurrency(1, from, to, customRates);
  if (from === to || !Number.isFinite(conv.rate) || conv.rate <= 0) {
    return { converted: false, rate: 1 };
  }
  const r = conv.rate;
  const dec = store.getCurrencyMeta(to).decimals;
  const parseMoneyNum = (raw) => {
    const cleaned = String(raw ?? '').replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : NaN;
  };
  const [settingsRes, estRes] = await d1.batch([
    d1.prepare(`SELECT catalog, id, data_json FROM settings_items WHERE tenant_id = ? AND catalog IN ('fees', 'proceduresMasterList')`).bind(tid),
    d1.prepare(`SELECT id, total, items_json FROM patient_estimates WHERE tenant_id = ?`).bind(tid)
  ]);

  const stmts = [
    d1.prepare(`UPDATE patient_bills SET amount = ROUND(amount * ?, ?), paid = ROUND(paid * ?, ?), balance = ROUND(balance * ?, ?) WHERE tenant_id = ?`).bind(r, dec, r, dec, r, dec, tid),
    d1.prepare(`UPDATE bill_payments SET amount = ROUND(amount * ?, ?) WHERE tenant_id = ?`).bind(r, dec, tid),
    d1.prepare(`UPDATE dental_procedures SET cost = ROUND(cost * ?, ?), discount = ROUND(discount * ?, ?), total = ROUND(total * ?, ?) WHERE tenant_id = ?`).bind(r, dec, r, dec, r, dec, tid),
    d1.prepare(`UPDATE expenses SET amount = ROUND(amount * ?, ?) WHERE tenant_id = ?`).bind(r, dec, tid),
    d1.prepare(`UPDATE lab_orders SET cost = ROUND(cost * ?, ?) WHERE tenant_id = ?`).bind(r, dec, tid),
    d1.prepare(`UPDATE payment_requests SET amount = ROUND(amount * ?, ?) WHERE tenant_id = ?`).bind(r, dec, tid)
  ];

  for (const row of settingsRes.results || []) {
    const obj = safeJsonParse(row.data_json, null);
    if (!obj || typeof obj !== 'object') continue;
    if (row.catalog === 'fees' && obj.amount !== undefined) {
      const n = parseMoneyNum(obj.amount);
      if (Number.isFinite(n)) {
        obj.amount = store.formatMoney(store.roundForCurrency(n * r, to), to);
        stmts.push(d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = 'fees' AND id = ?`).bind(JSON.stringify(obj), tid, String(row.id)));
      }
    } else if (row.catalog === 'proceduresMasterList' && obj.cost !== undefined) {
      const n = parseMoneyNum(obj.cost);
      if (Number.isFinite(n)) {
        obj.cost = String(store.roundForCurrency(n * r, to));
        stmts.push(d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = 'proceduresMasterList' AND id = ?`).bind(JSON.stringify(obj), tid, String(row.id)));
      }
    }
  }

  for (const row of estRes.results || []) {
    const newTotal = store.roundForCurrency(Number(row.total || 0) * r, to);
    const items = safeJsonParse(row.items_json, []);
    const newItems = Array.isArray(items)
      ? items.map((it) => (it && typeof it === 'object' && it.cost !== undefined
        ? { ...it, cost: store.roundForCurrency(Number(it.cost || 0) * r, to) }
        : it))
      : [];
    stmts.push(d1.prepare(`UPDATE patient_estimates SET total = ?, items_json = ? WHERE tenant_id = ? AND id = ?`).bind(newTotal, JSON.stringify(newItems), tid, String(row.id)));
  }

  stmts.push(touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  return { converted: true, rate: r };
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
