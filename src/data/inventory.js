const store = require('../../lib/store');
const {
  RESOLVED_PID_SQL,
  requireTenantId,
  cleanRawPid,
  nextSeq,
  touchSavedAtStmt
} = require('./core');
const {
  rowToLabOrder,
  rowToExpense,
  rowToInventory,
  rowToAllottedFile,
  attachAllottedFilesToLabOrders
} = require('./mappers');

const MAX_LAB_HISTORY = 50;

function parseLabHistory(raw) {
  if (!raw) return [];
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => e && typeof e === 'object' && e.to)
      .slice(-MAX_LAB_HISTORY)
      .map((e) => ({
        from: String(e.from || '').slice(0, 40),
        to: String(e.to || '').slice(0, 40),
        at: String(e.at || '').slice(0, 40)
      }));
  } catch {
    return [];
  }
}

function appendLabHistory(rawHistory, fromStatus, toStatus) {
  const list = parseLabHistory(rawHistory);
  const fromVal = String(fromStatus || '').trim().slice(0, 40);
  const toVal = String(toStatus || '').trim().slice(0, 40);
  if (!toVal) return list;
  const last = list[list.length - 1];
  if (last && last.to.toLowerCase() === toVal.toLowerCase() && fromVal.toLowerCase() === toVal.toLowerCase()) {
    return list;
  }
  list.push({ from: fromVal, to: toVal, at: new Date().toISOString() });
  return list.slice(-MAX_LAB_HISTORY);
}

function enrichLabOrderRow(r, mapped) {
  const out = mapped || rowToLabOrder(r);
  out.dueDate = String((r && r.due_date) || out.dueDate || '');
  out.shade = String((r && r.shade) || out.shade || '');
  out.material = String((r && r.material) || out.material || '');
  out.procedureId = String((r && r.procedure_id) || out.procedureId || '');
  out.remakeReason = String((r && r.remake_reason) || out.remakeReason || '');
  out.remakeCount = Number((r && r.remake_count) ?? out.remakeCount ?? 0);
  out.history = parseLabHistory(r && r.history_json);
  return out;
}

