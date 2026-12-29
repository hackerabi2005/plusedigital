const store = require('../../lib/store');
const {
  RESOLVED_PID_SQL,
  requireTenantId,
  newId,
  nextSeq,
  cleanRawPid,
  safeJsonParse,
  touchSavedAtStmt
} = require('./core');
const {
  rowToBill,
  rowToBillPayment,
  attachPaymentsToBills,
  rowToEstimate,
  rowToPaymentRequest
} = require('./mappers');

const DEFAULT_BILLING_SETTINGS = {
  taxEnabled: false,
  taxType: 'cgst_sgst',
  taxRate: 0,
  cgstRate: 0,
  sgstRate: 0,
  igstRate: 0,
  gstin: '',
  upiId: '',
  bankDetails: '',
  invoiceTerms: '',
  defaultDueDays: 0,
  invoicePrefix: 'INV'
};

function normalizeBillingSettings(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const taxEnabled = src.taxEnabled === true || src.taxEnabled === 1 || String(src.taxEnabled || '').toLowerCase() === 'true' || String(src.taxEnabled || '') === '1';
  const taxType = String(src.taxType || '').toLowerCase() === 'igst' ? 'igst' : 'cgst_sgst';
  const parsedRate = Number(src.taxRate);
  const taxRate = Number.isFinite(parsedRate) && parsedRate > 0 ? Math.min(28, store.roundCurrency(parsedRate)) : 0;
  const effRate = taxEnabled ? taxRate : 0;
  const cgstRate = taxType === 'cgst_sgst' ? store.roundCurrency(effRate / 2) : 0;
  const sgstRate = taxType === 'cgst_sgst' ? store.roundCurrency(Math.max(0, effRate - cgstRate)) : 0;
  const igstRate = taxType === 'igst' ? effRate : 0;
  const rawDueDays = Math.floor(Number(src.defaultDueDays));
  const defaultDueDays = Number.isFinite(rawDueDays) && rawDueDays > 0 ? Math.min(365, rawDueDays) : 0;
  const rawPrefix = String(src.invoicePrefix || 'INV').replace(/[^A-Za-z0-9-]/g, '').toUpperCase().slice(0, 12);
  return {
    taxEnabled: Boolean(taxEnabled && taxRate > 0),
    taxType,
    taxRate,
    cgstRate,
    sgstRate,
    igstRate,
    gstin: String(src.gstin || '').trim().toUpperCase().slice(0, 30),
    upiId: String(src.upiId || '').trim().slice(0, 100),
    bankDetails: String(src.bankDetails || '').trim().slice(0, 300),
    invoiceTerms: String(src.invoiceTerms || '').trim().slice(0, 400),
    defaultDueDays,
    invoicePrefix: rawPrefix || 'INV'
  };
}

function computeInvoiceTax({ subtotal = 0, discountAmount = 0, taxEnabled = false, taxType = 'cgst_sgst', taxRate = 0, placeOfSupply = '', clinicState = '' } = {}) {
  const safeSub = store.roundCurrency(Math.max(0, Number(subtotal || 0)));
  const safeDisc = store.roundCurrency(Math.min(safeSub, Math.max(0, Number(discountAmount || 0))));
  const taxableAmount = store.roundCurrency(Math.max(0, safeSub - safeDisc));
  const rate = taxEnabled ? Math.min(28, Math.max(0, store.roundCurrency(Number(taxRate || 0)))) : 0;
  if (!taxEnabled || rate <= 0 || taxableAmount <= 0) {
    return {
      subtotal: safeSub,
      discountAmount: safeDisc,
      taxableAmount,
      taxRate: 0,
      taxType: 'none',
      components: [],
      totalTax: 0,
      total: taxableAmount
    };
  }
  const pos = String(placeOfSupply || '').trim().toLowerCase();
  const cs = String(clinicState || '').trim().toLowerCase();
  const interState = String(taxType || '').toLowerCase() === 'igst' || (Boolean(pos) && Boolean(cs) && pos !== cs);
  let components;
  if (interState) {
    components = [{
      code: 'IGST',
      label: 'IGST',
      rate,
      amount: store.roundCurrency((taxableAmount * rate) / 100)
    }];
  } else {
    const cgstRate = store.roundCurrency(rate / 2);
    const sgstRate = store.roundCurrency(Math.max(0, rate - cgstRate));
    components = [
      { code: 'CGST', label: 'CGST', rate: cgstRate, amount: store.roundCurrency((taxableAmount * cgstRate) / 100) },
      { code: 'SGST', label: 'SGST', rate: sgstRate, amount: store.roundCurrency((taxableAmount * sgstRate) / 100) }
    ];
  }
  const totalTax = store.roundCurrency(components.reduce((sum, c) => sum + c.amount, 0));
  return {
    subtotal: safeSub,
    discountAmount: safeDisc,
    taxableAmount,
    taxRate: rate,
    taxType: interState ? 'igst' : 'cgst_sgst',
    components,
    totalTax,
    total: store.roundCurrency(taxableAmount + totalTax)
  };
}

