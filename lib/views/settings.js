const { esc } = require('./helpers');

const SETTINGS_SCHEMAS = {
  users: { title: 'Doctors & Clinic Staff', icon: 'fas fa-users', stateKey: 'users', cols: [['Name', 'name'], ['Role', 'role'], ['Email', 'email'], ['Mobile', 'mobile'], ['Status', 'status']] },
  locations: { title: 'Clinic Locations & Branches', icon: 'fas fa-map-marker-alt', stateKey: 'locationsList', cols: [['Code', 'code'], ['Branch Name', 'name'], ['City', 'city'], ['Phone', 'phone'], ['Status', 'status']] },
  fees: { title: 'Consultation Fees Schedule', icon: 'fas fa-money-bill-alt', stateKey: 'feesList', cols: [['Code', 'code'], ['Fee Name', 'name'], ['Amount', 'amount'], ['Tax', 'tax'], ['Status', 'status']] },
  timings: { title: 'Doctor Timings & Schedule', icon: 'fas fa-calendar-alt', stateKey: 'appointmentTimingsList', cols: [['Day', 'day'], ['Morning', 'slot1'], ['Evening', 'slot2'], ['Slot', 'slotDuration'], ['Status', 'status']] },
  consents: { title: 'Clinical Consent Templates', icon: 'fas fa-file-alt', stateKey: 'consentsList', cols: [['Code', 'code'], ['Title', 'title'], ['Languages', 'languages'], ['Version', 'version'], ['Status', 'status']] },
  groups: { title: 'Patient Groups & Categories', icon: 'fas fa-tags', stateKey: 'groupsList', cols: [['Group', 'name'], ['Patients', 'count'], ['Discount', 'discount'], ['Status', 'status']] },
  procedures: { title: 'Procedures & Pricing Catalog', icon: 'fas fa-medkit', stateKey: 'proceduresMasterList', cols: [['Code', 'code'], ['Procedure', 'name'], ['Category', 'category'], ['Unit', 'billingUnit'], ['Cost', 'cost'], ['HSN/SAC', 'hsnSac'], ['GST %', 'gstRate'], ['Status', 'status']] },
  medical: { title: 'Medical Conditions Master', icon: 'fas fa-notes-medical', stateKey: 'medicalConditionsMaster', cols: [['Condition', 'name'], ['Alert', 'alertLevel'], ['Clinical Flag', 'flag'], ['Status', 'status']] },
  suppliers: { title: 'Suppliers & Dental Labs', icon: 'fas fa-truck-loading', stateKey: 'suppliersList', cols: [['Supplier', 'name'], ['Contact', 'contactPerson'], ['Phone', 'phone'], ['City', 'city'], ['Category', 'category']] },
  remedies: { title: 'Prescription Remedies Formulary', icon: 'fas fa-prescription-bottle-alt', stateKey: 'remediesMasterList', cols: [['Medicine', 'name'], ['Generic', 'generic'], ['Default Dosage', 'defaultDosage'], ['Category', 'category']] },
  packageremedies: { title: 'Doctor Quick Apply Kits', icon: 'fas fa-boxes', stateKey: 'packageRemediesList', cols: [['Kit Name', 'name'], ['Items', 'items'], ['Indications', 'indications']] },
  referral: { title: 'Specialist Referral Directory', icon: 'fas fa-user-md', stateKey: 'referralsList', cols: [['Doctor', 'name'], ['Specialty', 'specialty'], ['Hospital', 'hospital'], ['Phone', 'phone']] }
};

function stripOuterSettingsH1(settingsPageHtml) {
  return String(settingsPageHtml || '').replace(/<h1\b[^>]*class="[^"]*ui-page-title[^"]*"[^>]*>[\s\S]*?<\/h1>/i, '');
}

