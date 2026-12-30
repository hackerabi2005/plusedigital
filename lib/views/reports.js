const { renderCurrencyOptionsHtml } = require('../shell');
const {
  store,
  esc,
  getTokenColor,
  normalizeDateDDMMYYYY,
  parseDDMMYYYY,
  formatDisplayDate,
  apptStatusChip,
  stripInternalBillMeta
} = require('./helpers');
const { formatTime12h } = require('./home');
const { injectIntoSettingsShell } = require('./settings');

function parseAnyDateToUtcMs(raw) {
  const s = String(raw || '').trim();
  if (!s) return NaN;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) {
    const y = parseInt(iso[1], 10);
    const m = parseInt(iso[2], 10) - 1;
    const d = parseInt(iso[3], 10);
    const dt = new Date(Date.UTC(y, m, d));
    return (dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d) ? dt.getTime() : NaN;
  }
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmy) {
    const d = parseInt(dmy[1], 10);
    const m = parseInt(dmy[2], 10) - 1;
    const y = parseInt(dmy[3], 10);
    const dt = new Date(Date.UTC(y, m, d));
    return (dt.getUTCFullYear() === y && dt.getUTCMonth() === m && dt.getUTCDate() === d) ? dt.getTime() : NaN;
  }
  const parsed = Date.parse(s);
  if (!Number.isNaN(parsed)) {
    const tmp = new Date(parsed);
    return Date.UTC(tmp.getFullYear(), tmp.getMonth(), tmp.getDate());
  }
  return NaN;
}

function utcMsToSortKey(ms) {
  if (!Number.isFinite(ms)) return '0000-00-00';
  const d = new Date(ms);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}

function classifyPaymentMode(raw) {
  const s = String(raw || '').trim().toLowerCase();
  if (/cash/.test(s)) return 'cash';
  if (/upi|gpay|phonepe|paytm|bhim|\bqr\b/.test(s)) return 'upi';
  if (/card|visa|master|debit|credit|\bpos\b|rupay/.test(s)) return 'card';
  if (/bank|neft|rtgs|imps|transfer|cheque|check|wire/.test(s)) return 'bank';
  return 'other';
}