async function getBillingSettings(d1, tenantId) {
  const tid = requireTenantId(tenantId);
  const row = await d1.prepare(
    `SELECT value_json FROM clinic_meta WHERE tenant_id = ? AND key = 'billing_settings' LIMIT 1`
  ).bind(tid).first();
  if (!row || !row.value_json) return { ...DEFAULT_BILLING_SETTINGS };
  return normalizeBillingSettings(safeJsonParse(row.value_json, DEFAULT_BILLING_SETTINGS));
}

async function saveBillingSettings(d1, tenantId, input) {
  const tid = requireTenantId(tenantId);
  const current = await getBillingSettings(d1, tid);
  const next = normalizeBillingSettings({ ...current, ...(input && typeof input === 'object' ? input : {}) });
  await d1.batch([
    d1.prepare(
      `INSERT INTO clinic_meta (tenant_id, key, value_json) VALUES (?, 'billing_settings', ?)
       ON CONFLICT(tenant_id, key) DO UPDATE SET value_json = excluded.value_json`
    ).bind(tid, JSON.stringify(next)),
    touchSavedAtStmt(d1, tid)
  ]);
  return next;
}

function enrichBillRow(r) {
  const base = rowToBill(r);
  const rawSub = r && r.subtotal !== undefined && r.subtotal !== null && r.subtotal !== '' ? Number(r.subtotal) : base.amount;
  const subtotal = Number.isFinite(rawSub) && rawSub >= 0 ? store.roundCurrency(rawSub) : base.amount;
  const discountAmount = store.roundCurrency(Math.max(0, Number((r && r.discount_amount) || 0)));
  const taxRate = store.roundCurrency(Math.max(0, Number((r && r.tax_rate) || 0)));
  const parsedTax = r && r.tax_components_json ? safeJsonParse(r.tax_components_json, {}) : {};
  const taxComponents = (parsedTax && typeof parsedTax === 'object') ? parsedTax : {};
  return {
    ...base,
    subtotal,
    discountAmount,
    taxRate,
    taxComponents,
    dueDate: String((r && r.due_date) || ''),
    terms: String((r && r.terms) || '')
  };
}

function enrichPaymentRow(r) {
  const base = rowToBillPayment(r);
  const refundAmount = store.roundCurrency(Math.max(0, Number((r && r.refund_amount) || 0)));
  const netAmount = store.roundCurrency(Math.max(0, base.amount - refundAmount));
  return {
    ...base,
    refundAmount,
    refundReason: String((r && r.refund_reason) || ''),
    refundedAt: String((r && r.refunded_at) || ''),
    netAmount
  };
}