function injectIntoSettingsShell(readPage, innerHtml, pageTitle, clinicName = 'Dentagram', activeKey = '') {
  let page = stripOuterSettingsH1(readPage('settings.html'));
  if (pageTitle) {
    page = page.replace(/<title>[\s\S]*?<\/title>/i, `<title>${esc(pageTitle)} — ${esc(clinicName)}</title>`);
  }
  if (activeKey) {
    page = page.replace(/<!--\s*(?:UI_CLINIC_CHROME|UI_SHELL_HEADER)(?::active=[a-z0-9_-]+)?\s*-->/gi, `<!-- UI_CLINIC_CHROME:active=${esc(activeKey)} -->`);
  }
  return page.replace(/<!--new design start-->[\s\S]*?<!--new Design End-->/, innerHtml);
}

const SETTINGS_FIELD_DEFS = {
  status: { type: 'select', options: ['Active', 'Inactive'] },
  role: { type: 'select', options: ['Doctor / Clinic Admin', 'Associate Dentist', 'Dental Hygienist', 'Clinic Assistant', 'Receptionist'] },
  billingUnit: { type: 'select', options: ['tooth', 'quadrant', 'arch', 'visit', 'package'] },
  gstRate: { type: 'number' },
  alertLevel: { type: 'select', options: ['Critical', 'High', 'Medium', 'Low'] },
  email: { type: 'email' },
  phone: { type: 'tel' },
  mobile: { type: 'tel' },
  count: { type: 'number' }
};

const SETTINGS_NAME_PLACEHOLDERS = {
  users: 'e.g. Dr. Ananya Menon',
  locations: 'e.g. R.S. Puram Branch',
  fees: 'e.g. Follow-up Consultation',
  groups: 'e.g. Senior Citizen Care',
  procedures: 'e.g. Root Canal Treatment',
  medical: 'e.g. Hypothyroidism',
  suppliers: 'e.g. Precision Dental Craft Lab',
  remedies: 'e.g. Cefixime 200mg',
  packageremedies: 'e.g. Post-Extraction Kit',
  referral: 'e.g. Dr. Aravind Kumar'
};

const SETTINGS_CODE_PLACEHOLDERS = {
  locations: 'Auto',
  fees: 'Auto',
  consents: 'Auto',
  procedures: 'Auto'
};

const SETTINGS_PLACEHOLDERS = {
  code: 'e.g. CODE-01',
  category: 'e.g. Endodontics',
  cost: 'e.g. 1500',
  hsnSac: '999312',
  gstRate: '0',
  amount: 'e.g. 500',
  tax: 'e.g. 0%',
  email: 'doctor@clinic.local',
  mobile: '9876543210',
  phone: '9876543210',
  city: 'e.g. Coimbatore',
  specialty: 'e.g. Endodontist',
  hospital: 'Clinic / Hospital name',
  contactPerson: 'Coordinator name',
  flag: 'e.g. Bleeding / Allergy caution',
  generic: 'e.g. Amoxicillin',
  defaultDosage: 'e.g. 1-0-1 (5 Days)',
  items: 'Comma-separated medicines',
  indications: 'e.g. Post-extraction care',
  languages: 'e.g. English, Spanish',
  version: 'e.g. v1.0',
  title: 'Enter title',
  day: 'e.g. Mon - Sat',
  slot1: '09:00 AM - 01:00 PM',
  slot2: '04:00 PM - 08:30 PM',
  slotDuration: '15 mins',
  discount: 'e.g. 10%',
  count: '0'
};

const SETTINGS_REQUIRED_FIELDS = {
  users: ['name', 'role', 'email'],
  locations: ['name'],
  fees: ['name', 'amount'],
  timings: ['day', 'slot1'],
  consents: ['title'],
  groups: ['name'],
  procedures: ['name', 'cost'],
  medical: ['name', 'alertLevel'],
  suppliers: ['name'],
  remedies: ['name', 'defaultDosage'],
  packageremedies: ['name', 'items'],
  referral: ['name']
};