async function listLabOrdersWithFiles(db, tenantId, { patientId = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const cleaned = cleanRawPid(patientId);
  const [ordRes, joinRes] = cleaned
    ? await db.batch([
        db.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC`).bind(tid, tid, cleaned, cleaned),
        db.prepare(
          `SELECT lof.lab_order_id, pf.*
           FROM lab_order_files lof
           JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
           WHERE lof.tenant_id = ? AND lof.patient_id = ${RESOLVED_PID_SQL}
           ORDER BY lof.rowid ASC`
        ).bind(tid, tid, cleaned, cleaned)
      ])
    : await db.batch([
        db.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid),
        db.prepare(
          `SELECT lof.lab_order_id, pf.*
           FROM lab_order_files lof
           JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
           WHERE lof.tenant_id = ?
           ORDER BY lof.rowid ASC`
        ).bind(tid)
      ]);
  const orders = (ordRes.results || []).map((r) => enrichLabOrderRow(r, rowToLabOrder(r)));
  return attachAllottedFilesToLabOrders(orders, joinRes.results || []);
}

async function saveExpense(d1, tenantId, e, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO expenses (tenant_id, id, date, category, vendor, amount, mode, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(e.id), String(e.date), String(e.category), String(e.vendor), Number(e.amount || 0), String(e.mode), String(e.notes || '')
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(rowToExpense) : null;
}

async function updateExpense(d1, tenantId, id, fields, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const existing = await d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(id)).first();
  if (!existing) return null;
  const hasExplicitEmpty = (val) => val !== undefined && String(val).trim() === '';
  if (hasExplicitEmpty(fields.vendor) || hasExplicitEmpty(fields.date)) {
    return { error: 'Vendor and date are required.' };
  }
  if (hasExplicitEmpty(fields.mode)) {
    return { error: 'Payment mode is required.' };
  }
  const date = fields.date !== undefined ? String(fields.date).trim() : String(existing.date);
  const category = fields.category !== undefined ? String(fields.category).trim() : String(existing.category);
  const vendor = fields.vendor !== undefined ? String(fields.vendor).trim() : String(existing.vendor);
  const amount = fields.amount !== undefined ? store.roundCurrency(Math.max(0, Number(fields.amount) || 0)) : Number(existing.amount || 0);
  const mode = fields.mode !== undefined ? String(fields.mode).trim() : String(existing.mode);
  const notes = fields.notes !== undefined ? String(fields.notes).trim() : String(existing.notes || '');
  const stmts = [
    d1.prepare(`UPDATE expenses SET date = ?, category = ?, vendor = ?, amount = ?, mode = ?, notes = ? WHERE tenant_id = ? AND id = ?`).bind(
      date, category, vendor, amount, mode, notes, tid, String(id)
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(rowToExpense) : rowToExpense({ ...existing, date, category, vendor, amount, mode, notes });
}

async function deleteExpense(d1, tenantId, id, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`DELETE FROM expenses WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(rowToExpense) : true;
}

function normalizeInventoryExpiry(raw) {
  const s = String(raw == null ? '' : raw).trim();
  if (!s) return '';
  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(s)) {
    return store.normalizeDateDDMMYYYY(s);
  }
  return '';
}

function parseInventoryUnitCost(raw, fallback = 0) {
  if (raw === undefined || raw === null) return fallback;
  const s = String(raw).trim();
  if (!s) return 0;
  const cleaned = s.replace(/[₹$€£¥﷼,\s]|(?:A\$|C\$|S\$|NZ\$|CHF|RM|د\.إ|R)/gi, '');
  const n = cleaned ? Number(cleaned) : Number.NaN;
  if (!Number.isFinite(n) || n < 0) return fallback;
  return store.roundCurrency(Math.min(100000000, n));
}

function enrichInventoryRow(r, mapped) {
  const out = mapped || rowToInventory(r);
  out.unitCost = store.roundCurrency(Math.max(0, Number(r && r.unit_cost) || 0));
  out.batchNo = String((r && r.batch_no) || '').trim();
  out.expiryDate = String((r && r.expiry_date) || '').trim();
  out.supplierName = String((r && r.supplier_name) || '').trim();
  return out;
}

async function listInventory(d1, tenantId) {
  const tid = requireTenantId(tenantId);
  const res = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid).all();
  return (res.results || []).map((r) => enrichInventoryRow(r, rowToInventory(r)));
}

async function saveInventory(d1, tenantId, it, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const sku = it.sku
    ? String(it.sku)
    : `INV-${String(await nextSeq(d1, tid, 'inventory_sku', 0)).padStart(3, '0')}`;
  const unitCost = parseInventoryUnitCost(it.unitCost !== undefined ? it.unitCost : (it.unit_cost !== undefined ? it.unit_cost : it.cost), 0);
  const batchNo = String(it.batchNo !== undefined ? it.batchNo : (it.batch_no !== undefined ? it.batch_no : (it.batch || ''))).trim().slice(0, 60);
  const expiryDate = normalizeInventoryExpiry(it.expiryDate !== undefined ? it.expiryDate : (it.expiry_date !== undefined ? it.expiry_date : it.expiry));
  const supplierName = String(it.supplierName !== undefined ? it.supplierName : (it.supplier_name !== undefined ? it.supplier_name : (it.supplier || ''))).trim().slice(0, 120);
  const insertStmt = d1.prepare(
    `INSERT INTO inventory (tenant_id, id, sku, name, category, stock, unit, reorder_level, status, unit_cost, batch_no, expiry_date, supplier_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).bind(
    tid, String(it.id), sku, String(it.name), String(it.category), Number(it.stock || 0), String(it.unit || 'Units'), Number(it.reorderLevel || 5), String(it.status),
    unitCost, batchNo, expiryDate, supplierName
  );
  const stmts = [insertStmt, touchSavedAtStmt(d1, tid)];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map((r) => enrichInventoryRow(r, rowToInventory(r))) : null;
}

async function updateInventory(d1, tenantId, id, fields, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const existing = await d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(id)).first();
  if (!existing) return null;
  if (fields.name !== undefined && String(fields.name).trim() === '') {
    return { error: 'Item name is required.' };
  }
  const name = fields.name !== undefined ? String(fields.name).trim() : String(existing.name);
  const category = fields.category !== undefined ? String(fields.category).trim() : String(existing.category);
  const unit = fields.unit !== undefined ? String(fields.unit).trim() : String(existing.unit || 'Units');
  const reorderLevel = fields.reorderLevel !== undefined ? Math.max(0, Number(fields.reorderLevel) || 0) : Number(existing.reorder_level || 5);
  const rawCost = fields.unitCost !== undefined ? fields.unitCost : (fields.unit_cost !== undefined ? fields.unit_cost : fields.cost);
  const unitCost = rawCost !== undefined ? parseInventoryUnitCost(rawCost, Math.max(0, Number(existing.unit_cost) || 0)) : Math.max(0, Number(existing.unit_cost) || 0);
  const rawBatch = fields.batchNo !== undefined ? fields.batchNo : (fields.batch_no !== undefined ? fields.batch_no : fields.batch);
  const batchNo = rawBatch !== undefined ? String(rawBatch || '').trim().slice(0, 60) : String(existing.batch_no || '').trim();
  const rawExpiry = fields.expiryDate !== undefined ? fields.expiryDate : (fields.expiry_date !== undefined ? fields.expiry_date : fields.expiry);
  const expiryDate = rawExpiry !== undefined ? normalizeInventoryExpiry(rawExpiry) : String(existing.expiry_date || '').trim();
  const rawSupplier = fields.supplierName !== undefined ? fields.supplierName : (fields.supplier_name !== undefined ? fields.supplier_name : fields.supplier);
  const supplierName = rawSupplier !== undefined ? String(rawSupplier || '').trim().slice(0, 120) : String(existing.supplier_name || '').trim();
  const hasDelta = fields.delta !== undefined && fields.delta !== '';
  const hasAbsStock = !hasDelta && fields.stock !== undefined && fields.stock !== '';
  let updateStmt;
  if (hasDelta) {
    const delta = Number(fields.delta) || 0;
    updateStmt = d1.prepare(
      `UPDATE inventory
       SET name = ?, category = ?, unit = ?, reorder_level = ?,
           unit_cost = ?, batch_no = ?, expiry_date = ?, supplier_name = ?,
           stock = MAX(0, stock + ?),
           status = CASE WHEN MAX(0, stock + ?) <= 0 THEN 'Out of Stock' WHEN MAX(0, stock + ?) <= ? THEN 'Low Stock' ELSE 'In Stock' END
       WHERE tenant_id = ? AND id = ?
       RETURNING *`
    ).bind(name, category, unit, reorderLevel, unitCost, batchNo, expiryDate, supplierName, delta, delta, delta, reorderLevel, tid, String(id));
  } else if (hasAbsStock) {
    const stock = Math.max(0, Number(fields.stock) || 0);
    const status = stock <= 0 ? 'Out of Stock' : (stock <= reorderLevel ? 'Low Stock' : 'In Stock');
    updateStmt = d1.prepare(
      `UPDATE inventory SET name = ?, category = ?, stock = ?, unit = ?, reorder_level = ?, unit_cost = ?, batch_no = ?, expiry_date = ?, supplier_name = ?, status = ? WHERE tenant_id = ? AND id = ? RETURNING *`
    ).bind(name, category, stock, unit, reorderLevel, unitCost, batchNo, expiryDate, supplierName, status, tid, String(id));
  } else {
    updateStmt = d1.prepare(
      `UPDATE inventory
       SET name = ?, category = ?, unit = ?, reorder_level = ?,
           unit_cost = ?, batch_no = ?, expiry_date = ?, supplier_name = ?,
           status = CASE WHEN stock <= 0 THEN 'Out of Stock' WHEN stock <= ? THEN 'Low Stock' ELSE 'In Stock' END
       WHERE tenant_id = ? AND id = ?
       RETURNING *`
    ).bind(name, category, unit, reorderLevel, unitCost, batchNo, expiryDate, supplierName, reorderLevel, tid, String(id));
  }
  const stmts = [updateStmt, touchSavedAtStmt(d1, tid)];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  if (returnAll) return (res[2].results || []).map((r) => enrichInventoryRow(r, rowToInventory(r)));
  const updatedRow = res[0] && res[0].results && res[0].results[0];
  return updatedRow ? enrichInventoryRow(updatedRow, rowToInventory(updatedRow)) : null;
}

async function deleteInventory(d1, tenantId, id, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`DELETE FROM inventory WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map((r) => enrichInventoryRow(r, rowToInventory(r))) : true;
}

async function getLabOrderAllottedFiles(d1, tenantId, orderId) {
  const tid = requireTenantId(tenantId);
  const res = await d1.prepare(
    `SELECT pf.*
     FROM lab_order_files lof
     JOIN patient_files pf ON pf.tenant_id = lof.tenant_id AND pf.id = lof.file_id
     WHERE lof.tenant_id = ? AND lof.lab_order_id = ?
     ORDER BY lof.rowid ASC`
  ).bind(tid, String(orderId)).all();
  return (res.results || []).map(rowToAllottedFile);
}

function normalizeFileIdsInput(raw) {
  if (raw === undefined || raw === null) return [];
  const arr = Array.isArray(raw) ? raw : [raw];
  const out = [];
  const seen = new Set();
  for (const item of arr) {
    for (const part of String(item || '').split(',')) {
      const id = part.trim();
      if (!id || seen.has(id)) continue;
      seen.add(id);
      out.push(id);
    }
  }
  return out;
}

async function validatePatientFileIds(d1, tenantId, patientId, rawFileIds) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  const fileIds = normalizeFileIdsInput(rawFileIds);
  if (!fileIds.length) return { ok: true, fileIds: [] };
  if (!pid) {
    return { ok: false, status: 400, error: 'A valid patient must be selected before allotting files.' };
  }
  if (fileIds.length > 50) {
    return { ok: false, status: 400, error: 'Cannot allot more than 50 files to a single lab order.' };
  }
  const placeholders = fileIds.map(() => '?').join(', ');
  const res = await d1.prepare(
    `SELECT id, patient_id FROM patient_files WHERE tenant_id = ? AND id IN (${placeholders})`
  ).bind(tid, ...fileIds).all();
  const byId = new Map((res.results || []).map((r) => [String(r.id), String(r.patient_id || '')]));
  for (const fid of fileIds) {
    if (!byId.has(fid)) {
      return { ok: false, status: 404, error: `Selected file (${fid}) was not found.` };
    }
    if (byId.get(fid) !== pid) {
      return { ok: false, status: 400, error: 'One or more selected files do not belong to the chosen patient.' };
    }
  }
  return { ok: true, fileIds };
}

async function saveLabOrder(d1, tenantId, order, returnMode = null) {
  const tid = requireTenantId(tenantId);
  const id = order.id ? String(order.id) : await nextSeq(d1, tid, 'lab_order_id', 100);
  const initStatus = String(order.status || 'Ordered').trim() || 'Ordered';
  const initHistory = appendLabHistory([], '', initStatus);
  const shade = String(order.shade || '').trim().slice(0, 40);
  const material = String(order.material || '').trim().slice(0, 60);
  const procedureId = String(order.procedureId || '').trim().slice(0, 80);
  const remakeReason = String(order.remakeReason || '').trim().slice(0, 240);
  const remakeCount = initStatus.toLowerCase() === 'remake' ? Math.max(1, Number(order.remakeCount || 1)) : Math.max(0, Number(order.remakeCount || 0));
  const rec = { ...order, id, status: initStatus, shade, material, procedureId, remakeReason, remakeCount, history: initHistory, allottedFiles: Array.isArray(order.allottedFiles) ? order.allottedFiles : [] };
  const stmts = [
    d1.prepare(
      `INSERT INTO lab_orders (tenant_id, id, lab_id, lab_name, date, patient_id, patient_name, title, tooth, cost, status, message, history_json, shade, material, procedure_id, remake_reason, remake_count)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, rec.id, String(rec.labId || '1'), String(rec.labName || ''), String(rec.date || ''),
      String(rec.patientId || ''), String(rec.patientName || ''), String(rec.title || ''),
      String(rec.tooth || ''), Number(rec.cost || 0), initStatus, String(rec.message || ''),
      JSON.stringify(initHistory), shade, material, procedureId, remakeReason, remakeCount
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'patient' && rec.patientId) {
    stmts.push(d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(rec.patientId)));
  } else if (returnMode === 'all' || returnMode === 'patient') {
    stmts.push(d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  }
  const res = await d1.batch(stmts);
  if (returnMode) {
    const items = (res[2].results || []).map((r) => enrichLabOrderRow(r, rowToLabOrder(r)));
    return { order: rec, items };
  }
  return rec;
}

async function updateLabOrder(d1, tenantId, orderId, fields) {
  const tid = requireTenantId(tenantId);
  const existing = await d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(orderId)).first();
  if (!existing) return null;
  const hasExplicitEmpty = (val) => val !== undefined && String(val).trim() === '';
  if (hasExplicitEmpty(fields.title)) return { error: 'Lab order title is required.' };
  if (hasExplicitEmpty(fields.labName)) return { error: 'Lab partner name is required.' };
  if (hasExplicitEmpty(fields.patientName)) return { error: 'Patient name is required.' };
  if (hasExplicitEmpty(fields.status)) return { error: 'Lab order status is required.' };
  if (hasExplicitEmpty(fields.date)) return { error: 'Lab order date is required.' };
  if (hasExplicitEmpty(fields.labId)) return { error: 'Lab partner ID is required.' };
  const labId = fields.labId !== undefined ? String(fields.labId).trim() : String(existing.lab_id || '1');
  const labName = fields.labName !== undefined ? String(fields.labName).trim() : String(existing.lab_name);
  const patientName = fields.patientName !== undefined ? String(fields.patientName).trim() : String(existing.patient_name);
  const patientId = fields.patientId !== undefined ? String(fields.patientId).trim() : String(existing.patient_id || '');
  const title = fields.title !== undefined ? String(fields.title).trim() : String(existing.title);
  const prevStatus = String(existing.status || 'Ordered').trim();
  const status = fields.status !== undefined ? String(fields.status).trim() : prevStatus;
  const transitionedToRemake = status.toLowerCase() === 'remake' && prevStatus.toLowerCase() !== 'remake';
  const nextHistory = status.toLowerCase() !== prevStatus.toLowerCase()
    ? appendLabHistory(existing.history_json, prevStatus, status)
    : parseLabHistory(existing.history_json);
  const message = fields.message !== undefined ? String(fields.message).trim() : String(existing.message || '');
  const tooth = fields.tooth !== undefined ? String(fields.tooth).trim() : String(existing.tooth || '');
  const cost = fields.cost !== undefined ? store.roundCurrency(Math.max(0, Number(fields.cost) || 0)) : Number(existing.cost || 0);
  const date = fields.date !== undefined ? store.normalizeDateDDMMYYYY(fields.date) : String(existing.date);
  const shade = fields.shade !== undefined ? String(fields.shade || '').trim().slice(0, 40) : String(existing.shade || '');
  const material = fields.material !== undefined ? String(fields.material || '').trim().slice(0, 60) : String(existing.material || '');
  const procedureId = fields.procedureId !== undefined ? String(fields.procedureId || '').trim().slice(0, 80) : String(existing.procedure_id || '');
  const remakeReason = fields.remakeReason !== undefined ? String(fields.remakeReason || '').trim().slice(0, 240) : String(existing.remake_reason || '');
  const remakeCount = Number(existing.remake_count || 0) + (transitionedToRemake ? 1 : 0);
  const res = await d1.batch([
    d1.prepare(`UPDATE lab_orders SET lab_id = ?, lab_name = ?, patient_id = ?, patient_name = ?, title = ?, tooth = ?, cost = ?, status = ?, message = ?, date = ?, history_json = ?, shade = ?, material = ?, procedure_id = ?, remake_reason = ?, remake_count = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(
      labId, labName, patientId, patientName, title, tooth, cost, status, message, date, JSON.stringify(nextHistory),
      shade, material, procedureId, remakeReason, remakeCount, tid, String(orderId)
    ),
    touchSavedAtStmt(d1, tid)
  ]);
  const row = res[0].results && res[0].results[0];
  if (!row) return null;
  const mapped = enrichLabOrderRow(row, rowToLabOrder(row));
  mapped.allottedFiles = await getLabOrderAllottedFiles(d1, tid, orderId);
  return mapped;
}

async function updateLabOrderStatus(d1, tenantId, orderId, newStatus, remakeReason = undefined) {
  const tid = requireTenantId(tenantId);
  const existing = await d1.prepare(`SELECT id, status, history_json, remake_reason, remake_count FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(orderId)).first();
  if (!existing) return null;
  const prevStatus = String(existing.status || 'Ordered').trim();
  const cleanStatus = String(newStatus || 'Ordered').trim() || 'Ordered';
  const transitionedToRemake = cleanStatus.toLowerCase() === 'remake' && prevStatus.toLowerCase() !== 'remake';
  const nextReason = remakeReason !== undefined ? String(remakeReason || '').trim().slice(0, 240) : String(existing.remake_reason || '');
  const nextCount = Number(existing.remake_count || 0) + (transitionedToRemake ? 1 : 0);
  const nextHistory = cleanStatus.toLowerCase() !== prevStatus.toLowerCase()
    ? appendLabHistory(existing.history_json, prevStatus, cleanStatus)
    : parseLabHistory(existing.history_json);
  const res = await d1.batch([
    d1.prepare(`UPDATE lab_orders SET status = ?, history_json = ?, remake_reason = ?, remake_count = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(cleanStatus, JSON.stringify(nextHistory), nextReason, nextCount, tid, String(orderId)),
    touchSavedAtStmt(d1, tid)
  ]);
  const row = res[0].results && res[0].results[0];
  if (!row) return null;
  const mapped = enrichLabOrderRow(row, rowToLabOrder(row));
  mapped.allottedFiles = await getLabOrderAllottedFiles(d1, tid, orderId);
  return mapped;
}

