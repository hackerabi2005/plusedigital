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
  invoicePrefix: 'INV',
  useFyNumbering: true,
  defaultHsnSac: '999312'
};

function computeIndianFyLabel(dateInput = '') {
  let y = 0;
  let m = 0;
  const s = String(dateInput || '').trim();
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (iso) {
    y = Number(iso[1]);
    m = Number(iso[2]);
  } else if (dmy) {
    y = Number(dmy[3]);
    m = Number(dmy[2]);
  } else {
    const dt = store.parseDDMMYYYY(s);
    if (dt && !Number.isNaN(dt.getTime())) {
      y = dt.getFullYear();
      m = dt.getMonth() + 1;
    } else {
      const now = new Date();
      y = now.getUTCFullYear();
      m = now.getUTCMonth() + 1;
    }
  }
  const startYear = m >= 4 ? y : (y - 1);
  return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
}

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
  const useFyNumbering = src.useFyNumbering === undefined
    ? true
    : (src.useFyNumbering === true || src.useFyNumbering === 1 || String(src.useFyNumbering || '').toLowerCase() === 'true' || String(src.useFyNumbering || '') === '1');
  const defaultHsnSac = String(src.defaultHsnSac || '999312').replace(/[^0-9A-Za-z]/g, '').slice(0, 12) || '999312';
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
    invoicePrefix: rawPrefix || 'INV',
    useFyNumbering,
    defaultHsnSac
  };
}

async function allocateNextBillNo(d1, tenantId, billingSettings, dateDDMMYYYY) {
  const fyLabel = computeIndianFyLabel(dateDDMMYYYY);
  const bs = normalizeBillingSettings(billingSettings);
  if (bs.useFyNumbering) {
    const seq = await nextSeq(d1, tenantId, `invoice_fy_${fyLabel}`, 1);
    const num = String(seq).padStart(3, '0');
    const billNo = (!bs.invoicePrefix || bs.invoicePrefix === 'INV')
      ? `${fyLabel}/${num}`
      : `${bs.invoicePrefix}/${fyLabel}/${num}`;
    return { billNo, fyLabel };
  }
  const invSeq = await nextSeq(d1, tenantId, 'invoice_no', 1000);
  return { billNo: `${bs.invoicePrefix || 'INV'}-${invSeq}`, fyLabel };
}

