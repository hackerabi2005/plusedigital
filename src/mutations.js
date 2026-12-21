const store = require('../lib/store');
const db = require('./db');

const { requireTenantId } = db;

function parseSettingsRows(rows) {
  return (rows || []).map((r) => db.safeJsonParse(r.data_json, { id: r.id }));
}

function selectCatalogStmt(d1, tenantId, catalog) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = ? ORDER BY sort_order ASC, rowid ASC`).bind(tid, catalog);
}

async function saveSettingsEntry(d1, tenantId, catalog, entry, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO settings_items (tenant_id, catalog, id, sort_order, data_json)
       VALUES (?, ?, ?, COALESCE((SELECT MAX(sort_order) FROM settings_items WHERE tenant_id = ? AND catalog = ?), -1) + 1, ?)`
    ).bind(tid, catalog, String(entry.id), tid, catalog, JSON.stringify(entry)),
    db.touchSavedAtStmt(d1, tid)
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
  const parsed = db.safeJsonParse(row.data_json, {});
  for (const [, field] of cols) {
    if (body[field] !== undefined) {
      parsed[field] = String(body[field]).trim();
    }
  }
  const stmts = [
    d1.prepare(`UPDATE settings_items SET data_json = ? WHERE tenant_id = ? AND catalog = ? AND id = ?`).bind(
      JSON.stringify(parsed), tid, catalog, String(row.id)
    ),
    db.touchSavedAtStmt(d1, tid)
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
      db.touchSavedAtStmt(d1, tid)
    ];
    if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
    const res = await d1.batch(stmts);
    return returnList ? { deleted: true, blocked: false, list: parseSettingsRows(res[2].results) } : true;
  }

  const stmts = [
    d1.prepare(`DELETE FROM settings_items WHERE tenant_id = ? AND catalog = ? AND id = ?`).bind(tid, catalog, idStr),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(selectCatalogStmt(d1, tid, catalog));
  const res = await d1.batch(stmts);
  const changes = Number((res[0].meta && res[0].meta.changes) || 0);
  return returnList ? { deleted: changes > 0, blocked: false, list: parseSettingsRows(res[2].results) } : changes > 0;
}