function renderSettingsFieldControl(idPrefix, label, field, val = '', required = false, schemaKey = '') {
  const def = SETTINGS_FIELD_DEFS[field];
  const id = `${idPrefix}_${field}`;
  const req = required ? ' required' : '';
  if (def && def.type === 'select') {
    const options = (schemaKey === 'timings' && field === 'status')
      ? ['Open', 'Half Day', 'Closed']
      : def.options;
    const opts = options.map((opt) => `<option value="${esc(opt)}"${String(val) === opt ? ' selected' : ''}>${esc(opt)}</option>`).join('');
    return `<select id="${esc(id)}" name="${esc(field)}" class="form-control form-control-sm"${req}>${opts}</select>`;
  }
  const inputType = (def && def.type) || 'text';
  const ph = (field === 'name' ? SETTINGS_NAME_PLACEHOLDERS[schemaKey] : '')
    || (field === 'code' ? SETTINGS_CODE_PLACEHOLDERS[schemaKey] : '')
    || SETTINGS_PLACEHOLDERS[field]
    || `Enter ${String(label || '').toLowerCase()}`;
  return `<input id="${esc(id)}" name="${esc(field)}" type="${esc(inputType)}" class="form-control form-control-sm" placeholder="${esc(ph)}" value="${esc(val)}"${req}>`;
}

