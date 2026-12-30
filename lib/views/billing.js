const {
  store,
  esc,
  formatDisplayDate,
  apptStatusChip,
  computePatientAgeYears,
  formatGenderLabel,
  stripInternalBillMeta,
  getBilledProcIdSetFromBills
} = require('./helpers');

const CURRENCY_WORDS = {
  INR: { major: 'Rupees', minor: 'Paise' },
  USD: { major: 'Dollars', minor: 'Cents' },
  EUR: { major: 'Euros', minor: 'Cents' },
  GBP: { major: 'Pounds', minor: 'Pence' },
  AED: { major: 'Dirhams', minor: 'Fils' },
  SGD: { major: 'Dollars', minor: 'Cents' },
  AUD: { major: 'Dollars', minor: 'Cents' },
  CAD: { major: 'Dollars', minor: 'Cents' },
  JPY: { major: 'Yen', minor: 'Sen' }
};

function numberToWords(num, currencyCode = 'INR') {
  const cur = String(currencyCode || 'INR').trim().toUpperCase();
  const units = CURRENCY_WORDS[cur] || { major: cur, minor: 'Cents' };
  const useIndian = cur === 'INR';
  const n = Number(num);
  if (!Number.isFinite(n) || n === 0) return `Zero ${units.major} Only`;
  const isNeg = n < 0;
  const abs = Math.abs(n);
  let whole = Math.floor(abs);
  let fraction = cur === 'JPY' ? 0 : Math.round((abs - whole) * 100);
  if (fraction === 100) {
    whole += 1;
    fraction = 0;
  }
  const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
  const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
  const group = (v) => {
    if (v === 0) return '';
    if (v < 20) return ones[v];
    if (v < 100) return tens[Math.floor(v / 10)] + (v % 10 ? ` ${ones[v % 10]}` : '');
    return `${ones[Math.floor(v / 100)]} Hundred${v % 100 ? ` ${group(v % 100)}` : ''}`;
  };
  const toIndian = (w) => {
    if (w === 0) return '';
    let out = '';
    if (w >= 10000000) out += `${toIndian(Math.floor(w / 10000000))} Crore `;
    let r = w % 10000000;
    if (r >= 100000) out += `${group(Math.floor(r / 100000))} Lakh `;
    r %= 100000;
    if (r >= 1000) out += `${group(Math.floor(r / 1000))} Thousand `;
    r %= 1000;
    if (r > 0) out += group(r);
    return out.trim();
  };
  const toShort = (w) => {
    if (w === 0) return '';
    const scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion', 'Quadrillion'];
    const parts = [];
    let g = 0;
    let rem = w;
    while (rem > 0 && g < scales.length) {
      const chunk = rem % 1000;
      if (chunk > 0) parts.unshift(group(chunk) + (scales[g] ? ` ${scales[g]}` : ''));
      rem = Math.floor(rem / 1000);
      g += 1;
    }
    return parts.join(' ');
  };
  if (whole === 0 && fraction === 0) return `Zero ${units.major} Only`;
  let res = isNeg ? 'Minus ' : '';
  if (whole > 0) res += `${useIndian ? toIndian(whole) : toShort(whole)} ${units.major}`;
  if (fraction > 0) res += `${whole > 0 ? ' and ' : ''}${group(fraction)} ${units.minor}`;
  return `${res} Only`.replace(/\s+/g, ' ').trim();
}

function getDueStatusInfo(dueDate, balance, isVoided, todayDDMMYYYY) {
  if (isVoided || Number(balance || 0) <= 0 || !dueDate) return { isOverdue: false, daysOverdue: 0, label: '' };
  const parse = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return null;
    const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (iso) return Date.UTC(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) return Date.UTC(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
    const dt = store.parseDDMMYYYY(s);
    if (dt && !Number.isNaN(dt.getTime())) return Date.UTC(dt.getFullYear(), dt.getMonth(), dt.getDate());
    return null;
  };
  const dueMs = parse(dueDate);
  const todayMs = parse(todayDDMMYYYY);
  if (dueMs === null || todayMs === null) return { isOverdue: false, daysOverdue: 0, label: '' };
  const diffDays = Math.round((dueMs - todayMs) / 86400000);
  if (diffDays < 0) {
    const overdue = Math.abs(diffDays);
    return { isOverdue: true, daysOverdue: overdue, label: `Overdue · ${overdue}d` };
  }
  if (diffDays === 0) return { isOverdue: false, daysOverdue: 0, label: 'Due today' };
  return { isOverdue: false, daysOverdue: 0, label: '' };
}