async function saveExpense(d1, tenantId, e, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO expenses (tenant_id, id, date, category, vendor, amount, mode, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(e.id), String(e.date), String(e.category), String(e.vendor), Number(e.amount || 0), String(e.mode), String(e.notes || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(db.rowToExpense) : null;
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
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(db.rowToExpense) : db.rowToExpense({ ...existing, date, category, vendor, amount, mode, notes });
}

async function deleteExpense(d1, tenantId, id, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`DELETE FROM expenses WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM expenses WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(db.rowToExpense) : true;
}

async function saveInventory(d1, tenantId, it, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const sku = it.sku
    ? String(it.sku)
    : `INV-${String(await db.nextSeq(d1, tid, 'inventory_sku', 0)).padStart(3, '0')}`;
  const insertStmt = d1.prepare(`INSERT INTO inventory (tenant_id, id, sku, name, category, stock, unit, reorder_level, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    tid, String(it.id), sku, String(it.name), String(it.category), Number(it.stock || 0), String(it.unit || 'Units'), Number(it.reorderLevel || 5), String(it.status)
  );
  const stmts = [insertStmt, db.touchSavedAtStmt(d1, tid)];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(db.rowToInventory) : null;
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
  const hasDelta = fields.delta !== undefined && fields.delta !== '';
  const hasAbsStock = !hasDelta && fields.stock !== undefined && fields.stock !== '';
  let updateStmt;
  if (hasDelta) {
    const delta = Number(fields.delta) || 0;
    updateStmt = d1.prepare(
      `UPDATE inventory
       SET name = ?, category = ?, unit = ?, reorder_level = ?,
           stock = MAX(0, stock + ?),
           status = CASE WHEN MAX(0, stock + ?) <= 0 THEN 'Out of Stock' WHEN MAX(0, stock + ?) <= ? THEN 'Low Stock' ELSE 'In Stock' END
       WHERE tenant_id = ? AND id = ?
       RETURNING *`
    ).bind(name, category, unit, reorderLevel, delta, delta, delta, reorderLevel, tid, String(id));
  } else if (hasAbsStock) {
    const stock = Math.max(0, Number(fields.stock) || 0);
    const status = stock <= 0 ? 'Out of Stock' : (stock <= reorderLevel ? 'Low Stock' : 'In Stock');
    updateStmt = d1.prepare(
      `UPDATE inventory SET name = ?, category = ?, stock = ?, unit = ?, reorder_level = ?, status = ? WHERE tenant_id = ? AND id = ? RETURNING *`
    ).bind(name, category, stock, unit, reorderLevel, status, tid, String(id));
  } else {
    updateStmt = d1.prepare(
      `UPDATE inventory
       SET name = ?, category = ?, unit = ?, reorder_level = ?,
           status = CASE WHEN stock <= 0 THEN 'Out of Stock' WHEN stock <= ? THEN 'Low Stock' ELSE 'In Stock' END
       WHERE tenant_id = ? AND id = ?
       RETURNING *`
    ).bind(name, category, unit, reorderLevel, reorderLevel, tid, String(id));
  }
  const stmts = [updateStmt, db.touchSavedAtStmt(d1, tid)];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  if (returnAll) return (res[2].results || []).map(db.rowToInventory);
  const updatedRow = res[0] && res[0].results && res[0].results[0];
  return updatedRow ? db.rowToInventory(updatedRow) : null;
}

async function deleteInventory(d1, tenantId, id, returnAll = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`DELETE FROM inventory WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnAll) stmts.push(d1.prepare(`SELECT * FROM inventory WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  return returnAll ? (res[2].results || []).map(db.rowToInventory) : true;
}

async function saveClinicalExam(d1, tenantId, exam, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO clinical_exams (tenant_id, id, patient_id, date, chief_complaint, oral_exam, diagnosis, treatment_plan, notes, bp, pulse, temp)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(exam.id), String(exam.patientId), String(exam.date), String(exam.chiefComplaint), String(exam.oralExam),
      String(exam.diagnosis), String(exam.treatmentPlan), String(exam.notes), String(exam.bp), String(exam.pulse), String(exam.temp)
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM clinical_exams WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(exam.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToExam) : null;
}

async function saveProcedure(d1, tenantId, proc, returnMode = null) {
  const tid = requireTenantId(tenantId);
  const catalogCostVal = (proc.catalogCost !== undefined && proc.catalogCost !== null && Number.isFinite(Number(proc.catalogCost)))
    ? store.roundCurrency(Number(proc.catalogCost))
    : null;
  const overrideReason = String(proc.priceOverrideReason || '');
  const overrideBy = String(proc.priceOverrideBy || '');
  const stmts = [
    d1.prepare(
      `INSERT INTO dental_procedures (tenant_id, id, patient_id, teeth, name, cost, discount, total, notes, catalog_cost, price_override_reason, price_override_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(proc.id), String(proc.patientId), String(proc.teeth), String(proc.name),
      Number(proc.cost || 0), Number(proc.discount || 0), Number(proc.total || 0), String(proc.notes || ''),
      catalogCostVal, overrideReason, overrideBy
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'list') stmts.push(d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(proc.patientId)));
  else if (returnMode === 'count') stmts.push(d1.prepare(`SELECT COUNT(*) AS cnt FROM dental_procedures WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(proc.patientId)));
  const res = await d1.batch(stmts);
  if (returnMode === 'list') return (res[2].results || []).map(db.rowToDentalProcedure);
  if (returnMode === 'count') return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
  return null;
}

async function updateProcedure(d1, tenantId, procId, fields = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(procId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const name = String(fields.name !== undefined ? fields.name : ex.name || '').trim();
  if (!name) return null;
  const teeth = String(fields.teeth !== undefined ? fields.teeth : ex.teeth || '16').trim() || '16';
  const cost = fields.cost !== undefined ? store.roundCurrency(Math.max(0, Number(fields.cost || 0))) : store.roundCurrency(ex.cost || 0);
  const discount = fields.discount !== undefined ? store.roundCurrency(Math.min(cost, Math.max(0, Number(fields.discount || 0)))) : store.roundCurrency(Math.min(cost, Number(ex.discount || 0)));
  const total = store.roundCurrency(Math.max(0, cost - discount));
  const notes = fields.notes !== undefined ? String(fields.notes) : String(ex.notes || '');
  const catalogCostVal = fields.catalogCost !== undefined
    ? (fields.catalogCost === null || !Number.isFinite(Number(fields.catalogCost)) ? null : store.roundCurrency(Number(fields.catalogCost)))
    : (ex.catalog_cost === null || ex.catalog_cost === undefined ? null : store.roundCurrency(ex.catalog_cost));
  const overrideReason = fields.priceOverrideReason !== undefined ? String(fields.priceOverrideReason || '') : String(ex.price_override_reason || '');
  const overrideBy = fields.priceOverrideBy !== undefined ? String(fields.priceOverrideBy || '') : String(ex.price_override_by || '');
  const res = await d1.batch([
    d1.prepare(`UPDATE dental_procedures SET teeth = ?, name = ?, cost = ?, discount = ?, total = ?, notes = ?, catalog_cost = ?, price_override_reason = ?, price_override_by = ? WHERE tenant_id = ? AND id = ?`).bind(
      teeth, name, cost, discount, total, notes, catalogCostVal, overrideReason, overrideBy, tid, idStr
    ),
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM dental_procedures WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? db.rowToDentalProcedure(updated) : null;
}

async function deleteProcedure(d1, tenantId, procId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(procId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM dental_procedures WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const res = await d1.batch([delStmt, db.touchSavedAtStmt(d1, tid)]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

async function savePrescription(d1, tenantId, rx, returnMode = null) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO prescriptions (tenant_id, id, patient_id, medicine, dosage, duration, instruction, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(rx.id), String(rx.patientId), String(rx.medicine), String(rx.dosage), String(rx.duration), String(rx.instruction), String(rx.date || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'list') stmts.push(d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(rx.patientId)));
  else if (returnMode === 'count') stmts.push(d1.prepare(`SELECT COUNT(*) AS cnt FROM prescriptions WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(rx.patientId)));
  const res = await d1.batch(stmts);
  if (returnMode === 'list') return (res[2].results || []).map(db.rowToPrescription);
  if (returnMode === 'count') return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
  return null;
}

async function updatePrescription(d1, tenantId, rxId, fields = {}) {
  const tid = requireTenantId(tenantId);
  const idStr = String(rxId || '').trim();
  if (!idStr) return null;
  const ex = await d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!ex) return null;
  const medicine = String(fields.medicine !== undefined ? fields.medicine : ex.medicine || '').trim();
  if (!medicine) return null;
  const dosage = String(fields.dosage !== undefined ? fields.dosage : ex.dosage || '1-0-1');
  const duration = String(fields.duration !== undefined ? fields.duration : ex.duration || '5 Days');
  const instruction = String(fields.instruction !== undefined ? fields.instruction : ex.instruction || 'After Food');
  const res = await d1.batch([
    d1.prepare(`UPDATE prescriptions SET medicine = ?, dosage = ?, duration = ?, instruction = ? WHERE tenant_id = ? AND id = ?`).bind(
      medicine, dosage, duration, instruction, tid, idStr
    ),
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM prescriptions WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr)
  ]);
  const updated = res[2] && res[2].results && res[2].results[0];
  return updated ? db.rowToPrescription(updated) : null;
}

async function deletePrescription(d1, tenantId, rxId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(rxId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM prescriptions WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM prescriptions WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const res = await d1.batch([delStmt, db.touchSavedAtStmt(d1, tid)]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

async function getBillsWithPaymentsForPatient(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId);
  const res = await d1.batch([
    d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid),
    d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid)
  ]);
  const bills = (res[0].results || []).map(db.rowToBill);
  return db.attachPaymentsToBills(bills, res[1].results || []);
}

async function recomputeBillFromPayments(d1, tenantId, billId) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  if (!bid) return null;
  const [billRes, payRes] = await d1.batch([
    d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, bid),
    d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND bill_id = ? ORDER BY rowid DESC`).bind(tid, bid)
  ]);
  const row = billRes.results && billRes.results[0];
  if (!row) return null;
  const payments = (payRes.results || []).map(db.rowToBillPayment);
  if (String(row.status || '').toLowerCase() === 'voided') {
    const pendRes = await d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id)).first();
    return {
      patientId: String(row.patient_id),
      bill: { ...db.rowToBill(row), payments },
      payments,
      pending: store.roundCurrency(pendRes ? pendRes.pending : 0)
    };
  }
  const amount = store.roundCurrency(Math.max(0, Number(row.amount || 0)));
  const paidRaw = payments.reduce((sum, p) => sum + store.roundCurrency(Math.max(0, p.amount)), 0);
  const paid = store.roundCurrency(Math.min(amount, paidRaw));
  const balance = store.roundCurrency(Math.max(0, amount - paid));
  const status = balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
  const latestMode = (payments[0] && payments[0].mode) || (balance > 0 ? 'Pending' : (row.mode || 'UPI / GPay'));

  const upd = await d1.batch([
    d1.prepare(`UPDATE patient_bills SET paid = ?, balance = ?, status = ?, mode = ? WHERE tenant_id = ? AND id = ?`).bind(paid, balance, status, latestMode, tid, bid),
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id))
  ]);
  const pendRow = upd[2].results && upd[2].results[0];
  const updatedBill = { ...db.rowToBill({ ...row, amount, paid, balance, status, mode: latestMode }), payments };
  return {
    patientId: String(row.patient_id),
    bill: updatedBill,
    payments,
    pending: store.roundCurrency(pendRow ? pendRow.pending : 0)
  };
}

async function saveBill(d1, tenantId, patientId, bill, returnList = false, env = null) {
  const tid = requireTenantId(tenantId);
  const rawAmt = Number(bill.amount || 0);
  const rawPaid = Number(bill.paid || 0);
  if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
    throw new Error('Invoice total must be greater than zero.');
  }
  if (!Number.isFinite(rawPaid) || rawPaid < 0) {
    throw new Error('Paid amount cannot be negative.');
  }
  const amount = store.roundCurrency(rawAmt);
  const paid = store.roundCurrency(rawPaid);
  if (paid > amount) {
    throw new Error('Paid amount cannot exceed invoice total.');
  }
  const balance = store.roundCurrency(Math.max(0, amount - paid));
  const status = balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
  const payDate = store.getClinicTodayDDMMYYYY(env);
  const stmts = [
    d1.prepare(
      `INSERT INTO patient_bills (tenant_id, id, patient_id, bill_no, date, title, description, amount, paid, balance, mode, notes, invoice_type, status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(bill.id), String(patientId), String(bill.billNo || ''), String(bill.date), String(bill.title),
      String(bill.description || bill.title), amount, paid,
      balance, String(bill.mode || ''), String(bill.notes || ''),
      String(bill.invoiceType || 'op'), status
    )
  ];
  if (paid > 0) {
    stmts.push(
      d1.prepare(
        `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tid, `pay-${db.newId()}`, String(bill.id), String(patientId), payDate, paid,
        String(bill.mode || 'UPI / GPay'), 'Initial payment', new Date().toISOString()
      )
    );
  }
  stmts.push(db.touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  if (returnList) {
    return getBillsWithPaymentsForPatient(d1, tid, patientId);
  }
  return null;
}

async function addBillPayment(d1, tenantId, billId, { amount, mode = 'UPI / GPay', notes = '', date = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  const billRow = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!billRow) return null;
  if (String(billRow.status || '').toLowerCase() === 'voided') {
    return { error: 'Cannot record a payment against a voided invoice.' };
  }

  const rawAmt = Number(amount);
  if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
    return { error: 'Payment amount must be greater than zero.' };
  }
  const payAmt = store.roundCurrency(rawAmt);
  if (payAmt <= 0) return { error: 'Payment amount must be greater than zero.' };

  const maxAllowed = store.roundCurrency(Math.max(0, Number(billRow.balance || 0)));
  if (maxAllowed <= 0) return { error: 'This invoice is already fully paid.' };
  if (payAmt > maxAllowed) {
    return { error: `Payment amount (${payAmt}) exceeds remaining invoice balance (${maxAllowed}).` };
  }

  const existingPays = await d1.prepare(`SELECT COUNT(*) AS cnt FROM bill_payments WHERE tenant_id = ? AND bill_id = ?`).bind(tid, String(billRow.id)).first();
  const hasPayRows = Number((existingPays && existingPays.cnt) || 0) > 0;
  const stmts = [];

  // Backfill legacy bill's pre-existing paid amount into bill_payments atomically once if no rows exist yet
  if (!hasPayRows && Number(billRow.paid || 0) > 0) {
    stmts.push(
      d1.prepare(
        `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
         SELECT ?, ?, b.id, b.patient_id, ?, ?, ?, ?, ?
         FROM patient_bills b
         WHERE b.tenant_id = ? AND b.id = ?
           AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.tenant_id = b.tenant_id AND bp.bill_id = b.id)`
      ).bind(
        tid, `pay-legacy-${db.newId()}`,
        String(billRow.date || store.getClinicTodayDDMMYYYY(env)),
        store.roundCurrency(billRow.paid), String(billRow.mode || 'UPI / GPay'), 'Previous payment', new Date().toISOString(),
        tid, String(billRow.id)
      )
    );
  }

  const payId = `pay-${db.newId()}`;
  const payDate = date ? store.normalizeDateDDMMYYYY(date, env) : store.getClinicTodayDDMMYYYY(env);
  const payStmtIdx = stmts.length;
  stmts.push(
    d1.prepare(
      `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
       SELECT ?, ?, b.id, b.patient_id, ?, ?, ?, ?, ?
       FROM patient_bills b
       WHERE b.tenant_id = ? AND b.id = ? AND lower(b.status) != 'voided'
         AND ROUND(b.balance, 2) >= ROUND(?, 2)`
    ).bind(
      tid, payId, payDate, payAmt, String(mode || 'UPI / GPay'), String(notes || ''), new Date().toISOString(),
      tid, String(billRow.id), payAmt
    )
  );
  stmts.push(
    d1.prepare(
      `UPDATE patient_bills
       SET paid = ROUND(paid + ?, 2),
           balance = ROUND(MAX(0, balance - ?), 2),
           status = CASE WHEN ROUND(MAX(0, balance - ?), 2) <= 0 THEN 'Paid' ELSE 'Partial' END
       WHERE tenant_id = ? AND id = ? AND lower(status) != 'voided'
         AND ROUND(balance, 2) >= ROUND(?, 2)`
    ).bind(payAmt, payAmt, payAmt, tid, String(billRow.id), payAmt)
  );
  const batchRes = await d1.batch(stmts);
  const inserted = Number((batchRes[payStmtIdx] && batchRes[payStmtIdx].meta && batchRes[payStmtIdx].meta.changes) || 0);
  if (inserted === 0) {
    return { error: 'Payment exceeds remaining invoice balance or invoice was already settled.' };
  }
  await d1.batch([db.touchSavedAtStmt(d1, tid)]);
  const recomputed = await recomputeBillFromPayments(d1, tid, billRow.id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, billRow.patient_id);
  return { ...recomputed, paymentId: payId, bills };
}

