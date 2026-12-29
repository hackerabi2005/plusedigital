const { esc } = require('./helpers');

const SETTINGS_SCHEMAS = {
  users: { title: 'Doctors & Clinic Staff', icon: 'fas fa-users', stateKey: 'users', cols: [['Name', 'name'], ['Role', 'role'], ['Email', 'email'], ['Mobile', 'mobile'], ['Status', 'status']] },
  locations: { title: 'Clinic Locations & Branches', icon: 'fas fa-map-marker-alt', stateKey: 'locationsList', cols: [['Code', 'code'], ['Branch Name', 'name'], ['City', 'city'], ['Phone', 'phone'], ['Status', 'status']] },
  fees: { title: 'Consultation Fees Schedule', icon: 'fas fa-money-bill-alt', stateKey: 'feesList', cols: [['Code', 'code'], ['Fee Name', 'name'], ['Amount', 'amount'], ['Tax', 'tax'], ['Status', 'status']] },
  timings: { title: 'Doctor Timings & Schedule', icon: 'fas fa-calendar-alt', stateKey: 'appointmentTimingsList', cols: [['Day', 'day'], ['Morning', 'slot1'], ['Evening', 'slot2'], ['Slot', 'slotDuration'], ['Status', 'status']] },
  consents: { title: 'Clinical Consent Templates', icon: 'fas fa-file-alt', stateKey: 'consentsList', cols: [['Code', 'code'], ['Title', 'title'], ['Languages', 'languages'], ['Version', 'version'], ['Status', 'status']] },
  groups: { title: 'Patient Groups & Categories', icon: 'fas fa-tags', stateKey: 'groupsList', cols: [['Group', 'name'], ['Patients', 'count'], ['Discount', 'discount'], ['Status', 'status']] },
  procedures: { title: 'Procedures & Pricing Catalog', icon: 'fas fa-medkit', stateKey: 'proceduresMasterList', cols: [['Code', 'code'], ['Procedure', 'name'], ['Category', 'category'], ['Cost', 'cost'], ['Status', 'status']] },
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

function buildSettingsTabPanelHtml(key) {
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

  return `<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 pb-2 border-bottom ui-gap-2">
      <h2 class="h5 m-0"><i class="${esc(schema.icon)} mr-2 ui-text-teal" aria-hidden="true"></i>${esc(schema.title)}</h2>
      <span class="small text-muted">Use the pinned top row to add entries (Tab &rarr; Enter). Changes sync instantly.</span>
    </div>
    ${doctorFilterBar}
    ${timingsCopyBar}
    <div id="settingsTableContainer">${buildSettingsTableFragment(resolvedKey)}</div>`;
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