async function getBillsWithPaymentsForPatient(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId);
  const res = await d1.batch([
    d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid),
    d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid)
  ]);
  const bills = (res[0].results || []).map(enrichBillRow);
  const payments = (res[1].results || []).map(enrichPaymentRow);
  return attachPaymentsToBills(bills, payments);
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
  const payments = (payRes.results || []).map(enrichPaymentRow);
  if (String(row.status || '').toLowerCase() === 'voided') {
    const pendRes = await d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id)).first();
    return {
      patientId: String(row.patient_id),
      bill: { ...enrichBillRow(row), payments },
      payments,
      pending: store.roundCurrency(pendRes ? pendRes.pending : 0)
    };
  }
  const amount = store.roundCurrency(Math.max(0, Number(row.amount || 0)));
  const paidRaw = payments.reduce((sum, p) => sum + store.roundCurrency(Math.max(0, p.netAmount)), 0);
  const paid = store.roundCurrency(Math.min(amount, paidRaw));
  const balance = store.roundCurrency(Math.max(0, amount - paid));
  const status = balance <= 0 ? 'Paid' : (paid > 0 ? 'Partial' : 'Pending');
  const latestMode = (payments[0] && payments[0].mode) || (balance > 0 ? 'Pending' : (row.mode || 'UPI / GPay'));

  const upd = await d1.batch([
    d1.prepare(`UPDATE patient_bills SET paid = ?, balance = ?, status = ?, mode = ? WHERE tenant_id = ? AND id = ?`).bind(paid, balance, status, latestMode, tid, bid),
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id))
  ]);
  const pendRow = upd[2].results && upd[2].results[0];
  const updatedBill = { ...enrichBillRow({ ...row, amount, paid, balance, status, mode: latestMode }), payments };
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
  const subtotal = bill.subtotal !== undefined && bill.subtotal !== null ? store.roundCurrency(Math.max(0, Number(bill.subtotal))) : amount;
  const discountAmount = store.roundCurrency(Math.max(0, Number(bill.discountAmount || 0)));
  const taxRate = store.roundCurrency(Math.max(0, Number(bill.taxRate || 0)));
  const taxComponentsJson = typeof bill.taxComponents === 'string'
    ? bill.taxComponents
    : JSON.stringify(bill.taxComponents && typeof bill.taxComponents === 'object' ? bill.taxComponents : {});
  const dueDate = String(bill.dueDate || '');
  const terms = String(bill.terms || '');
  const stmts = [
    d1.prepare(
      `INSERT INTO patient_bills (tenant_id, id, patient_id, bill_no, date, title, description, amount, paid, balance, mode, notes, invoice_type, status, subtotal, discount_amount, tax_rate, tax_components_json, due_date, terms)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(bill.id), String(patientId), String(bill.billNo || ''), String(bill.date), String(bill.title),
      String(bill.description || bill.title), amount, paid,
      balance, String(bill.mode || ''), String(bill.notes || ''),
      String(bill.invoiceType || 'op'), status,
      subtotal, discountAmount, taxRate, taxComponentsJson, dueDate, terms
    )
  ];
  if (paid > 0) {
    stmts.push(
      d1.prepare(
        `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      ).bind(
        tid, `pay-${newId()}`, String(bill.id), String(patientId), payDate, paid,
        String(bill.mode || 'UPI / GPay'), 'Initial payment', new Date().toISOString()
      )
    );
  }
  stmts.push(touchSavedAtStmt(d1, tid));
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
        tid, `pay-legacy-${newId()}`,
        String(billRow.date || store.getClinicTodayDDMMYYYY(env)),
        store.roundCurrency(billRow.paid), String(billRow.mode || 'UPI / GPay'), 'Previous payment', new Date().toISOString(),
        tid, String(billRow.id)
      )
    );
  }

  const payId = `pay-${newId()}`;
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
  await d1.batch([touchSavedAtStmt(d1, tid)]);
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
  const existingRefund = store.roundCurrency(Math.max(0, Number(row.refund_amount || 0)));
  if (amount !== undefined) {
    const rawNext = Number(amount);
    if (!Number.isFinite(rawNext) || rawNext <= 0) {
      return { error: 'Payment amount must be greater than zero.' };
    }
    nextAmt = store.roundCurrency(rawNext);
    if (nextAmt < existingRefund) {
      return { error: `Payment amount cannot be less than already refunded amount (${existingRefund}).` };
    }
    const otherRes = await d1.prepare(
      `SELECT COALESCE(SUM(MAX(0, amount - COALESCE(refund_amount, 0))), 0) AS other_paid FROM bill_payments WHERE tenant_id = ? AND bill_id = ? AND id != ?`
    ).bind(tid, String(row.bill_id), pid).first();
    const otherPaid = store.roundCurrency(Number((otherRes && otherRes.other_paid) || 0));
    const maxAllowed = store.roundCurrency(Math.max(0, Number(billRow.amount || 0) - otherPaid + existingRefund));
    if (nextAmt > maxAllowed) {
      return { error: `Edited payment (${nextAmt}) exceeds remaining invoice allowance (${maxAllowed}).` };
    }
  }
  const nextMode = mode !== undefined ? String(mode || row.mode) : String(row.mode);
  const nextNotes = notes !== undefined ? String(notes || '') : String(row.notes || '');
  const nextDate = date !== undefined && String(date).trim() ? store.normalizeDateDDMMYYYY(date, env) : String(row.date || '');
  await d1.batch([
    d1.prepare(`UPDATE bill_payments SET amount = ?, mode = ?, notes = ?, date = ? WHERE tenant_id = ? AND id = ?`).bind(nextAmt, nextMode, nextNotes, nextDate, tid, pid),
    touchSavedAtStmt(d1, tid)
  ]);
  const recomputed = await recomputeBillFromPayments(d1, tid, row.bill_id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  return { ...recomputed, paymentId: pid, bills };
}