async function editBillPayment(d1, tenantId, paymentId, { amount, mode, notes, date } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const pid = String(paymentId || '').trim();
  if (!pid) return null;
  const row = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, pid).first();
  if (!row) return null;
  const billRow = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(row.bill_id)).first();
  if (!billRow) return null;
  if (String(billRow.status || '').toLowerCase() === 'voided') {
    return { error: 'Payments on voided invoices cannot be edited.' };
  }
  let nextAmt = store.roundCurrency(row.amount);
  if (amount !== undefined) {
    const rawNext = Number(amount);
    if (!Number.isFinite(rawNext) || rawNext <= 0) {
      return { error: 'Payment amount must be greater than zero.' };
    }
    nextAmt = store.roundCurrency(rawNext);
    const otherRes = await d1.prepare(
      `SELECT COALESCE(SUM(amount), 0) AS other_paid FROM bill_payments WHERE tenant_id = ? AND bill_id = ? AND id != ?`
    ).bind(tid, String(row.bill_id), pid).first();
    const otherPaid = store.roundCurrency(Number((otherRes && otherRes.other_paid) || 0));
    const maxAllowed = store.roundCurrency(Math.max(0, Number(billRow.amount || 0) - otherPaid));
    if (nextAmt > maxAllowed) {
      return { error: `Edited payment (${nextAmt}) exceeds remaining invoice allowance (${maxAllowed}).` };
    }
  }
  const nextMode = mode !== undefined ? String(mode || row.mode) : String(row.mode);
  const nextNotes = notes !== undefined ? String(notes || '') : String(row.notes || '');
  const nextDate = date !== undefined && String(date).trim() ? store.normalizeDateDDMMYYYY(date, env) : String(row.date || '');
  await d1.batch([
    d1.prepare(`UPDATE bill_payments SET amount = ?, mode = ?, notes = ?, date = ? WHERE tenant_id = ? AND id = ?`).bind(nextAmt, nextMode, nextNotes, nextDate, tid, pid),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const recomputed = await recomputeBillFromPayments(d1, tid, row.bill_id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  return { ...recomputed, paymentId: pid, bills };
}

async function editBill(d1, tenantId, billId, { title, amount, notes } = {}) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  if (!bid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!row) return null;
  if (String(row.status || '').toLowerCase() === 'voided') {
    return { error: 'Voided invoices cannot be edited.' };
  }
  const nextTitle = title !== undefined ? String(title).trim() || String(row.title) : String(row.title);
  let nextAmount = store.roundCurrency(Number(row.amount || 0));
  if (amount !== undefined) {
    const rawNextAmt = Number(amount);
    if (!Number.isFinite(rawNextAmt) || rawNextAmt <= 0) {
      return { error: 'Invoice total must be greater than zero.' };
    }
    nextAmount = store.roundCurrency(rawNextAmt);
  }
  const existingTagMatch = String(row.notes || '').match(/\s*\[procs:[^\]]+\]/);
  const preservedTag = existingTagMatch ? existingTagMatch[0] : '';
  const cleanedNextNotes = notes !== undefined ? String(notes).replace(/\s*\[procs:[^\]]+\]/g, '').trim() : String(row.notes || '').replace(/\s*\[procs:[^\]]+\]/g, '').trim();
  const nextNotes = preservedTag ? `${cleanedNextNotes}${cleanedNextNotes ? ' ' : ''}${preservedTag.trim()}` : cleanedNextNotes;
  const payRes = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND bill_id = ? ORDER BY rowid DESC`).bind(tid, String(row.id)).all();
  const payments = (payRes.results || []).map(db.rowToBillPayment);
  const paidBase = store.roundCurrency(payments.length
    ? payments.reduce((sum, p) => sum + store.roundCurrency(Math.max(0, p.amount)), 0)
    : store.roundCurrency(Math.max(0, Number(row.paid || 0))));
  if (nextAmount < paidBase) {
    return { error: `Invoice total cannot be less than already collected amount (${paidBase}).` };
  }
  const nextPaid = paidBase;
  const nextBalance = store.roundCurrency(Math.max(0, nextAmount - nextPaid));
  const nextStatus = nextBalance <= 0 ? 'Paid' : (nextPaid > 0 ? 'Partial' : 'Pending');

  await d1.batch([
    d1.prepare(`UPDATE patient_bills SET title = ?, description = ?, amount = ?, paid = ?, balance = ?, status = ?, notes = ? WHERE tenant_id = ? AND id = ?`).bind(
      nextTitle, nextTitle, nextAmount, nextPaid, nextBalance, nextStatus, nextNotes, tid, String(row.id)
    ),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const updated = bills.find((b) => String(b.id) === String(row.id)) || db.rowToBill({ ...row, title: nextTitle, description: nextTitle, amount: nextAmount, paid: nextPaid, balance: nextBalance, status: nextStatus, notes: nextNotes });
  return { patientId: String(row.patient_id), bill: updated, bills, pending };
}

async function voidBill(d1, tenantId, billId, reason = '') {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  if (!bid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!row) return null;
  const voidReason = String(reason || '').trim() || 'Voided by clinic';
  const voidedAt = new Date().toISOString();
  await d1.batch([
    d1.prepare(`UPDATE patient_bills SET status = 'Voided', balance = 0, void_reason = ?, voided_at = ? WHERE tenant_id = ? AND id = ?`).bind(
      voidReason, voidedAt, tid, String(row.id)
    ),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const updated = bills.find((b) => String(b.id) === String(row.id)) || db.rowToBill({ ...row, status: 'Voided', balance: 0, void_reason: voidReason, voided_at: voidedAt });
  return { patientId: String(row.patient_id), bill: updated, bills, pending };
}

async function deleteBillPayment(d1, tenantId, paymentId) {
  const tid = requireTenantId(tenantId);
  const pid = String(paymentId || '').trim();
  if (!pid) return null;
  const row = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, pid).first();
  if (!row) return null;
  await d1.batch([
    d1.prepare(`DELETE FROM bill_payments WHERE tenant_id = ? AND id = ?`).bind(tid, pid),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const recomputed = await recomputeBillFromPayments(d1, tid, row.bill_id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  return { ...recomputed, deletedPaymentId: pid, bills };
}

async function deleteBill(d1, tenantId, billId) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  if (!bid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!row) return null;
  await d1.batch([
    d1.prepare(`DELETE FROM bill_payments WHERE tenant_id = ? AND bill_id = ?`).bind(tid, String(row.id)),
    d1.prepare(`DELETE FROM patient_bills WHERE tenant_id = ? AND id = ?`).bind(tid, String(row.id)),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  return { patientId: String(row.patient_id), deletedBillId: String(row.id), bills, pending };
}

async function updateBillRecord(d1, tenantId, billId, rawOwnerPid, params, env = null) {
  const tid = requireTenantId(tenantId);
  const cleanedPid = db.cleanRawPid(rawOwnerPid);
  let row = null;
  if (cleanedPid && billId) {
    row = await d1.prepare(
      `SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} AND (id = ? OR bill_no = ?) LIMIT 1`
    ).bind(tid, tid, cleanedPid, cleanedPid, billId, billId).first();
  } else if (cleanedPid) {
    row = await d1.prepare(
      `SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} ORDER BY rowid DESC LIMIT 1`
    ).bind(tid, tid, cleanedPid, cleanedPid).first();
  } else if (billId) {
    row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, billId, billId).first();
  } else {
    row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? ORDER BY rowid DESC LIMIT 1`).bind(tid).first();
  }
  if (!row) return null;

  let amount = store.roundCurrency(Number(row.amount || 0));
  let paid = store.roundCurrency(Number(row.paid || 0));
  const prevPaid = paid;
  const other = Number(params.otherAmount ?? 0) || 0;
  const deduct = Number(params.deduct ?? 0) || 0;
  if (params.amount !== undefined || params.total !== undefined) {
    const rawNewAmt = Number(params.amount ?? params.total);
    if (!Number.isFinite(rawNewAmt) || rawNewAmt <= 0) return { error: 'Invoice total must be greater than zero.' };
    amount = store.roundCurrency(rawNewAmt);
  } else if (other !== 0) {
    amount = store.roundCurrency(Math.max(0, amount + other));
  }
  if (params.paid !== undefined) {
    const rawNewPaid = Number(params.paid);
    if (!Number.isFinite(rawNewPaid) || rawNewPaid < 0) return { error: 'Paid amount cannot be negative.' };
    paid = store.roundCurrency(rawNewPaid);
  } else if (deduct !== 0) {
    paid = store.roundCurrency(Math.max(0, paid + deduct));
  }
  if (paid > amount) return { error: 'Paid amount cannot exceed invoice total.' };
  const balance = store.roundCurrency(Math.max(0, amount - paid));
  const status = String(params.status || '').toLowerCase() === 'voided'
    ? 'Voided'
    : (balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending'));
  const title = params.title !== undefined || params.description !== undefined
    ? String(params.title ?? params.description).trim() || String(row.title)
    : String(row.title);
  const mode = params.mode !== undefined ? String(params.mode).trim() || String(row.mode) : String(row.mode);

  const stmts = [
    d1.prepare(`UPDATE patient_bills SET title = ?, description = ?, amount = ?, paid = ?, balance = ?, mode = ?, status = ? WHERE tenant_id = ? AND id = ?`).bind(title, title, amount, paid, balance, mode, status, tid, String(row.id))
  ];
  const deltaPaid = store.roundCurrency(paid - prevPaid);
  if (deltaPaid > 0) {
    const existingPays = await d1.prepare(`SELECT COUNT(*) AS cnt FROM bill_payments WHERE tenant_id = ? AND bill_id = ?`).bind(tid, String(row.id)).first();
    if (Number((existingPays && existingPays.cnt) || 0) === 0 && prevPaid > 0) {
      stmts.push(
        d1.prepare(`INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
          tid, `pay-legacy-${db.newId()}`, String(row.id), String(row.patient_id), String(row.date || store.getClinicTodayDDMMYYYY(env)), prevPaid, String(row.mode || 'UPI / GPay'), 'Previous payment', new Date().toISOString()
        )
      );
    }
    stmts.push(
      d1.prepare(`INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        tid, `pay-${db.newId()}`, String(row.id), String(row.patient_id), store.getClinicTodayDDMMYYYY(env), deltaPaid, mode || 'UPI / GPay', 'Payment update', new Date().toISOString()
      )
    );
  }
  stmts.push(
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id))
  );
  const res = await d1.batch(stmts);
  const updated = db.rowToBill({ ...row, title, description: title, amount, paid, balance, mode, status });
  const pendRes = res[res.length - 1];
  const pendRow = pendRes.results && pendRes.results[0];
  return { patientId: String(row.patient_id), bill: updated, pending: store.roundCurrency(pendRow ? pendRow.pending : 0) };
}