function createSettingsViews(ctx) {
  const { state, activeCurrencySymbol, formatINR } = ctx;

function renderSettingsRowHtml(key, row, idx, isLastAdminLocked) {
  const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
  const rowId = row && row.id !== undefined ? String(row.id) : String(idx);
  const cells = schema.cols.map(([h, f]) => {
    const rawVal = row[f] ?? '';
    if (f === 'status' && rawVal) {
      const stLower = String(rawVal).toLowerCase();
      const stCls = /inactive|deact|closed/i.test(stLower) ? 'ui-status-cancelled' : (/half|pending/i.test(stLower) ? 'ui-status-waiting' : 'ui-status-confirmed');
      return `<td data-label="${esc(h)}"><span class="ui-status ${stCls}">${esc(rawVal)}</span></td>`;
    }
    if (((key === 'fees' && f === 'amount') || (key === 'procedures' && f === 'cost')) && String(rawVal).trim() !== '') {
      const cleanedAmt = String(rawVal).replace(/^\s*(?:₹|Rs\.?|\$|€|£|¥|A\$|C\$|S\$|NZ\$|RM|CHF|AED|SAR|د\.إ|﷼|R)\s*/i, '').replace(/,/g, '').trim();
      const numAmt = Number(cleanedAmt);
      const feeDisplay = Number.isFinite(numAmt) && cleanedAmt !== ''
        ? formatINR(numAmt)
        : `${activeCurrencySymbol}${String(rawVal).trim()}`;
      return `<td data-label="${esc(h)}" class="tabular-nums">${esc(feeDisplay)}</td>`;
    }
    const displayVal = String(rawVal).trim() === '' ? '—' : rawVal;
    return `<td data-label="${esc(h)}">${esc(displayVal)}</td>`;
  }).join('');
  const rowJson = esc(JSON.stringify({ id: rowId, ...Object.fromEntries(schema.cols.map(([, f]) => [f, row[f] ?? ''])) }));
  const docIdVal = key === 'packageremedies' ? String(state.selectedRxKitDoctorId || (state.doctor && state.doctor.userId) || '') : '';
  const docQs = docIdVal ? `?doctorId=${encodeURIComponent(docIdVal)}` : '';
  const delVals = docIdVal ? { id: rowId, doctorId: docIdVal } : { id: rowId };
  const deleteBtn = isLastAdminLocked
    ? `<button type="button" class="btn btn-xs btn-outline-secondary" disabled title="At least one clinic administrator is required" aria-label="Protected — cannot delete last clinic administrator">Protected</button>`
    : `<button type="button" class="btn btn-xs btn-outline-danger" hx-post="/settings/${encodeURIComponent(key)}/delete" hx-vals='${esc(JSON.stringify(delVals))}' hx-confirm="Are you sure you want to delete this setting entry?" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-toast="Entry removed" data-ui-event="settings_delete">Delete</button>`;
  const copyTimingBtns = key === 'timings'
    ? `<button type="button" class="btn btn-xs btn-outline-primary js-timings-copy-btn" data-copy-scope="mon-sat" data-row="${rowJson}" title="Copy these hours to Monday–Saturday"><i class="far fa-copy mr-1" aria-hidden="true"></i>Mon&ndash;Sat</button><button type="button" class="btn btn-xs btn-outline-secondary js-timings-copy-btn" data-copy-scope="all" data-row="${rowJson}" title="Copy these hours to all 7 days">All days</button>`
    : '';
  return `<tr>${cells}<td data-label="Action"><div class="d-inline-flex flex-wrap ui-gap-1 ui-timings-row-actions"><button type="button" class="btn btn-xs btn-outline-secondary js-settings-inline-edit" data-row="${rowJson}" hx-get="/settings/${encodeURIComponent(key)}/row/${encodeURIComponent(rowId)}/edit${docQs}" hx-target="closest tr" hx-swap="outerHTML">Edit</button>${copyTimingBtns}${deleteBtn}</div></td></tr>`;
}

function buildSettingsReadOnlyRowHtml(key, rowId) {
  const schema = SETTINGS_SCHEMAS[key];
  if (!schema) return '';
  const rows = state[schema.stateKey] || [];
  const targetId = String(rowId ?? '');
  const idx = rows.findIndex((r, i) => String(r && r.id !== undefined ? r.id : i) === targetId);
  if (idx < 0) return '';
  const isLastAdminLocked = key === 'users' && rows.length <= 1;
  return renderSettingsRowHtml(key, rows[idx] || {}, idx, isLastAdminLocked);
}

function buildSettingsTableFragment(key) {
  const schema = SETTINGS_SCHEMAS[key] || SETTINGS_SCHEMAS.fees;
  const rows = state[schema.stateKey] || [];
  const isLastAdminLocked = key === 'users' && rows.length <= 1;
  const reqFields = SETTINGS_REQUIRED_FIELDS[key] || (schema.cols[0] ? [schema.cols[0][1]] : []);
  const encKey = encodeURIComponent(key);
  const actionColCls = key === 'timings' ? 'ui-timings-action-col' : 'ui-w-140';
  const thead = schema.cols.map(([h]) => `<th>${esc(h)}</th>`).join('') + `<th class="${actionColCls}">Action</th>`;
  const quickAddCells = schema.cols.map(([label, field]) =>
    `<td data-label="${esc(label)}"><label for="add_${esc(field)}" class="sr-only">New ${esc(label)}</label>${renderSettingsFieldControl('add', label, field, '', reqFields.includes(field), key)}</td>`
  ).join('');
  const docIdVal = key === 'packageremedies' ? String(state.selectedRxKitDoctorId || (state.doctor && state.doctor.userId) || '') : '';
  const docHiddenInput = docIdVal ? `<input type="hidden" name="doctorId" value="${esc(docIdVal)}">` : '';
  const quickAddRow = `<tr class="ui-settings-quick-add" data-settings-quick-add="${esc(key)}">${quickAddCells}<td data-label="Action">${docHiddenInput}<button type="button" class="btn btn-xs btn-primary btn-block js-settings-quick-add-btn" hx-post="/settings/${encKey}/add" hx-include="closest tr" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-toast="Entry added" data-ui-event="settings_quick_add">+ Add</button></td></tr>`;
  const tbody = rows.map((row, idx) => renderSettingsRowHtml(key, row, idx, isLastAdminLocked)).join('')
    || `<tr><td colspan="${schema.cols.length + 1}" data-label="Settings" class="text-center text-muted">${key === 'packageremedies' ? 'No personal Quick Apply Kits saved for this doctor yet. Add one above.' : 'No entries configured yet.'}</td></tr>`;

  return `<div class="table-responsive" tabindex="0"><table class="table table-hover table-bordered mb-0 ui-responsive-cards"><thead><tr>${thead}</tr></thead><tbody>${quickAddRow}${tbody}</tbody></table></div>`;
}

function buildSettingsInlineEditRowHtml(key, rowId) {
  const schema = SETTINGS_SCHEMAS[key];
  if (!schema) return '';
  const rows = state[schema.stateKey] || [];
  const targetId = String(rowId ?? '');
  const idx = rows.findIndex((r, i) => String(r && r.id !== undefined ? r.id : i) === targetId);
  if (idx < 0) return '';
  const row = rows[idx] || {};
  const actualRowId = row.id !== undefined ? String(row.id) : String(idx);
  const safePrefix = `inline_${key}_${actualRowId.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const reqFields = SETTINGS_REQUIRED_FIELDS[key] || (schema.cols[0] ? [schema.cols[0][1]] : []);
  const cells = schema.cols.map(([label, field]) => {
    const val = row[field] ?? '';
    return `<td data-label="${esc(label)}"><label for="${esc(`${safePrefix}_${field}`)}" class="sr-only">${esc(label)}</label>${renderSettingsFieldControl(safePrefix, label, field, val, reqFields.includes(field), key)}</td>`;
  }).join('');
  const docIdVal = key === 'packageremedies' ? String(state.selectedRxKitDoctorId || (state.doctor && state.doctor.userId) || '') : '';
  const docQs = docIdVal ? `?doctorId=${encodeURIComponent(docIdVal)}` : '';
  const saveVals = esc(JSON.stringify(docIdVal ? { id: actualRowId, doctorId: docIdVal } : { id: actualRowId }));
  const encKey = encodeURIComponent(key);
  const encId = encodeURIComponent(actualRowId);
  return `<tr class="ui-inline-edit-row" data-settings-row-id="${esc(actualRowId)}">${cells}<td data-label="Action"><div class="d-inline-flex flex-wrap"><button type="button" class="btn btn-xs btn-primary mr-1 js-settings-inline-save" hx-post="/settings/${encKey}/update" hx-vals='${saveVals}' hx-include="closest tr" hx-target="#settingsTableContainer" hx-swap="innerHTML" data-ui-toast="Entry updated" data-ui-event="settings_save">Save</button><button type="button" class="btn btn-xs btn-outline-secondary js-settings-inline-cancel" hx-get="/settings/${encKey}/row/${encId}${docQs}" hx-target="closest tr" hx-swap="outerHTML">Cancel</button></div></td></tr>`;
}

function normalizeBillingSettings(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const flag = s.taxEnabled !== undefined ? s.taxEnabled : s.gstEnabled;
  const gstEnabled = flag === true || flag === 1 || String(flag || '').toLowerCase() === 'true' || String(flag || '') === '1';
  const rawMode = String(s.taxType || s.gstMode || 'cgst_sgst').toLowerCase();
  const gstMode = rawMode === 'igst' ? 'igst' : 'cgst_sgst';
  const parsedRate = Number(s.taxRate !== undefined ? s.taxRate : s.gstRate);
  const gstRate = Number.isFinite(parsedRate) && parsedRate >= 0 && parsedRate <= 28 ? parsedRate : 0;
  return {
    gstEnabled,
    gstMode,
    gstRate,
    gstin: String(s.gstin || '').trim(),
    upiId: String(s.upiId || '').trim(),
    bankDetails: String(s.bankDetails || '').trim(),
    invoiceTerms: String(s.invoiceTerms || '').trim()
  };
}

function buildBillingSettingsPanelHtml(rawSettings = {}) {
  const bs = normalizeBillingSettings(rawSettings);
  const half = (Math.round((bs.gstRate / 2) * 100) / 100);
  const previewText = !bs.gstEnabled
    ? 'Tax is off — invoices show 0% GST (standard for exempt healthcare services).'
    : (bs.gstMode === 'igst'
        ? `${bs.gstRate}% GST applied as IGST ${bs.gstRate}%.`
        : `${bs.gstRate}% GST applied as CGST ${half}% + SGST ${half}%.`);
  return `<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom ui-gap-2">
      <h2 class="h5 m-0"><i class="fas fa-money-bill-alt mr-2 ui-text-teal" aria-hidden="true"></i>Billing &amp; Tax Settings</h2>
      <span class="small text-muted">Optional GST, payment instructions &amp; invoice footer terms.</span>
    </div>
    <form id="billingSettingsForm" class="ui-billing-settings-form" action="/settings/billing/save" method="post" novalidate>
      <div id="bsFeedback" class="d-none mb-3" role="status" aria-live="polite"></div>

      <div class="ui-billing-settings-card mb-3">
        <div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-2 mb-2">
          <div>
            <div class="font-weight-bold ui-text-ink">Optional GST on Invoices</div>
            <p class="small text-muted mb-0">Keep off for exempt dental consultations. Turn on only for taxable goods or cosmetic services.</p>
          </div>
          <div class="custom-control custom-switch">
            <input type="checkbox" class="custom-control-input" id="bsGstEnabled" name="gstEnabled" value="1"${bs.gstEnabled ? ' checked' : ''}>
            <label class="custom-control-label small font-weight-bold" for="bsGstEnabled">Enable GST</label>
          </div>
        </div>

        <div id="bsGstFields" class="pt-3 mt-2 border-top"${bs.gstEnabled ? '' : ' hidden'}>
          <div class="row">
            <div class="col-md-4 col-12 mb-3">
              <label for="bsGstMode" class="control-label mb-1">Tax Mode</label>
              <select id="bsGstMode" name="gstMode" class="form-control form-control-sm">
                <option value="cgst_sgst"${bs.gstMode === 'cgst_sgst' ? ' selected' : ''}>CGST + SGST (Intra-state)</option>
                <option value="igst"${bs.gstMode === 'igst' ? ' selected' : ''}>IGST (Inter-state)</option>
              </select>
            </div>
            <div class="col-md-3 col-12 mb-3">
              <label for="bsGstRate" class="control-label mb-1">GST Rate (%)</label>
              <input id="bsGstRate" name="gstRate" type="number" class="form-control form-control-sm tabular-nums" min="0" max="28" step="0.5" placeholder="e.g. 18" value="${esc(bs.gstRate)}">
              <small class="form-text text-muted">0 to 28%</small>
            </div>
            <div class="col-md-5 col-12 mb-3">
              <label for="bsGstin" class="control-label mb-1">GSTIN / Tax ID</label>
              <input id="bsGstin" name="gstin" type="text" class="form-control form-control-sm tabular-nums" maxlength="20" placeholder="e.g. 33ABCDE1234F1Z5" value="${esc(bs.gstin)}" autocomplete="off">
            </div>
          </div>
        </div>

        <div id="bsGstPreview" class="ui-billing-gst-preview tabular-nums" aria-live="polite">${esc(previewText)}</div>
      </div>

      <div class="ui-billing-settings-card mb-3">
        <div class="font-weight-bold ui-text-ink mb-2">Payment Details &amp; Invoice Footer</div>
        <div class="row">
          <div class="col-md-6 col-12 mb-3">
            <label for="bsUpiId" class="control-label mb-1">UPI ID</label>
            <input id="bsUpiId" name="upiId" type="text" class="form-control form-control-sm" maxlength="100" placeholder="e.g. yourclinic@upi" value="${esc(bs.upiId)}" autocomplete="off">
            <small class="form-text text-muted">Shown on printed receipts for quick patient transfer.</small>
          </div>
          <div class="col-12 mb-3">
            <label for="bsBankDetails" class="control-label mb-1">Bank Details</label>
            <textarea id="bsBankDetails" name="bankDetails" class="form-control form-control-sm" rows="3" maxlength="500" placeholder="Account Name, Bank &amp; Branch, Account Number, IFSC">${esc(bs.bankDetails)}</textarea>
          </div>
          <div class="col-12 mb-1">
            <label for="bsInvoiceTerms" class="control-label mb-1">Invoice Footer Terms</label>
            <textarea id="bsInvoiceTerms" name="invoiceTerms" class="form-control form-control-sm" rows="3" maxlength="600" placeholder="e.g. Payment due upon receipt. Thank you for choosing our clinic.">${esc(bs.invoiceTerms)}</textarea>
          </div>
        </div>
      </div>

      <div class="d-flex flex-wrap align-items-center justify-content-end ui-gap-2">
        <button type="submit" class="btn btn-sm btn-primary" id="bsSaveBtn"><i class="fas fa-save mr-1" aria-hidden="true"></i>Save Billing &amp; Tax Settings</button>
      </div>
    </form>`;
}

function buildSettingsTabPanelHtml(key) {
  if (key === 'billing') {
    return buildBillingSettingsPanelHtml(state.billingSettings || {});
  }
  const resolvedKey = SETTINGS_SCHEMAS[key] ? key : 'fees';
  const schema = SETTINGS_SCHEMAS[resolvedKey];
  let doctorFilterBar = '';
  if (resolvedKey === 'packageremedies') {
    const activeDocId = String(state.selectedRxKitDoctorId || (state.doctor && state.doctor.userId) || '');
    const users = Array.isArray(state.users) && state.users.length
      ? state.users
      : [{ id: activeDocId, name: (state.doctor && state.doctor.name) || 'Doctor' }];
    const opts = users.map((u) => {
      const uid = String(u.id || '');
      return `<option value="${esc(uid)}"${uid === activeDocId ? ' selected' : ''}>${esc(u.name || 'Doctor')}${u.role ? ` (${esc(u.role)})` : ''}</option>`;
    }).join('');
    doctorFilterBar = `<div class="d-flex flex-wrap align-items-center justify-content-between mb-3 p-2 rounded border ui-bg-subtle ui-gap-2">
      <div class="d-flex flex-wrap align-items-center ui-gap-2">
        <label for="settingsRxKitDoctor" class="small font-weight-bold mb-0">Doctor Profile:</label>
        <select id="settingsRxKitDoctor" name="doctorId" class="form-control form-control-sm ui-min-w-190" hx-get="/settings/packageremedies/table" hx-target="#settingsWorkspacePanel" hx-swap="innerHTML">${opts}</select>
      </div>
      <span class="small text-muted">Each doctor has their own private Quick Apply Kits (never shared across doctors).</span>
    </div>`;
  }

  let timingsCopyBar = '';
  if (resolvedKey === 'timings') {
    timingsCopyBar = `<div class="ui-timings-copy-bar d-flex flex-wrap align-items-center justify-content-between mb-3 p-2 rounded border ui-bg-subtle ui-gap-2">
      <span class="small text-muted">Set one day&rsquo;s hours (or type in the top row), then copy across the week in one click.</span>
      <div class="d-inline-flex flex-wrap align-items-center ui-gap-2">
        <button type="button" class="btn btn-xs btn-outline-primary js-timings-copy-btn" data-copy-scope="mon-sat" data-copy-source="top"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy to Mon&ndash;Sat</button>
        <button type="button" class="btn btn-xs btn-outline-secondary js-timings-copy-btn" data-copy-scope="all" data-copy-source="top"><i class="far fa-copy mr-1" aria-hidden="true"></i>Copy to all days</button>
      </div>
    </div>`;
  }

  let staffLoginsCard = '';
  if (resolvedKey === 'users') {
    staffLoginsCard = `<section id="settingsStaffLoginsCard" class="card p-3 mt-4 border" aria-labelledby="staffLoginsHeading">
      <div class="d-flex flex-wrap justify-content-between align-items-center mb-2 pb-2 border-bottom ui-gap-2">
        <div>
          <h3 id="staffLoginsHeading" class="h6 m-0 ui-fw-700"><i class="fas fa-shield-alt mr-1 ui-text-teal" aria-hidden="true"></i>Staff Logins &amp; Permissions</h3>
          <p class="small text-muted m-0">Create separate sign-in accounts for receptionists, associates, and clinic admins. Passwords are never shown after saving.</p>
        </div>
        <button type="button" id="staffRefreshBtn" class="btn btn-xs btn-outline-secondary">Refresh</button>
      </div>
      <form id="staffAccountForm" class="form-row align-items-end mb-3">
        <div class="col-12 col-md-3 mb-2">
          <label for="staffFullName" class="small mb-1">Full Name *</label>
          <input id="staffFullName" type="text" class="form-control form-control-sm" placeholder="Dr. / Staff name" required>
        </div>
        <div class="col-12 col-md-3 mb-2">
          <label for="staffEmail" class="small mb-1">Email Login *</label>
          <input id="staffEmail" type="email" class="form-control form-control-sm" placeholder="staff@clinic.in" required>
        </div>
        <div class="col-6 col-md-2 mb-2">
          <label for="staffRole" class="small mb-1">Role</label>
          <select id="staffRole" class="form-control form-control-sm">
            <option value="receptionist">Receptionist</option>
            <option value="associate">Associate</option>
            <option value="doctor">Doctor</option>
            <option value="admin">Admin</option>
          </select>
        </div>
        <div class="col-6 col-md-1 mb-2">
          <label for="staffCommPct" class="small mb-1">Comm %</label>
          <input id="staffCommPct" type="number" min="0" max="100" step="0.5" class="form-control form-control-sm tabular-nums" value="0">
        </div>
        <div class="col-8 col-md-2 mb-2">
          <label for="staffPassword" class="small mb-1">Password *</label>
          <input id="staffPassword" type="password" class="form-control form-control-sm" placeholder="Min 8 chars" minlength="8" autocomplete="new-password" required>
        </div>
        <div class="col-4 col-md-1 mb-2">
          <button type="submit" id="staffSaveBtn" class="btn btn-sm btn-primary btn-block">Add</button>
        </div>
        <div class="col-12">
          <details id="staffPermsDetails" class="ui-disclosure mt-1 mb-1">
            <summary class="ui-disclosure-summary"><span class="small font-weight-semibold">Permissions <span id="staffPermsSummary" class="text-muted font-weight-normal">(Role defaults)</span></span></summary>
            <div id="staffPermsGrid" class="p-2 border-top small text-muted">Loading permission catalog&hellip;</div>
          </details>
        </div>
      </form>
      <div id="staffFeedback" class="small mb-2 ui-d-none" role="status"></div>
      <div id="staffAccountsTableWrap" class="table-responsive" role="region" aria-label="Staff login accounts">
        <div class="small text-muted py-2">Loading staff logins&hellip;</div>
      </div>
    </section>`;
  }

  return `<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom ui-gap-2">
      <h2 class="h5 m-0"><i class="${esc(schema.icon)} mr-2 ui-text-teal" aria-hidden="true"></i>${esc(schema.title)}</h2>
      <span class="small text-muted">Use the pinned top row to add entries (Tab &rarr; Enter). Changes sync instantly.</span>
    </div>
    ${doctorFilterBar}
    ${timingsCopyBar}
    <div id="settingsTableContainer">${buildSettingsTableFragment(resolvedKey)}</div>
    ${staffLoginsCard}`;
}

function renderSettingsSubPage(key, readPage) {
  const resolvedKey = SETTINGS_SCHEMAS[key] ? key : 'fees';
  const schema = SETTINGS_SCHEMAS[resolvedKey];
  const body = `<div class="container-fluid pt-3 pb-5"><div class="card p-4">
    <div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">
      <h1 class="h4 m-0"><i class="${esc(schema.icon)} mr-2 ui-text-teal" aria-hidden="true"></i>${esc(schema.title)}</h1>
      <a href="/home/settings" class="btn btn-sm btn-outline-secondary">All Settings Tabs</a>
    </div>
    <div id="settingsWorkspacePanel">${buildSettingsTabPanelHtml(resolvedKey)}</div>
  </div></div>`;
  return injectIntoSettingsShell(readPage, body, schema.title, (state.doctor && state.doctor.clinicName) || 'Dentagram');
}

  return {
    renderSettingsRowHtml,
    buildSettingsReadOnlyRowHtml,
    buildSettingsTableFragment,
    buildSettingsInlineEditRowHtml,
    buildBillingSettingsPanelHtml,
    buildSettingsTabPanelHtml,
    renderSettingsSubPage
  };
}

module.exports = {
  SETTINGS_SCHEMAS,
  stripOuterSettingsH1,
  injectIntoSettingsShell,
  renderSettingsFieldControl,
  createSettingsViews
};