function createReportsViews(ctx, { renderPatientAlertBadgeHtml, buildExpensesTableHtml, buildInventoryTableHtml }) {
  const {
    state,
    tokensCss,
    activeCurrencyCode,
    activeCurrencySymbol,
    formatINR,
    findPatient,
    getStateCounts,
    getClinicAnchorDateDDMMYYYY,
    getEffectiveAppointmentStatus
  } = ctx;

  function renderPercentBarSvg(pct, fillColor, ariaLabel) {
    const clamped = Math.max(0, Math.min(100, Number(pct || 0)));
    const track = getTokenColor('--ui-surface-subtle', 'rgb(238, 242, 242)', tokensCss);
    const fill = fillColor || getTokenColor('--ui-teal', 'rgb(11, 100, 102)', tokensCss);
    const bar = clamped > 0 ? `<rect x="0" y="0" width="${clamped.toFixed(1)}%" height="8" rx="4" fill="${esc(fill)}"></rect>` : '';
    return `<svg class="d-block ui-w-100p" width="100%" height="8" role="img" aria-label="${esc(ariaLabel)}"><rect x="0" y="0" width="100%" height="8" rx="4" fill="${esc(track)}"></rect>${bar}</svg>`;
  }

function renderProfileSubPage(section, readPage) {
  const counts = getStateCounts();
  let title = 'Doctor & Clinic Profile';
  let content = '';
  const clinicTitle = (state.doctor && state.doctor.clinicName) || 'Dentagram';

  if (section === 'usage') {
    title = 'Clinic Usage, Collections & Backup';
    const txRows = (state.walletTransactions || []).map((t) => `<tr><td class="ui-tabular-nums" data-label="Date">${esc(t.date)}</td><td data-label="Product">${esc(t.product)}</td><td data-label="Type">${esc(t.type)}</td><td class="ui-tabular-nums" data-label="Amount">${esc(formatINR(t.amount))}</td><td data-label="Status"><span class="badge badge-success">${esc(t.status)}</span></td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Wallet History" class="text-center text-muted">No wallet transactions yet.</td></tr>';
    content = `
      <div class="row mb-4 ui-tabular-nums">
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Patients</div><div id="usagePatientsCount" class="h4 m-0">${counts.patients}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Appointments</div><div id="usageAppointmentsCount" class="h4 m-0">${counts.appointments}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Total Collected</div><div id="usageCollectedVal" class="h4 m-0 text-success">${esc(formatINR(state.totalCollected || 0))}</div></div></div>
        <div class="col-md-3 col-6 mb-2"><div class="card p-3"><div class="small text-muted">Pending Balance</div><div id="usagePendingVal" class="h4 m-0">${esc(formatINR(state.totalPending || 0))}</div></div></div>
      </div>
      <div class="card p-3 mb-4">
        <div class="d-flex flex-wrap justify-content-between align-items-start ui-gap-3">
          <div>
            <h2 class="h6 mb-1">Clinic Data Backup &amp; Recovery</h2>
            <p class="small text-muted mb-3">Exports your clinic&rsquo;s patients, appointments, clinical records, and billing.</p>
            <div class="d-flex flex-wrap ui-gap-2">
              <a href="/api/local-store?download=1" download="dentagram-clinic-backup.json" class="btn btn-sm btn-primary">Download Clinic Backup</a>
              <a href="/report/export.csv" download="patients-export.csv" class="btn btn-sm btn-outline-secondary">Export Patients CSV</a>
            </div>
          </div>
          <div class="pt-1">
            <button type="button" class="btn btn-sm btn-outline-danger" hx-post="/api/local-store/clear-patients" hx-confirm="Permanently clear all patient records, appointments, notes, and bills under your doctor account? Clinic settings remain intact." hx-swap="none" data-ui-toast="All patient data cleared" data-ui-zero-ids="usagePatientsCount,usageAppointmentsCount" data-ui-zero-inr-ids="usageCollectedVal,usagePendingVal" data-ui-sync="clear-patients">Clear All Patient Data</button>
          </div>
        </div>
      </div>
      <div class="card p-3 mb-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
          <h2 class="h6 m-0">SMS &amp; WhatsApp messaging gateway</h2>
          <span class="ui-pill-quiet">Coming soon</span>
        </div>
        <p class="small text-muted mb-0">Live SMS and WhatsApp SMS integration is coming soon in the next Dentagram release. Once your API keys are connected, automated reminders and billing alerts will send directly from here.</p>
      </div>
      <h2 class="h6 mb-2">Messaging Wallet &amp; Credit History (Preview)</h2>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Product</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>${txRows}</tbody></table></div>`;
  } else if (section === 'expenses') {
    title = 'Clinic Expenses Ledger';
    const totalExp = store.roundCurrency((state.expensesList || []).reduce((s, e) => s + Number(e.amount || 0), 0));
    const todayExpDate = getClinicAnchorDateDDMMYYYY();
    content = `
      <div class="mb-3"><span id="expenseTotalBadge" class="badge badge-info ui-fs-14 ui-tabular-nums">Total Logged Expenses: ${esc(formatINR(totalExp))}</span></div>
      <datalist id="expCategoryPresets">
        <option value="Dental Consumables"></option>
        <option value="Lab Fees"></option>
        <option value="Clinic Rent &amp; Utilities"></option>
        <option value="Staff Salaries"></option>
        <option value="Equipment &amp; Maintenance"></option>
        <option value="Sterilization &amp; PPE"></option>
        <option value="Marketing &amp; Printing"></option>
        <option value="Clinic Operations"></option>
      </datalist>
      <form class="mb-3 p-3 ui-bg-subtle ui-rounded" hx-post="/expense/add" hx-target="#expenseTableWrap" hx-swap="innerHTML" data-ui-reset="1" data-ui-toast="Expense saved" data-ui-sync="expense">
        <div class="form-row align-items-end">
          <div class="col-6 col-md-2 mb-2"><label for="expDate" class="small text-muted mb-1">Date</label><input id="expDate" name="date" class="form-control form-control-sm tabular-nums" value="${esc(todayExpDate)}" placeholder="DD/MM/YYYY" required></div>
          <div class="col-6 col-md-3 mb-2"><label for="expCat" class="small text-muted mb-1">Category</label><input id="expCat" name="category" list="expCategoryPresets" class="form-control form-control-sm" placeholder="Dental Consumables" required></div>
          <div class="col-12 col-md-3 mb-2"><label for="expVendor" class="small text-muted mb-1">Vendor</label><input id="expVendor" name="vendor" class="form-control form-control-sm" placeholder="Supplier name" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="expAmt" class="small text-muted mb-1">Amount (${esc(activeCurrencySymbol)})</label><input id="expAmt" name="amount" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" placeholder="1500" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="expMode" class="small text-muted mb-1">Mode</label><select id="expMode" name="mode" class="form-control form-control-sm"><option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></div>
        </div>
        <div class="form-row align-items-end">
          <div class="col-12 col-md-10 mb-2"><label for="expNotes" class="small text-muted mb-1">Notes (Optional)</label><input id="expNotes" name="notes" class="form-control form-control-sm" placeholder="Invoice #, item summary, or remarks"></div>
          <div class="col-12 col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Expense</button></div>
        </div>
      </form>
      <div id="expenseTableWrap">${buildExpensesTableHtml(false)}</div>
      <div id="expenseInlineEdit" class="card p-3 mt-3 ui-d-none ui-bg-subtle">
        <div class="small font-weight-bold mb-2">Edit Expense Entry</div>
        <div id="expenseEditErr" class="alert alert-danger d-none py-1 px-2 small mb-2" role="alert"></div>
        <form id="expenseEditForm" novalidate>
          <input type="hidden" id="editExpId" name="id">
          <div class="form-row align-items-end">
            <div class="col-6 col-md-2 mb-2"><label for="editExpDate" class="small text-muted mb-1">Date</label><input id="editExpDate" name="date" class="form-control form-control-sm tabular-nums" placeholder="DD/MM/YYYY" required></div>
            <div class="col-6 col-md-3 mb-2"><label for="editExpCat" class="small text-muted mb-1">Category</label><input id="editExpCat" name="category" list="expCategoryPresets" class="form-control form-control-sm" required></div>
            <div class="col-12 col-md-3 mb-2"><label for="editExpVendor" class="small text-muted mb-1">Vendor</label><input id="editExpVendor" name="vendor" aria-label="Vendor" class="form-control form-control-sm" required></div>
            <div class="col-6 col-md-2 mb-2"><label for="editExpAmt" class="small text-muted mb-1">Amount (${esc(activeCurrencySymbol)})</label><input id="editExpAmt" name="amount" type="number" min="0.01" step="0.01" class="form-control form-control-sm tabular-nums" required></div>
            <div class="col-6 col-md-2 mb-2"><label for="editExpMode" class="small text-muted mb-1">Mode</label><select id="editExpMode" name="mode" class="form-control form-control-sm"><option>UPI</option><option>Cash</option><option>Bank Transfer</option><option>Card</option></select></div>
          </div>
          <div class="form-row align-items-end">
            <div class="col-12 col-md-10 mb-2"><label for="editExpNotes" class="small text-muted mb-1">Notes</label><input id="editExpNotes" name="notes" class="form-control form-control-sm" placeholder="Remarks"></div>
            <div class="col-12 col-md-2 mb-2 d-flex ui-gap-1"><button type="submit" class="btn btn-sm btn-primary flex-fill">Save</button><button type="button" id="cancelExpEditBtn" class="btn btn-sm btn-outline-secondary">Cancel</button></div>
          </div>
        </form>
      </div>
      <script src="/ui/pages/expenses.js" defer></script>`;
  } else if (section === 'inventory') {
    title = 'Clinic Inventory & Stock';
    content = `
      <datalist id="invCategoryPresets">
        <option value="Restorative"></option>
        <option value="Endodontics"></option>
        <option value="Consumables"></option>
        <option value="Sterilization &amp; PPE"></option>
        <option value="Anesthetics"></option>
        <option value="Impression Materials"></option>
        <option value="Orthodontics"></option>
        <option value="Surgical"></option>
      </datalist>
      <datalist id="invUnitPresets">
        <option value="Boxes"></option>
        <option value="Packs"></option>
        <option value="Syringes"></option>
        <option value="Bottles"></option>
        <option value="Pieces"></option>
        <option value="Units"></option>
        <option value="Kits"></option>
      </datalist>
      <form class="mb-3 p-3 ui-bg-subtle ui-rounded" hx-post="/inventory/add" hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-reset="1" data-ui-toast="Inventory item added">
        <div class="form-row align-items-end">
          <div class="col-6 col-md-2 mb-2"><label for="invSku" class="small text-muted mb-1">SKU (Optional)</label><input id="invSku" name="sku" class="form-control form-control-sm tabular-nums" placeholder="Auto e.g. INV-001"></div>
          <div class="col-12 col-md-3 mb-2"><label for="invName" class="small text-muted mb-1">Item Name</label><input id="invName" name="name" class="form-control form-control-sm" placeholder="e.g. Composite Syringe" required></div>
          <div class="col-6 col-md-2 mb-2"><label for="invCat" class="small text-muted mb-1">Category</label><input id="invCat" name="category" list="invCategoryPresets" class="form-control form-control-sm" placeholder="e.g. Restorative"></div>
          <div class="col-6 col-md-1 mb-2"><label for="invStock" class="small text-muted mb-1">Qty</label><input id="invStock" name="stock" type="number" min="0" class="form-control form-control-sm tabular-nums" value="" placeholder="10" required></div>
          <div class="col-6 col-md-1 mb-2"><label for="invUnit" class="small text-muted mb-1">Unit</label><input id="invUnit" name="unit" list="invUnitPresets" class="form-control form-control-sm" value="" placeholder="Boxes"></div>
          <div class="col-6 col-md-1 mb-2"><label for="invReorder" class="small text-muted mb-1">Reorder</label><input id="invReorder" name="reorderLevel" type="number" min="0" class="form-control form-control-sm tabular-nums" value="" placeholder="5"></div>
          <div class="col-12 col-md-2 mb-2"><button type="submit" class="btn btn-sm btn-primary btn-block">+ Add Stock</button></div>
        </div>
        <div class="form-row align-items-end">
          <div class="col-6 col-md-3 mb-2"><label for="invBatch" class="small text-muted mb-1">Batch No. (Optional)</label><input id="invBatch" name="batchNo" class="form-control form-control-sm tabular-nums" placeholder="e.g. B-2026-04" maxlength="60"></div>
          <div class="col-6 col-md-3 mb-2"><label for="invExpiry" class="small text-muted mb-1">Expiry Date (Optional)</label><input id="invExpiry" name="expiryDate" class="form-control form-control-sm tabular-nums" placeholder="DD/MM/YYYY" maxlength="20"></div>
          <div class="col-6 col-md-3 mb-2"><label for="invCost" class="small text-muted mb-1">Unit Cost (${esc(activeCurrencySymbol)})</label><input id="invCost" name="unitCost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" placeholder="0.00"></div>
          <div class="col-6 col-md-3 mb-2"><label for="invSupplier" class="small text-muted mb-1">Supplier (Optional)</label><input id="invSupplier" name="supplierName" class="form-control form-control-sm" placeholder="Supplier / Distributor" maxlength="120"></div>
        </div>
      </form>
      <div id="inventoryTableWrap">${buildInventoryTableHtml()}</div>
      <div id="inventoryInlineEdit" class="card p-3 mt-3 ui-d-none ui-bg-subtle">
        <div class="small font-weight-bold mb-2">Edit Inventory Item</div>
        <form id="inventoryEditForm">
          <input type="hidden" id="editInvId" name="id">
          <div class="form-row align-items-end">
            <div class="col-6 col-md-2 mb-2"><label for="editInvSku" class="small text-muted mb-1">SKU</label><input id="editInvSku" name="sku" class="form-control form-control-sm tabular-nums"></div>
            <div class="col-12 col-md-3 mb-2"><label for="editInvName" class="small text-muted mb-1">Item Name</label><input id="editInvName" name="name" class="form-control form-control-sm" required></div>
            <div class="col-6 col-md-2 mb-2"><label for="editInvCat" class="small text-muted mb-1">Category</label><input id="editInvCat" name="category" list="invCategoryPresets" class="form-control form-control-sm"></div>
            <div class="col-4 col-md-1 mb-2"><label for="editInvStock" class="small text-muted mb-1">Qty</label><input id="editInvStock" name="stock" type="number" min="0" class="form-control form-control-sm tabular-nums" required></div>
            <div class="col-4 col-md-1 mb-2"><label for="editInvUnit" class="small text-muted mb-1">Unit</label><input id="editInvUnit" name="unit" list="invUnitPresets" class="form-control form-control-sm"></div>
            <div class="col-4 col-md-1 mb-2"><label for="editInvReorder" class="small text-muted mb-1">Reorder</label><input id="editInvReorder" name="reorderLevel" type="number" min="0" class="form-control form-control-sm tabular-nums"></div>
            <div class="col-12 col-md-2 mb-2 d-flex ui-gap-1"><button type="submit" class="btn btn-sm btn-primary flex-fill">Save</button><button type="button" id="cancelInvEditBtn" class="btn btn-sm btn-outline-secondary">Cancel</button></div>
          </div>
          <div class="form-row align-items-end">
            <div class="col-6 col-md-3 mb-2"><label for="editInvBatch" class="small text-muted mb-1">Batch No.</label><input id="editInvBatch" name="batchNo" class="form-control form-control-sm tabular-nums" maxlength="60"></div>
            <div class="col-6 col-md-3 mb-2"><label for="editInvExpiry" class="small text-muted mb-1">Expiry Date</label><input id="editInvExpiry" name="expiryDate" class="form-control form-control-sm tabular-nums" placeholder="DD/MM/YYYY" maxlength="20"></div>
            <div class="col-6 col-md-3 mb-2"><label for="editInvCost" class="small text-muted mb-1">Unit Cost (${esc(activeCurrencySymbol)})</label><input id="editInvCost" name="unitCost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums"></div>
            <div class="col-6 col-md-3 mb-2"><label for="editInvSupplier" class="small text-muted mb-1">Supplier</label><input id="editInvSupplier" name="supplierName" class="form-control form-control-sm" maxlength="120"></div>
          </div>
        </form>
      </div>
      <script src="/ui/pages/inventory.js" defer></script>`;
  } else {
    title = 'Doctor & Clinic Profile';
    const d = state.doctor || {};
    const b1 = (d.locations && d.locations[0] && d.locations[0].name) || 'Main Clinic';
    const b2 = (d.locations && d.locations[1] && d.locations[1].name) || '';
    const specs = ['General Dentistry', 'Endodontics', 'Orthodontics', 'Prosthodontics', 'Periodontics', 'Oral & Maxillofacial Surgery', 'Pediatric Dentistry', 'Implantology', 'Cosmetic Dentistry'];
    const specOpts = specs.map((s) => `<option value="${esc(s)}"${String(d.specialization || 'General Dentistry') === s ? ' selected' : ''}>${esc(s)}</option>`).join('');
    content = `
      <div class="d-flex flex-wrap align-items-center justify-content-between mb-3 p-3 rounded border ui-bg-subtle ui-gap-2">
        <div>
          <div class="font-weight-bold ui-text-ink">${esc(d.name || 'Doctor')} <span class="ui-pill-quiet ml-2">Login ID: ${esc(d.loginId || d.userId || '')}</span></div>
          <div class="small text-muted">${esc(d.clinicName || 'Dentagram Dental Clinic')} &middot; Clinic Account</div>
        </div>
        <div class="d-flex flex-wrap ui-gap-1-5">
          <a href="/home/usage" class="btn btn-sm btn-outline-secondary">Usage &amp; Backup</a>
        </div>
      </div>

      <div id="profileSaveAlert" class="mb-3 ui-d-none" role="status"></div>

      <form id="doctorProfileForm" class="card p-3 mb-4">
        <h2 class="h6 font-weight-bold mb-3 pb-2 border-bottom">Edit Doctor &amp; Clinic Information</h2>
        <div class="form-row">
          <div class="col-md-6 mb-3">
            <label for="profDoctorName" class="small font-weight-bold mb-1">Doctor Full Name *</label>
            <input id="profDoctorName" name="doctorName" type="text" class="form-control form-control-sm" value="${esc(d.name || '')}" maxlength="100" required>
          </div>
          <div class="col-md-6 mb-3">
            <label for="profClinicName" class="small font-weight-bold mb-1">Clinic / Practice Name *</label>
            <input id="profClinicName" name="clinicName" type="text" class="form-control form-control-sm" value="${esc(d.clinicName || '')}" maxlength="120" required>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profQualification" class="small font-weight-bold mb-1">Qualification / Degree</label>
            <input id="profQualification" name="qualification" type="text" class="form-control form-control-sm" value="${esc(d.qualification || '')}" placeholder="e.g. BDS, MDS" maxlength="100">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profRegNo" class="small font-weight-bold mb-1">Dental Reg. No.</label>
            <input id="profRegNo" name="registrationNo" type="text" class="form-control form-control-sm" value="${esc(d.registrationNo || '')}" placeholder="e.g. DCI-12345" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profSpec" class="small font-weight-bold mb-1">Specialization</label>
            <select id="profSpec" name="specialization" class="form-control form-control-sm">${specOpts}</select>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profPhone" class="small font-weight-bold mb-1">Phone</label>
            <input id="profPhone" name="phone" type="tel" class="form-control form-control-sm tabular-nums" value="${esc(d.phone || '')}" maxlength="20">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profEmail" class="small font-weight-bold mb-1">Email</label>
            <input id="profEmail" name="email" type="email" class="form-control form-control-sm" value="${esc(d.email || '')}" maxlength="120">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profCurrency" class="small font-weight-bold mb-1">Clinic Currency</label>
            <select id="profCurrency" name="currencyCode" class="form-control form-control-sm">${renderCurrencyOptionsHtml(d.currencyCode || activeCurrencyCode)}</select>
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-6 mb-3">
            <label for="profBranch1" class="small font-weight-bold mb-1">Primary Branch / Location *</label>
            <input id="profBranch1" name="branch1Name" type="text" class="form-control form-control-sm" value="${esc(b1)}" maxlength="120" required>
          </div>
          <div class="col-md-6 mb-3">
            <label for="profBranch2" class="small font-weight-bold mb-1">Second Branch (Optional)</label>
            <input id="profBranch2" name="branch2Name" type="text" class="form-control form-control-sm" value="${esc(b2)}" maxlength="120" placeholder="Leave blank if single clinic">
          </div>
        </div>
        <div class="form-row">
          <div class="col-md-4 mb-3">
            <label for="profCity" class="small font-weight-bold mb-1">City</label>
            <input id="profCity" name="city" type="text" class="form-control form-control-sm" value="${esc(d.city || '')}" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profState" class="small font-weight-bold mb-1">State</label>
            <input id="profState" name="state" type="text" class="form-control form-control-sm" value="${esc(d.state || '')}" maxlength="60">
          </div>
          <div class="col-md-4 mb-3">
            <label for="profAddress" class="small font-weight-bold mb-1">Clinic Address</label>
            <input id="profAddress" name="address" type="text" class="form-control form-control-sm" value="${esc(d.address || '')}" maxlength="200">
          </div>
        </div>
        <div class="d-flex justify-content-end">
          <button type="submit" class="btn btn-sm btn-primary px-4">Save Clinic Profile</button>
        </div>
      </form>

      <form id="doctorPasswordForm" class="card p-3 mb-4">
        <h2 class="h6 font-weight-bold mb-3 pb-2 border-bottom">Change Account Password</h2>
        <div id="pwSaveAlert" class="mb-2 ui-d-none" role="status"></div>
        <div class="form-row">
          <div class="col-md-4 mb-2">
            <label for="curPw" class="small font-weight-bold mb-1">Current Password *</label>
            <input id="curPw" name="currentPassword" type="password" class="form-control form-control-sm" autocomplete="current-password" required>
          </div>
          <div class="col-md-4 mb-2">
            <label for="nxtPw" class="small font-weight-bold mb-1">New Password (min 8 chars) *</label>
            <input id="nxtPw" name="newPassword" type="password" class="form-control form-control-sm" minlength="8" maxlength="128" autocomplete="new-password" required>
          </div>
          <div class="col-md-4 mb-2">
            <label for="cfmPw" class="small font-weight-bold mb-1">Confirm New Password *</label>
            <input id="cfmPw" name="confirmPassword" type="password" class="form-control form-control-sm" minlength="8" maxlength="128" autocomplete="new-password" required>
          </div>
        </div>
        <div class="d-flex justify-content-end mt-2">
          <button type="submit" class="btn btn-sm btn-outline-primary px-4">Update Password</button>
        </div>
      </form>

      <div class="card p-3">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-1 ui-gap-2">
          <h2 class="h6 m-0 ui-fw-600">SMS &amp; WhatsApp messaging (Optional Add-on)</h2>
        </div>
        <p class="small text-muted m-0">Direct SMS reminders and WhatsApp Business API notifications are optional add-ons that activate once messaging API keys are connected.</p>
      </div>

      <script src="/ui/pages/profile.js" defer></script>`;
  }

  const showBackToAccount = section !== 'inventory' && section !== 'expenses';
  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom ui-gap-2">
      <h1 class="h4 m-0">${esc(title)}</h1>
      ${showBackToAccount ? '<a href="/home/profileview" class="btn btn-sm btn-outline-secondary">Back to Account</a>' : ''}
    </div>
    ${content}
  </div></div>`;
  const profileSectionActiveKey = section === 'inventory'
    ? 'inventory'
    : section === 'expenses'
      ? 'expenses'
      : (section === 'usage' || section === 'paymenthistory')
        ? 'profile'
        : '';
  return injectIntoSettingsShell(readPage, body, title, clinicTitle, profileSectionActiveKey);
}

function buildReportModuleHtml(moduleName, readPartial, range = {}) {
  const m = String(moduleName || 'patient').toLowerCase();
  const printBtn = `<button type="button" class="btn btn-sm btn-outline-secondary ui-print-hide" data-ui-action="print-page">Print</button>`;

  if (m.includes('patient') && !m.includes('checkin')) {
    let html = readPartial('report_patient.html');
    html = html
      .replace(/From Date Created/g, 'From Added Date')
      .replace(/To Date Created/g, 'To Added Date');
    html = html.replace(
      '<div class="cardHeadingText">Report Results</div>',
      `<div class="d-flex justify-content-between align-items-center"><div class="cardHeadingText">Report Results</div><div class="d-inline-flex ui-gap-1-5"><button type="button" class="btn btn-xs btn-outline-secondary ui-print-hide" data-ui-action="print-page">Print</button></div></div>`
    );
    html = html.replace('<div class="table-responsive">', '<div class="table-responsive" tabindex="0">');
    html = html.replace(
      '$("#GenerateReport").click(function (e) {',
      'Generatereport();\n        $("#GenerateReport").click(function (e) {'
    );
    return html;
  }

  const dialCode = String((state && state.dialCode) || (state && state.doctor && state.doctor.dialCode) || '91').replace(/\D/g, '') || '91';
  if (m.includes('followup')) {
    const followups = (state.consultations || []).filter((co) => co && String(co.followupDate || '').trim());
    const rows = followups.map((co) => {
      const p = findPatient(co.patientId);
      const pName = co.patientName || (p && p.fullName) || co.patientId || 'Patient';
      const mobile = co.mobile || (p && p.mobile) || '—';
      const locName = co.locationName || (p && p.locationName) || 'Main Clinic';
      const alertHtml = renderPatientAlertBadgeHtml(co.patientId);
      const hasScheduledAppt = (state.appointments || []).some((a) =>
        String(a.patientId) === String(co.patientId) &&
        String(a.date || '') === String(co.followupDate || '') &&
        String(a.status || '').toLowerCase() !== 'cancelled'
      );
      const statusChip = hasScheduledAppt
        ? apptStatusChip('Scheduled')
        : '<span class="ui-status ui-status-waiting">Follow-Up Due</span>';
      const fDigits = store.normalizePhone(mobile === '—' ? '' : mobile, dialCode);
      const fWaDigits = fDigits.length === 10 ? `${dialCode}${fDigits}` : fDigits;
      const fWaLink = fDigits.length >= 10
        ? `<a href="https://wa.me/${fWaDigits}?text=${encodeURIComponent(`Hi ${pName}, friendly reminder for your dental follow-up due on ${formatDisplayDate(co.followupDate)}.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline-success" aria-label="WhatsApp recall for ${esc(pName)}" title="Send WhatsApp recall"><i class="fab fa-whatsapp" aria-hidden="true"></i></a>`
        : '';
      return `<tr>
        <td class="ui-tabular-nums" data-label="Follow-Up Date"><strong>${esc(formatDisplayDate(co.followupDate))}</strong></td>
        <td data-label="Patient"><a class="ui-fw-600" href="/patient/detail?patientid=${encodeURIComponent(co.patientId)}">${esc(pName)}</a>${alertHtml}</td>
        <td class="ui-tabular-nums" data-label="Mobile">${esc(mobile)}</td>
        <td data-label="Branch">${esc(locName)}</td>
        <td class="ui-tabular-nums" data-label="Consultation Date">${esc(formatDisplayDate(co.date))}</td>
        <td data-label="Status">${statusChip}</td>
        <td data-label="Action" class="ui-print-hide"><div class="d-inline-flex ui-gap-1"><a href="/dental/consultation?patientid=${encodeURIComponent(co.patientId)}" class="btn btn-sm btn-outline-primary">Consult</a>${fWaLink}</div></td>
      </tr>`;
    }).join('')
      || '<tr><td colspan="7" data-label="Follow-Ups" class="text-center text-muted">No consultation follow-up dates recorded for the selected filters.</td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Follow-Ups Report (${followups.length})</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Follow-Up Date</th><th>Patient</th><th>Mobile</th><th>Branch</th><th>Consultation Date</th><th>Status</th><th class="ui-print-hide">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('appointment')) {
    const rows = state.appointments.map((a) => `<tr><td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(a.date))}</td><td class="ui-tabular-nums" data-label="Time">${esc(formatTime12h(a.time))}</td><td data-label="Patient"><a href="/patient/detail?patientid=${encodeURIComponent(a.patientId)}">${esc(a.title)}</a></td><td class="ui-tabular-nums" data-label="Mobile">${esc(a.mobile)}</td><td data-label="Branch">${esc(a.locationName)}</td><td data-label="Treatment">${esc(a.treatment || 'Consultation')}</td><td data-label="Status">${apptStatusChip(getEffectiveAppointmentStatus(a))}</td></tr>`).join('')
      || '<tr><td colspan="7" data-label="Appointments" class="text-center text-muted py-3">No appointments recorded for the selected filters. <a href="/calendar/index" class="btn btn-xs btn-outline-primary ml-2 ui-print-hide">Book on Calendar</a></td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Appointment Report (${state.appointments.length})</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Time</th><th>Patient</th><th>Mobile</th><th>Branch</th><th>Treatment</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('billing') || m.includes('financial') || m.includes('payment')) {
    const allBills = [];
    for (const [pid, bills] of Object.entries(state.patientBills || {})) {
      const p = findPatient(pid);
      if (p && p.active === false) continue;
      for (const b of bills || []) {
        allBills.push({ ...b, patientId: pid, patientName: p ? p.fullName : pid });
      }
    }
    const billingMeta = (state && state.reportBillingMeta && typeof state.reportBillingMeta === 'object')
      ? state.reportBillingMeta
      : { ssrBilling: false, locationId: '', fromDate: '', toDate: '', pendingOnly: false };
    const isPendingOnly = Boolean(billingMeta.pendingOnly);
    const activeBills = allBills.filter((b) => String(b.status || '').toLowerCase() !== 'voided');
    const pendingBillsCount = activeBills.filter((b) => Number(b.balance || 0) > 0).length;
    const totalAmt = store.roundCurrency(activeBills.reduce((s, b) => s + Math.max(0, Number(b.amount || 0)), 0));

    // 1. Daily payment-mode split (net of refund_amount) from bill_payments
    const allPayments = Array.isArray(state.billPayments) ? state.billPayments : [];
    const modeTotals = { cash: 0, upi: 0, card: 0, bank: 0, other: 0 };
    const modeCounts = { cash: 0, upi: 0, card: 0, bank: 0, other: 0 };
    const dailyMap = new Map();
    let totalRefunded = 0;
    let totalNetCollected = 0;
    let totalPaymentCount = 0;
    for (const py of allPayments) {
      const gross = Math.max(0, Number(py.amount || 0));
      const refund = Math.max(0, Number(py.refundAmount || 0));
      const net = store.roundCurrency(Math.max(0, gross - refund));
      totalRefunded = store.roundCurrency(totalRefunded + refund);
      totalNetCollected = store.roundCurrency(totalNetCollected + net);
      totalPaymentCount += 1;
      const bucket = classifyPaymentMode(py.mode);
      modeTotals[bucket] = store.roundCurrency(modeTotals[bucket] + net);
      modeCounts[bucket] += 1;
      const ms = parseAnyDateToUtcMs(py.date);
      const dayKey = Number.isFinite(ms) ? utcMsToSortKey(ms) : String(py.date || 'Unknown');
      const dayLabel = Number.isFinite(ms) ? formatDisplayDate(py.date) : (String(py.date || '').trim() || 'Unknown');
      if (!dailyMap.has(dayKey)) {
        dailyMap.set(dayKey, { dayKey, label: dayLabel, cash: 0, upi: 0, card: 0, bank: 0, other: 0, total: 0, refunded: 0, count: 0 });
      }
      const dRec = dailyMap.get(dayKey);
      dRec[bucket] = store.roundCurrency(dRec[bucket] + net);
      dRec.total = store.roundCurrency(dRec.total + net);
      dRec.refunded = store.roundCurrency(dRec.refunded + refund);
      dRec.count += 1;
    }
    const dailyRows = Array.from(dailyMap.values()).sort((a, b) => b.dayKey.localeCompare(a.dayKey));
    const showOtherMode = modeTotals.other > 0 || modeCounts.other > 0;
    const modeDefs = [
      { key: 'upi', label: 'UPI', color: getTokenColor('--ui-teal', 'rgb(11, 100, 102)', tokensCss) },
      { key: 'cash', label: 'Cash', color: getTokenColor('--ui-ok', 'rgb(11, 122, 67)', tokensCss) },
      { key: 'card', label: 'Card', color: getTokenColor('--ui-saffron', 'rgb(217, 138, 26)', tokensCss) },
      { key: 'bank', label: 'Bank Transfer', color: getTokenColor('--ui-ink-secondary', 'rgb(62, 80, 77)', tokensCss) },
      ...(showOtherMode ? [{ key: 'other', label: 'Other', color: getTokenColor('--ui-muted', 'rgb(85, 102, 99)', tokensCss) }] : [])
    ];
    const modeBarsHtml = modeDefs.map((md) => {
      const amt = modeTotals[md.key];
      const cnt = modeCounts[md.key];
      const pct = totalNetCollected > 0 ? ((amt / totalNetCollected) * 100) : 0;
      return `<div class="col-12 col-sm-6 col-lg-3 mb-2">
        <div class="ui-billing-metric-tile h-100">
          <div class="d-flex justify-content-between align-items-baseline small mb-1">
            <span class="font-weight-bold ui-text-ink">${esc(md.label)}</span>
            <span class="ui-tabular-nums text-muted">${pct.toFixed(1)}%</span>
          </div>
          <div class="h6 m-0 mb-1 ui-fw-700 ui-tabular-nums ui-text-ink">${esc(formatINR(amt))}</div>
          ${renderPercentBarSvg(pct, md.color, `${md.label}: ${pct.toFixed(1)}% of collections`)}
          <div class="small text-muted mt-1 ui-tabular-nums">${cnt} ${cnt === 1 ? 'payment' : 'payments'}</div>
        </div>
      </div>`;
    }).join('');
    const dailyTableRowsHtml = dailyRows.length
      ? dailyRows.map((d) => `<tr>
          <td class="ui-tabular-nums" data-label="Date"><strong>${esc(d.label)}</strong></td>
          <td class="text-right ui-tabular-nums" data-label="Cash">${esc(formatINR(d.cash))}</td>
          <td class="text-right ui-tabular-nums" data-label="UPI">${esc(formatINR(d.upi))}</td>
          <td class="text-right ui-tabular-nums" data-label="Card">${esc(formatINR(d.card))}</td>
          <td class="text-right ui-tabular-nums" data-label="Bank">${esc(formatINR(d.bank))}</td>
          ${showOtherMode ? `<td class="text-right ui-tabular-nums" data-label="Other">${esc(formatINR(d.other))}</td>` : ''}
          <td class="text-right ui-tabular-nums font-weight-bold" data-label="Net Total">${esc(formatINR(d.total))}</td>
          <td class="text-right ui-tabular-nums" data-label="Payments">${d.count}</td>
        </tr>`).join('')
      : `<tr><td colspan="${showOtherMode ? 8 : 7}" data-label="Daily Split" class="text-center text-muted py-3">No payments recorded in this date range.</td></tr>`;
    const dailyFooterHtml = dailyRows.length
      ? `<tfoot><tr class="ui-bg-subtle font-weight-bold ui-mode-total-row">
          <td data-label="Totals">Total</td>
          <td class="text-right ui-tabular-nums" data-label="Cash">${esc(formatINR(modeTotals.cash))}</td>
          <td class="text-right ui-tabular-nums" data-label="UPI">${esc(formatINR(modeTotals.upi))}</td>
          <td class="text-right ui-tabular-nums" data-label="Card">${esc(formatINR(modeTotals.card))}</td>
          <td class="text-right ui-tabular-nums" data-label="Bank">${esc(formatINR(modeTotals.bank))}</td>
          ${showOtherMode ? `<td class="text-right ui-tabular-nums" data-label="Other">${esc(formatINR(modeTotals.other))}</td>` : ''}
          <td class="text-right ui-tabular-nums" data-label="Net Total">${esc(formatINR(totalNetCollected))}</td>
          <td class="text-right ui-tabular-nums" data-label="Payments">${totalPaymentCount}</td>
        </tr></tfoot>`
      : '';
    const modeSplitCardHtml = `<details class="ui-disclosure ui-billing-analytics-disclosure">
      <summary class="ui-disclosure-summary">
        <span class="ui-fw-600 ui-text-ink">Daily Payment-Mode Split</span>
        <span class="small text-muted ui-tabular-nums">Net ${esc(formatINR(totalNetCollected))} &middot; ${totalPaymentCount} ${totalPaymentCount === 1 ? 'payment' : 'payments'}</span>
      </summary>
      <section class="card p-3" id="billingModeSplitCard" aria-labelledby="billingModeSplitHeading">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
          <div>
            <h3 id="billingModeSplitHeading" class="h6 m-0 ui-fw-700 ui-text-ink">Daily Payment-Mode Split</h3>
            <p class="small text-muted m-0">Net collections by payment date${totalRefunded > 0 ? ` (after ${esc(formatINR(totalRefunded))} refunded)` : ''}.</p>
          </div>
          <span class="ui-status ui-status-done ui-tabular-nums">Net Received: ${esc(formatINR(totalNetCollected))} (${totalPaymentCount})</span>
        </div>
        <div class="row mb-2">${modeBarsHtml}</div>
        <div class="table-responsive" tabindex="0" aria-label="Daily collections by payment mode">
          <table class="table table-sm mb-0 ui-responsive-cards ui-billing-table">
            <thead><tr><th>Date</th><th class="text-right">Cash</th><th class="text-right">UPI</th><th class="text-right">Card</th><th class="text-right">Bank</th>${showOtherMode ? '<th class="text-right">Other</th>' : ''}<th class="text-right">Net Total</th><th class="text-right">Payments</th></tr></thead>
            <tbody>${dailyTableRowsHtml}</tbody>
            ${dailyFooterHtml}
          </table>
        </div>
      </section>
    </details>`;

    // 2. Receivables Aging Buckets (uses un-dated active unpaid bills so old dues stay visible on Today Cash)
    const anchorDt = parseDDMMYYYY(getClinicAnchorDateDDMMYYYY());
    const todayUtc = anchorDt && !Number.isNaN(anchorDt.getTime())
      ? Date.UTC(anchorDt.getFullYear(), anchorDt.getMonth(), anchorDt.getDate())
      : Date.now();
    const agingBuckets = [
      { key: 'current', label: 'Current', sub: 'Not yet due', amount: 0, count: 0, color: getTokenColor('--ui-ok', 'rgb(11, 122, 67)', tokensCss) },
      { key: 'd1_30', label: '1–30 Days', sub: 'Overdue', amount: 0, count: 0, color: getTokenColor('--ui-saffron', 'rgb(217, 138, 26)', tokensCss) },
      { key: 'd31_60', label: '31–60 Days', sub: 'Overdue', amount: 0, count: 0, color: getTokenColor('--ui-dental-fracture', 'rgb(194, 94, 0)', tokensCss) },
      { key: 'd61_90', label: '61–90 Days', sub: 'Overdue', amount: 0, count: 0, color: getTokenColor('--ui-danger', 'rgb(180, 35, 24)', tokensCss) },
      { key: 'd90p', label: '90+ Days', sub: 'Past due', amount: 0, count: 0, color: getTokenColor('--ui-danger-dark', 'rgb(143, 27, 18)', tokensCss) }
    ];
    const agingSourceBills = Array.isArray(state.agingBills) ? state.agingBills : activeBills;
    const agingValidBills = [];
    for (const b of agingSourceBills) {
      if (String(b.status || '').toLowerCase() === 'voided') continue;
      const bPt = findPatient(b.patientId);
      if (bPt && bPt.active === false) continue;
      const bal = Math.max(0, Number(b.balance || 0));
      if (bal <= 0) continue;
      agingValidBills.push({ ...b, patientName: b.patientName || (bPt ? bPt.fullName : b.patientId) });
      const refMs = Number.isFinite(parseAnyDateToUtcMs(b.dueDate))
        ? parseAnyDateToUtcMs(b.dueDate)
        : parseAnyDateToUtcMs(b.date);
      const ageDays = Number.isFinite(refMs) ? Math.floor((todayUtc - refMs) / 86400000) : 0;
      const idx = ageDays <= 0 ? 0 : (ageDays <= 30 ? 1 : (ageDays <= 60 ? 2 : (ageDays <= 90 ? 3 : 4)));
      agingBuckets[idx].amount = store.roundCurrency(agingBuckets[idx].amount + bal);
      agingBuckets[idx].count += 1;
    }
    const agingTotal = store.roundCurrency(agingBuckets.reduce((s, bk) => s + bk.amount, 0));
    const agingCount = agingValidBills.length;
    const agingCardsHtml = agingBuckets.map((bk) => {
      const pct = agingTotal > 0 ? ((bk.amount / agingTotal) * 100) : 0;
      return `<div class="col-6 col-md mb-2">
        <div class="ui-billing-metric-tile h-100">
          <div class="d-flex justify-content-between align-items-baseline small">
            <span class="font-weight-bold ui-text-ink">${esc(bk.label)}</span>
            <span class="ui-tabular-nums text-muted">${pct.toFixed(0)}%</span>
          </div>
          <div class="small text-muted mb-1">${esc(bk.sub)}</div>
          <div class="h6 m-0 mb-1 ui-fw-700 ui-tabular-nums ui-text-ink">${esc(formatINR(bk.amount))}</div>
          ${renderPercentBarSvg(pct, bk.color, `${bk.label}: ${pct.toFixed(1)}% of pending balance`)}
          <div class="small text-muted mt-1 ui-tabular-nums">${bk.count} ${bk.count === 1 ? 'invoice' : 'invoices'}</div>
        </div>
      </div>`;
    }).join('');
    const hasRange = Boolean(range && (range.fromDt || range.toDt));
    const agingCardHtml = `<details class="ui-disclosure ui-billing-analytics-disclosure">
      <summary class="ui-disclosure-summary">
        <span class="ui-fw-600 ui-text-ink">Receivables Aging</span>
        <span class="small text-muted ui-tabular-nums">${esc(formatINR(agingTotal))} across ${agingCount} unpaid ${agingCount === 1 ? 'invoice' : 'invoices'}</span>
      </summary>
      <section class="card p-3" id="billingAgingCard" aria-labelledby="billingAgingHeading">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
          <div>
            <h3 id="billingAgingHeading" class="h6 m-0 ui-fw-700 ui-text-ink">Receivables Aging</h3>
            <p class="small text-muted m-0">All active unpaid invoices by due date (or invoice date when no due date is set).</p>
          </div>
          <span class="ui-status ui-status-waiting ui-tabular-nums">Total Pending: ${esc(formatINR(agingTotal))}</span>
        </div>
        <div class="row">${agingCardsHtml}</div>
      </section>
    </details>`;

    // 3. Procedure Revenue Summary (from dental_procedures filtered by date range when active)
    const procMap = new Map();
    let procTotalRev = 0;
    let procTotalCount = 0;
    const reportProcs = Array.isArray(state.reportDentalProcedures)
      ? state.reportDentalProcedures
      : (Array.isArray(state.dentalProcedures) ? state.dentalProcedures : []);
    for (const pr of reportProcs) {
      const rawName = String(pr.name || 'Dental Procedure').trim() || 'Dental Procedure';
      const key = rawName.toLowerCase();
      const rev = store.roundCurrency(Math.max(0, Number(pr.total || 0)));
      procTotalRev = store.roundCurrency(procTotalRev + rev);
      procTotalCount += 1;
      if (!procMap.has(key)) procMap.set(key, { name: rawName, count: 0, total: 0 });
      const rec = procMap.get(key);
      rec.count += 1;
      rec.total = store.roundCurrency(rec.total + rev);
    }
    const procList = Array.from(procMap.values()).sort((a, b) => (b.total - a.total) || (b.count - a.count));
    const topProcs = procList.slice(0, 12);
    const tealFill = getTokenColor('--ui-teal', 'rgb(11, 100, 102)', tokensCss);
    const procRowsHtml = topProcs.length
      ? topProcs.map((pr) => {
          const avg = pr.count > 0 ? store.roundCurrency(pr.total / pr.count) : 0;
          const pct = procTotalRev > 0 ? ((pr.total / procTotalRev) * 100) : 0;
          return `<tr>
            <td data-label="Procedure"><strong>${esc(pr.name)}</strong></td>
            <td class="text-right ui-tabular-nums" data-label="Count">${pr.count}</td>
            <td class="text-right ui-tabular-nums" data-label="Avg Fee">${esc(formatINR(avg))}</td>
            <td class="text-right ui-tabular-nums font-weight-bold" data-label="Total Revenue">${esc(formatINR(pr.total))}</td>
            <td class="ui-min-w-136" data-label="Share">
              <div class="d-flex justify-content-between small ui-tabular-nums mb-1"><span>${pct.toFixed(1)}%</span></div>
              ${renderPercentBarSvg(pct, tealFill, `${pr.name}: ${pct.toFixed(1)}% of procedure revenue`)}
            </td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="5" data-label="Procedures" class="text-center text-muted py-3">No clinical procedures recorded yet.</td></tr>';
    const procCardHtml = `<details class="ui-disclosure ui-billing-analytics-disclosure">
      <summary class="ui-disclosure-summary">
        <span class="ui-fw-600 ui-text-ink">Procedure Revenue Summary</span>
        <span class="small text-muted ui-tabular-nums">${procTotalCount} ${procTotalCount === 1 ? 'procedure' : 'procedures'} &middot; ${esc(formatINR(procTotalRev))}</span>
      </summary>
      <section class="card p-3" id="billingProcedureRevenueCard" aria-labelledby="billingProcRevHeading">
        <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">
          <div>
            <h3 id="billingProcRevHeading" class="h6 m-0 ui-fw-700 ui-text-ink">Procedure Revenue Summary</h3>
            <p class="small text-muted m-0">${hasRange ? 'Procedures linked to invoices or dated in the selected range' : 'All recorded procedures for active patients'}${procList.length > 12 ? ` (showing top 12 of ${procList.length})` : ''}.</p>
          </div>
          <span class="ui-status ui-status-confirmed ui-tabular-nums">${procTotalCount} ${procTotalCount === 1 ? 'Procedure' : 'Procedures'} &middot; ${esc(formatINR(procTotalRev))}</span>
        </div>
        <div class="table-responsive" tabindex="0" aria-label="Procedure revenue summary">
          <table class="table table-sm mb-0 ui-responsive-cards ui-billing-table">
            <thead><tr><th>Procedure</th><th class="text-right">Count</th><th class="text-right">Avg Fee</th><th class="text-right">Total Revenue</th><th>Share</th></tr></thead>
            <tbody>${procRowsHtml}</tbody>
          </table>
        </div>
      </section>
    </details>`;
    const bsRaw = (state && state.billingSettings && typeof state.billingSettings === 'object') ? state.billingSettings : {};
    const billingSettings = {
      gstin: String(bsRaw.gstin || ''),
      upiId: String(bsRaw.upiId || ''),
      bankDetails: String(bsRaw.bankDetails || '')
    };
    const clinicBillingAttrs =
      (billingSettings.gstin ? ` data-clinic-gstin="${esc(billingSettings.gstin)}"` : '') +
      (billingSettings.upiId ? ` data-clinic-upi="${esc(billingSettings.upiId)}"` : '') +
      (billingSettings.bankDetails ? ` data-clinic-bank="${esc(billingSettings.bankDetails)}"` : '');
    const expensesTotal = store.roundCurrency(Math.max(0, Number(state.reportExpensesTotal || 0)));
    const expensesCount = Math.max(0, Number(state.reportExpensesCount || 0));
    const labOwedTotal = store.roundCurrency(Math.max(0, Number(state.reportLabOwedTotal || 0)));
    const labOwedCount = Math.max(0, Number(state.reportLabOwedCount || 0));
    const netCashPosition = store.roundCurrency(totalNetCollected - expensesTotal);
    const summaryStripHtml = `<div class="ui-billing-summary-strip mb-3" role="region" aria-label="Billing summary metrics">
      <div class="ui-billing-summary-cell">
        <span class="ui-billing-summary-label">Collected (range)</span>
        <strong class="ui-billing-summary-value ui-tabular-nums ui-text-ok">${esc(formatINR(totalNetCollected))}</strong>
        <span class="ui-billing-summary-sub ui-tabular-nums">${totalPaymentCount} ${totalPaymentCount === 1 ? 'payment' : 'payments'}${totalRefunded > 0 ? ` &middot; ${esc(formatINR(totalRefunded))} refunded` : ''}</span>
      </div>
      <button type="button" id="billingSummaryPendingBtn" class="ui-billing-summary-cell ui-billing-summary-btn" aria-pressed="${isPendingOnly ? 'true' : 'false'}">
        <span class="ui-billing-summary-label">Pending (all active)</span>
        <strong class="ui-billing-summary-value ui-tabular-nums${agingTotal > 0 ? ' ui-billing-balance-due' : ''}">${esc(formatINR(agingTotal))}</strong>
        <span class="ui-billing-summary-sub ui-tabular-nums">All active unpaid &middot; ${agingCount}</span>
      </button>
      <div class="ui-billing-summary-cell">
        <span class="ui-billing-summary-label">Billed (range)</span>
        <strong class="ui-billing-summary-value ui-tabular-nums">${esc(formatINR(totalAmt))}</strong>
        <span class="ui-billing-summary-sub ui-tabular-nums">${activeBills.length} ${activeBills.length === 1 ? 'invoice' : 'invoices'}</span>
      </div>
      <div class="ui-billing-summary-cell">
        <span class="ui-billing-summary-label">Net Cash</span>
        <strong class="ui-billing-summary-value ui-tabular-nums ${netCashPosition < 0 ? 'text-danger' : 'ui-text-ok'}">${esc(formatINR(netCashPosition))}</strong>
        <span id="billingEodReconStrip" class="ui-billing-summary-sub ui-tabular-nums" title="${expensesCount} expense ${expensesCount === 1 ? 'entry' : 'entries'} &middot; ${labOwedCount} active lab ${labOwedCount === 1 ? 'order' : 'orders'}">Expenses ${esc(formatINR(expensesTotal))} &middot; Lab owed ${esc(formatINR(labOwedTotal))}</span>
      </div>
    </div>`;
    const allPendingListHtml = agingValidBills.map((b) => {
      const billNo = String(b.billNo || '').trim() || 'INV';
      const bal = store.roundCurrency(Math.max(0, Number(b.balance || 0)));
      const dueStr = b.dueDate ? formatDisplayDate(b.dueDate) : '';
      return `<span data-bill-id="${esc(b.id)}" data-patient-id="${esc(b.patientId)}" data-patient-name="${esc(b.patientName)}" data-bill-no="${esc(billNo)}" data-desc="${esc(b.title || b.description || 'Invoice')}" data-balance="${esc(bal)}" data-due-date="${esc(dueStr)}"></span>`;
    }).join('');
    const allProcs = Array.isArray(state.dentalProcedures) ? state.dentalProcedures : [];
    const procsById = new Map();
    for (const pr of allProcs) {
      if (pr && pr.id !== undefined) procsById.set(String(pr.id), pr);
    }
    const rows = allBills.map((b) => {
      const isVoided = String(b.status || '').toLowerCase() === 'voided';
      const balNum = isVoided ? 0 : Math.max(0, Number(b.balance || 0));
      const paidNum = isVoided ? 0 : Math.max(0, Number(b.paid || 0));
      const bPt = findPatient(b.patientId);
      const bDigits = store.normalizePhone((bPt && bPt.mobile) || '', dialCode);
      const bWaDigits = bDigits.length === 10 ? `${dialCode}${bDigits}` : bDigits;
      const bWaLink = !isVoided && balNum > 0 && bDigits.length >= 10
        ? `<a href="https://wa.me/${bWaDigits}?text=${encodeURIComponent(`Hi ${b.patientName}, friendly reminder regarding your pending balance of ${formatINR(balNum)} for ${b.title || 'dental treatment'}. Please let us know if you have any questions.`)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success" aria-label="WhatsApp due reminder for ${esc(b.patientName)}" title="Send WhatsApp due reminder"><i class="fab fa-whatsapp" aria-hidden="true"></i></a>`
        : '';
      const cleanNotes = stripInternalBillMeta(b.notes || '');
      const statusText = isVoided ? 'Voided' : (balNum <= 0 ? 'Paid' : (paidNum > 0 ? 'Partial' : 'Pending'));
      const displayBillNo = String(b.billNo || '').trim() || 'INV';
      const displayDate = formatDisplayDate(b.date);
      const dueMs = parseAnyDateToUtcMs(b.dueDate);
      const isOverdue = !isVoided && balNum > 0 && Number.isFinite(dueMs) && dueMs < todayUtc;
      const overdueBadge = isOverdue ? ' <span class="ui-status ui-status-cancelled ui-overdue-badge ui-tabular-nums">Overdue</span>' : '';
      const modeText = isVoided ? 'Voided' : (b.mode || 'Pending');
      const descText = b.title || b.description || '';
      const procIdMatch = String(b.notes || '').match(/\[procs:([^\]]+)\]/);
      const linkedProcIds = procIdMatch
        ? procIdMatch[1].split(',').map((s) => s.trim()).filter(Boolean)
        : [];
      const linkedProcs = linkedProcIds.length
        ? linkedProcIds
            .map((id) => procsById.get(id))
            .filter((pr) => pr && (!pr.patientId || String(pr.patientId) === String(b.patientId)))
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
            mode: py.mode || 'UPI / GPay',
            notes: py.notes || '',
            ...(Number(py.refundAmount || 0) > 0 ? { refundAmount: Number(py.refundAmount || 0), refundReason: py.refundReason || '' } : {})
          }))))}"`
        : '';
      const subtotalAttr = (b.subtotal !== undefined && b.subtotal !== null && b.subtotal !== '') ? ` data-bill-subtotal="${esc(b.subtotal)}"` : '';
      const discountAttr = Number(b.discountAmount || 0) > 0 ? ` data-bill-discount="${esc(b.discountAmount)}"` : '';
      const dueDateAttr = b.dueDate ? ` data-bill-due-date="${esc(formatDisplayDate(b.dueDate))}"` : '';
      const taxRateAttr = Number(b.taxRate || 0) > 0 ? ` data-bill-tax-rate="${esc(b.taxRate)}"` : '';
      const taxCompAttr = (b.taxComponents && typeof b.taxComponents === 'object' && Object.keys(b.taxComponents).length)
        ? ` data-bill-tax-components="${esc(JSON.stringify(b.taxComponents))}"`
        : '';
      const termsAttr = b.terms ? ` data-bill-terms="${esc(b.terms)}"` : '';
      const invBtn = !isVoided
        ? `<button type="button" class="btn btn-xs btn-outline-secondary js-bill-view-invoice" data-bill-id="${esc(b.id)}" data-bill-no="${esc(b.billNo || String(b.id).slice(-6))}" data-bill-title="${esc(b.title || b.description || 'Invoice')}" data-bill-date="${esc(displayDate)}" data-bill-amount="${esc(b.amount)}" data-bill-paid="${esc(paidNum)}" data-bill-balance="${esc(balNum)}" data-bill-mode="${esc(b.mode || 'Pending')}" data-bill-status="${esc(statusText)}" data-bill-notes="${esc(cleanNotes)}" data-patient-name="${esc(b.patientName || '')}" data-patient-file="${esc((bPt && bPt.fileNumber) || '')}" data-patient-mobile="${esc((bPt && bPt.mobile) || '')}" data-doctor-name="${esc((state.doctor && state.doctor.name) || '')}"${clinicBillingAttrs}${billItemsAttr}${billPaymentsAttr}${subtotalAttr}${discountAttr}${dueDateAttr}${taxRateAttr}${taxCompAttr}${termsAttr}>Invoice</button>`
        : '';
      const actionHtml = !isVoided && balNum > 0
        ? `<div class="d-inline-flex align-items-center justify-content-end ui-gap-1"><button type="button" class="btn btn-xs btn-outline-primary js-billing-quick-pay" data-bill-id="${esc(b.id)}" data-patient-id="${esc(b.patientId)}" data-patient-name="${esc(b.patientName)}" data-bill-title="${esc(descText)}" data-balance="${esc(balNum)}">Pay</button>${invBtn}${bWaLink}</div>`
        : (isVoided
            ? '<span class="small text-muted">&mdash;</span>'
            : `<div class="d-inline-flex align-items-center justify-content-end ui-gap-1">${invBtn}</div>`);
      const searchStr = [displayBillNo, '#' + displayBillNo, displayDate, b.patientName, descText, modeText, statusText, b.voidReason || ''].filter(Boolean).join(' ').toLowerCase();
      const hiddenByPending = isPendingOnly && (isVoided || balNum <= 0);
      return `<tr class="js-billing-ledger-row${isVoided ? ' ui-opacity-65' : ''}${hiddenByPending ? ' ui-d-none' : ''}" data-balance="${esc(balNum)}" data-voided="${isVoided ? '1' : '0'}" data-search="${esc(searchStr)}">
        <td class="ui-tabular-nums" data-label="Invoice"><div class="ui-fw-600 ui-text-ink">#${esc(displayBillNo)}</div><div class="small text-muted">${esc(displayDate)}</div></td>
        <td data-label="Patient"><a class="ui-fw-600" href="/patient/detail?patientid=${encodeURIComponent(b.patientId)}">${esc(b.patientName)}</a>${overdueBadge}</td>
        <td data-label="Description">${esc(descText)}${isVoided && b.voidReason ? ` <span class="small text-muted">(${esc(b.voidReason)})</span>` : ''}</td>
        <td class="text-right ui-tabular-nums" data-label="Total">${esc(formatINR(isVoided ? 0 : b.amount))}</td>
        <td class="text-right ui-tabular-nums" data-label="Paid">${esc(formatINR(isVoided ? 0 : b.paid))}</td>
        <td class="text-right ui-tabular-nums${balNum > 0 ? ' font-weight-bold ui-billing-balance-due' : ''}" data-label="Balance">${esc(formatINR(balNum))}</td>
        <td data-label="Status">${apptStatusChip(statusText)}</td>
        <td data-label="Mode">${esc(modeText)}</td>
        <td data-label="Action" class="ui-print-hide text-right">${actionHtml}</td>
      </tr>`;
    }).join('')
      || '<tr><td colspan="9" data-label="Billing" class="text-center text-muted py-3">No billing invoices found for the selected filters. <a href="/home/search" class="btn btn-xs btn-outline-primary ml-2 ui-print-hide">Open Patients</a></td></tr>';
    return `<div class="card p-3 ui-billing-ledger" id="billingLedgerCard" data-ssr-billing="${billingMeta.ssrBilling ? '1' : '0'}" data-module="billing" data-location-id="${esc(billingMeta.locationId || '')}" data-from-date="${esc(billingMeta.fromDate || '')}" data-to-date="${esc(billingMeta.toDate || '')}" data-pending-only="${isPendingOnly ? '1' : '0'}" data-billing-settings="${esc(JSON.stringify(billingSettings))}">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
        <h2 class="h5 m-0 ui-fw-700 ui-text-ink">Billing Ledger <span class="small font-weight-normal text-muted ui-tabular-nums">(${activeBills.length} ${activeBills.length === 1 ? 'Invoice' : 'Invoices'})</span></h2>
        <button type="button" id="billingNewInvoiceBtn" class="btn btn-sm btn-primary ui-print-hide">+ New Invoice</button>
      </div>
      ${summaryStripHtml}
      <div class="ui-billing-toolbar ui-print-hide mb-3">
        <input type="search" id="billingLedgerSearch" class="form-control form-control-sm ui-billing-search" placeholder="Search patient, invoice #, or mode" aria-label="Search invoices">
        <button type="button" id="billingPendingOnlyBtn" class="btn btn-sm ${isPendingOnly ? 'btn-warning' : 'btn-outline-secondary'}" aria-pressed="${isPendingOnly ? 'true' : 'false'}" data-pending-only="${isPendingOnly ? '1' : '0'}">Pending Dues (${pendingBillsCount})</button>
        <button type="button" id="billingRecordPaymentBtn" class="btn btn-sm btn-outline-primary">+ Record Payment</button>
        ${printBtn}
      </div>
      <div id="billingAllPendingList" class="ui-d-none" aria-hidden="true">${allPendingListHtml}</div>
      <div class="table-responsive" tabindex="0"><table id="billingLedgerTable" class="table table-hover table-sm mb-0 ui-responsive-cards ui-billing-table"><thead><tr><th>Invoice</th><th>Patient</th><th>Description</th><th class="text-right">Total</th><th class="text-right">Paid</th><th class="text-right">Balance</th><th>Status</th><th>Mode</th><th class="ui-print-hide text-right">Action</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>
    ${modeSplitCardHtml}
    ${agingCardHtml}
    ${procCardHtml}`;
  }

  if (m.includes('lab')) {
    const todayDt = parseDDMMYYYY(getClinicAnchorDateDDMMYYYY());
    const todayUtc = todayDt && !Number.isNaN(todayDt.getTime()) ? Date.UTC(todayDt.getFullYear(), todayDt.getMonth(), todayDt.getDate()) : NaN;
    const rows = state.labOrders.map((o) => {
      const noteText = [o.cost > 0 ? `Cost: ${formatINR(o.cost)}` : '', o.message || ''].filter(Boolean).join(' · ');
      const dueCell = o.dueDate ? esc(formatDisplayDate(o.dueDate)) : '—';
      const stLow = String(o.status || '').toLowerCase();
      let isOverdue = false;
      if (o.dueDate && Number.isFinite(todayUtc) && !/received|delivered|completed|cancelled|fitted|ready/.test(stLow)) {
        const dueDt = parseDDMMYYYY(normalizeDateDDMMYYYY(o.dueDate));
        if (dueDt && !Number.isNaN(dueDt.getTime())) {
          isOverdue = Date.UTC(dueDt.getFullYear(), dueDt.getMonth(), dueDt.getDate()) < todayUtc;
        }
      }
      const overdueBadge = isOverdue ? ' <span class="ui-status ui-status-cancelled ml-1">Overdue</span>' : '';
      return `<tr><td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(o.date))}</td><td class="ui-tabular-nums" data-label="Due Date">${dueCell}${overdueBadge}</td><td data-label="Patient">${esc(o.patientName)}</td><td data-label="Lab">${esc(o.labName)}</td><td data-label="Order">${esc(o.title)}</td><td data-label="Status">${apptStatusChip(o.status)}</td><td data-label="Notes">${esc(noteText || '—')}</td></tr>`;
    }).join('')
      || '<tr><td colspan="7" data-label="Lab Orders" class="text-center text-muted py-3">No lab orders recorded. <a href="/lab/laboratory" class="btn btn-xs btn-outline-primary ml-2 ui-print-hide">+ Add Lab Order</a></td></tr>';
    return `<div class="card p-3">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Dental Lab Orders Report (${state.labOrders.length})</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div>
      <div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Due Date</th><th>Patient</th><th>Lab</th><th>Order</th><th>Status</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div>
    </div>`;
  }

  if (m.includes('expense')) {
    const totalExp = store.roundCurrency((state.expensesList || []).reduce((s, e) => s + Number(e.amount || 0), 0));
    const rows = (state.expensesList || []).map((e) => `<tr><td class="ui-tabular-nums" data-label="Date">${esc(formatDisplayDate(e.date))}</td><td data-label="Category">${esc(e.category)}</td><td data-label="Vendor">${esc(e.vendor)}</td><td class="ui-tabular-nums" data-label="Amount">${esc(formatINR(e.amount))}</td><td data-label="Mode">${esc(e.mode)}</td></tr>`).join('')
      || '<tr><td colspan="5" data-label="Expenses" class="text-center text-muted py-3">No expenses logged yet. <a href="/home/expenses" class="btn btn-xs btn-outline-primary ml-2 ui-print-hide">+ Log Expense</a></td></tr>';
    return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Clinic Expense Report (Total: ${esc(formatINR(totalExp))})</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th>Category</th><th>Vendor</th><th>Amount</th><th>Mode</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('inventory')) {
    const rows = (state.inventoryList || []).map((i) => `<tr><td data-label="SKU">${esc(i.sku)}</td><td data-label="Item">${esc(i.name)}</td><td data-label="Category">${esc(i.category)}</td><td class="ui-tabular-nums" data-label="Batch">${esc(i.batchNo || '—')}</td><td class="ui-tabular-nums" data-label="Expiry">${esc(i.expiryDate ? formatDisplayDate(i.expiryDate) : '—')}</td><td class="ui-tabular-nums" data-label="Unit Cost">${Number(i.unitCost || 0) > 0 ? esc(formatINR(i.unitCost)) : '—'}</td><td data-label="Supplier">${esc(i.supplierName || '—')}</td><td class="ui-tabular-nums" data-label="Stock">${esc(i.stock)} ${esc(i.unit || '')}</td><td data-label="Status">${esc(i.status)}</td></tr>`).join('')
      || '<tr><td colspan="9" data-label="Inventory" class="text-center text-muted py-3">No inventory items recorded. <a href="/inventory/index" class="btn btn-xs btn-outline-primary ml-2 ui-print-hide">+ Add Stock Item</a></td></tr>';
    return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Inventory Stock Report</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Batch</th><th>Expiry</th><th>Unit Cost</th><th>Supplier</th><th>Stock</th><th>Status</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  if (m.includes('audit')) {
    const data = state.auditLogsData || { total: 0, limit: 50, offset: 0, items: [], actions: [], entityTypes: [] };
    const items = Array.isArray(data.items) ? data.items : [];
    const actions = Array.isArray(data.actions) ? data.actions : [];
    const entities = Array.isArray(data.entityTypes) ? data.entityTypes : [];
    const actionLabel = (a) => String(a || '').replace(/_/g, ' ');
    const entityLabel = (et) => String(et || '').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const actionTone = (a) => {
      const up = String(a || '').toUpperCase();
      if (/DELETE|CLEAR|RESET/.test(up)) return 'ui-status-cancelled';
      if (/IMPORT|EXPORT|PASSWORD/.test(up)) return 'ui-status-waiting';
      return 'ui-status-confirmed';
    };
    const renderDiffItems = (diff) => {
      if (!diff || typeof diff !== 'object') return '';
      const entries = Object.entries(diff);
      if (!entries.length) return '';
      return `<details class="ui-disclosure mt-1"><summary class="ui-disclosure-summary small ui-text-teal">View details (${entries.length})</summary><ul class="small text-muted mb-0 pl-3 mt-1">${entries.map(([k, v]) => {
        const lbl = String(k).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase());
        const val = (v && typeof v === 'object') ? Object.entries(v).map(([sk, sv]) => `${sk}: ${sv ?? '—'}`).join(', ') : String(v ?? '—');
        return `<li><strong>${esc(lbl)}:</strong> <span class="ui-tabular-nums">${esc(val)}</span></li>`;
      }).join('')}</ul></details>`;
    };
    const rowsHtml = items.length
      ? items.map((it) => {
          const ts = it.createdAt
            ? (() => {
                try {
                  return new Intl.DateTimeFormat('en-GB', {
                    timeZone: 'Asia/Kolkata',
                    day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true
                  }).format(new Date(it.createdAt)).replace(/\b(am|pm)\b/gi, (m) => m.toUpperCase()) + ' IST';
                } catch {
                  return String(it.createdAt).replace('T', ' ').slice(0, 19);
                }
              })()
            : '—';
          return `<tr>
            <td class="ui-tabular-nums ui-nowrap" data-label="Time">${esc(ts)}</td>
            <td data-label="Actor">${esc(it.actorName || 'System')}</td>
            <td data-label="Action"><span class="ui-status ${actionTone(it.action)}">${esc(actionLabel(it.action))}</span></td>
            <td data-label="Record"><strong>${esc(entityLabel(it.entityType))}</strong>${it.entityLabel ? `<div class="small text-muted">${esc(it.entityLabel)}</div>` : ''}</td>
            <td data-label="Changes">${renderDiffItems(it.diff) || '<span class="small text-muted">No extra details</span>'}</td>
          </tr>`;
        }).join('')
      : '<tr><td colspan="5" data-label="Audit Log" class="text-center text-muted py-3">No audit events recorded yet. Sensitive clinic actions such as backups, imports, and deletions appear here automatically.</td></tr>';
    return `<div class="card p-3" id="auditLogCard">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
        <div>
          <h2 class="h5 m-0">Clinic Audit Log <span id="auditTotalBadge" class="badge ui-badge ui-badge-teal ml-1 ui-tabular-nums">${Number(data.total || 0)}</span></h2>
          <p class="small text-muted m-0">Append-only record of sensitive actions. Passwords, tokens, and secrets are always masked.</p>
        </div>
        <div class="d-inline-flex ui-gap-1-5">
          ${printBtn}
        </div>
      </div>
      <form id="auditFilterForm" class="form-row align-items-end mb-3 ui-print-hide">
        <div class="col-6 col-md-3 mb-2">
          <label for="auditActionFilter" class="small text-muted mb-1">Action</label>
          <select id="auditActionFilter" class="form-control form-control-sm">
            <option value="all">All Actions</option>
            ${actions.map((a) => `<option value="${esc(a)}">${esc(actionLabel(a))}</option>`).join('')}
          </select>
        </div>
        <div class="col-6 col-md-3 mb-2">
          <label for="auditEntityFilter" class="small text-muted mb-1">Record Type</label>
          <select id="auditEntityFilter" class="form-control form-control-sm">
            <option value="all">All Records</option>
            ${entities.map((et) => `<option value="${esc(et)}">${esc(entityLabel(et))}</option>`).join('')}
          </select>
        </div>
        <div class="col-12 col-md-6 mb-2">
          <label for="auditSearchInput" class="small text-muted mb-1">Search</label>
          <div class="d-flex ui-gap-1-5">
            <input id="auditSearchInput" type="search" class="form-control form-control-sm" placeholder="Actor, record name, or action">
            <button type="submit" id="auditApplyBtn" class="btn btn-sm btn-primary text-nowrap">Filter</button>
            <button type="button" id="auditResetBtn" class="btn btn-sm btn-outline-secondary text-nowrap">Reset</button>
          </div>
        </div>
      </form>
      <div class="table-responsive" tabindex="0" aria-label="Clinic audit log table">
        <table class="table table-sm table-bordered mb-0 ui-responsive-cards">
          <thead><tr><th>Time (IST)</th><th>Actor</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
          <tbody id="auditLogBody">${rowsHtml}</tbody>
        </table>
      </div>
      <div id="auditPagerWrap" class="d-flex flex-wrap justify-content-between align-items-center mt-3 ui-gap-2 ui-d-none">
        <span id="auditPagerInfo" class="small text-muted ui-tabular-nums"></span>
        <div class="d-inline-flex ui-gap-1-5">
          <button type="button" id="auditPrevBtn" class="btn btn-sm btn-outline-secondary">Previous</button>
          <button type="button" id="auditNextBtn" class="btn btn-sm btn-outline-secondary">Next</button>
        </div>
      </div>
    </div>`;
  }

  if (m.includes('checkin')) {
    const rows = state.checkins.map((c) => `<tr><td data-label="Patient">${esc(c.patientName)}</td><td class="ui-tabular-nums" data-label="Mobile">${esc(c.mobile)}</td><td class="ui-tabular-nums" data-label="Check-In Time">${esc(formatTime12h(c.time))}</td><td data-label="Doctor">${esc(c.doctorName)}</td></tr>`).join('')
      || '<tr><td colspan="4" data-label="Check-Ins" class="text-center text-muted">No active check-ins.</td></tr>';
    return `<div class="card p-3"><h2 class="h5 mb-3">Patient Check-In Report</h2><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Mobile</th><th>Check-In Time</th><th>Doctor</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
  }

  // Consultation / Referral default summary
  const rows = state.dentalProcedures.map((pr) => {
    const p = findPatient(pr.patientId);
    return `<tr><td data-label="Patient">${esc(p ? p.fullName : pr.patientId)}</td><td class="ui-tabular-nums" data-label="Tooth">#${esc(pr.teeth)}</td><td data-label="Procedure">${esc(pr.name)}</td><td class="ui-tabular-nums" data-label="Net Cost">${esc(formatINR(pr.total))}</td><td data-label="Notes">${esc(pr.notes || '')}</td></tr>`;
  }).join('') || '<tr><td colspan="5" data-label="Procedures" class="text-center text-muted">No consultation procedures recorded.</td></tr>';
  return `<div class="card p-3"><div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2"><h2 class="h5 m-0">Clinical Consultation &amp; Procedures Report (${state.dentalProcedures.length})</h2><div class="d-inline-flex ui-gap-1-5">${printBtn}</div></div><div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Patient</th><th>Tooth</th><th>Procedure</th><th>Net Cost</th><th>Notes</th></tr></thead><tbody>${rows}</tbody></table></div></div>`;
}

  return {
    renderProfileSubPage,
    buildReportModuleHtml
  };
}

module.exports = { createReportsViews };