function normalizeBillLineItems(rawItems, { taxType = 'cgst_sgst', defaultHsnSac = '999312', defaultGstRate = 0, taxEnabled = false, placeOfSupply = '', clinicState = '' } = {}) {
  const arr = Array.isArray(rawItems) ? rawItems : [];
  const interState = String(taxType || '').toLowerCase() === 'igst'
    || (Boolean(String(placeOfSupply || '').trim()) && Boolean(String(clinicState || '').trim()) && String(placeOfSupply).trim().toLowerCase() !== String(clinicState).trim().toLowerCase());
  return arr.slice(0, 80).map((it, idx) => {
    if (!it || typeof it !== 'object') return null;
    const name = String(it.name || it.title || '').trim().slice(0, 160);
    if (!name) return null;
    const billingUnit = ['tooth', 'quadrant', 'arch', 'visit', 'package'].includes(String(it.billingUnit || it.billing_unit || '').toLowerCase())
      ? String(it.billingUnit || it.billing_unit).toLowerCase()
      : 'tooth';
    const qtyRaw = Number(it.qty ?? it.quantity ?? 1);
    const qty = Number.isFinite(qtyRaw) && qtyRaw > 0 ? Math.min(1000, store.roundCurrency(qtyRaw)) : 1;
    const grossRaw = it.unitCost !== undefined ? Number(it.unitCost) * qty : Number(it.cost ?? it.total ?? 0);
    const lineGross = Number.isFinite(grossRaw) && grossRaw >= 0 ? store.roundCurrency(grossRaw) : 0;
    const unitCost = qty > 0 ? store.roundCurrency(lineGross / qty) : lineGross;
    const discRaw = Number(it.discount || 0);
    const discount = Number.isFinite(discRaw) && discRaw > 0 ? store.roundCurrency(Math.min(lineGross, discRaw)) : 0;
    const taxable = store.roundCurrency(Math.max(0, lineGross - discount));
    const hsnSac = String(it.hsnSac || it.hsn_sac || defaultHsnSac || '999312').replace(/[^0-9A-Za-z]/g, '').slice(0, 12) || '999312';
    const rawRate = it.gstRate !== undefined && it.gstRate !== null && String(it.gstRate).trim() !== ''
      ? Number(it.gstRate)
      : (it.gst_rate !== undefined && it.gst_rate !== null && String(it.gst_rate).trim() !== ''
        ? Number(it.gst_rate)
        : (taxEnabled ? Number(defaultGstRate || 0) : 0));
    const gstRate = Number.isFinite(rawRate) && rawRate > 0 ? Math.min(28, store.roundCurrency(rawRate)) : 0;
    const cgst = (!interState && gstRate > 0) ? store.roundCurrency((taxable * (gstRate / 2)) / 100) : 0;
    const sgst = (!interState && gstRate > 0) ? store.roundCurrency((taxable * Math.max(0, gstRate - store.roundCurrency(gstRate / 2))) / 100) : 0;
    const igst = (interState && gstRate > 0) ? store.roundCurrency((taxable * gstRate) / 100) : 0;
    const totalTax = store.roundCurrency(cgst + sgst + igst);
    return {
      id: String(it.id || `li-${idx + 1}`).slice(0, 80),
      name,
      teeth: String(it.teeth || '').trim().slice(0, 40),
      billingUnit,
      qty,
      unitCost,
      cost: lineGross,
      discount,
      hsnSac,
      gstRate,
      taxable,
      cgst,
      sgst,
      igst,
      totalTax,
      total: store.roundCurrency(taxable + totalTax)
    };
  }).filter(Boolean);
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
  const parsedItems = r && r.line_items_json ? safeJsonParse(r.line_items_json, []) : [];
  const lineItems = Array.isArray(parsedItems) ? parsedItems : [];
  return {
    ...base,
    subtotal,
    discountAmount,
    taxRate,
    taxComponents,
    dueDate: String((r && r.due_date) || ''),
    terms: String((r && r.terms) || ''),
    fyLabel: String((r && r.fy_label) || ''),
    lineItems,
    creditNoteNo: String((r && r.credit_note_no) || ''),
    creditNoteAmount: store.roundCurrency(Math.max(0, Number((r && r.credit_note_amount) || 0))),
    creditNoteReason: String((r && r.credit_note_reason) || '')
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
  const creditNoteAmt = store.roundCurrency(Math.max(0, Number(row.credit_note_amount || 0)));
  const netInvoice = store.roundCurrency(Math.max(0, amount - creditNoteAmt));
  const paidRaw = payments.reduce((sum, p) => sum + store.roundCurrency(Math.max(0, p.netAmount)), 0);
  const paid = store.roundCurrency(Math.min(netInvoice, paidRaw));
  const balance = store.roundCurrency(Math.max(0, netInvoice - paid));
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
  const fyLabel = String(bill.fyLabel || computeIndianFyLabel(bill.date || payDate));
  const lineItemsJson = typeof bill.lineItems === 'string'
    ? bill.lineItems
    : JSON.stringify(Array.isArray(bill.lineItems) ? bill.lineItems : []);
  const creditNoteNo = String(bill.creditNoteNo || '');
  const creditNoteAmount = store.roundCurrency(Math.max(0, Number(bill.creditNoteAmount || 0)));
  const creditNoteReason = String(bill.creditNoteReason || '');
  const stmts = [
    d1.prepare(
      `INSERT INTO patient_bills (tenant_id, id, patient_id, bill_no, date, title, description, amount, paid, balance, mode, notes, invoice_type, status, subtotal, discount_amount, tax_rate, tax_components_json, due_date, terms, fy_label, line_items_json, credit_note_no, credit_note_amount, credit_note_reason)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(
      tid, String(bill.id), String(patientId), String(bill.billNo || ''), String(bill.date), String(bill.title),
      String(bill.description || bill.title), amount, paid,
      balance, String(bill.mode || ''), String(bill.notes || ''),
      String(bill.invoiceType || 'op'), status,
      subtotal, discountAmount, taxRate, taxComponentsJson, dueDate, terms,
      fyLabel, lineItemsJson, creditNoteNo, creditNoteAmount, creditNoteReason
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

const ESTIMATE_STATUSES = ['Proposed', 'Accepted', 'In Progress', 'Completed', 'Declined'];
const ESTIMATE_ITEM_STATUSES = ['Planned', 'In Progress', 'Completed'];

function normalizeEstimateStatus(raw, fallback = 'Proposed') {
  const s = String(raw || '').trim().toLowerCase();
  if (s === 'accepted') return 'Accepted';
  if (s === 'in progress' || s === 'in_progress' || s === 'inprogress') return 'In Progress';
  if (s === 'completed' || s === 'done') return 'Completed';
  if (s === 'declined' || s === 'rejected') return 'Declined';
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
      billingUnit: ['tooth', 'quadrant', 'arch', 'visit', 'package'].includes(String(it.billingUnit || it.billing_unit || '').toLowerCase()) ? String(it.billingUnit || it.billing_unit).toLowerCase() : 'tooth',
      hsnSac: String(it.hsnSac || it.hsn_sac || '999312').replace(/[^0-9A-Za-z]/g, '').slice(0, 12) || '999312',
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
    acceptedAt: String((r && r.accepted_at) || ''),
    optionGroup: String((r && r.option_group) || ''),
    optionLabel: String((r && r.option_label) || ''),
    isRecommended: Boolean(r && Number(r.is_recommended || 0) === 1),
    warrantyText: String((r && r.warranty_text) || ''),
    timelineText: String((r && r.timeline_text) || '')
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
  const optionGroup = String(est.optionGroup || '').trim().slice(0, 80);
  const optionLabel = String(est.optionLabel || '').trim().slice(0, 60);
  const isRecommended = est.isRecommended ? 1 : 0;
  const warrantyText = String(est.warrantyText || '').trim().slice(0, 120);
  const timelineText = String(est.timelineText || '').trim().slice(0, 120);
  const stmts = [
    d1.prepare(`INSERT INTO patient_estimates (tenant_id, id, patient_id, name, total, active, items_json, created_at, status, accepted_at, option_group, option_label, is_recommended, warranty_text, timeline_text) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).bind(
      tid, String(est.id), String(est.patientId), String(est.name), Number(est.total || 0), est.active === false ? 0 : 1, JSON.stringify(items), String(est.createdAt || ''), status, acceptedAt,
      optionGroup, optionLabel, isRecommended, warrantyText, timelineText
    ),
    touchSavedAtStmt(d1, tid)
  ];
  if (returnList) stmts.push(d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND patient_id = ? ORDER BY rowid DESC`).bind(tid, String(est.patientId)));
  const res = await d1.batch(stmts);
  return returnList ? (res[2].results || []).map(enrichEstimateRow) : null;
}

async function updateEstimate(d1, tenantId, estimateId, { name, total, status, items, active, optionGroup, optionLabel, isRecommended, warrantyText, timelineText } = {}) {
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
    else if (activeCnt > 0) nextStatus = 'In Progress';
  }
  let nextAcceptedAt = current.acceptedAt;
  if (nextStatus !== 'Proposed' && nextStatus !== 'Declined' && !nextAcceptedAt) {
    nextAcceptedAt = new Date().toISOString();
  } else if (nextStatus === 'Proposed' && status !== undefined) {
    nextAcceptedAt = '';
  }
  const nextActive = active !== undefined ? (active ? 1 : 0) : (current.active === false ? 0 : 1);
  const nextOptGroup = optionGroup !== undefined ? String(optionGroup || '').trim().slice(0, 80) : current.optionGroup;
  const nextOptLabel = optionLabel !== undefined ? String(optionLabel || '').trim().slice(0, 60) : current.optionLabel;
  const nextRec = isRecommended !== undefined ? (isRecommended ? 1 : 0) : (current.isRecommended ? 1 : 0);
  const nextWarranty = warrantyText !== undefined ? String(warrantyText || '').trim().slice(0, 120) : current.warrantyText;
  const nextTimeline = timelineText !== undefined ? String(timelineText || '').trim().slice(0, 120) : current.timelineText;
  await d1.batch([
    d1.prepare(
      `UPDATE patient_estimates
       SET name = ?, total = ?, active = ?, items_json = ?, status = ?, accepted_at = ?,
           option_group = ?, option_label = ?, is_recommended = ?, warranty_text = ?, timeline_text = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(
      nextName, nextTotal, nextActive, JSON.stringify(nextItems), nextStatus, nextAcceptedAt,
      nextOptGroup, nextOptLabel, nextRec, nextWarranty, nextTimeline, tid, eid
    ),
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
    accepted_at: nextAcceptedAt,
    option_group: nextOptGroup,
    option_label: nextOptLabel,
    is_recommended: nextRec,
    warranty_text: nextWarranty,
    timeline_text: nextTimeline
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
  const todayDDMMYYYY = store.getClinicTodayDDMMYYYY(env);
  const { billNo, fyLabel } = await allocateNextBillNo(d1, tid, billingSettings, todayDDMMYYYY);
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
  const estLineItems = est.items && est.items.length
    ? normalizeBillLineItems(est.items, {
        taxType: taxRes.taxType === 'igst' ? 'igst' : 'cgst_sgst',
        defaultHsnSac: billingSettings.defaultHsnSac || '999312',
        defaultGstRate: taxRes.taxRate,
        taxEnabled: useTax,
        clinicState: String((opts && opts.clinicState) || '')
      })
    : [];
  const bill = {
    id: newId(),
    billNo,
    fyLabel,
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
    lineItems: estLineItems,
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

async function addSplitBillPayments(d1, tenantId, billId, legs, { date = '', notes = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  const cleanLegs = (Array.isArray(legs) ? legs : []).map((l) => ({
    amount: store.roundCurrency(Number(l && l.amount)),
    mode: String((l && l.mode) || 'UPI / GPay').trim().slice(0, 60) || 'UPI / GPay'
  })).filter((l) => Number.isFinite(l.amount) && l.amount > 0);
  if (cleanLegs.length < 2) return { error: 'At least two positive split payment legs are required.' };
  const totalPay = store.roundCurrency(cleanLegs.reduce((s, l) => s + l.amount, 0));
  const billRow = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!billRow) return null;
  if (String(billRow.status || '').toLowerCase() === 'voided') return { error: 'Cannot record a payment against a voided invoice.' };
  const maxAllowed = store.roundCurrency(Math.max(0, Number(billRow.balance || 0)));
  if (totalPay > maxAllowed + 0.001) return { error: `Split total (${totalPay}) exceeds remaining invoice balance (${maxAllowed}).` };
  const payDate = date ? store.normalizeDateDDMMYYYY(date, env) : store.getClinicTodayDDMMYYYY(env);
  const nowIso = new Date().toISOString();
  const paymentIds = [];
  const stmts = [];
  const existingPays = await d1.prepare(`SELECT COUNT(*) AS cnt FROM bill_payments WHERE tenant_id = ? AND bill_id = ?`).bind(tid, String(billRow.id)).first();
  if (Number((existingPays && existingPays.cnt) || 0) === 0 && Number(billRow.paid || 0) > 0) {
    stmts.push(
      d1.prepare(
        `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
         SELECT ?, ?, b.id, b.patient_id, ?, ?, ?, ?, ?
         FROM patient_bills b
         WHERE b.tenant_id = ? AND b.id = ?
           AND NOT EXISTS (SELECT 1 FROM bill_payments bp WHERE bp.tenant_id = b.tenant_id AND bp.bill_id = b.id)`
      ).bind(tid, `pay-legacy-${newId()}`, String(billRow.date || payDate), store.roundCurrency(billRow.paid), String(billRow.mode || 'UPI / GPay'), 'Previous payment', nowIso, tid, String(billRow.id))
    );
  }
  const firstInsertIdx = stmts.length;
  cleanLegs.forEach((leg, i) => {
    const pid = `pay-${newId()}`;
    paymentIds.push(pid);
    const noteText = notes ? `${notes} (${i + 1}/${cleanLegs.length})` : `Split payment ${i + 1}/${cleanLegs.length}`;
    stmts.push(
      d1.prepare(
        `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
         SELECT ?, ?, b.id, b.patient_id, ?, ?, ?, ?, ?
         FROM patient_bills b
         WHERE b.tenant_id = ? AND b.id = ? AND lower(b.status) != 'voided'
           AND ROUND(b.balance, 2) >= ROUND(?, 2)`
      ).bind(tid, pid, payDate, leg.amount, leg.mode, noteText, nowIso, tid, String(billRow.id), totalPay)
    );
  });
  stmts.push(
    d1.prepare(
      `UPDATE patient_bills
       SET paid = ROUND(paid + ?, 2),
           balance = ROUND(MAX(0, balance - ?), 2),
           status = CASE WHEN ROUND(MAX(0, balance - ?), 2) <= 0 THEN 'Paid' ELSE 'Partial' END
       WHERE tenant_id = ? AND id = ? AND lower(status) != 'voided'
         AND ROUND(balance, 2) >= ROUND(?, 2)`
    ).bind(totalPay, totalPay, totalPay, tid, String(billRow.id), totalPay),
    touchSavedAtStmt(d1, tid)
  );
  const res = await d1.batch(stmts);
  const ok = Number((res[firstInsertIdx] && res[firstInsertIdx].meta && res[firstInsertIdx].meta.changes) || 0) > 0;
  if (!ok) return { error: 'Split payment exceeds remaining invoice balance or invoice was already settled.' };
  const recomputed = await recomputeBillFromPayments(d1, tid, billRow.id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, billRow.patient_id);
  return { ...recomputed, paymentId: paymentIds[0], paymentIds, totalPaidNow: totalPay, bills };
}

async function issueCreditNote(d1, tenantId, billId, { amount, reason = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  const row = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!row) return null;
  if (String(row.status || '').toLowerCase() === 'voided') return { error: 'Cannot issue a credit note on a voided invoice.' };
  const cnAmt = store.roundCurrency(Number(amount));
  if (!Number.isFinite(cnAmt) || cnAmt <= 0) return { error: 'Credit note amount must be greater than zero.' };
  const invAmt = store.roundCurrency(Math.max(0, Number(row.amount || 0)));
  const prevCn = store.roundCurrency(Math.max(0, Number(row.credit_note_amount || 0)));
  const maxAllowed = store.roundCurrency(Math.max(0, invAmt - prevCn));
  if (cnAmt > maxAllowed + 0.001) return { error: `Credit note (${cnAmt}) exceeds remaining invoice value (${maxAllowed}).` };
  const fyLabel = String(row.fy_label || computeIndianFyLabel(row.date || store.getClinicTodayDDMMYYYY(env)));
  const seq = await nextSeq(d1, tid, `credit_note_${fyLabel}`, 1);
  const cnNo = `CN-${fyLabel}/${String(seq).padStart(3, '0')}`;
  const nextCnAmt = store.roundCurrency(prevCn + cnAmt);
  const nextReason = [String(row.credit_note_reason || '').trim(), String(reason || '').trim()].filter(Boolean).join('; ').slice(0, 300);
  await d1.batch([
    d1.prepare(
      `UPDATE patient_bills
       SET credit_note_no = ?, credit_note_amount = ?, credit_note_reason = ?
       WHERE tenant_id = ? AND id = ?`
    ).bind(cnNo, nextCnAmt, nextReason, tid, String(row.id)),
    touchSavedAtStmt(d1, tid)
  ]);
  const recomputed = await recomputeBillFromPayments(d1, tid, row.id);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, row.patient_id);
  return { ...recomputed, creditNoteNo: cnNo, creditNoteAmount: cnAmt, totalCreditNoteAmount: nextCnAmt, creditNoteReason: nextReason, bills };
}

function rowToWalletTx(r) {
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    txType: String(r.tx_type || 'credit'),
    amount: store.roundCurrency(Math.max(0, Number(r.amount || 0))),
    mode: String(r.mode || ''),
    reference: String(r.reference || ''),
    billId: String(r.bill_id || ''),
    notes: String(r.notes || ''),
    actorName: String(r.actor_name || ''),
    createdAt: String(r.created_at || '')
  };
}

function computeWalletBalance(txs) {
  let bal = 0;
  for (const t of txs || []) {
    const type = String(t.txType || '').toLowerCase();
    const amt = Number(t.amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) continue;
    if (type === 'debit' || type === 'apply') bal -= amt;
    else bal += amt;
  }
  return store.roundCurrency(Math.max(0, bal));
}

async function getPatientWallet(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  if (!pid) return { patientId: '', balance: 0, transactions: [] };
  const res = await d1.prepare(
    `SELECT * FROM patient_wallet_tx WHERE tenant_id = ? AND patient_id = ? ORDER BY created_at DESC, rowid DESC`
  ).bind(tid, pid).all();
  const transactions = (res.results || []).map(rowToWalletTx);
  return { patientId: pid, balance: computeWalletBalance(transactions), transactions };
}

async function addPatientWalletTx(d1, tenantId, patientId, { txType = 'credit', amount, mode = 'UPI / GPay', reference = '', billId = '', notes = '', actorName = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  const type = ['credit', 'deposit', 'debit', 'apply', 'refund'].includes(String(txType || '').toLowerCase())
    ? String(txType).toLowerCase()
    : 'credit';
  const amt = store.roundCurrency(Number(amount));
  if (!pid || !Number.isFinite(amt) || amt <= 0) return { error: 'Wallet amount must be greater than zero.' };
  const cur = await getPatientWallet(d1, tid, pid);
  if ((type === 'debit' || type === 'apply') && amt > cur.balance + 0.001) {
    return { error: `Insufficient advance wallet balance (${cur.balance}).` };
  }
  const id = `wtx-${newId()}`;
  const createdAt = new Date().toISOString();
  await d1.batch([
    d1.prepare(
      `INSERT INTO patient_wallet_tx (tenant_id, id, patient_id, tx_type, amount, mode, reference, bill_id, notes, actor_name, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).bind(tid, id, pid, type, amt, String(mode || '').slice(0, 60), String(reference || '').slice(0, 80), String(billId || '').slice(0, 80), String(notes || '').slice(0, 300), String(actorName || '').slice(0, 120), createdAt),
    touchSavedAtStmt(d1, tid)
  ]);
  const wallet = await getPatientWallet(d1, tid, pid);
  return { txId: id, wallet };
}

async function applyWalletToBill(d1, tenantId, patientId, billId, { amount, actorName = '', notes = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const bid = String(billId || '').trim();
  const billRow = await d1.prepare(`SELECT * FROM patient_bills WHERE tenant_id = ? AND (id = ? OR bill_no = ?) LIMIT 1`).bind(tid, bid, bid).first();
  if (!billRow) return null;
  const pid = String(patientId || billRow.patient_id || '').trim();
  if (String(billRow.patient_id) !== pid) return { error: 'Invoice does not belong to this patient.' };
  if (String(billRow.status || '').toLowerCase() === 'voided') return { error: 'Cannot apply wallet balance to a voided invoice.' };
  const maxBill = store.roundCurrency(Math.max(0, Number(billRow.balance || 0)));
  if (maxBill <= 0) return { error: 'This invoice is already fully paid.' };
  const wallet = await getPatientWallet(d1, tid, pid);
  const reqAmt = amount !== undefined && String(amount).trim() !== '' ? store.roundCurrency(Number(amount)) : Math.min(wallet.balance, maxBill);
  if (!Number.isFinite(reqAmt) || reqAmt <= 0) return { error: 'Amount to apply must be greater than zero.' };
  if (reqAmt > wallet.balance + 0.001) return { error: `Insufficient advance wallet balance (${wallet.balance}).` };
  if (reqAmt > maxBill + 0.001) return { error: `Amount (${reqAmt}) exceeds remaining invoice balance (${maxBill}).` };
  const txId = `wtx-${newId()}`;
  const payId = `pay-${newId()}`;
  const payDate = store.getClinicTodayDDMMYYYY(env);
  const nowIso = new Date().toISOString();
  const noteStr = String(notes || 'Applied from patient advance wallet').slice(0, 300);
  const res = await d1.batch([
    d1.prepare(
      `INSERT INTO patient_wallet_tx (tenant_id, id, patient_id, tx_type, amount, mode, reference, bill_id, notes, actor_name, created_at)
       SELECT ?, ?, ?, 'apply', ?, 'Advance Wallet', ?, ?, ?, ?, ?
       WHERE EXISTS (
         SELECT 1 FROM patient_bills WHERE tenant_id = ? AND id = ? AND lower(status) != 'voided' AND ROUND(balance, 2) >= ROUND(?, 2)
       ) AND (
         SELECT COALESCE(SUM(CASE WHEN lower(tx_type) IN ('debit','apply') THEN -amount ELSE amount END), 0)
         FROM patient_wallet_tx WHERE tenant_id = ? AND patient_id = ?
       ) >= ROUND(?, 2) - 0.001`
    ).bind(tid, txId, pid, reqAmt, String(billRow.bill_no || ''), String(billRow.id), noteStr, String(actorName || '').slice(0, 120), nowIso, tid, String(billRow.id), reqAmt, tid, pid, reqAmt),
    d1.prepare(
      `INSERT INTO bill_payments (tenant_id, id, bill_id, patient_id, date, amount, mode, notes, created_at)
       SELECT ?, ?, b.id, b.patient_id, ?, ?, 'Advance Wallet', ?, ?
       FROM patient_bills b
       WHERE b.tenant_id = ? AND b.id = ? AND EXISTS (SELECT 1 FROM patient_wallet_tx WHERE tenant_id = ? AND id = ?)`
    ).bind(tid, payId, payDate, reqAmt, noteStr, nowIso, tid, String(billRow.id), tid, txId),
    touchSavedAtStmt(d1, tid)
  ]);
  const applied = Number((res[0] && res[0].meta && res[0].meta.changes) || 0) > 0;
  if (!applied) return { error: 'Could not apply advance wallet credit (balance changed). Please refresh and retry.' };
  const recomputed = await recomputeBillFromPayments(d1, tid, billRow.id);
  const nextWallet = await getPatientWallet(d1, tid, pid);
  const bills = await getBillsWithPaymentsForPatient(d1, tid, pid);
  return { ...recomputed, txId, paymentId: payId, appliedAmount: reqAmt, wallet: nextWallet, bills };
}

function rowToPaymentSchedule(r) {
  const parsed = r && r.installments_json ? safeJsonParse(r.installments_json, []) : [];
  return {
    id: String(r.id),
    patientId: String(r.patient_id || ''),
    estimateId: String(r.estimate_id || ''),
    billId: String(r.bill_id || ''),
    title: String(r.title || ''),
    totalAmount: store.roundCurrency(Math.max(0, Number(r.total_amount || 0))),
    installments: Array.isArray(parsed) ? parsed : [],
    status: String(r.status || 'Active'),
    createdAt: String(r.created_at || '')
  };
}

function addMonthsIso(ddmmyyyy, months) {
  const dt = store.parseDDMMYYYY(ddmmyyyy) || new Date();
  const d = new Date(Date.UTC(dt.getFullYear(), dt.getMonth() + months, dt.getDate()));
  return `${String(d.getUTCDate()).padStart(2, '0')}/${String(d.getUTCMonth() + 1).padStart(2, '0')}/${d.getUTCFullYear()}`;
}

async function getPaymentSchedulesForPatient(d1, tenantId, patientId) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  if (!pid) return [];
  const res = await d1.prepare(
    `SELECT * FROM payment_schedules WHERE tenant_id = ? AND patient_id = ? ORDER BY created_at DESC, rowid DESC`
  ).bind(tid, pid).all();
  return (res.results || []).map(rowToPaymentSchedule);
}

async function savePaymentSchedule(d1, tenantId, { patientId, estimateId = '', billId = '', title = 'Installment Plan', totalAmount, count = 3, startDate = '', installments = null } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const pid = String(patientId || '').trim();
  const total = store.roundCurrency(Number(totalAmount));
  if (!pid || !Number.isFinite(total) || total <= 0) return { error: 'Valid patient and positive total amount are required.' };
  const baseDate = startDate ? store.normalizeDateDDMMYYYY(startDate, env) : store.getClinicTodayDDMMYYYY(env);
  let plan = [];
  if (Array.isArray(installments) && installments.length > 0) {
    plan = installments.slice(0, 36).map((it, idx) => ({
      index: idx,
      label: String(it.label || `Installment ${idx + 1}`).slice(0, 60),
      dueDate: store.normalizeDateDDMMYYYY(it.dueDate || addMonthsIso(baseDate, idx), env),
      amount: store.roundCurrency(Math.max(0, Number(it.amount || 0))),
      status: String(it.status || 'Pending') === 'Paid' ? 'Paid' : 'Pending',
      paidDate: String(it.paidDate || ''),
      mode: String(it.mode || ''),
      paymentId: String(it.paymentId || '')
    }));
  } else {
    const n = Math.min(24, Math.max(2, Math.floor(Number(count) || 3)));
    const each = Math.floor((total / n) * 100) / 100;
    let rem = total;
    for (let i = 0; i < n; i++) {
      const amt = i === n - 1 ? store.roundCurrency(rem) : each;
      rem = store.roundCurrency(rem - amt);
      plan.push({
        index: i,
        label: `Installment ${i + 1} of ${n}`,
        dueDate: addMonthsIso(baseDate, i),
        amount: amt,
        status: 'Pending',
        paidDate: '',
        mode: '',
        paymentId: ''
      });
    }
  }
  const id = `emi-${newId()}`;
  const createdAt = new Date().toISOString();
  await d1.batch([
    d1.prepare(
      `INSERT INTO payment_schedules (tenant_id, id, patient_id, estimate_id, bill_id, title, total_amount, installments_json, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'Active', ?)`
    ).bind(tid, id, pid, String(estimateId || '').slice(0, 80), String(billId || '').slice(0, 80), String(title || 'Installment Plan').slice(0, 160), total, JSON.stringify(plan), createdAt),
    touchSavedAtStmt(d1, tid)
  ]);
  const schedules = await getPaymentSchedulesForPatient(d1, tid, pid);
  const schedule = schedules.find((s) => s.id === id) || null;
  return { schedule, schedules };
}

async function payScheduleInstallment(d1, tenantId, scheduleId, installmentIndex, { mode = 'UPI / GPay', date = '', notes = '' } = {}, env = null) {
  const tid = requireTenantId(tenantId);
  const sid = String(scheduleId || '').trim();
  const idx = Math.floor(Number(installmentIndex));
  const row = await d1.prepare(`SELECT * FROM payment_schedules WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, sid).first();
  if (!row) return null;
  const sched = rowToPaymentSchedule(row);
  if (!Number.isFinite(idx) || idx < 0 || idx >= sched.installments.length) return { error: 'Invalid installment index.' };
  const item = sched.installments[idx];
  if (item.status === 'Paid') return { error: 'Installment is already marked paid.' };
  const paidDate = date ? store.normalizeDateDDMMYYYY(date, env) : store.getClinicTodayDDMMYYYY(env);
  let billResult = null;
  if (sched.billId && item.amount > 0) {
    billResult = await addBillPayment(d1, tid, sched.billId, {
      amount: item.amount,
      mode,
      date: paidDate,
      notes: notes || `${sched.title} — ${item.label}`
    }, env);
  }
  const nextInst = sched.installments.map((it, i) => (
    i === idx
      ? { ...it, status: 'Paid', paidDate, mode: String(mode || 'UPI / GPay').slice(0, 60), paymentId: (billResult && billResult.paymentId) || '' }
      : it
  ));
  const paidCount = nextInst.filter((it) => it.status === 'Paid').length;
  const nextStatus = paidCount === nextInst.length ? 'Completed' : (paidCount > 0 ? 'Partial' : 'Active');
  await d1.batch([
    d1.prepare(`UPDATE payment_schedules SET installments_json = ?, status = ? WHERE tenant_id = ? AND id = ?`).bind(JSON.stringify(nextInst), nextStatus, tid, sid),
    touchSavedAtStmt(d1, tid)
  ]);
  const schedules = await getPaymentSchedulesForPatient(d1, tid, sched.patientId);
  const schedule = schedules.find((s) => s.id === sid) || null;
  return { patientId: sched.patientId, schedule, schedules, billResult };
}

async function approveEstimateToProcedures(d1, tenantId, estimateId, { doctorId = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const eid = String(estimateId || '').trim();
  const row = await d1.prepare(`SELECT * FROM patient_estimates WHERE tenant_id = ? AND id = ? LIMIT 1`).bind(tid, eid).first();
  if (!row) return null;
  const est = enrichEstimateRow(row);
  const nowIso = new Date().toISOString();
  const stmts = [
    d1.prepare(`UPDATE patient_estimates SET status = 'Accepted', accepted_at = ?, active = 1 WHERE tenant_id = ? AND id = ?`).bind(nowIso, tid, eid)
  ];
  if (est.optionGroup) {
    stmts.push(
      d1.prepare(
        `UPDATE patient_estimates SET status = 'Declined', active = 0
         WHERE tenant_id = ? AND patient_id = ? AND option_group = ? AND id != ?`
      ).bind(tid, est.patientId, est.optionGroup, eid)
    );
  }
  const createdProcIds = [];
  const srcItems = est.items.length
    ? est.items
    : [{ name: est.name || 'Treatment Plan', teeth: '', cost: est.total, billingUnit: 'package', hsnSac: '999312' }];
  for (const it of srcItems) {
    const pid = `proc-${newId()}`;
    createdProcIds.push(pid);
    const fee = store.roundCurrency(Math.max(0, Number(it.cost || 0)));
    stmts.push(
      d1.prepare(
        `INSERT INTO dental_procedures (tenant_id, id, patient_id, teeth, name, cost, discount, total, notes, source_condition_id, billing_unit, stages_json, doctor_id, hsn_sac)
         VALUES (?, ?, ?, ?, ?, ?, 0, ?, ?, '', ?, '[]', ?, ?)`
      ).bind(
        tid, pid, est.patientId, String(it.teeth || '—').slice(0, 40), String(it.name || 'Procedure').slice(0, 160),
        fee, fee, `Approved from plan: ${est.name}`.slice(0, 500),
        String(it.billingUnit || 'tooth'), String(doctorId || '').slice(0, 80), String(it.hsnSac || '999312').slice(0, 12)
      )
    );
  }
  stmts.push(touchSavedAtStmt(d1, tid));
  await d1.batch(stmts);
  const items = await getEstimatesForPatient(d1, tid, est.patientId);
  return { patientId: est.patientId, estimateId: eid, createdProcIds, estimate: items.find((x) => x.id === eid) || est, items };
}

function classifyPayMode(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (/cash/.test(s)) return 'cash';
  if (/upi|gpay|phonepe|paytm|bhim|\bqr\b/.test(s)) return 'upi';
  if (/card|visa|master|debit|credit|\bpos\b|rupay/.test(s)) return 'card';
  return 'bank';
}

function normDateEq(raw, targetDDMMYYYY) {
  const a = String(raw || '').trim();
  const b = String(targetDDMMYYYY || '').trim();
  if (!a || !b) return false;
  if (a === b) return true;
  const da = store.parseDDMMYYYY(a);
  const dbDt = store.parseDDMMYYYY(b);
  if (!da || !dbDt || Number.isNaN(da.getTime()) || Number.isNaN(dbDt.getTime())) return false;
  return da.getFullYear() === dbDt.getFullYear() && da.getMonth() === dbDt.getMonth() && da.getDate() === dbDt.getDate();
}

function rowToCashDrawerClosing(r) {
  const denoms = r && r.denominations_json ? safeJsonParse(r.denominations_json, {}) : {};
  return {
    id: String(r.id),
    closingDate: String(r.closing_date || ''),
    openingCash: store.roundCurrency(Number(r.opening_cash || 0)),
    cashIn: store.roundCurrency(Number(r.cash_in || 0)),
    upiIn: store.roundCurrency(Number(r.upi_in || 0)),
    cardIn: store.roundCurrency(Number(r.card_in || 0)),
    bankIn: store.roundCurrency(Number(r.bank_in || 0)),
    cashExpenses: store.roundCurrency(Number(r.cash_expenses || 0)),
    expectedCash: store.roundCurrency(Number(r.expected_cash || 0)),
    countedCash: store.roundCurrency(Number(r.counted_cash || 0)),
    variance: store.roundCurrency(Number(r.variance || 0)),
    denominations: (denoms && typeof denoms === 'object') ? denoms : {},
    notes: String(r.notes || ''),
    closedBy: String(r.closed_by || ''),
    closedAt: String(r.closed_at || '')
  };
}

async function getEodCashDrawerSummary(d1, tenantId, dateDDMMYYYY) {
  const tid = requireTenantId(tenantId);
  const targetDate = String(dateDDMMYYYY || '').trim();
  const [payRes, expRes, closeRes] = await d1.batch([
    d1.prepare(
      `SELECT bp.date, bp.amount, bp.refund_amount, bp.mode
       FROM bill_payments bp
       JOIN patient_bills b ON b.tenant_id = bp.tenant_id AND b.id = bp.bill_id
       WHERE bp.tenant_id = ? AND lower(b.status) != 'voided'`
    ).bind(tid),
    d1.prepare(`SELECT date, amount, mode FROM expenses WHERE tenant_id = ?`).bind(tid),
    d1.prepare(`SELECT * FROM cash_drawer_closings WHERE tenant_id = ? ORDER BY closed_at DESC, rowid DESC LIMIT 14`).bind(tid)
  ]);
  let cashIn = 0;
  let upiIn = 0;
  let cardIn = 0;
  let bankIn = 0;
  let refundsTotal = 0;
  let cashRefunds = 0;
  for (const r of (payRes.results || [])) {
    if (!normDateEq(r.date, targetDate)) continue;
    const gross = Math.max(0, Number(r.amount || 0));
    const ref = Math.max(0, Number(r.refund_amount || 0));
    const net = Math.max(0, gross - ref);
    refundsTotal += ref;
    const bucket = classifyPayMode(r.mode);
    if (bucket === 'cash') { cashIn += net; cashRefunds += ref; }
    else if (bucket === 'upi') upiIn += net;
    else if (bucket === 'card') cardIn += net;
    else bankIn += net;
  }
  let cashExpenses = 0;
  for (const e of (expRes.results || [])) {
    if (!normDateEq(e.date, targetDate)) continue;
    if (classifyPayMode(e.mode) === 'cash') cashExpenses += Math.max(0, Number(e.amount || 0));
  }
  const closings = (closeRes.results || []).map(rowToCashDrawerClosing);
  const existing = closings.find((c) => normDateEq(c.closingDate, targetDate)) || null;
  const prev = closings.find((c) => !normDateEq(c.closingDate, targetDate)) || null;
  const openingCash = existing ? existing.openingCash : (prev ? prev.countedCash : 0);
  const expectedCash = store.roundCurrency(openingCash + cashIn - cashExpenses);
  return {
    closingDate: targetDate,
    openingCash: store.roundCurrency(openingCash),
    cashIn: store.roundCurrency(cashIn),
    upiIn: store.roundCurrency(upiIn),
    cardIn: store.roundCurrency(cardIn),
    bankIn: store.roundCurrency(bankIn),
    totalCollected: store.roundCurrency(cashIn + upiIn + cardIn + bankIn),
    refundsTotal: store.roundCurrency(refundsTotal),
    cashRefunds: store.roundCurrency(cashRefunds),
    cashExpenses: store.roundCurrency(cashExpenses),
    expectedCash,
    existingClosing: existing,
    recentClosings: closings.slice(0, 7)
  };
}

async function saveEodCashDrawerClosing(d1, tenantId, { closingDate, openingCash, countedCash, denominations = {}, notes = '', closedBy = '' } = {}) {
  const tid = requireTenantId(tenantId);
  const summary = await getEodCashDrawerSummary(d1, tid, closingDate);
  const openVal = openingCash !== undefined && String(openingCash).trim() !== ''
    ? store.roundCurrency(Math.max(0, Number(openingCash) || 0))
    : summary.openingCash;
  const expectedCash = store.roundCurrency(openVal + summary.cashIn - summary.cashExpenses);
  const counted = store.roundCurrency(Math.max(0, Number(countedCash) || 0));
  const variance = store.roundCurrency(counted - expectedCash);
  const cleanDenoms = {};
  for (const k of ['500', '200', '100', '50', '20', '10', '5', '2', '1']) {
    const v = Math.floor(Number(denominations && denominations[k]) || 0);
    if (v > 0) cleanDenoms[k] = v;
  }
  const id = (summary.existingClosing && summary.existingClosing.id) || `eod-${newId()}`;
  const closedAt = new Date().toISOString();
  await d1.batch([
    d1.prepare(
      `INSERT INTO cash_drawer_closings (tenant_id, id, closing_date, opening_cash, cash_in, upi_in, card_in, bank_in, cash_expenses, expected_cash, counted_cash, variance, denominations_json, notes, closed_by, closed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(tenant_id, id) DO UPDATE SET
         opening_cash = excluded.opening_cash,
         cash_in = excluded.cash_in,
         upi_in = excluded.upi_in,
         card_in = excluded.card_in,
         bank_in = excluded.bank_in,
         cash_expenses = excluded.cash_expenses,
         expected_cash = excluded.expected_cash,
         counted_cash = excluded.counted_cash,
         variance = excluded.variance,
         denominations_json = excluded.denominations_json,
         notes = excluded.notes,
         closed_by = excluded.closed_by,
         closed_at = excluded.closed_at`
    ).bind(
      tid, id, summary.closingDate, openVal, summary.cashIn, summary.upiIn, summary.cardIn, summary.bankIn,
      summary.cashExpenses, expectedCash, counted, variance, JSON.stringify(cleanDenoms),
      String(notes || '').slice(0, 400), String(closedBy || '').slice(0, 120), closedAt
    ),
    touchSavedAtStmt(d1, tid)
  ]);
  const updated = await getEodCashDrawerSummary(d1, tid, summary.closingDate);
  return { closing: updated.existingClosing, summary: updated };
}

async function getDoctorCommissionPayouts(d1, tenantId, { fromMs = null, toMs = null } = {}) {
  const tid = requireTenantId(tenantId);
  const [staffRes, userRes, procRes, labRes] = await d1.batch([
    d1.prepare(`SELECT id, full_name, role, commission_pct FROM staff_accounts WHERE tenant_id = ?`).bind(tid),
    d1.prepare(`SELECT id, data_json FROM settings_items WHERE tenant_id = ? AND catalog = 'users'`).bind(tid),
    d1.prepare(`SELECT id, patient_id, name, total, doctor_id, notes FROM dental_procedures WHERE tenant_id = ?`).bind(tid),
    d1.prepare(`SELECT procedure_id, cost, date FROM lab_orders WHERE tenant_id = ? AND lower(COALESCE(status, '')) NOT IN ('cancelled', 'canceled')`).bind(tid)
  ]);
  const pctMap = new Map();
  const nameMap = new Map();
  for (const r of (staffRes.results || [])) {
    pctMap.set(String(r.id), Math.max(0, Math.min(100, Number(r.commission_pct || 0))));
    nameMap.set(String(r.id), String(r.full_name || r.id));
  }
  for (const r of (userRes.results || [])) {
    const u = safeJsonParse(r.data_json, {});
    const id = String((u && u.id) || r.id);
    if (!nameMap.has(id) && u && u.name) nameMap.set(id, String(u.name));
    if (!pctMap.has(id) && u && Number.isFinite(Number(u.commissionPct))) {
      pctMap.set(id, Math.max(0, Math.min(100, Number(u.commissionPct))));
    }
  }
  const labCostByProc = new Map();
  for (const l of (labRes.results || [])) {
    const pid = String(l.procedure_id || '').trim();
    if (!pid) continue;
    labCostByProc.set(pid, store.roundCurrency((labCostByProc.get(pid) || 0) + Math.max(0, Number(l.cost || 0))));
  }
  const groups = new Map();
  for (const p of (procRes.results || [])) {
    if (fromMs !== null || toMs !== null) {
      const m = String(p.notes || '').match(/(\d{1,2}\s+[A-Za-z]{3,9}\s+\d{4}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/);
      if (m) {
        const dt = store.parseDDMMYYYY(m[1]);
        if (dt && !Number.isNaN(dt.getTime())) {
          const ms = dt.getTime();
          if (fromMs !== null && ms < fromMs) continue;
          if (toMs !== null && ms > toMs) continue;
        }
      }
    }
    const did = String(p.doctor_id || '').trim() || 'unassigned';
    const cur = groups.get(did) || {
      doctorId: did,
      doctorName: did === 'unassigned' ? 'Clinic Owner / Unassigned' : (nameMap.get(did) || did),
      procedureCount: 0,
      grossFee: 0,
      labCost: 0,
      commissionPct: pctMap.get(did) || 0
    };
    cur.procedureCount += 1;
    cur.grossFee = store.roundCurrency(cur.grossFee + Math.max(0, Number(p.total || 0)));
    cur.labCost = store.roundCurrency(cur.labCost + (labCostByProc.get(String(p.id)) || 0));
    groups.set(did, cur);
  }
  const rows = Array.from(groups.values()).map((g) => {
    const netBase = store.roundCurrency(Math.max(0, g.grossFee - g.labCost));
    const payoutAmount = store.roundCurrency((netBase * g.commissionPct) / 100);
    return { ...g, netBase, payoutAmount };
  }).sort((a, b) => b.grossFee - a.grossFee);
  return {
    totalGross: store.roundCurrency(rows.reduce((s, r) => s + r.grossFee, 0)),
    totalLabCost: store.roundCurrency(rows.reduce((s, r) => s + r.labCost, 0)),
    totalNetBase: store.roundCurrency(rows.reduce((s, r) => s + r.netBase, 0)),
    totalPayout: store.roundCurrency(rows.reduce((s, r) => s + r.payoutAmount, 0)),
    rows
  };
}

module.exports = {
  DEFAULT_BILLING_SETTINGS,
  computeIndianFyLabel,
  normalizeBillingSettings,
  allocateNextBillNo,
  normalizeBillLineItems,
  computeInvoiceTax,
  getBillingSettings,
  saveBillingSettings,
  enrichBillRow,
  enrichPaymentRow,
  getBillsWithPaymentsForPatient,
  recomputeBillFromPayments,
  saveBill,
  addBillPayment,
  addSplitBillPayments,
  editBillPayment,
  refundBillPayment,
  issueCreditNote,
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
  approveEstimateToProcedures,
  getBilledProcIdsForPatient,
  convertEstimateToBill,
  savePaymentRequest,
  getPatientWallet,
  addPatientWalletTx,
  applyWalletToBill,
  getPaymentSchedulesForPatient,
  savePaymentSchedule,
  payScheduleInstallment,
  getEodCashDrawerSummary,
  saveEodCashDrawerClosing,
  getDoctorCommissionPayouts
};