async function deleteLabOrder(d1, tenantId, orderId) {
  const tid = requireTenantId(tenantId);
  const oid = String(orderId);
  await d1.batch([
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND lab_order_id = ?`).bind(tid, oid),
    d1.prepare(`DELETE FROM lab_orders WHERE tenant_id = ? AND id = ?`).bind(tid, oid),
    touchSavedAtStmt(d1, tid)
  ]);
  return true;
}

async function syncLabOrderFiles(d1, tenantId, labOrderId, patientId, fileIds, notes = '') {
  const tid = requireTenantId(tenantId);
  const oid = String(labOrderId || '').trim();
  if (!oid) return { ok: false, status: 400, error: 'Order ID is required.' };
  const orderRow = await d1.prepare(`SELECT id, patient_id FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, oid).first();
  if (!orderRow) return { ok: false, status: 404, error: 'Lab order not found.' };

  const effectivePid = String(patientId || orderRow.patient_id || '').trim();
  const check = await validatePatientFileIds(d1, tid, effectivePid, fileIds);
  if (!check.ok) return check;

  const now = new Date().toISOString();
  const cleanNotes = String(notes || '').slice(0, 500);
  const stmts = [
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND lab_order_id = ?`).bind(tid, oid)
  ];
  for (const fid of check.fileIds) {
    stmts.push(
      d1.prepare(
        `INSERT INTO lab_order_files (tenant_id, lab_order_id, file_id, patient_id, allotted_at, notes)
         VALUES (?, ?, ?, ?, ?, ?)`
      ).bind(tid, oid, fid, effectivePid, now, cleanNotes)
    );
  }
  stmts.push(touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  const allottedFiles = await getLabOrderAllottedFiles(d1, tid, oid);
  return { ok: true, orderId: oid, allottedFiles };
}

async function unallotLabOrderFile(d1, tenantId, labOrderId, fileId) {
  const tid = requireTenantId(tenantId);
  const oid = String(labOrderId || '').trim();
  const fid = String(fileId || '').trim();
  if (!oid || !fid) return { ok: false, status: 400, error: 'Order ID and File ID are required.' };
  const orderRow = await d1.prepare(`SELECT id FROM lab_orders WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, oid).first();
  if (!orderRow) return { ok: false, status: 404, error: 'Lab order not found.' };

  const res = await d1.batch([
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND lab_order_id = ? AND file_id = ?`).bind(tid, oid, fid),
    touchSavedAtStmt(d1, tid)
  ]);
  const changes = Number((res[0] && res[0].meta && res[0].meta.changes) || 0);
  if (changes === 0) return { ok: false, status: 404, error: 'Allotted file not found on this lab order.' };
  const allottedFiles = await getLabOrderAllottedFiles(d1, tid, oid);
  return { ok: true, orderId: oid, allottedFiles };
}

module.exports = {
  listLabOrdersWithFiles,
  saveExpense,
  updateExpense,
  deleteExpense,
  listInventory,
  enrichInventoryRow,
  saveInventory,
  updateInventory,
  deleteInventory,
  getLabOrderAllottedFiles,
  normalizeFileIdsInput,
  validatePatientFileIds,
  saveLabOrder,
  updateLabOrder,
  updateLabOrderStatus,
  deleteLabOrder,
  syncLabOrderFiles,
  unallotLabOrderFile
};