function createBillingViews(ctx, { getPatientAllergyAlertList }) {
  const {
    state,
    activeCurrencyCode,
    activeCurrencySymbol,
    formatINR,
    resolvePatientId,
    findPatient,
    getClinicAnchorDateDDMMYYYY,
    buildNoPatientSelectedHtml
  } = ctx;

function buildUnifiedBillingLedgerHtml(patientId, { context = 'patient', invoiceType = 'op', createdBillId = '' } = {}) {
  const pid = resolvePatientId(patientId, '');
  const p = pid ? findPatient(pid) : null;
  if (!p) return buildNoPatientSelectedHtml(context === 'consultation' ? 'consultation billing' : 'billing');
  const isConsult = context === 'consultation';
  const bills = (state.patientBills && (state.patientBills[p.id] || state.patientBills[String(p.id)])) || [];
  const activeBills = bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
  const totalBilled = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));
  const totalPaid = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.paid || 0)), 0));
  const totalDue = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));

  const procs = (state.dentalProcedures || []).filter((pr) => String(pr.patientId) === String(p.id));
  const billedProcIds = getBilledProcIdSetFromBills(bills);
  const unbilledProcs = procs.filter((pr) => !billedProcIds.has(String(pr.id)));
  const defaultUnbilledTotal = store.roundCurrency(unbilledProcs.reduce((s, pr) => s + Math.max(0, Number(pr.total || 0)), 0));
  const defaultUnbilledTitle = unbilledProcs.length ? unbilledProcs.map((pr) => pr.name).slice(0, 3).join(', ') : '';
  const defaultUnbilledIds = unbilledProcs.map((pr) => String(pr.id)).join(',');

  const unbilledHtml = procs.length
    ? `<div class="mb-3 p-2 rounded border ui-bg-subtle">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-1-5">
          <strong class="small ui-text-ink">Consultation Procedures (${unbilledProcs.length} unbilled / ${procs.length} total)</strong>
          ${unbilledProcs.length
            ? `<button type="button" class="btn btn-xs btn-outline-primary js-bill-fill-procs">Fill Invoice from Selected</button>`
            : `<span class="badge badge-success">All procedures invoiced</span>`}
        </div>
        <div class="table-responsive" tabindex="0">
          <table class="table table-sm table-bordered mb-0 ui-responsive-cards">
            <thead><tr><th class="ui-w-36">Sel</th><th>Tooth</th><th>Procedure</th><th>Net</th><th>Status</th></tr></thead>
            <tbody>
              ${procs.map((pr) => {
                const isBilled = billedProcIds.has(String(pr.id));
                const checkedAttr = (!isBilled && isConsult) ? ' checked' : '';
                return `<tr class="${isBilled ? 'text-muted' : ''}">
                  <td data-label="Select"><input type="checkbox" class="js-unbilled-proc-cb" value="${esc(pr.id)}" data-proc-name="${esc(pr.name)}" data-proc-total="${esc(pr.total)}"${checkedAttr}${isBilled ? ' disabled aria-label="Already billed"' : ` aria-label="Select ${esc(pr.name)}"`}></td>
                  <td data-label="Tooth" class="tabular-nums">#${esc(pr.teeth || '—')}</td>
                  <td data-label="Procedure">${esc(pr.name)}</td>
                  <td data-label="Net" class="tabular-nums"><strong>${esc(formatINR(pr.total))}</strong></td>
                  <td data-label="Status">${isBilled ? '<span class="badge badge-secondary">Billed</span>' : '<span class="badge badge-warning">Unbilled</span>'}</td>
                </tr>`;
              }).join('')}
            </tbody>
          </table>
        </div>
      </div>`
    : '';

  const formId = isConsult ? 'uiAddBillForm_consult' : `uiAddBillForm_${invoiceType}`;
  const actionUrl = isConsult ? '/patient/savebill' : (invoiceType === 'indoor' ? '/patient/getaddindoorbill' : '/patient/getaddbill');
  const descId = isConsult ? 'consultBillDesc' : 'billDesc';
  const totalId = isConsult ? 'consultBillTotal' : 'billTotal';
  const paidId = isConsult ? 'consultBillPaid' : 'billPaid';
  const modeId = isConsult ? 'consultBillMode' : 'billMode';

  const billFormAttrs = isConsult
    ? `id="${esc(formId)}" class="js-unified-bill-form p-3 rounded border mb-3 ui-bg-subtle" hx-post="/patient/savebill" hx-target="#section4" hx-swap="innerHTML" data-ui-toast="Invoice created" data-ui-sync="billing" data-billing-context="consultation"`
    : `id="${esc(formId)}" class="ui-clinical-form js-unified-bill-form p-3 rounded border mb-3 ui-bg-subtle" action="${esc(actionUrl)}" method="post" novalidate data-action="${esc(actionUrl)}" data-stay-open="1" data-billing-context="patient" data-ui-clinical-submit="1" data-patient-id="${esc(p.id)}"`;

  const initTitleVal = (isConsult && unbilledProcs.length) ? defaultUnbilledTitle : '';
  const initTotalVal = (isConsult && defaultUnbilledTotal > 0) ? String(defaultUnbilledTotal) : '';
  const initProcIdsVal = (isConsult && unbilledProcs.length) ? defaultUnbilledIds : '';

  const bsRaw = (state && state.billingSettings && typeof state.billingSettings === 'object') ? state.billingSettings : {};
  const billingSettings = {
    taxEnabled: Boolean(bsRaw.taxEnabled && Number(bsRaw.taxRate || 0) > 0),
    taxType: bsRaw.taxType === 'igst' ? 'igst' : 'cgst_sgst',
    taxRate: Number.isFinite(Number(bsRaw.taxRate)) ? Math.min(28, Math.max(0, Number(bsRaw.taxRate))) : 0,
    gstin: String(bsRaw.gstin || ''),
    upiId: String(bsRaw.upiId || ''),
    bankDetails: String(bsRaw.bankDetails || ''),
    invoiceTerms: String(bsRaw.invoiceTerms || ''),
    defaultDueDays: Number(bsRaw.defaultDueDays || 0),
    invoicePrefix: String(bsRaw.invoicePrefix || 'INV')
  };
  const clinicTodayDDMMYYYY = getClinicAnchorDateDDMMYYYY();

  const invoiceCardsHtml = bills.length
    ? `<div class="d-flex flex-column ui-gap-2-5">
        ${bills.map((b) => {
          const isVoided = String(b.status || '').toLowerCase() === 'voided';
          const isHighlighted = createdBillId && String(b.id) === String(createdBillId);
          const cleanNotes = stripInternalBillMeta(b.notes || '');
          const procIdMatch = String(b.notes || '').match(/\[procs:([^\]]+)\]/);
          const linkedProcIds = procIdMatch
            ? procIdMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
            : [];
          const linkedProcs = linkedProcIds.length
            ? linkedProcIds
                .map((id) => procs.find((pr) => String(pr.id) === id))
                .filter(Boolean)
                .map((pr) => ({
                  name: pr.name || '',
                  teeth: pr.teeth || '',
                  cost: Number(pr.cost || pr.total || 0),
                  discount: Number(pr.discount || 0),
                  total: Number(pr.total || 0)
                }))
            : [];
          const billItemsAttr = linkedProcs.length ? ` data-bill-items="${esc(JSON.stringify(linkedProcs))}"` : '';
          const pays = Array.isArray(b.payments) ? b.payments : [];
          const billPaymentsAttr = pays.length
            ? ` data-bill-payments="${esc(JSON.stringify(pays.map((py) => ({
                date: formatDisplayDate(py.date),
                amount: Number(py.amount || 0),
                refundAmount: Number(py.refundAmount || 0),
                refundReason: py.refundReason || '',
                mode: py.mode || 'UPI / GPay',
                notes: py.notes || ''
              }))))}"`
            : '';
          const doctorNameAttr = ` data-doctor-name="${esc((state.doctor && state.doctor.name) || '')}"`;
          const payRows = pays.map((py) => {
            const pAmt = store.roundCurrency(Number(py.amount || 0));
                const pRef = store.roundCurrency(Math.max(0, Number(py.refundAmount || 0)));
            const pNet = store.roundCurrency(Math.max(0, pAmt - pRef));
            const refBadge = pRef > 0
              ? (pNet <= 0
                ? ' <span class="ui-status ui-status-cancelled">Refunded</span>'
                : ' <span class="ui-status ui-status-waiting">Partial Refund</span>')
              : '';
            const refDetail = pRef > 0
              ? `<div class="small text-danger tabular-nums">Refunded: ${esc(formatINR(pRef))}${py.refundReason ? ` (${esc(py.refundReason)})` : ''} &middot; Net: <strong>${esc(formatINR(pNet))}</strong></div>`
              : '';
            return `
            <div class="d-flex flex-wrap align-items-center justify-content-between py-1 pl-2 mt-1 ui-invoice-pay-item ui-gap-1">
              <div>
                <span class="tabular-nums">${esc(formatDisplayDate(py.date))} &middot; <strong>${esc(formatINR(pAmt))}</strong> (${esc(py.mode || 'UPI / GPay')})${py.notes ? ' — ' + esc(py.notes) : ''}${refBadge}</span>
                ${refDetail}
              </div>
              ${isVoided ? '' : `<span class="d-inline-flex flex-wrap ui-gap-1">
                ${pNet > 0 ? `<button type="button" class="btn btn-xs btn-outline-warning js-bill-refund-pay" data-payment-id="${esc(py.id)}" data-bill-id="${esc(b.id)}" data-amount="${esc(pAmt)}" data-refunded="${esc(pRef)}" data-refundable="${esc(pNet)}" data-mode="${esc(py.mode || 'UPI / GPay')}">Refund</button>` : ''}
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-edit-pay" data-payment-id="${esc(py.id)}" data-amount="${esc(pAmt)}" data-mode="${esc(py.mode || 'UPI / GPay')}" data-date="${esc(py.date || '')}" data-notes="${esc(py.notes || '')}">Edit</button>
                <button type="button" class="btn btn-xs btn-outline-danger js-bill-del-pay" data-payment-id="${esc(py.id)}" data-bill-id="${esc(b.id)}" data-amount="${esc(pAmt)}" data-mode="${esc(py.mode || 'UPI / GPay')}" data-ui-self-confirm="1">Delete</button>
              </span>`}
            </div>`;
          }).join('');
          const bBal = store.roundCurrency(Number(b.balance || 0));
          const bPaid = store.roundCurrency(Number(b.paid || 0));
          const bSub = b.subtotal !== undefined && b.subtotal !== null ? store.roundCurrency(Number(b.subtotal)) : store.roundCurrency(Number(b.amount || 0));
          const bDisc = store.roundCurrency(Math.max(0, Number(b.discountAmount || 0)));
          const bTaxRate = store.roundCurrency(Math.max(0, Number(b.taxRate || 0)));
          const bTaxComp = (b.taxComponents && typeof b.taxComponents === 'object') ? b.taxComponents : {};
          const bDueDate = String(b.dueDate || '');
          const bTerms = String(b.terms || '');
          const bCreditNoteNo = String(b.creditNoteNo || '');
          const bCreditNoteAmt = store.roundCurrency(Math.max(0, Number(b.creditNoteAmount || 0)));
          const dueInfo = getDueStatusInfo(bDueDate, bBal, isVoided, clinicTodayDDMMYYYY);
          const extraInvAttrs =
            ` data-bill-subtotal="${esc(bSub)}"` +
            ` data-bill-discount="${esc(bDisc)}"` +
            ` data-bill-tax-rate="${esc(bTaxRate)}"` +
            (bTaxRate > 0 ? ` data-bill-tax-components="${esc(JSON.stringify(bTaxComp))}"` : '') +
            (bDueDate ? ` data-bill-due-date="${esc(formatDisplayDate(bDueDate))}"` : '') +
            (bTerms ? ` data-bill-terms="${esc(bTerms)}"` : '') +
            (bCreditNoteNo ? ` data-bill-credit-note="${esc(bCreditNoteNo)}" data-bill-credit-amount="${esc(bCreditNoteAmt)}"` : '') +
            (billingSettings.gstin ? ` data-clinic-gstin="${esc(billingSettings.gstin)}"` : '') +
            (billingSettings.upiId ? ` data-clinic-upi="${esc(billingSettings.upiId)}"` : '') +
            (billingSettings.bankDetails ? ` data-clinic-bank="${esc(billingSettings.bankDetails)}"` : '') +
            (dueInfo.isOverdue ? ` data-bill-overdue="${esc(dueInfo.label)}"` : '');
          const statusText = isVoided ? 'Voided' : (bBal <= 0 ? 'Paid' : (bPaid > 0 ? 'Partial' : 'Pending'));
          const railCls = isVoided ? 'ui-invoice-rail--voided' : (bBal <= 0 ? 'ui-invoice-rail--paid' : (bPaid > 0 ? 'ui-invoice-rail--partial' : 'ui-invoice-rail--pending'));
          const dueChipHtml = dueInfo.isOverdue
            ? `<span class="ui-status ui-status-cancelled ui-overdue-badge tabular-nums">${esc(dueInfo.label)}</span>`
            : (dueInfo.label ? `<span class="ui-status ui-status-waiting tabular-nums">${esc(dueInfo.label)}</span>` : '');
          const taxTagHtml = bTaxRate > 0 ? `<span class="badge badge-light border tabular-nums ml-1">GST ${esc(bTaxRate)}%</span>` : '';
          const cnTagHtml = bCreditNoteNo ? `<span class="badge badge-light border tabular-nums ml-1">CN: ${esc(bCreditNoteNo)} (-${esc(formatINR(bCreditNoteAmt))})</span>` : '';
          const upiQrSlotHtml = (!isVoided && bBal > 0 && billingSettings.upiId)
            ? `<div class="ui-invoice-qr mt-2 js-bill-upi-qr" data-upi-pa="${esc(billingSettings.upiId)}" data-upi-pn="${esc((state.doctor && (state.doctor.clinicName || state.doctor.name)) || 'Dentagram Clinic')}" data-upi-am="${esc(bBal)}" data-upi-tn="${esc(b.billNo || b.id)}"><div class="ui-invoice-qr-label">Scan UPI to Pay</div></div>`
            : '';
          const payAmtId = `payAmt_${esc(b.id)}`;
          const payModeId = `payMode_${esc(b.id)}`;
          const paySplitAmtId = `paySplitAmt_${esc(b.id)}`;
          const paySplitModeId = `paySplitMode_${esc(b.id)}`;
          const halfAmt = store.roundForCurrency(bBal / 2, activeCurrencyCode);
          const curSym = (store.getCurrencyMeta(activeCurrencyCode) || {}).symbol || activeCurrencyCode;
          const quickChipHtml = [
            `<button type="button" class="btn btn-xs btn-outline-primary" data-ui-action="set-pay-amt" data-target-id="${payAmtId}" data-amount="${esc(bBal)}">Pay Full</button>`,
            halfAmt > 0 && halfAmt < bBal ? `<button type="button" class="btn btn-xs btn-outline-secondary" data-ui-action="set-pay-amt" data-target-id="${payAmtId}" data-amount="${esc(halfAmt)}">50%</button>` : '',
            bBal >= 500 ? `<button type="button" class="btn btn-xs btn-outline-secondary tabular-nums" data-ui-action="set-pay-amt" data-target-id="${payAmtId}" data-amount="500">${esc(curSym)}500</button>` : '',
            bBal >= 1000 ? `<button type="button" class="btn btn-xs btn-outline-secondary tabular-nums" data-ui-action="set-pay-amt" data-target-id="${payAmtId}" data-amount="1000">${esc(curSym)}1,000</button>` : '',
            `<button type="button" class="btn btn-xs btn-outline-secondary js-bill-split-toggle" aria-expanded="false">+ Split</button>`,
            `<button type="button" class="btn btn-xs btn-outline-primary js-wallet-apply-btn" data-patient-id="${esc(p.id)}" data-bill-id="${esc(b.id)}" data-balance="${esc(bBal)}">Use Wallet</button>`
          ].filter(Boolean).join('');
          const payForm = (!isVoided && bBal > 0)
            ? `<div class="mt-2 pt-2 js-bill-pay-row ui-border-t-dashed" data-bill-id="${esc(b.id)}" data-balance="${esc(bBal)}" data-split-open="0">
                <div class="d-flex flex-wrap align-items-center mb-2 ui-gap-1">${quickChipHtml}</div>
                <div class="form-row align-items-end">
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${payAmtId}" class="small text-muted mb-1">Payment Amount (${esc(activeCurrencyCode)})</label>
                    <input id="${payAmtId}" type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-bill-pay-amt" value="${esc(bBal)}" placeholder="e.g. ${esc(bBal)}">
                  </div>
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${payModeId}" class="small text-muted mb-1">Payment Mode</label>
                    <select id="${payModeId}" class="form-control form-control-sm js-bill-pay-mode">
                      <option value="UPI / GPay">UPI / GPay</option>
                      <option value="Cash">Cash</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div class="col-12 col-sm-4">
                    <button type="button" class="btn btn-sm btn-primary btn-block js-bill-add-pay" data-bill-id="${esc(b.id)}">Record Payment</button>
                  </div>
                </div>
                <div class="form-row align-items-end mt-2 pt-2 ui-border-t-dashed ui-d-none js-bill-split-row">
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${paySplitAmtId}" class="small text-muted mb-1">Second Amount (${esc(activeCurrencyCode)})</label>
                    <input id="${paySplitAmtId}" type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-bill-pay-amt-2" value="" placeholder="Auto remainder">
                  </div>
                  <div class="col-6 col-sm-4 mb-2 mb-sm-0">
                    <label for="${paySplitModeId}" class="small text-muted mb-1">Second Mode</label>
                    <select id="${paySplitModeId}" class="form-control form-control-sm js-bill-pay-mode-2">
                      <option value="Cash" selected>Cash</option>
                      <option value="UPI / GPay">UPI / GPay</option>
                      <option value="Card">Card</option>
                      <option value="Bank Transfer">Bank Transfer</option>
                    </select>
                  </div>
                  <div class="col-12 col-sm-4">
                    <span class="small text-muted tabular-nums js-bill-split-hint">Posts both receipts together.</span>
                  </div>
                </div>
              </div>`
            : '';
          return `<div class="pl-3 py-2 ui-invoice-rail ${railCls}${isHighlighted ? ' ui-bill-card-highlight' : ''}" data-bill-card="${esc(b.id)}">
            <div class="d-flex flex-wrap justify-content-between align-items-start ui-gap-2">
              <div>
                <div class="ui-fw-600 ui-fs-13 ui-text-ink">${esc(b.title || b.description)} <span class="small text-muted font-weight-normal tabular-nums">#${esc(b.billNo || String(b.id).slice(-6))}</span>${taxTagHtml}${cnTagHtml}</div>
                <div class="small text-muted tabular-nums">${esc(formatDisplayDate(b.date))}${bDueDate ? ` &middot; Due: ${esc(formatDisplayDate(bDueDate))}` : ''} &middot; Total: <strong>${esc(formatINR(b.amount))}</strong> &middot; Paid: <strong class="text-success">${esc(formatINR(bPaid))}</strong> &middot; Balance: <strong class="${(!isVoided && bBal > 0) ? 'text-danger' : 'text-muted'}">${esc(formatINR(isVoided ? 0 : bBal))}</strong></div>
                ${cleanNotes ? `<div class="small text-muted mt-1">${esc(cleanNotes)}</div>` : ''}
                ${isVoided && b.voidReason ? `<div class="small text-danger mt-1">Voided: ${esc(b.voidReason)}</div>` : ''}
              </div>
              <div class="d-inline-flex flex-wrap align-items-center ui-gap-1">
                ${apptStatusChip(statusText)}${dueChipHtml}
                ${isVoided ? '' : `<button type="button" class="btn btn-xs btn-outline-secondary js-bill-view-invoice" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-title="${esc(b.title || b.description || 'Invoice')}" data-bill-date="${esc(formatDisplayDate(b.date))}" data-bill-amount="${esc(b.amount)}" data-bill-paid="${esc(bPaid)}" data-bill-balance="${esc(bBal)}" data-bill-mode="${esc(b.mode || 'Pending')}" data-bill-status="${esc(statusText)}" data-bill-notes="${esc(cleanNotes)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}" data-patient-mobile="${esc(p.mobile || '')}"${extraInvAttrs}${billItemsAttr}${billPaymentsAttr}${doctorNameAttr}>View Invoice</button>
                <button type="button" class="btn btn-xs btn-outline-primary js-bill-print-receipt" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-title="${esc(b.title || b.description || 'Invoice')}" data-bill-date="${esc(formatDisplayDate(b.date))}" data-bill-amount="${esc(b.amount)}" data-bill-paid="${esc(bPaid)}" data-bill-balance="${esc(bBal)}" data-bill-mode="${esc(b.mode || 'Pending')}" data-bill-status="${esc(statusText)}" data-bill-notes="${esc(cleanNotes)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}" data-patient-mobile="${esc(p.mobile || '')}"${extraInvAttrs}${billItemsAttr}${billPaymentsAttr}${doctorNameAttr}>Print Receipt</button>
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-share-pdf" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-title="${esc(b.title || b.description || 'Invoice')}" data-bill-date="${esc(formatDisplayDate(b.date))}" data-bill-amount="${esc(b.amount)}" data-bill-paid="${esc(bPaid)}" data-bill-balance="${esc(bBal)}" data-bill-mode="${esc(b.mode || 'Pending')}" data-patient-name="${esc(p.fullName || '')}" data-patient-mobile="${esc(p.mobile || '')}"${extraInvAttrs}>Share PDF</button>
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-credit-note" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-max="${esc(store.roundCurrency(Math.max(0, Number(b.amount || 0) - bCreditNoteAmt)))}">Credit Note</button>
                <button type="button" class="btn btn-xs btn-outline-secondary js-bill-edit" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}" data-bill-amount="${esc(b.amount)}" data-bill-notes="${esc(cleanNotes)}">Edit</button>
                <button type="button" class="btn btn-xs btn-outline-warning js-bill-void" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}" data-bill-paid="${esc(bPaid)}">Void</button>`}
                <button type="button" class="btn btn-xs btn-outline-danger js-bill-delete" data-bill-id="${esc(b.id)}" data-bill-title="${esc(b.title || 'Invoice')}" data-ui-self-confirm="1">Delete</button>
              </div>
            </div>
            <div class="js-bill-inline-editor mt-2 ui-d-none"></div>
            ${payRows ? `<div class="mt-2"><div class="small text-muted ui-fs-12">Payments</div>${payRows}</div>` : ''}
            ${upiQrSlotHtml ? `<div class="ui-invoice-pay-grid mt-2"><div class="flex-fill">${payForm}</div>${upiQrSlotHtml}</div>` : payForm}
          </div>`;
        }).join('')}
      </div>`
    : `<div class="ui-empty-state mt-2"><p class="ui-empty-state-title">No invoices generated yet</p><p class="ui-empty-state-desc">Create an invoice above to record payments and print receipts.</p></div>`;

  const estimates = (state.patientEstimates && (state.patientEstimates[p.id] || state.patientEstimates[String(p.id)])) || [];
  const estStatusChipCls = (st) => {
    const low = String(st || '').toLowerCase();
    if (low === 'completed') return 'ui-status ui-status-done';
    if (low === 'in progress') return 'ui-status ui-status-inchair';
    if (low === 'accepted') return 'ui-status ui-status-confirmed';
    if (low === 'converted') return 'ui-status ui-status-cancelled';
    return 'ui-status ui-status-waiting';
  };
  const nextPhaseStatus = (st) => {
    const low = String(st || '').toLowerCase();
    if (low === 'planned') return 'In Progress';
    if (low === 'in progress') return 'Completed';
    return 'Planned';
  };
  const computePlanPct = (e, status) => {
    const items = Array.isArray(e.items) ? e.items : [];
    if (items.length > 0) {
      const score = items.reduce((s, it) => {
        const low = String((it && it.status) || '').toLowerCase();
        return s + (low === 'completed' ? 1 : (low === 'in progress' ? 0.5 : 0));
      }, 0);
      return Math.round((score / items.length) * 10) * 10;
    }
    const low = String(status || '').toLowerCase();
    if (low === 'completed') return 100;
    if (low === 'in progress') return 50;
    if (low === 'accepted') return 20;
    return 0;
  };
  const estimatesHtml = `<div class="mt-4 pt-3 border-top" data-estimates-section="1">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
      <h3 class="h6 m-0 font-weight-bold ui-text-ink">Treatment Plans &amp; Estimates (${estimates.length})</h3>
      ${estimates.length ? `<button type="button" class="btn btn-xs btn-outline-primary js-est-present-btn" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}">Present to Patient</button>` : ''}
    </div>
    <form id="pdSaveEstimateForm_${esc(context)}" class="mb-3 p-2 rounded border js-unified-estimate-form ui-bg-subtle" data-patient-id="${esc(p.id)}">
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <div class="form-row align-items-end">
        <div class="col-12 col-md-6 mb-2 mb-md-0">
          <label for="pdEstName_${esc(context)}" class="small text-muted mb-1">Treatment Plan / Estimate</label>
          <input id="pdEstName_${esc(context)}" name="name" class="form-control form-control-sm" placeholder="e.g. Full Mouth Rehab / RCT + Crown" value="" required>
        </div>
        <div class="col-6 col-md-3 mb-2 mb-md-0">
          <label for="pdEstTotal_${esc(context)}" class="small text-muted mb-1">Estimated Cost (${esc(activeCurrencyCode)})</label>
          <input id="pdEstTotal_${esc(context)}" name="total" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="e.g. 5000" required>
        </div>
        <div class="col-6 col-md-3">
          <button type="submit" class="btn btn-sm btn-outline-primary btn-block">+ Save Plan</button>
        </div>
      </div>
      <details class="ui-disclosure ui-bill-options-details mt-2">
        <summary class="ui-disclosure-summary small">Optional: Option A/B comparison &amp; staged phases</summary>
        <div class="pt-2">
          <div class="form-row mb-2">
            <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Option Group</label><input name="optionGroup" class="form-control form-control-sm" placeholder="e.g. Tooth 16 Crown"></div>
            <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Option Label</label><input name="optionLabel" class="form-control form-control-sm" placeholder="Option A / B"></div>
            <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Warranty</label><input name="warrantyText" class="form-control form-control-sm" placeholder="e.g. 5 yrs"></div>
            <div class="col-6 col-md-3"><label class="small text-muted mb-1">Timeline</label><input name="timelineText" class="form-control form-control-sm" placeholder="e.g. 2 visits"></div>
          </div>
          <label class="d-inline-flex align-items-center small mb-2 ui-gap-1-5"><input type="checkbox" name="isRecommended" value="1"> Mark as Recommended Option</label>
        </div>
        <div class="pt-1 js-est-phase-builder">
          <div class="js-est-phase-rows d-flex flex-column ui-gap-1-5 mb-2"></div>
          <button type="button" class="btn btn-xs btn-outline-secondary js-est-add-phase-row">+ Add Phase</button>
        </div>
      </details>
    </form>
    ${estimates.length
      ? `<div class="d-flex flex-column ui-gap-2">
          ${estimates.map((e) => {
            const isActive = e.active !== false;
            const planStatus = String(e.status || 'Proposed');
            const items = Array.isArray(e.items) ? e.items.filter((it) => it && typeof it === 'object' && it.name) : [];
            const pctBucket = Math.min(100, Math.max(0, computePlanPct(e, planStatus)));
            const acceptedLabel = e.acceptedAt ? ` &middot; Accepted ${esc(formatDisplayDate(e.acceptedAt))}` : '';
            const itemsJsonAttr = items.length ? ` data-estimate-items="${esc(JSON.stringify(items))}"` : '';
            const phasesHtml = items.length
              ? `<div class="mt-2 pt-2 border-top d-flex flex-column ui-gap-1">
                  ${items.map((it, idx) => {
                    const pStatus = String(it.status || 'Planned');
                    const nxt = nextPhaseStatus(pStatus);
                    const pChipCls = pStatus === 'Completed' ? 'ui-status ui-status-done' : (pStatus === 'In Progress' ? 'ui-status ui-status-inchair' : 'ui-status ui-status-waiting');
                    return `<div class="ui-est-phase-row d-flex flex-wrap justify-content-between align-items-center ui-gap-1-5">
                      <div class="small">
                        <span class="text-muted tabular-nums">${esc(it.phase || `Phase ${idx + 1}`)}:</span>
                        <strong>${esc(it.name)}</strong>${it.teeth ? ` <span class="text-muted tabular-nums">#${esc(it.teeth)}</span>` : ''}${Number(it.cost || 0) > 0 ? ` <span class="tabular-nums text-muted">&middot; ${esc(formatINR(it.cost))}</span>` : ''}
                      </div>
                      <div class="d-inline-flex align-items-center ui-gap-1">
                        <span class="${pChipCls}">${esc(pStatus)}</span>
                        ${isActive ? `<button type="button" class="btn btn-xs btn-outline-secondary js-est-phase-toggle" data-estimate-id="${esc(e.id)}" data-phase-idx="${idx}" data-next-status="${esc(nxt)}"${itemsJsonAttr} title="Mark as ${esc(nxt)}">&rarr; ${esc(nxt)}</button>` : ''}
                      </div>
                    </div>`;
                  }).join('')}
                </div>`
              : '';
            return `<div class="border rounded p-2 ui-est-card" data-estimate-id="${esc(e.id)}" data-option-group="${esc(e.optionGroup || '')}" data-option-label="${esc(e.optionLabel || '')}" data-recommended="${e.isRecommended ? '1' : '0'}" data-warranty="${esc(e.warrantyText || '')}" data-timeline="${esc(e.timelineText || '')}" data-est-name="${esc(e.name)}" data-est-total="${esc(e.total)}" data-est-status="${esc(isActive ? planStatus : 'Converted')}"${itemsJsonAttr}>
              <div class="d-flex flex-wrap justify-content-between align-items-start ui-gap-2">
                <div class="flex-fill">
                  <div class="d-flex flex-wrap align-items-center ui-gap-1-5">
                    ${e.optionLabel ? `<span class="badge badge-info">${esc(e.optionLabel)}</span>` : ''}
                    <span class="font-weight-bold small ui-text-ink">${esc(e.name)}</span>
                    ${e.isRecommended ? `<span class="ui-present-badge">Recommended</span>` : ''}
                    <span class="${estStatusChipCls(isActive ? planStatus : 'Converted')}">${esc(isActive ? planStatus : 'Converted')}</span>
                  </div>
                  <div class="small text-muted tabular-nums mt-1">${esc(e.createdAt || '—')}${acceptedLabel} &middot; <strong>${esc(formatINR(e.total))}</strong>${e.warrantyText ? ` &middot; Warranty: ${esc(e.warrantyText)}` : ''}${e.timelineText ? ` &middot; ${esc(e.timelineText)}` : ''} &middot; ${pctBucket}% done</div>
                  <div class="ui-progress-thin mt-1" role="progressbar" aria-label="Treatment plan progress" aria-valuenow="${pctBucket}" aria-valuemin="0" aria-valuemax="100">
                    <div class="ui-est-progress-fill ui-w-pct-${pctBucket}${pctBucket >= 100 ? ' is-complete' : ''}"></div>
                  </div>
                </div>
                <div class="d-inline-flex flex-wrap align-items-center ui-gap-1">
                  ${(isActive && planStatus === 'Proposed') ? `<button type="button" class="btn btn-xs btn-outline-primary js-est-accept" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}">Accept Plan</button>` : ''}
                  ${isActive ? `<button type="button" class="btn btn-xs btn-outline-secondary js-est-approve-procs" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}" data-estimate-name="${esc(e.name)}">Approve &rarr; Procedures</button>` : ''}
                  ${isActive ? `<select class="form-control form-control-sm ui-est-status-select js-est-status" aria-label="Update plan status" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}">
                    ${['Proposed', 'Accepted', 'In Progress', 'Completed'].map((st) => `<option value="${esc(st)}"${planStatus === st ? ' selected' : ''}>${esc(st)}</option>`).join('')}
                  </select>` : ''}
                  ${isActive ? `<button type="button" class="btn btn-xs btn-primary js-est-convert" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}" data-estimate-name="${esc(e.name)}">Convert to Invoice</button>` : ''}
                  <button type="button" class="btn btn-xs btn-outline-danger js-est-delete" data-estimate-id="${esc(e.id)}" data-patient-id="${esc(p.id)}" data-ui-self-confirm="1">Delete</button>
                </div>
              </div>
              ${phasesHtml}
            </div>`;
          }).join('')}
        </div>`
      : `<div class="small text-muted">No treatment plans or estimates recorded for this patient yet.</div>`}
  </div>`;

  const heading = isConsult ? 'Consultation Billing & Ledger' : (invoiceType === 'indoor' ? 'Indoor Billing & Ledger' : 'Billing & Estimates');

  const discId = isConsult ? 'consultBillDisc' : 'billDisc';
  const dueId = isConsult ? 'consultBillDue' : 'billDue';
  const termsId = isConsult ? 'consultBillTerms' : 'billTerms';
  const taxCbId = isConsult ? 'consultBillTaxCb' : 'billTaxCb';
  const taxTypeId = isConsult ? 'consultBillTaxType' : 'billTaxType';
  const taxRateId = isConsult ? 'consultBillTaxRate' : 'billTaxRate';
  const bsTaxCbId = `bsTaxEnabled_${esc(context)}`;
  const bsTaxTypeId = `bsTaxType_${esc(context)}`;
  const bsTaxRateId = `bsTaxRate_${esc(context)}`;
  const bsGstinId = `bsGstin_${esc(context)}`;
  const bsUpiId = `bsUpi_${esc(context)}`;
  const bsPrefixId = `bsPrefix_${esc(context)}`;
  const bsDueId = `bsDueDays_${esc(context)}`;
  const bsBankId = `bsBank_${esc(context)}`;
  const bsTermsId = `bsTerms_${esc(context)}`;

  const settingsDetailsHtml = `<details class="ui-disclosure ui-billing-settings-details mb-3">
    <summary class="ui-disclosure-summary">Invoice &amp; Tax Settings <span class="text-muted font-weight-normal small ml-1">(${billingSettings.taxEnabled ? `GST ON &middot; ${esc(billingSettings.taxRate)}%` : 'GST OFF &middot; 0%'}${billingSettings.upiId ? ' &middot; UPI set' : ''})</span></summary>
    <form class="js-billing-settings-form p-3 border-top ui-bg-subtle" action="/settings/billing/save" method="post" novalidate>
      <div class="form-row align-items-center mb-2">
        <div class="col-12 col-md-4 mb-2 mb-md-0">
          <label class="d-inline-flex align-items-center mb-0 small font-weight-bold ui-gap-1-5 ui-sig-consent-chk" for="${bsTaxCbId}">
            <input type="checkbox" id="${bsTaxCbId}" class="js-bs-tax-enabled"${billingSettings.taxEnabled ? ' checked' : ''}>
            <span>Apply GST by default (optional)</span>
          </label>
        </div>
        <div class="col-6 col-md-4 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${bsTaxTypeId}">Tax Split</label>
          <select id="${bsTaxTypeId}" name="taxType" class="form-control form-control-sm">
            <option value="cgst_sgst"${billingSettings.taxType === 'cgst_sgst' ? ' selected' : ''}>CGST + SGST (Intra-state)</option>
            <option value="igst"${billingSettings.taxType === 'igst' ? ' selected' : ''}>IGST (Inter-state)</option>
          </select>
        </div>
        <div class="col-6 col-md-4">
          <label class="small text-muted mb-1" for="${bsTaxRateId}">Default GST Rate (%)</label>
          <input id="${bsTaxRateId}" name="taxRate" type="number" min="0" max="28" step="0.5" class="form-control form-control-sm tabular-nums" value="${esc(billingSettings.taxRate)}" placeholder="0">
        </div>
      </div>
      <div class="form-row mb-2">
        <div class="col-12 col-md-4 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${bsGstinId}">Clinic GSTIN</label>
          <input id="${bsGstinId}" name="gstin" type="text" maxlength="30" class="form-control form-control-sm tabular-nums" value="${esc(billingSettings.gstin)}" placeholder="Optional GSTIN">
        </div>
        <div class="col-12 col-md-4 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${bsUpiId}">UPI ID (on invoice)</label>
          <input id="${bsUpiId}" name="upiId" type="text" maxlength="100" class="form-control form-control-sm" value="${esc(billingSettings.upiId)}" placeholder="clinic@upi">
        </div>
        <div class="col-6 col-md-2 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${bsPrefixId}">Prefix</label>
          <input id="${bsPrefixId}" name="invoicePrefix" type="text" maxlength="12" class="form-control form-control-sm tabular-nums" value="${esc(billingSettings.invoicePrefix)}" placeholder="INV">
        </div>
        <div class="col-6 col-md-2">
          <label class="small text-muted mb-1" for="${bsDueId}">Due Days</label>
          <select id="${bsDueId}" name="defaultDueDays" class="form-control form-control-sm tabular-nums">
            ${[0, 7, 15, 30, 45, 60].map((d) => `<option value="${d}"${Number(billingSettings.defaultDueDays) === d ? ' selected' : ''}>${d === 0 ? 'On receipt' : `Net ${d}`}</option>`).join('')}
          </select>
        </div>
      </div>
      <div class="form-row mb-2">
        <div class="col-12 col-md-6 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${bsBankId}">Bank Details (optional, shown on print)</label>
          <input id="${bsBankId}" name="bankDetails" type="text" maxlength="300" class="form-control form-control-sm" value="${esc(billingSettings.bankDetails)}" placeholder="Bank name, A/C #, IFSC">
        </div>
        <div class="col-12 col-md-6">
          <label class="small text-muted mb-1" for="${bsTermsId}">Default Payment Terms / Footer Note</label>
          <input id="${bsTermsId}" name="invoiceTerms" type="text" maxlength="400" class="form-control form-control-sm" value="${esc(billingSettings.invoiceTerms)}" placeholder="e.g. Payment due within 15 days">
        </div>
      </div>
      <div class="d-flex justify-content-end align-items-center ui-gap-2">
        <span class="small text-muted mr-auto">Healthcare services stay tax-exempt when GST is off.</span>
        <button type="submit" class="btn btn-sm btn-outline-primary">Save Settings</button>
      </div>
    </form>
  </details>`;

  return `<div class="card p-3 ui-billing-ledger" data-billing-workspace="${esc(context)}" data-patient-id="${esc(p.id)}" data-billing-settings="${esc(JSON.stringify(billingSettings))}">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
      <h2 class="h5 m-0">${esc(heading)}</h2>
      <div class="d-flex flex-wrap align-items-center tabular-nums ui-gap-1-5" data-billing-badges="1">
        <span class="badge badge-light border">Billed: ${esc(formatINR(totalBilled))}</span>
        <span class="badge badge-success">Paid: ${esc(formatINR(totalPaid))}</span>
        <span class="badge ${totalDue > 0 ? 'badge-warning' : 'badge-secondary'}">Balance Due: ${esc(formatINR(totalDue))}</span>
      </div>
    </div>
    ${settingsDetailsHtml}
    ${unbilledHtml}
    <form ${billFormAttrs}>
      <input type="hidden" name="patientId" value="${esc(p.id)}">
      <input type="hidden" name="patientID" value="${esc(p.id)}">
      <input type="hidden" name="invoiceType" value="${esc(invoiceType)}">
      <input type="hidden" name="returnLedger" value="1">
      <input type="hidden" name="sourceProcIds" class="js-bill-source-procs" value="${esc(initProcIdsVal)}">
      <input type="hidden" name="applyTax" class="js-bill-apply-tax-hidden" value="${billingSettings.taxEnabled ? '1' : '0'}">
      <div class="small font-weight-bold mb-2 ui-text-ink">+ New Invoice</div>
      <div class="form-row">
        <div class="col-12 col-md-6 mb-2">
          <label class="small text-muted mb-1" for="${esc(descId)}">Treatment / Description</label>
          <input id="${esc(descId)}" name="${isConsult ? 'title' : 'description'}" class="form-control form-control-sm js-bill-init-desc" required placeholder="e.g. Root Canal, Crown, Consult" value="${esc(initTitleVal)}">
        </div>
        <div class="col-6 col-md-3 mb-2">
          <label class="small text-muted mb-1" for="${esc(totalId)}">Total (${esc(activeCurrencyCode)})</label>
          <input id="${esc(totalId)}" name="${isConsult ? 'amount' : 'total'}" type="text" inputmode="decimal" autocomplete="off" required class="form-control form-control-sm tabular-nums js-bill-init-total" value="${esc(initTotalVal)}" placeholder="e.g. 1500">
        </div>
        <div class="col-6 col-md-3 mb-2">
          <label class="small text-muted mb-1" for="${esc(paidId)}">Initial Paid (${esc(activeCurrencyCode)})</label>
          <input id="${esc(paidId)}" name="paid" type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-bill-init-paid" value="" placeholder="0">
        </div>
      </div>
      <details class="ui-disclosure ui-bill-options-details mb-2">
        <summary class="ui-disclosure-summary small">Optional: Discount, Due Date, Terms &amp; GST <span class="text-muted font-weight-normal js-bill-tax-preview tabular-nums ml-1"></span></summary>
        <div class="pt-2 pb-1">
          <div class="form-row mb-2">
            <div class="col-6 col-md-3 mb-2 mb-md-0">
              <label class="small text-muted mb-1" for="${esc(discId)}">Discount (${esc(activeCurrencyCode)})</label>
              <input id="${esc(discId)}" name="discount" type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-bill-discount" placeholder="0">
            </div>
            <div class="col-6 col-md-3 mb-2 mb-md-0">
              <label class="small text-muted mb-1" for="${esc(dueId)}">Due Date</label>
              <input id="${esc(dueId)}" name="dueDate" type="date" class="form-control form-control-sm tabular-nums">
            </div>
            <div class="col-12 col-md-6">
              <label class="small text-muted mb-1" for="${esc(termsId)}">Invoice Terms</label>
              <input id="${esc(termsId)}" name="terms" type="text" maxlength="400" class="form-control form-control-sm" value="${esc(billingSettings.invoiceTerms)}" placeholder="Optional payment terms">
            </div>
          </div>
          <div class="form-row align-items-center">
            <div class="col-12 col-md-4 mb-2 mb-md-0">
              <label class="d-inline-flex align-items-center mb-0 small ui-gap-1-5 ui-sig-consent-chk" for="${esc(taxCbId)}">
                <input type="checkbox" id="${esc(taxCbId)}" class="js-bill-apply-tax-cb"${billingSettings.taxEnabled ? ' checked' : ''}>
                <span>Apply GST (optional, default OFF)</span>
              </label>
            </div>
            <div class="col-6 col-md-4">
              <label class="small text-muted mb-1" for="${esc(taxTypeId)}">Tax Type</label>
              <select id="${esc(taxTypeId)}" name="taxType" class="form-control form-control-sm js-bill-tax-type">
                <option value="cgst_sgst"${billingSettings.taxType === 'cgst_sgst' ? ' selected' : ''}>CGST + SGST</option>
                <option value="igst"${billingSettings.taxType === 'igst' ? ' selected' : ''}>IGST</option>
              </select>
            </div>
            <div class="col-6 col-md-4">
              <label class="small text-muted mb-1" for="${esc(taxRateId)}">GST Rate (%)</label>
              <input id="${esc(taxRateId)}" name="taxRate" type="number" min="0" max="28" step="0.5" class="form-control form-control-sm tabular-nums js-bill-tax-rate" value="${esc(billingSettings.taxRate)}" placeholder="0">
            </div>
          </div>
        </div>
      </details>
      <div class="form-row align-items-end">
        <div class="col-12 col-md-6 mb-2 mb-md-0">
          <label class="small text-muted mb-1" for="${esc(modeId)}">Payment Mode <span class="text-muted">(auto-Pending when Paid = 0)</span></label>
          <select id="${esc(modeId)}" name="mode" class="form-control form-control-sm js-bill-init-mode" disabled>
            <option value="Pending" selected>Pending (Collect Later)</option>
            <option value="UPI / GPay">UPI / GPay</option>
            <option value="Cash">Cash</option>
            <option value="Card">Card</option>
            <option value="Bank Transfer">Bank Transfer</option>
          </select>
        </div>
        <div class="col-12 col-md-6 text-md-right">
          <button type="submit" class="btn btn-sm btn-primary btn-block" hx-disabled-elt="this">Create Invoice</button>
        </div>
      </div>
      <div class="ui-clinical-feedback mt-2" role="status" aria-live="polite"></div>
    </form>
    <div id="consultBillResult" role="status" aria-live="polite"></div>
    <div class="mt-2">
      <div class="d-flex justify-content-between align-items-center mb-2">
        <strong class="small text-muted">Patient Invoices (${bills.length})</strong>
      </div>
      ${invoiceCardsHtml}
    </div>
    ${estimatesHtml}
    <div class="mt-4 pt-3 border-top js-patient-wallet-card" data-patient-id="${esc(p.id)}">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
        <h3 class="h6 m-0 font-weight-bold ui-text-ink">Patient Advance Wallet</h3>
        <span class="badge badge-light border tabular-nums js-wallet-bal-badge">Balance: Loading&hellip;</span>
      </div>
      <div class="form-row align-items-end">
        <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Advance Deposit (${esc(activeCurrencyCode)})</label><input type="number" min="1" step="0.01" class="form-control form-control-sm tabular-nums js-wallet-add-amt" placeholder="e.g. 2000" aria-label="Advance deposit amount"></div>
        <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Mode</label><select class="form-control form-control-sm js-wallet-add-mode" aria-label="Advance deposit payment mode"><option value="UPI / GPay">UPI / GPay</option><option value="Cash">Cash</option><option value="Card">Card</option><option value="Bank Transfer">Bank Transfer</option></select></div>
        <div class="col-8 col-md-4 mb-2 mb-md-0"><label class="small text-muted mb-1">Reference / Notes</label><input type="text" maxlength="120" class="form-control form-control-sm js-wallet-add-notes" placeholder="Optional note" aria-label="Advance deposit reference or notes"></div>
        <div class="col-4 col-md-2"><button type="button" class="btn btn-sm btn-outline-primary btn-block js-wallet-add-btn" data-patient-id="${esc(p.id)}">+ Add</button></div>
      </div>
      <div class="small text-muted mt-2 js-wallet-tx-list"></div>
    </div>
    <div class="mt-4 pt-3 border-top js-patient-emi-card" data-patient-id="${esc(p.id)}">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
        <h3 class="h6 m-0 font-weight-bold ui-text-ink">Installment / EMI Schedules</h3>
      </div>
      <div class="form-row align-items-end mb-2">
        <div class="col-12 col-md-4 mb-2 mb-md-0"><label class="small text-muted mb-1">Plan Title</label><input type="text" maxlength="120" class="form-control form-control-sm js-emi-title" placeholder="e.g. Ortho / Implant Milestones" aria-label="Installment plan title"></div>
        <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Total (${esc(activeCurrencyCode)})</label><input type="number" min="1" step="0.01" class="form-control form-control-sm tabular-nums js-emi-total" placeholder="e.g. 24000" aria-label="Installment plan total"></div>
        <div class="col-6 col-md-3 mb-2 mb-md-0"><label class="small text-muted mb-1">Installments</label><select class="form-control form-control-sm js-emi-count" aria-label="Number of installments"><option value="3">3 Monthly</option><option value="4">4 Monthly</option><option value="6">6 Monthly</option><option value="12">12 Monthly</option></select></div>
        <div class="col-12 col-md-2"><button type="button" class="btn btn-sm btn-outline-primary btn-block js-emi-create-btn" data-patient-id="${esc(p.id)}">Create</button></div>
      </div>
      <div class="js-emi-list small text-muted"></div>
    </div>
  </div>`;
}

function buildBillingHtml(patientId, opts = {}) {
  return buildUnifiedBillingLedgerHtml(patientId, { context: 'consultation', createdBillId: opts.createdBillId || '' });
}

function buildPreviewAndPrintHtml(patientId) {
  const pid = resolvePatientId(patientId);
  const p = findPatient(pid);
  if (!p) return buildNoPatientSelectedHtml('consultation summary');
  const conds = (state.dentalConditions || []).filter((x) => String(x.patientId) === String(p.id));
  const procs = (state.dentalProcedures || []).filter((x) => String(x.patientId) === String(p.id));
  const rxs = (state.prescriptions || []).filter((x) => String(x.patientId) === String(p.id));
  const exams = (state.clinicalExams || []).filter((x) => String(x.patientId) === String(p.id));
  const notes = (state.notes || []).filter((x) => String(x.patientId) === String(p.id));
  const bills = (state.patientBills && (state.patientBills[p.id] || state.patientBills[String(p.id)])) || [];
  const activeBills = bills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
  const totalBilled = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));
  const totalPaid = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.paid || 0)), 0));
  const totalDue = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.balance || 0)), 0));
  const allergyAlerts = getPatientAllergyAlertList(p);

  const examHtml = exams.map((ex) => `<li><strong>${esc(formatDisplayDate(ex.date))}</strong>: ${esc(ex.chiefComplaint || 'Checkup')}${ex.oralExam ? ` · Findings: ${esc(ex.oralExam)}` : ''}${ex.diagnosis ? ` · Dx: ${esc(ex.diagnosis)}` : ''}${ex.treatmentPlan ? ` · Plan: ${esc(ex.treatmentPlan)}` : ''}</li>`).join('') || '<li class="text-muted">None recorded</li>';
  const condHtml = conds.map((c) => `<li>Tooth #${esc(c.teeth)}: ${esc(c.conditionName)} (${esc(formatDisplayDate(c.date))})</li>`).join('') || '<li class="text-muted">None charted</li>';
  const procTableHtml = procs.length
    ? `<div class="table-responsive"><table class="table table-sm table-bordered mb-3 ui-invoice-table"><thead><tr><th>Procedure</th><th class="ui-w-90">Tooth</th><th class="text-right">Fee</th><th class="text-right">Discount</th><th class="text-right">Net</th></tr></thead><tbody>${procs.map((x) => `<tr><td>${esc(x.name)}${x.notes ? `<div class="small text-muted">${esc(x.notes)}</div>` : ''}</td><td class="tabular-nums">#${esc(x.teeth || '—')}</td><td class="text-right tabular-nums">${esc(formatINR(x.cost != null ? x.cost : x.total))}</td><td class="text-right tabular-nums">${esc(formatINR(x.discount || 0))}</td><td class="text-right tabular-nums font-weight-bold">${esc(formatINR(x.total))}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="small text-muted mb-3">No procedures recorded.</p>';
  const rxTableHtml = rxs.length
    ? `<div class="table-responsive"><table class="table table-sm table-bordered mb-3 ui-invoice-table"><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instructions</th></tr></thead><tbody>${rxs.map((x) => `<tr><td><strong>${esc(x.medicine)}</strong></td><td>${esc(x.dosage || '—')}</td><td>${esc(x.duration || '—')}</td><td>${esc(x.instruction || '—')}</td></tr>`).join('')}</tbody></table></div>`
    : '<p class="small text-muted mb-3">No prescriptions recorded.</p>';
  const noteHtml = notes.map((n) => `<li><strong>${esc(formatDisplayDate(n.date))}</strong> (${esc(n.arch || 'General')}): ${esc(n.note || n.text)}</li>`).join('');
  const billTableHtml = bills.length
    ? `<div class="table-responsive"><table class="table table-sm table-bordered mb-3 ui-invoice-table"><thead><tr><th>Invoice</th><th>Date</th><th class="text-right">Total</th><th class="text-right">Paid</th><th class="text-right">Balance</th><th>Status</th></tr></thead><tbody>${bills.map((b) => {
        const isVoided = String(b.status || '').toLowerCase() === 'voided';
        const bBal = store.roundCurrency(Number(b.balance || 0));
        const bPaid = store.roundCurrency(Number(b.paid || 0));
        const st = isVoided ? 'Voided' : (bBal <= 0 ? 'Paid' : (bPaid > 0 ? 'Partial' : 'Pending'));
        return `<tr><td><strong>${esc(b.title || b.description || 'Invoice')}</strong> <span class="small text-muted tabular-nums">#${esc(b.billNo || String(b.id).slice(-6))}</span></td><td class="tabular-nums">${esc(formatDisplayDate(b.date))}</td><td class="text-right tabular-nums">${esc(formatINR(isVoided ? 0 : b.amount))}</td><td class="text-right tabular-nums">${esc(formatINR(isVoided ? 0 : bPaid))}</td><td class="text-right tabular-nums">${esc(formatINR(isVoided ? 0 : bBal))}</td><td>${esc(st)}</td></tr>`;
      }).join('')}</tbody></table></div>`
    : '<p class="small text-muted mb-3">No invoices recorded.</p>';

  const doc = state.doctor || {};
  const clinicHeader = doc.clinicName || doc.name || 'Dentagram Dental Clinic';
  const clinicLogoUrl = String(doc.clinicLogoUrl || '').trim();
  const docName = doc.name ? (doc.name.startsWith('Dr') ? doc.name : `Dr. ${doc.name}`) : 'Attending Dentist';
  const docQual = String(doc.qualification || '').trim();
  const docReg = String(doc.registrationNo || doc.regNo || doc.dentalRegNo || '').trim();
  const docCredLine = [docName, docQual, docReg ? `Reg. No: ${docReg}` : ''].filter(Boolean).join(' · ');
  const rawAddr = String(doc.address || '').trim();
  const rawCity = String(doc.city || '').trim();
  const rawState = String(doc.state || '').trim();
  const addrParts = [];
  if (rawAddr) addrParts.push(rawAddr);
  if (rawCity && !rawAddr.toLowerCase().includes(rawCity.toLowerCase())) addrParts.push(rawCity);
  if (rawState && !rawAddr.toLowerCase().includes(rawState.toLowerCase())) addrParts.push(rawState);
  const clinicAddr = addrParts.join(', ');
  const clinicPhone = String(doc.phone || '').trim();
  const ageVal = computePatientAgeYears(p);
  const ageGender = `${ageVal !== null ? `${ageVal} yrs / ` : ''}${formatGenderLabel(p.gender)}`;
  const printDate = formatDisplayDate(getClinicAnchorDateDDMMYYYY());
  const allergyBanner = allergyAlerts.length
    ? `<div class="alert alert-warning py-2 px-3 mb-3 small"><strong>Allergies / Medical Alerts:</strong> ${esc(allergyAlerts.join(', '))}</div>`
    : '<div class="small text-muted mb-3"><strong>Allergies / Medical Alerts:</strong> None reported</div>';
  const logoHtml = clinicLogoUrl
    ? `<img src="${esc(clinicLogoUrl)}" alt="${esc(clinicHeader)} logo" class="ui-invoice-logo" data-ui-hide-on-error="1">`
    : '';
  return `<div class="card p-4 ui-print-sheet ui-invoice-sheet">
    <div class="d-flex flex-wrap justify-content-end ui-gap-1-5 mb-2 ui-print-hide">
      <button type="button" class="btn btn-sm btn-outline-primary js-print-procedures-bill" data-patient-id="${esc(p.id)}" data-patient-name="${esc(p.fullName || '')}" data-patient-file="${esc(p.fileNumber || '')}" data-patient-mobile="${esc(p.mobile || '')}">Print Bill / Invoice</button>
      <button type="button" class="btn btn-sm btn-primary js-print-case-paper" data-ui-action="print-case-paper">Print Summary</button>
    </div>
    <div class="ui-invoice-header ui-print-letterhead">
      ${logoHtml}
      <h2 class="ui-invoice-clinic-name">${esc(clinicHeader)}</h2>
      ${clinicAddr ? `<div class="ui-invoice-clinic-sub">${esc(clinicAddr)}</div>` : ''}
      <div class="ui-invoice-doc-line">${esc(docCredLine)}</div>
      <div class="ui-invoice-clinic-sub">Attending Doctor: <strong>${esc(docName)}</strong>${clinicPhone ? ` &middot; Contact: <span class="tabular-nums">${esc(clinicPhone)}</span>` : ''}</div>
    </div>
    <div class="ui-invoice-badge-bar">CLINICAL SUMMARY &amp; BILLING STATEMENT</div>
    <div class="ui-invoice-meta-grid">
      <div class="ui-invoice-meta-col">
        <div><span class="ui-invoice-meta-label">Patient:</span> <strong>${esc(p.fullName)}</strong></div>
        <div class="tabular-nums"><span class="ui-invoice-meta-label">Mobile:</span> ${esc(p.mobile || '—')}</div>
        <div class="tabular-nums"><span class="ui-invoice-meta-label">File #:</span> ${esc(p.fileNumber || '—')} &middot; ${esc(ageGender)}</div>
      </div>
      <div class="ui-invoice-meta-col ui-invoice-meta-col-right">
        <div class="tabular-nums"><span class="ui-invoice-meta-label">Date:</span> ${esc(printDate)}</div>
        <div><span class="ui-invoice-meta-label">Branch:</span> ${esc(p.locationName || 'Main Clinic')}</div>
        <div><span class="ui-invoice-meta-label">Attending Doctor:</span> ${esc(docName)}</div>
      </div>
    </div>
    ${allergyBanner}
    <h6 class="ui-invoice-section-title">Clinical Examination</h6><ul class="mb-3">${examHtml}</ul>
    <h6 class="ui-invoice-section-title">Dental Findings</h6><ul class="mb-3">${condHtml}</ul>
    <h6 class="ui-invoice-section-title">Procedures</h6>${procTableHtml}
    <h6 class="ui-invoice-section-title">Prescriptions</h6>${rxTableHtml}
    ${noteHtml ? `<h6 class="ui-invoice-section-title">Clinical Notes</h6><ul class="mb-3">${noteHtml}</ul>` : ''}
    <h6 class="ui-invoice-section-title">Billing Summary</h6>
    ${billTableHtml}
    <div class="ui-invoice-totals">
      <div class="ui-invoice-totals-row"><span>Total Billed</span><strong class="tabular-nums">${esc(formatINR(totalBilled))}</strong></div>
      <div class="ui-invoice-totals-row"><span>Total Paid</span><strong class="tabular-nums text-success">${esc(formatINR(totalPaid))}</strong></div>
      <div class="ui-invoice-totals-row ui-invoice-totals-grand"><span>Balance Due</span><strong class="tabular-nums">${esc(formatINR(totalDue))}</strong></div>
    </div>
    ${bills.length ? `<div class="ui-invoice-words"><span class="ui-invoice-meta-label">${totalDue > 0 ? 'Balance due in words:' : 'Total billed in words:'}</span> <strong>${esc(numberToWords(totalDue > 0 ? totalDue : totalBilled, activeCurrencyCode))}</strong></div>` : ''}
    <div class="ui-invoice-footer">
      <div class="small text-muted">Thank you for visiting ${esc(clinicHeader)}.</div>
      <div class="ui-invoice-sig">
        <div class="ui-invoice-sig-line"></div>
        <div class="small font-weight-bold">${esc(docName)}</div>
        <div class="small text-muted">Authorized Signature</div>
      </div>
    </div>
  </div>`;
}

function buildExpensesTableHtml(includeOobBadge = false) {
  const list = state.expensesList || [];
  const totalExp = store.roundCurrency(list.reduce((s, e) => s + Number(e.amount || 0), 0));
  const badgeOob = includeOobBadge
    ? `<span id="expenseTotalBadge" hx-swap-oob="outerHTML" class="badge badge-info ui-fs-14 ui-tabular-nums">Total Logged Expenses: ${esc(formatINR(totalExp))}</span>`
    : '';
  const rows = list.map((e) => `<tr>
    <td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(e.date))}</td>
    <td data-label="Category">${esc(e.category)}</td>
    <td data-label="Vendor">${esc(e.vendor)}</td>
    <td class="ui-tabular-nums" data-label="Amount"><strong>${esc(formatINR(e.amount))}</strong></td>
    <td data-label="Mode">${esc(e.mode)}</td>
    <td data-label="Notes">${esc(e.notes || '')}</td>
    <td class="ui-nowrap" data-label="Action">
      <button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-exp-edit" data-id="${esc(e.id)}" data-date="${esc(e.date)}" data-category="${esc(e.category)}" data-vendor="${esc(e.vendor)}" data-amount="${esc(e.amount)}" data-mode="${esc(e.mode)}" data-notes="${esc(e.notes || '')}">Edit</button>
      <button type="button" class="btn btn-xs btn-outline-danger" data-undo-delete="/expense/delete" data-undo-id="${esc(e.id)}" data-undo-target="#expenseTableWrap" data-undo-toast="Expense deleted" data-undo-sync="expense" data-ui-self-confirm="1">Delete</button>
    </td>
  </tr>`).join('') || '<tr><td colspan="7" class="text-center text-muted ui-empty-row">No expenses logged yet.</td></tr>';
  return `${badgeOob}<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th><th>Notes</th><th class="ui-w-130">Action</th></tr></thead><tbody>${rows}</tbody></table></div>`;
}

function buildBillPanelHtml(patientId, invoiceType = 'op') {
  return buildUnifiedBillingLedgerHtml(patientId, { context: 'patient', invoiceType });
}

  return {
    buildUnifiedBillingLedgerHtml,
    buildBillingHtml,
    buildPreviewAndPrintHtml,
    buildBillPanelHtml,
    buildExpensesTableHtml
  };
}

module.exports = { createBillingViews };