async function editBill(d1, tenantId, billId, { title, amount, notes, dueDate, terms } = {}) {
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
  const nextDueDate = dueDate !== undefined ? String(dueDate || '').trim() : String(row.due_date || '');
  const nextTerms = terms !== undefined ? String(terms || '').trim() : String(row.terms || '');
  const payRes = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND bill_id = ? ORDER BY rowid DESC`).bind(tid, String(row.id)).all();
  const payments = (payRes.results || []).map(enrichPaymentRow);
  const paidBase = store.roundCurrency(payments.length
    ? payments.reduce((sum, p) => sum + store.roundCurrency(Math.max(0, p.netAmount)), 0)
    : store.roundCurrency(Math.max(0, Number(row.paid || 0))));
  if (nextAmount < paidBase) {
    return { error: `Invoice total cannot be less than already collected amount (${paidBase}).` };
  }
  const nextPaid = paidBase;
  const nextBalance = store.roundCurrency(Math.max(0, nextAmount - nextPaid));
  const nextStatus = nextBalance <= 0 ? 'Paid' : (nextPaid > 0 ? 'Partial' : 'Pending');

  await d1.batch([
    d1.prepare(`UPDATE patient_bills SET title = ?, description = ?, amount = ?, paid = ?, balance = ?, status = ?, notes = ?, due_date = ?, terms = ? WHERE tenant_id = ? AND id = ?`).bind(
      nextTitle, nextTitle, nextAmount, nextPaid, nextBalance, nextStatus, nextNotes, nextDueDate, nextTerms, tid, String(row.id)
    ),
    touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const updated = bills.find((b) => String(b.id) === String(row.id)) || enrichBillRow({ ...row, title: nextTitle, description: nextTitle, amount: nextAmount, paid: nextPaid, balance: nextBalance, status: nextStatus, notes: nextNotes, due_date: nextDueDate, terms: nextTerms });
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
    touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const updated = bills.find((b) => String(b.id) === String(row.id)) || enrichBillRow({ ...row, status: 'Voided', balance: 0, void_reason: voidReason, voided_at: voidedAt });
  return { patientId: String(row.patient_id), bill: updated, bills, pending };
}

async function refundBillPayment(d1, tenantId, paymentId, { amount, reason = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const pid = String(paymentId || '').trim();
  if (!pid) return null;
  const row = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, pid).first();
  if (!row) return null;
  const billRow = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, String(row.bill_id)).first();
  if (!billRow) return null;
  if (String(billRow.status || '').toLowerCase() === 'voided') {
    return { error: 'Cannot refund a payment on a voided invoice.' };
  }
  const rawAmt = Number(amount);
  if (!Number.isFinite(rawAmt) || rawAmt <= 0) {
    return { error: 'Refund amount must be greater than zero.' };
  }
  const refundAmt = store.roundCurrency(rawAmt);
  const payTotal = store.roundCurrency(Math.max(0, Number(row.amount || 0)));
  const alreadyRefunded = store.roundCurrency(Math.max(0, Number(row.refund_amount || 0)));
  const maxRefundable = store.roundCurrency(Math.max(0, payTotal - alreadyRefunded));
  if (maxRefundable <= 0) {
    return { error: 'This payment has already been fully refunded.' };
  }
  if (refundAmt > maxRefundable) {
    return { error: `Refund amount (${refundAmt}) exceeds remaining refundable amount (${maxRefundable}).` };
  }
  const cleanReason = String(reason || '').trim().slice(0, 240);
  const prevReason = String(row.refund_reason || '').trim();
  const nextReason = cleanReason
    ? (prevReason && prevReason !== cleanReason ? `${prevReason}; ${cleanReason}`.slice(0, 300) : cleanReason)
    : prevReason;
  const refundedAt = new Date().toISOString();
  const updRes = await d1.batch([
    d1.prepare(
      `UPDATE bill_payments
       SET refund_amount = ROUND(COALESCE(refund_amount, 0) + ?, 2),
           refund_reason = ?,
           refunded_at = ?
       WHERE tenant_id = ? AND id = ?
         AND ROUND(amount - COALESCE(refund_amount, 0), 2) >= ROUND(?, 2)`
    ).bind(refundAmt, nextReason, refundedAt, tid, pid, refundAmt),
    touchSavedAtStmt(d1, tid)
  ]);
  const changed = Number((updRes[0] && updRes[0].meta && updRes[0].meta.changes) || 0);
  if (changed === 0) {
    return { error: 'Refund exceeds remaining refundable amount.' };
  }
  const recomputed = await recomputeBillFromPayments(d1, tid, row.bill_id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  return {
    ...recomputed,
    paymentId: pid,
    refundAmount: refundAmt,
    totalRefunded: store.roundCurrency(alreadyRefunded + refundAmt),
    bills
  };
}

async function deleteBillPayment(d1, tenantId, paymentId) {
  const tid = requireTenantId(tenantId);
  const pid = String(paymentId || '').trim();
  if (!pid) return null;
  const row = await d1.prepare(`SELECT * FROM bill_payments WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, pid).first();
  if (!row) return null;
  await d1.batch([
    d1.prepare(`DELETE FROM bill_payments WHERE tenant_id = ? AND id = ?`).bind(tid, pid),
    touchSavedAtStmt(d1, tid)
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
    touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  const pending = store.roundCurrency(bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided').reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  return { patientId: String(row.patient_id), deletedBillId: String(row.id), bills, pending };
}

async function updateBillRecord(d1, tenantId, billId, rawOwnerPid, params, env = null) {
  const tid = requireTenantId(tenantId);
  const cleanedPid = cleanRawPid(rawOwnerPid);
  let row = null;
  if (cleanedPid && billId) {
    row = await d1.prepare(
      `SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} AND (id = ? OR bill_no = ?) LIMIT 1`
    ).bind(tid, tid, cleanedPid, cleanedPid, billId, billId).first();
  } else if (cleanedPid) {
    row = await d1.prepare(
      `SELECT * FROM patient_bills WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} ORDER BY rowid DESC LIMIT 1`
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
          tid, `pay-legacy-${newId()}`, String(row.id), String(row.patient_id), String(row.date || store.getClinicTodayDDMMYYYY(env)), prevPaid, String(row.mode || 'UPI / GPay'), 'Previous payment', new Date().toISOString()
        )
      );
    }
    stmts.push(
      d1.prepare(`INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
        tid, `pay-${newId()}`, String(row.id), String(row.patient_id), store.getClinicTodayDDMMYYYY(env), deltaPaid, mode || 'UPI / GPay', 'Payment update', new Date().toISOString()
      )
    );
  }
  stmts.push(
    touchSavedAtStmt(d1, tid),
    d1.prepare(`SELECT COALESCE(SUM(MAX(0, balance)), 0) AS pending FROM patient_bills WHERE tenant_id = ? AND patient_id = ? AND lower(status) != 'voided'`).bind(tid, String(row.patient_id))
  );
  const res = await d1.batch(stmts);
  const updated = enrichBillRow({ ...row, title, description: title, amount, paid, balance, mode, status });
  const pendRes = res[res.length - 1];
  const pendRow = pendRes.results && pendRes.results[0];
  return { patientId: String(row.patient_id), bill: updated, pending: store.roundCurrency(pendRow ? pendRow.pending : 0) };
}

async function payPatientBills(d1, tenantId, rawPid, amt, mode = 'UPI / GPay', env = null) {
  const tid = requireTenantId(tenantId);
  const cleanedPid = cleanRawPid(rawPid);
  const payTotal = store.roundCurrency(Math.max(0, Number(amt || 0)));
  if (!cleanedPid || payTotal <= 0) return;
  const rows = await d1.prepare(
    `SELECT id, patient_id, date, paid, balance, mode FROM patient_bills WHERE tenant_id = ? AND patient_id = ${RESOLVED_PID_SQL} AND balance > 0 AND lower(status) != 'voided' ORDER BY rowid ASC`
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
        tid, `pay-${newId()}`, String(r.id), String(r.patient_id), payDate, take, String(mode || r.mode || 'UPI / GPay'), 'Payment recorded', new Date().toISOString()
      )
    );
  }
  if (stmts.length) {
    stmts.push(touchSavedAtStmt(d1, tid));
    await d1.batch(stmts);
  }
}

const ESTIMATE_STATUSES = ['Proposed', 'Accepted', 'In Progress', 'Completed'];
const ESTIMATE_ITEM_STATUSES = ['Planned', 'In Progress', 'Completed'];

function normalizeEstimateStatus(raw, fallback = 'Proposed') {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'accepted') return 'Accepted';
  if (s === 'in progress' || s === 'in_progress' || s === 'inprogress') return 'In Progress';
  if (s === 'completed' || s === 'done') return 'Completed';
  if (s === 'proposed') return 'Proposed';
  return fallback;
}

function normalizeEstimateItemStatus(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'in progress' || s === 'in_progress' || s === 'inprogress') return 'In Progress';
  if (s === 'completed' || s === 'done') return 'Completed';
  return 'Planned';
}

function normalizeEstimateItems(rawItems) {
  const arr = Array.isArray(rawItems) ? rawItems : [];
  return arr.slice(0, 50).map((it, idx) => {
    if (typeof it === 'string') {
      const nm = it.trim().slice(0, 160);
      return nm ? { id: `ph-${idx + 1}`, phase: `Phase ${idx + 1}`, name: nm, teeth: '', cost: 0, status: 'Planned' } : null;
    }
    if (!it || typeof it !== 'object') return null;
    const name = String(it.name || it.treatment || it.title || '').trim().slice(0, 160);
    if (!name) return null;
    const costNum = Number(it.cost ?? it.estimatedCost ?? it.amount ?? 0);
    return {
      id: String(it.id || `ph-${idx + 1}`).trim().slice(0, 60) || `ph-${idx + 1}`,
      phase: String(it.phase || `Phase ${idx + 1}`).trim().slice(0, 40) || `Phase ${idx + 1}`,
      name,
      teeth: String(it.teeth || it.tooth || '').trim().slice(0, 40),
      cost: Number.isFinite(costNum) && costNum >= 0 ? store.roundCurrency(Math.min(100000000, costNum)) : 0,
      status: normalizeEstimateItemStatus(it.status)
    };
  }).filter(Boolean);
}

function enrichEstimateRow(r) {
  const base = rowToEstimate(r);
  return {
    ...base,
    items: normalizeEstimateItems(base.items),
    status: normalizeEstimateStatus(r && r.status, 'Proposed'),
    acceptedAt: String((r && r.accepted_at) || '')
  };
}

async function getEstimatesForPatient(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  if (!pid) return [];
  const res = await d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, pid).all();
  return (res.results || []).map(enrichEstimateRow);
}

async function saveEstimate(d1, tenantId, est, returnList = false) {
  const tid = requireTenantId(tenantId);
  const items = normalizeEstimateItems(est.items);
  const status = normalizeEstimateStatus(est.status, 'Proposed');
  const acceptedAt = String(est.acceptedAt || '');
  const stmts = [
    d1.prepare(`INSERT INTO patient_estimates (tenant_id, id, patient_id, name, total, active, items_json, created_at, status, accepted_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(est.id), String(est.patientId), String(est.name), Number(est.total || 0), est.active === false ? 0 : 1, JSON.stringify(items), String(est.createdAt || ''), status, acceptedAt
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(est.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(enrichEstimateRow) : null;
}

async function updateEstimate(d1, tenantId, estimateId, { name, total, status, items, active } = {}) {
  const tid = requireTenantId(tenantId);
  const eid = String(estimateId || '').trim();
  if (!eid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, eid).first();
  if (!row) return null;
  const current = enrichEstimateRow(row);
  const nextName = name !== undefined ? (String(name || '').trim().slice(0, 160) || current.name) : current.name;
  const nextItems = items !== undefined ? normalizeEstimateItems(items) : current.items;
  let nextTotal = current.total;
  if (total !== undefined && total !== null && String(total).trim() !== '') {
    const rawT = Number(total);
    if (!Number.isFinite(rawT) || rawT < 0 || rawT > 100000000) {
      return { error: 'Estimated cost must be a valid non-negative number.' };
    }
    nextTotal = store.roundCurrency(rawT);
  } else if (items !== undefined && nextItems.length > 0) {
    const sumItems = store.roundCurrency(nextItems.reduce((s, it) => s + Math.max(0, Number(it.cost || 0)), 0));
    if (sumItems > 0) nextTotal = sumItems;
  }
  let nextStatus = current.status;
  if (status !== undefined && String(status).trim() !== '') {
    nextStatus = normalizeEstimateStatus(status, current.status);
  } else if (items !== undefined && nextItems.length > 0) {
    const doneCnt = nextItems.filter((it) => it.status === 'Completed').length;
    const activeCnt = nextItems.filter((it) => it.status === 'In Progress' || it.status === 'Completed').length;
    if (doneCnt === nextItems.length) nextStatus = 'Completed';
    else if (activeCnt > 0 && current.status === 'Proposed') nextStatus = 'In Progress';
    else if (activeCnt > 0) nextStatus = 'In Progress';
  }
  let nextAcceptedAt = current.acceptedAt;
  if (nextStatus !== 'Proposed' && !nextAcceptedAt) {
    nextAcceptedAt = new Date().toISOString();
  } else if (nextStatus === 'Proposed' && status !== undefined) {
    nextAcceptedAt = '';
  }
  const nextActive = active !== undefined ? (active ? 1 : 0) : (current.active === false ? 0 : 1);
  await d1.batch([
    d1.prepare(
      `UPDATE patient_estimates
       SET name = ?, total = ?, active = ?, items_json = ?, status = ?, accepted_at = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(nextName, nextTotal, nextActive, JSON.stringify(nextItems), nextStatus, nextAcceptedAt, tid, eid),
    touchSavedAtStmt(d1, tid)
  ]);
  const all = await getEstimatesForPatient(d1, tid, row.patient_id);
  const updated = all.find((e) => String(e.id) === eid) || enrichEstimateRow({
    ...row,
    name: nextName,
    total: nextTotal,
    active: nextActive,
    items_json: JSON.stringify(nextItems),
    status: nextStatus,
    accepted_at: nextAcceptedAt
  });
  return { patientId: String(row.patient_id), estimate: updated, items: all };
}

async function activateEstimate(d1, tenantId, eid, active, fallbackPatient, env) {
  const tid = requireTenantId(tenantId);
  const updRes = await d1.batch([
    d1.prepare(`UPDATE patient_estimates SET active = ? WHERE tenant_id = ? AND id = ? RETURNING *`).bind(active ? 1 : 0, tid, String(eid)),
    touchSavedAtStmt(d1, tid)
  ]);
  const updatedRow = updRes[0].results && updRes[0].results[0];
  if (updatedRow) return enrichEstimateRow(updatedRow);
  if (eid && fallbackPatient) {
    const est = {
      id: String(eid),
      patientId: fallbackPatient.id,
      name: 'Treatment Estimate',
      total: 0,
      active,
      items: [],
      status: 'Proposed',
      acceptedAt: '',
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
    touchSavedAtStmt(d1, tid)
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

async function convertEstimateToBill(d1, tenantId, estimateId, env = null, opts = {}) {
  const tid = requireTenantId(tenantId);
  const eid = String(estimateId || '').trim();
  if (!eid) return null;
  const row = await d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, eid).first();
  if (!row) return null;
  const est = enrichEstimateRow(row);
  if (est.active === false) {
    return { error: 'Estimate is already inactive or converted.' };
  }
  const baseSubtotal = store.roundCurrency(Number(est.total || 0));
  if (!Number.isFinite(baseSubtotal) || baseSubtotal <= 0) {
    return { error: 'Estimate amount must be greater than zero to convert to an invoice.' };
  }
  const billingSettings = await getBillingSettings(d1, tid);
  const useTax = Boolean(billingSettings.taxEnabled && Number(billingSettings.taxRate || 0) > 0);
  const taxRes = computeInvoiceTax({
    subtotal: baseSubtotal,
    discountAmount: 0,
    taxEnabled: useTax,
    taxType: billingSettings.taxType || 'cgst_sgst',
    taxRate: useTax ? Number(billingSettings.taxRate || 0) : 0,
    clinicState: String((opts && opts.clinicState) || '')
  });
  const invSeq = await nextSeq(d1, tid, 'invoice_no', 1000);
  const billNo = `${billingSettings.invoicePrefix || 'INV'}-${invSeq}`;
  const todayDDMMYYYY = store.getClinicTodayDDMMYYYY(env);
  let dueDate = '';
  const dueDays = Number(billingSettings.defaultDueDays || 0);
  if (dueDays > 0) {
    const dt = store.parseDDMMYYYY(todayDDMMYYYY);
    if (dt && !Number.isNaN(dt.getTime())) {
      const dueDt = new Date(Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate() + Math.floor(dueDays)));
      dueDate = `${String(dueDt.getUTCDate()).padStart(2, '0')}/${String(dueDt.getUTCMonth() + 1).padStart(2, '0')}/${dueDt.getUTCFullYear()}`;
    }
  }
  const amount = taxRes.total;
  const bill = {
    id: newId(),
    billNo,
    date: store.formatDisplayDate(todayDDMMYYYY),
    title: est.name || 'Treatment Estimate',
    description: est.name || 'Treatment Estimate',
    amount,
    paid: 0,
    balance: amount,
    mode: 'Pending',
    notes: 'Converted from Estimate',
    invoiceType: 'op',
    status: 'Pending',
    subtotal: taxRes.subtotal,
    discountAmount: taxRes.discountAmount,
    taxRate: taxRes.taxRate,
    taxComponents: {
      type: taxRes.taxType,
      taxableAmount: taxRes.taxableAmount,
      totalTax: taxRes.totalTax,
      components: taxRes.components
    },
    dueDate,
    terms: String(billingSettings.invoiceTerms || '')
  };
  await saveBill(d1, tid, est.patientId, bill, false, env);
  await d1.batch([
    d1.prepare(`UPDATE patient_estimates SET active = 0 WHERE tenant_id = ? AND id = ?`).bind(tid, eid),
    touchSavedAtStmt(d1, tid)
  ]);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, est.patientId);
  const pending = store.roundCurrency(bills.reduce((s, b) => s + (String(b.status || '').toLowerCase() === 'voided' ? 0 : Math.max(0, Number(b.balance || 0))), 0));
  return { bill, estimate: { ...est, active: false }, patientId: est.patientId, bills, pending };
}

async function savePaymentRequest(d1, tenantId, reqRec, returnList = false) {
  const tid = requireTenantId(tenantId);
  const stmts = [
    d1.prepare(`INSERT INTO payment_requests (tenant_id, id, patient_id, date, amount, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(reqRec.id), String(reqRec.patientId), String(reqRec.date), Number(reqRec.amount || 0), String(reqRec.status), String(reqRec.notes || '')
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM payment_requests WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(reqRec.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(rowToPaymentRequest) : null;
}

module.exports = {
  DEFAULT_BILLING_SETTINGS,
  normalizeBillingSettings,
  computeInvoiceTax,
  getBillingSettings,
  saveBillingSettings,
  enrichBillRow,
  enrichPaymentRow,
  getBillsWithPaymentsForPatient,
  recomputeBillFromPayments,
  saveBill,
  addBillPayment,
  editBillPayment,
  refundBillPayment,
  editBill,
  voidBill,
  deleteBillPayment,
  deleteBill,
  updateBillRecord,
  payPatientBills,
  saveEstimate,
  updateEstimate,
  getEstimatesForPatient,
  enrichEstimateRow,
  normalizeEstimateItems,
  normalizeEstimateStatus,
  ESTIMATE_STATUSES,
  ESTIMATE_ITEM_STATUSES,
  activateEstimate,
  deleteEstimate,
  getBilledProcIdsForPatient,
  convertEstimateToBill,
  savePaymentRequest
};