async function payPatientBills(d1, tenantId, rawPid, amt, mode = 'UPI / GPay', env = null) {
  const tid = requireTenantId(tenantId);
  const cleanedPid = db.cleanRawPid(rawPid);
  const payTotal = store.roundCurrency(Math.max(0, Number(amt || 0)));
  if (!cleanedPid || payTotal <= 0) return;
  const rows = await d1.prepare(
    `SELECT id, patient_id, date, paid, balance, mode FROM patient_bills WHERE tenant_id = ? AND patient_id = ${db.RESOLVED_PID_SQL} AND balance > 0 AND lower(status) != 'voided' ORDER BY rowid ASC`
  ).bind(tid, tid, cleanedPid, cleanedPid).all();
  let rem = payTotal;
  const payDate = store.getClinicTodayDDMMYYYY(env);
  const stmts = [];
  for (const r of rows.results || []) {
    if (rem <= 0) break;
    const bal = store.roundCurrency(Number(r.balance || 0));
    const take = store.roundCurrency(Math.min(bal, rem));
    const nextBal = store.roundCurrency(Math.max(0, bal - take));
    const nextPaid = store.roundCurrency(Number(r.paid || 0) + take);
    const status = nextBal <= 0 ? 'Paid' : 'Partial';
    rem = store.roundCurrency(rem - take);
    stmts.push(d1.prepare(`UPDATE patient_bills SET paid = ?, balance = ?, status = ? WHERE tenant_id = ? AND id = ?`).bind(nextPaid, nextBal, status, tid, String(r.id)));
    stmts.push(
      d1.prepare(`INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        tid, `pay-${db.newId()}`, String(r.id), String(r.patient_id), payDate, take, String(mode || r.mode || 'UPI / GPay'), 'Payment recorded', new Date().toISOString()
      )
    );
  }
  if (stmts.length) {
    stmts.push(db.touchSavedAtStmt(d1, tid));
    await d1.batch(stmts);
  }
}

async function saveNote(d1, tenantId, n, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO notes (tenant_id, id, patient_id, consultation_id, arch, teeth, title, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(n.id), String(n.patientId), String(n.consultationId || ''), String(n.arch || 'General'),
      String(n.teeth || ''), String(n.title || ''), String(n.note || ''), String(n.date || ''), String(n.createdAt || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(n.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToNote) : null;
}

async function saveArchNoteAndCondition(d1, tenantId, n, condRec) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO notes (tenant_id, id, patient_id, consultation_id, arch, teeth, title, note, date, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(n.id), String(n.patientId), String(n.consultationId || ''), String(n.arch || 'General'),
      String(n.teeth || ''), String(n.title || ''), String(n.note || ''), String(n.date || ''), String(n.createdAt || '')
    )
  ];
  if (condRec) {
    stmts.push(
      d1.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        tid, String(condRec.id), String(condRec.patientId), String(condRec.consultationId || ''), String(condRec.arch || ''),
        String(condRec.teeth || ''), String(condRec.conditionId || ''), String(condRec.conditionName || ''), String(condRec.note || ''), String(condRec.date || '')
      )
    );
  }
  stmts.push(
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND patient_id = ? AND arch = ? COLLATE NOCASE ORDER BY rowid DESC`).bind(tid, String(n.patientId), String(n.arch))
  );
  const res = await d1.batch(stmts);
  const last = res[res.length - 1];
  return (last.results || []).map(db.rowToNote);
}

async function deleteArchNote(d1, tenantId, noteId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(noteId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const existingNote = pid
    ? await d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND id = ? AND patient_id = ? LIMIT 1`).bind(tid, idStr, pid).first()
    : await d1.prepare(`SELECT * FROM notes WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, idStr).first();
  if (!existingNote) return false;

  const delStmt = pid
    ? d1.prepare(`DELETE FROM notes WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM notes WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const stmts = [delStmt];

  const rawArch = String(existingNote.arch || '').trim().toLowerCase();
  if (rawArch === 'upper' || rawArch === 'lower') {
    const normArch = rawArch === 'lower' ? 'Lower' : 'Upper';
    const notePid = String(existingNote.patient_id || '').trim();
    const expectedTeeth = String(existingNote.teeth || '').trim() || normArch;
    const expectedCondName = `${normArch} Arch Note`;
    const linkedCondId = `archnote_${idStr}`;
    stmts.push(
      d1.prepare(
        `DELETE FROM dental_conditions
         WHERE tenant_id = ?
           AND id = (
             SELECT id FROM dental_conditions
             WHERE tenant_id = ?
               AND patient_id = ?
               AND (
                 id = ?
                 OR (
                   consultation_id = ?
                   AND lower(arch) = lower(?)
                   AND teeth = ?
                   AND note = ?
                   AND date = ?
                   AND condition_id = ''
                   AND lower(condition_name) = lower(?)
                 )
               )
             ORDER BY CASE WHEN id = ? THEN 0 ELSE 1 END, rowid DESC
             LIMIT 1
           )`
      ).bind(
        tid,
        tid,
        notePid,
        linkedCondId,
        String(existingNote.consultation_id || ''),
        normArch,
        expectedTeeth,
        String(existingNote.note || ''),
        String(existingNote.date || ''),
        expectedCondName,
        linkedCondId
      )
    );
  }

  stmts.push(db.touchSavedAtStmt(d1, tid));
  const res = await d1.batch(stmts);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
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
  return (res.results || []).map(db.rowToAllottedFile);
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
  const id = order.id ? String(order.id) : await db.nextSeq(d1, tid, 'lab_order_id', 100);
  const rec = { ...order, id, allottedFiles: Array.isArray(order.allottedFiles) ? order.allottedFiles : [] };
  const stmts = [
    d1.prepare(
      `INSERT INTO lab_orders (tenant_id, id, lab_id, lab_name, date, patient_id, patient_name, title, tooth, cost, status, message)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, rec.id, String(rec.labId || '1'), String(rec.labName || ''), String(rec.date || ''),
      String(rec.patientId || ''), String(rec.patientName || ''), String(rec.title || ''),
      String(rec.tooth || ''), Number(rec.cost || 0), String(rec.status || 'New'), String(rec.message || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnMode === 'patient' && rec.patientId) {
    stmts.push(d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(rec.patientId)));
  } else if (returnMode === 'all' || returnMode === 'patient') {
    stmts.push(d1.prepare(`SELECT * FROM lab_orders WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  }
  const res = await d1.batch(stmts);
  if (returnMode) {
    const items = (res[2].results || []).map(db.rowToLabOrder);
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
  const status = fields.status !== undefined ? String(fields.status).trim() : String(existing.status);
  const message = fields.message !== undefined ? String(fields.message).trim() : String(existing.message || '');
  const tooth = fields.tooth !== undefined ? String(fields.tooth).trim() : String(existing.tooth || '');
  const cost = fields.cost !== undefined ? store.roundCurrency(Math.max(0, Number(fields.cost) || 0)) : Number(existing.cost || 0);
  const date = fields.date !== undefined ? store.normalizeDateDDMMYYYY(fields.date) : String(existing.date);
  const res = await d1.batch([
    d1.prepare(`UPDATE lab_orders SET lab_id = ?, lab_name = ?, patient_id = ?, patient_name = ?, title = ?, tooth = ?, cost = ?, status = ?, message = ?, date = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(
      labId, labName, patientId, patientName, title, tooth, cost, status, message, date, tid, String(orderId)
    ),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const row = res[0].results && res[0].results[0];
  if (!row) return null;
  const mapped = db.rowToLabOrder(row);
  mapped.allottedFiles = await getLabOrderAllottedFiles(d1, tid, orderId);
  return mapped;
}

async function updateLabOrderStatus(d1, tenantId, orderId, newStatus) {
  const tid = requireTenantId(tenantId);
  const res = await d1.batch([
    d1.prepare(`UPDATE lab_orders SET status = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(String(newStatus), tid, String(orderId)),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const row = res[0].results && res[0].results[0];
  if (!row) return null;
  const mapped = db.rowToLabOrder(row);
  mapped.allottedFiles = await getLabOrderAllottedFiles(d1, tid, orderId);
  return mapped;
}

async function deleteLabOrder(d1, tenantId, orderId) {
  const tid = requireTenantId(tenantId);
  const oid = String(orderId);
  await d1.batch([
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND lab_order_id = ?`).bind(tid, oid),
    d1.prepare(`DELETE FROM lab_orders WHERE tenant_id = ? AND id = ?`).bind(tid, oid),
    db.touchSavedAtStmt(d1, tid)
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
  stmts.push(db.touchSavedAtStmt(d1, tid));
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
    db.touchSavedAtStmt(d1, tid)
  ]);
  const changes = Number((res[0] && res[0].meta && res[0].meta.changes) || 0);
  if (changes === 0) return { ok: false, status: 404, error: 'Allotted file not found on this lab order.' };
  const allottedFiles = await getLabOrderAllottedFiles(d1, tid, oid);
  return { ok: true, orderId: oid, allottedFiles };
}

async function saveVital(d1, tenantId, pid, v, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO patient_vitals (tenant_id, id, patient_id, date, bp, pulse, temp, spo2, weight, height, recorded_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(v.id), String(pid), String(v.date), String(v.bp), String(v.pulse), String(v.temp), String(v.spo2), String(v.weight), String(v.height), String(v.recordedAt)
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_vitals WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(pid)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToVital) : null;
}

async function savePatientFile(d1, tenantId, pid, f, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(
      `INSERT INTO patient_files (
         tenant_id, id, patient_id, kind, date, title, file_name, notes, mime_type, uploaded_at,
         r2_key, thumb_r2_key, size_bytes, sha256, category, tooth
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(f.id), String(pid), String(f.kind || 'file'), String(f.date || ''), String(f.title || ''),
      String(f.fileName || ''), String(f.notes || ''), String(f.mimeType || 'application/octet-stream'),
      String(f.uploadedAt || ''), String(f.r2Key || ''), String(f.thumbR2Key || ''),
      Number(f.sizeBytes || 0), String(f.sha256 || ''), String(f.category || ''), String(f.tooth || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_files WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(pid)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToFile) : null;
}

async function deletePatientFile(d1, tenantId, fileId, r2Bucket = null) {
  const tid = requireTenantId(tenantId);
  const fid = String(fileId || '').trim();
  if (!fid) return { ok: false, status: 400, error: 'File ID is required.' };
  const row = await d1.prepare(
    `SELECT id, patient_id, r2_key, thumb_r2_key FROM patient_files WHERE tenant_id = ? AND id = ? LIMIT 1`
  ).bind(tid, fid).first();
  if (!row) return { ok: false, status: 404, error: 'File not found.' };

  await d1.batch([
    d1.prepare(`DELETE FROM lab_order_files WHERE tenant_id = ? AND file_id = ?`).bind(tid, fid),
    d1.prepare(`DELETE FROM patient_files WHERE tenant_id = ? AND id = ?`).bind(tid, fid),
    db.touchSavedAtStmt(d1, tid)
  ]);
  await db.deleteR2KeysSafe(r2Bucket, [row.r2_key, row.thumb_r2_key]);
  return { ok: true, id: String(row.id), patientId: String(row.patient_id || '') };
}

function buildCommunicationStmt(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(`INSERT INTO communications (tenant_id, id, patient_id, date, type, lang, recipient, recipient_ids_json, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
    tid, String(c.id), String(c.patientId || ''), String(c.date), String(c.type || 'SMS'), String(c.lang || ''),
    String(c.recipient || ''), JSON.stringify(c.recipientIds || []), String(c.message || ''), String(c.status || 'SMS Coming Soon (Saved Locally)')
  );
}

async function saveCommunication(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  await d1.batch([buildCommunicationStmt(d1, tid, c), db.touchSavedAtStmt(d1, tid)]);
}

function buildUpsertConsentStmt(d1, tenantId, pid, next) {
  const tid = requireTenantId(tenantId);
  return d1.prepare(
    `INSERT INTO patient_consents (tenant_id, patient_id, treatment_consent, photo_consent, sms_consent, email_consent, notes, email, email_sent_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(tenant_id, patient_id) DO UPDATE SET
       treatment_consent = excluded.treatment_consent,
       photo_consent = excluded.photo_consent,
       sms_consent = excluded.sms_consent,
       email_consent = excluded.email_consent,
       notes = excluded.notes,
       email = excluded.email,
       email_sent_at = excluded.email_sent_at,
       updated_at = excluded.updated_at`
  ).bind(
    tid,
    String(pid),
    next.treatmentConsent === undefined ? null : (next.treatmentConsent ? 1 : 0),
    next.photoConsent === undefined ? null : (next.photoConsent ? 1 : 0),
    next.smsConsent === undefined ? null : (next.smsConsent ? 1 : 0),
    next.emailConsent === undefined ? null : (next.emailConsent ? 1 : 0),
    String(next.notes || ''),
    String(next.email || ''),
    String(next.emailSentAt || ''),
    String(next.updatedAt || '')
  );
}

async function upsertConsent(d1, tenantId, pid, next) {
  const tid = requireTenantId(tenantId);
  await d1.batch([buildUpsertConsentStmt(d1, tid, pid, next), db.touchSavedAtStmt(d1, tid)]);
}

async function upsertConsentAndLog(d1, tenantId, pid, next, comm) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    buildUpsertConsentStmt(d1, tid, pid, next),
    buildCommunicationStmt(d1, tid, comm),
    db.touchSavedAtStmt(d1, tid)
  ]);
}

async function saveEstimate(d1, tenantId, est, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO patient_estimates (tenant_id, id, patient_id, name, total, active, items_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(est.id), String(est.patientId), String(est.name), Number(est.total || 0), est.active === false ? 0 : 1, JSON.stringify(est.items || []), String(est.createdAt || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(est.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToEstimate) : null;
}

async function activateEstimate(d1, tenantId, eid, active, fallbackPatient, env) {
  const tid = requireTenantId(tenantId);
  const updRes = await d1.batch([
    d1.prepare(`UPDATE patient_estimates SET active = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(active ? 1 : 0, tid, String(eid)),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const updatedRow = updRes[0].results && updRes[0].results[0];
  if (updatedRow) return db.rowToEstimate(updatedRow);
  if (eid && fallbackPatient) {
    const est = {
      id: String(eid),
      patientId: fallbackPatient.id,
      name: 'Treatment Estimate',
      total: 0,
      active,
      items: [],
      createdAt: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env))
    };
    await saveEstimate(d1, tid, est);
    return est;
  }
  return null;
}

async function deleteEstimate(d1, tenantId, eid) {
  const tid = requireTenantId(tenantId);
  if (!eid) return;
  await d1.batch([
    d1.prepare(`DELETE FROM patient_estimates WHERE tenant_id = ? AND id = ?`).bind(tid, String(eid)),
    db.touchSavedAtStmt(d1, tid)
  ]);
}

async function getBilledProcIdsForPatient(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  const billed = new Set();
  if (!pid) return billed;
  const res = await d1.prepare(
    `SELECT notes FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`
  ).bind(tid, pid).all();
  for (const r of (res.results || [])) {
    const m = String(r.notes || '').match(/\[procs:([^\]]+)\]/);
    if (m && m[1]) {
      for (const id of m[1].split(',')) {
        const clean = id.trim();
        if (clean) billed.add(clean);
      }
    }
  }
  return billed;
}

async function convertEstimateToBill(d1, tenantId, estimateId, env = null) {
  const tid = requireTenantId(tenantId);
  const eid = String(estimateId || '').trim();
  if (!eid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, eid).first();
  if (!row) return null;
  const est = db.rowToEstimate(row);
  if (est.active === false) {
    return { error: 'Estimate is already inactive or converted.' };
  }
  const amount = store.roundCurrency(Number(est.total || 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { error: 'Estimate amount must be greater than zero to convert to an invoice.' };
  }
  const bill = {
    id: db.newId(),
    billNo: `INV-${String(Date.now()).slice(-6)}`,
    date: store.formatDisplayDate(store.getClinicTodayDDMMYYYY(env)),
    title: est.name || 'Treatment Estimate',
    description: est.name || 'Treatment Estimate',
    amount,
    paid: 0,
    balance: amount,
    mode: 'Pending',
    notes: 'Converted from Estimate',
    invoiceType: 'op',
    status: 'Pending'
  };
  await saveBill(d1, tid, est.patientId, bill, false, env);
  await d1.batch([
    d1.prepare(`UPDATE patient_estimates SET active = 0 WHERE tenant_id = ? AND id = ?`).bind(tid, eid),
    db.touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, est.patientId);
  const pending = store.roundCurrency(bills.reduce((s, b) => s + (String(b.status || '').toLowerCase() === 'voided' ? 0 : Math.max(0, Number(b.balance || 0))), 0));
  return { bill, estimate: { ...est, active: false }, patientId: est.patientId, bills, pending };
}

async function addPatientMedicalConditions(d1, tenantId, pid, items, returnList = false) {
  const tid = requireTenantId(tenantId);
  if (!pid) return returnList ? [] : null;
  const stmts = items.map((item) =>
    d1.prepare(`INSERT OR IGNORE INTO patient_conditions (tenant_id, patient_id, condition_id, name, alert_level, flag) VALUES (?, ?, ?, ?, ?, ?)`).bind(
      tid, String(pid), String(item.id || ''), String(item.name), String(item.alertLevel || 'Medium'), String(item.flag || '')
    )
  );
  if (stmts.length) stmts.push(db.touchSavedAtStmt(d1, tid));
  if (returnList) stmts.push(d1.prepare(`SELECT condition_id, id, name, alert_level, flag FROM patient_conditions WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid ASC`).bind(tid, String(pid)));
  if (!stmts.length) return null;
  const res = await d1.batch(stmts);
  if (!returnList) return null;
  const last = res[res.length - 1];
  return (last.results || []).map((r) => ({ id: r.condition_id || String(r.id), name: String(r.name), alertLevel: String(r.alert_level || 'Medium'), flag: String(r.flag || '') }));
}

async function savePaymentRequest(d1, tenantId, reqRec, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO payment_requests (tenant_id, id, patient_id, date, amount, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(reqRec.id), String(reqRec.patientId), String(reqRec.date), Number(reqRec.amount || 0), String(reqRec.status), String(reqRec.notes || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM payment_requests WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(reqRec.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(db.rowToPaymentRequest) : null;
}

async function addWalletCredit(d1, tenantId, tx, returnState = false) {
  const tid = requireTenantId(tenantId);
  const delta = Number(tx.amount || 0);
  const stmts = [
    d1.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'walletBalance', CAST(? AS TEXT))
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = CAST(CAST(clinic_meta.value_json AS REAL) + ? AS TEXT)
       RETURNING value_json`
    ).bind(tid, delta, delta),
    d1.prepare(`INSERT INTO wallet_transactions (tenant_id, id, date, product, amount, type, status) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(tx.id), String(tx.date), String(tx.product), delta, String(tx.type), String(tx.status)
    ),
    db.touchSavedAtStmt(d1, tid)
  ];
  if (returnState) stmts.push(d1.prepare(`SELECT * FROM wallet_transactions WHERE tenant_id = ? ORDER BY rowid DESC`).bind(tid));
  const res = await d1.batch(stmts);
  const balRow = res[0].results && res[0].results[0];
  const walletBalance = balRow ? Number(balRow.value_json || 0) || 0 : delta;
  if (returnState) {
    return { walletBalance, transactions: (res[3].results || []).map(db.rowToWalletTx) };
  }
  return walletBalance;
}

async function saveSupportTicket(d1, tenantId, ticket) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    d1.prepare(`INSERT INTO support_tickets (tenant_id, id, date, name, email, subject, message, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(ticket.id), String(ticket.date), String(ticket.name), String(ticket.email), String(ticket.subject), String(ticket.message), String(ticket.status)
    ),
    db.touchSavedAtStmt(d1, tid)
  ]);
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
    db.touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COUNT(*) AS cnt FROM videos WHERE tenant_id = ?`).bind(tid)
  ]);
  return Number((res[2].results && res[2].results[0] && res[2].results[0].cnt) || 0);
}

async function deleteVideo(d1, tenantId, id, returnCount = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [];
  if (id) {
    stmts.push(d1.prepare(`DELETE FROM videos WHERE tenant_id = ? AND id = ?`).bind(tid, String(id)), db.touchSavedAtStmt(d1, tid));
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

async function saveDentalCondition(d1, tenantId, c) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    d1.prepare(`INSERT INTO dental_conditions (tenant_id, id, patient_id, consultation_id, arch, teeth, condition_id, condition_name, note, date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(c.id), String(c.patientId), String(c.consultationId || ''), String(c.arch || ''), String(c.teeth || ''),
      String(c.conditionId || ''), String(c.conditionName || ''), String(c.note || ''), String(c.date || '')
    ),
    db.touchSavedAtStmt(d1, tid)
  ]);
}

async function clearDentalConditions(d1, tenantId, pid) {
  const tid = requireTenantId(tenantId);
  await d1.batch([
    d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND patient_id = ?`).bind(tid, String(pid)),
    db.touchSavedAtStmt(d1, tid)
  ]);
}

async function deleteDentalCondition(d1, tenantId, condId, patientId = '') {
  const tid = requireTenantId(tenantId);
  const idStr = String(condId || '').trim();
  if (!idStr) return false;
  const pid = String(patientId || '').trim();
  const delStmt = pid
    ? d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND id = ? AND patient_id = ?`).bind(tid, idStr, pid)
    : d1.prepare(`DELETE FROM dental_conditions WHERE tenant_id = ? AND id = ?`).bind(tid, idStr);
  const res = await d1.batch([delStmt, db.touchSavedAtStmt(d1, tid)]);
  return Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
}

async function completeConsultation(d1, tenantId, rec, targetApptId, pid, env = null) {
  const tid = requireTenantId(tenantId);
  const normDate = store.normalizeDateDDMMYYYY(rec.date || store.getClinicTodayDDMMYYYY(env), env);
  const stmts = [
    d1.prepare(
      `INSERT INTO consultations (tenant_id, id, patient_id, patient_name, date, followup_date, select_chart, status, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         patient_id = CASE WHEN excluded.patient_id != '' THEN excluded.patient_id ELSE consultations.patient_id END,
         patient_name = CASE WHEN excluded.patient_name != '' THEN excluded.patient_name ELSE consultations.patient_name END,
         date = CASE WHEN excluded.date != '' THEN excluded.date ELSE consultations.date END,
         followup_date = excluded.followup_date,
         select_chart = CASE WHEN excluded.select_chart != '' THEN excluded.select_chart ELSE consultations.select_chart END,
         status = excluded.status,
         completed_at = excluded.completed_at`
    ).bind(
      tid, String(rec.id), String(rec.patientId || ''), String(rec.patientName || ''), normDate,
      String(rec.followupDate || ''), String(rec.selectChart || 'adult'), String(rec.status || 'Completed'), String(rec.completedAt || '')
    )
  ];
  if (pid) {
    const todayStr = store.getClinicTodayDDMMYYYY(env);
    let resolvedApptId = String(targetApptId || '').trim();
    if (!resolvedApptId) {
      const apptRows = await d1.prepare(
        `SELECT id, date, time, status FROM appointments
         WHERE tenant_id = ? AND patient_id = ?
           AND lower(status) NOT IN ('completed','cancelled','no-show','no show')
           AND (lower(status) = 'checked in' OR date = ?)
         ORDER BY CASE WHEN lower(status) = 'checked in' THEN 0 ELSE 1 END, rowid ASC`
      ).bind(tid, String(pid), todayStr).all();
      const sorted = (apptRows.results || []).slice().sort((a, b) => {
        const aChk = String(a.status || '').toLowerCase() === 'checked in' ? 0 : 1;
        const bChk = String(b.status || '').toLowerCase() === 'checked in' ? 0 : 1;
        if (aChk !== bChk) return aChk - bChk;
        return store.compareAppointmentsChronological(a, b);
      });
      if (sorted[0] && sorted[0].id) resolvedApptId = String(sorted[0].id);
    }
    if (resolvedApptId) {
      stmts.push(d1.prepare(`UPDATE appointments SET status = 'Completed' WHERE tenant_id = ? AND id = ? AND lower(status) != 'cancelled'`).bind(tid, resolvedApptId));
      stmts.push(d1.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND (appointment_id = ? OR (appointment_id = '' AND patient_id = ? AND checkin_date = ?))`).bind(tid, resolvedApptId, String(pid), todayStr));
    } else {
      stmts.push(d1.prepare(`DELETE FROM checkins WHERE tenant_id = ? AND patient_id = ? AND checkin_date = ? AND appointment_id = ''`).bind(tid, String(pid), todayStr));
    }
  }
  stmts.push(db.touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
}

async function reopenConsultation(d1, tenantId, { consultationId = '', patientId = '', appointmentId = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const cid = String(consultationId || '').trim();
  const pid = String(patientId || '').trim();
  const aid = String(appointmentId || '').trim();
  const todayStr = store.getClinicTodayDDMMYYYY(env);

  let row = null;
  if (cid) {
    row = await d1.prepare(`SELECT * FROM consultations WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, cid).first();
  }
  if (!row && pid) {
    row = await d1.prepare(
      `SELECT * FROM consultations WHERE tenant_id = ? AND patient_id = ? AND lower(status) = 'completed' ORDER BY completed_at DESC, rowid DESC LIMIT 1`
    ).bind(tid, pid).first();
  }

  const resolvedCid = row ? String(row.id) : cid;
  const resolvedPid = row ? String(row.patient_id || pid) : pid;

  let revertedApptId = '';
  let apptRow = null;
  if (aid) {
    apptRow = await d1.prepare(`SELECT * FROM appointments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, aid).first();
  } else if (resolvedPid) {
    apptRow = await d1.prepare(
      `SELECT * FROM appointments WHERE tenant_id = ? AND patient_id = ? AND date = ? AND lower(status) = 'completed' ORDER BY rowid DESC LIMIT 1`
    ).bind(tid, resolvedPid, todayStr).first();
  }

  if (!row && !apptRow) return null;

  const stmts = [];
  if (row) {
    stmts.push(
      d1.prepare(`UPDATE consultations SET status = 'In Progress', completed_at = '' WHERE tenant_id = ? AND id = ?`).bind(tid, resolvedCid)
    );
  }

  if (apptRow && String(apptRow.status || '').toLowerCase() === 'completed') {
    revertedApptId = String(apptRow.id);
    const nextApptStatus = String(apptRow.date || '') === todayStr ? 'Checked In' : 'Confirmed';
    stmts.push(
      d1.prepare(`UPDATE appointments SET status = ? WHERE tenant_id = ? AND id = ?`).bind(nextApptStatus, tid, revertedApptId)
    );
    if (nextApptStatus === 'Checked In' && String(apptRow.patient_id || resolvedPid)) {
      const targetPid = String(apptRow.patient_id || resolvedPid);
      stmts.push(
        d1.prepare(
          `INSERT OR IGNORE INTO checkins (tenant_id, check_in_id, patient_id, patient_name, mobile, doctor_id, doctor_name, time, consultation_code, appointment_id, checkin_date)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        ).bind(
          tid, `reopen-${db.newId()}`, targetPid,
          String(apptRow.title || (row && row.patient_name) || 'Patient'),
          String(apptRow.mobile || ''),
          String(apptRow.doctor_id || ''),
          String(apptRow.doctor_name || ''),
          String(apptRow.time || ''),
          String(apptRow.consultation_code || 'dental'),
          revertedApptId,
          todayStr
        )
      );
    }
  }

  stmts.push(db.touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  return {
    consultationId: resolvedCid,
    patientId: resolvedPid,
    appointmentId: revertedApptId,
    status: 'In Progress'
  };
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
    const obj = db.safeJsonParse(row.data_json, null);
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
    const items = db.safeJsonParse(row.items_json, []);
    const newItems = Array.isArray(items)
      ? items.map((it) => (it && typeof it === 'object' && it.cost !== undefined
        ? { ...it, cost: store.roundForCurrency(Number(it.cost || 0) * r, to) }
        : it))
      : [];
    stmts.push(d1.prepare(`UPDATE patient_estimates SET total = ?, items_json = ? WHERE tenant_id = ? AND id = ?`).bind(newTotal, JSON.stringify(newItems), tid, String(row.id)));
  }

  stmts.push(db.touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  return { converted: true, rate: r };
}

module.exports = {
  saveSettingsEntry,
  updateSettingsEntry,
  deleteSettingsEntry,
  saveExpense,
  updateExpense,
  deleteExpense,
  saveInventory,
  updateInventory,
  deleteInventory,
  saveClinicalExam,
  saveProcedure,
  updateProcedure,
  deleteProcedure,
  savePrescription,
  updatePrescription,
  deletePrescription,
  saveBill,
  editBill,
  voidBill,
  addBillPayment,
  editBillPayment,
  deleteBillPayment,
  deleteBill,
  getBillsWithPaymentsForPatient,
  updateBillRecord,
  payPatientBills,
  saveNote,
  saveArchNoteAndCondition,
  deleteArchNote,
  saveLabOrder,
  updateLabOrder,
  updateLabOrderStatus,
  deleteLabOrder,
  getLabOrderAllottedFiles,
  validatePatientFileIds,
  syncLabOrderFiles,
  unallotLabOrderFile,
  saveVital,
  savePatientFile,
  deletePatientFile,
  saveCommunication,
  upsertConsent,
  upsertConsentAndLog,
  saveEstimate,
  activateEstimate,
  deleteEstimate,
  convertEstimateToBill,
  getBilledProcIdsForPatient,
  addPatientMedicalConditions,
  savePaymentRequest,
  addWalletCredit,
  saveSupportTicket,
  upsertVideo,
  deleteVideo,
  saveDentalCondition,
  clearDentalConditions,
  deleteDentalCondition,
  completeConsultation,
  reopenConsultation,
  convertTenantCurrencyAmounts
};
