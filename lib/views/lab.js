const {
  esc,
  formatDisplayDate,
  apptStatusChip
} = require('./helpers');

function createLabViews(ctx) {
  const {
    state,
    formatINR,
    resolvePatientId,
    findPatient,
    getClinicAnchorDateDDMMYYYY,
    renderClinicalPanelHtml
  } = ctx;

const STATUS_LAB_CLASS = {
  ordered: 'ui-status ui-status-inchair',
  new: 'ui-status ui-status-inchair',
  pending: 'ui-status ui-status-waiting',
  'try-in': 'ui-status ui-status-waiting',
  'in progress': 'ui-status ui-status-waiting',
  ready: 'ui-status ui-status-confirmed',
  received: 'ui-status ui-status-confirmed',
  fitted: 'ui-status ui-status-done',
  delivered: 'ui-status ui-status-done',
  remake: 'ui-status ui-status-remake'
};

function renderLabStatusChip(status) {
  const raw = String(status || 'Ordered').trim();
  const key = raw.toLowerCase();
  const cls = STATUS_LAB_CLASS[key];
  if (key === 'remake' || key === 'remake required' || key === 'remake_required') {
    return `<span class="ui-status ui-status-remake"><i class="fas fa-redo-alt" aria-hidden="true"></i>${esc('Remake')}</span>`;
  }
  return cls ? `<span class="${cls}">${esc(raw)}</span>` : apptStatusChip(raw);
}

function parseInvExpiryDays(rawExpiry, todayMs) {
  const s = String(rawExpiry || '').trim();
  if (!s) return null;
  let dt = null;
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (iso) dt = new Date(Number(iso[1]), Number(iso[2]) - 1, Number(iso[3]));
  else if (dmy) dt = new Date(Number(dmy[3]), Number(dmy[2]) - 1, Number(dmy[1]));
  if (!dt || Number.isNaN(dt.getTime())) return null;
  return Math.floor((new Date(dt.getFullYear(), dt.getMonth(), dt.getDate()).getTime() - todayMs) / 86400000);
}

function buildInventoryTableHtml() {
  const list = state.inventoryList || [];
  const todayStr = typeof getClinicAnchorDateDDMMYYYY === 'function' ? getClinicAnchorDateDDMMYYYY() : '';
  const todayMatch = String(todayStr || '').match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  const nowDt = new Date();
  const todayMs = todayMatch
    ? new Date(Number(todayMatch[3]), Number(todayMatch[2]) - 1, Number(todayMatch[1])).getTime()
    : new Date(nowDt.getFullYear(), nowDt.getMonth(), nowDt.getDate()).getTime();

  let lowStockCount = 0;
  let expiringSoonCount = 0;
  let expiredCount = 0;
  let totalStockValue = 0;
  let needsHydrate = false;

  const rows = list.map((it) => {
    if (it && !('unitCost' in it) && !('batchNo' in it) && !('expiryDate' in it) && !('supplierName' in it)) {
      needsHydrate = true;
    }
    const qty = Math.max(0, Number(it.stock || 0));
    const reorder = Number(it.reorderLevel ?? 5);
    const low = qty <= reorder;
    const unitCost = Math.max(0, Number(it.unitCost ?? it.unit_cost ?? 0));
    const batchNo = String(it.batchNo ?? it.batch_no ?? '').trim();
    const expiryDate = String(it.expiryDate ?? it.expiry_date ?? '').trim();
    const supplierName = String(it.supplierName ?? it.supplier_name ?? '').trim();
    if (low) lowStockCount += 1;
    totalStockValue += qty * unitCost;

    const expDays = parseInvExpiryDays(expiryDate, todayMs);
    const isExpired = expDays !== null && expDays < 0;
    const isExpiring30 = expDays !== null && expDays >= 0 && expDays <= 30;
    const isExpiringSoon = expDays !== null && expDays >= 0 && expDays <= 60;
    if (isExpired) expiredCount += 1;
    else if (isExpiringSoon) expiringSoonCount += 1;

    const stText = qty <= 0 ? 'Out of Stock' : (low ? 'Low Stock' : 'In Stock');
    const stCls = qty <= 0 ? 'ui-status-cancelled' : (low ? 'ui-status-waiting' : 'ui-status-confirmed');
    const supplierPhoneDigits = (() => {
      if (!supplierName) return '';
      const sp = (state.suppliersList || []).find((s) => String(s.name || '').trim().toLowerCase() === supplierName.toLowerCase());
      const digits = String((sp && sp.phone) || '').replace(/\D/g, '');
      return digits.length === 10 ? ('91' + digits) : digits;
    })();
    const waReorderBtn = (low && supplierPhoneDigits.length >= 10)
      ? `<a href="https://wa.me/${encodeURIComponent(supplierPhoneDigits)}?text=${encodeURIComponent(`Hi ${supplierName}, please reorder ${it.name} (current stock: ${qty} ${it.unit || 'units'}). Thank you!`)}" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success" title="Reorder from ${esc(supplierName)} on WhatsApp"><i class="fab fa-whatsapp" aria-hidden="true"></i></a>`
      : '';
    const supplierLine = supplierName ? `<div class="ui-inv-meta-sub">${esc(supplierName)}</div>` : '';
    const batchLine = batchNo ? `<div class="tabular-nums ui-inv-meta-strong">${esc(batchNo)}</div>` : '';
    let expiryBadge = '';
    if (isExpired) {
      expiryBadge = `<span class="ui-status ui-status-remake ui-inv-exp-badge"><i class="fas fa-exclamation-triangle" aria-hidden="true"></i>Expired</span>`;
    } else if (isExpiring30) {
      const lbl = expDays === 0 ? 'Expires today' : `${expDays}d left`;
      expiryBadge = `<span class="ui-status ui-status-cancelled ui-inv-exp-badge"><i class="fas fa-exclamation-circle" aria-hidden="true"></i>${esc(lbl)}</span>`;
    } else if (isExpiringSoon) {
      expiryBadge = `<span class="ui-status ui-status-waiting ui-inv-exp-badge"><i class="fas fa-clock" aria-hidden="true"></i>${esc(`${expDays}d left`)}</span>`;
    }
    const expiryLine = expiryDate
      ? `<div class="tabular-nums ui-inv-meta-sub">${esc(formatDisplayDate(expiryDate))}</div>${expiryBadge}`
      : (batchNo ? '' : '<span class="text-muted small">&mdash;</span>');
    const costLine = unitCost > 0
      ? `<div class="tabular-nums ui-inv-meta-sub">@ ${esc(formatINR(unitCost))}</div>`
      : '';

    return `<tr data-inv-id="${esc(it.id)}" data-inv-low="${low ? '1' : '0'}" data-inv-expiring="${isExpired || isExpiringSoon ? '1' : '0'}" data-inv-expired="${isExpired ? '1' : '0'}">
      <td class="ui-tabular-nums" data-label="SKU">${esc(it.sku)}</td>
      <td data-label="Item"><strong>${esc(it.name)}</strong>${supplierLine}</td>
      <td data-label="Category">${esc(it.category)}</td>
      <td data-label="Batch / Expiry">${batchLine}${expiryLine}</td>
      <td class="ui-tabular-nums" data-label="Available">${esc(qty)} ${esc(it.unit || 'Units')}${costLine}</td>
      <td data-label="Status"><span class="ui-status ${stCls}">${esc(stText)}</span></td>
      <td class="ui-nowrap" data-label="Action">
        <div class="d-inline-flex ui-gap-1">
          <button type="button" class="btn btn-xs btn-outline-secondary" hx-post="/inventory/update" hx-vals='${esc(JSON.stringify({ id: it.id, delta: -1 }))}' hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-toast="Stock updated" title="Decrease stock by 1">&minus;1</button>
          <button type="button" class="btn btn-xs btn-outline-secondary" hx-post="/inventory/update" hx-vals='${esc(JSON.stringify({ id: it.id, delta: 1 }))}' hx-target="#inventoryTableWrap" hx-swap="innerHTML" data-ui-toast="Stock updated" title="Increase stock by 1">+1</button>
          ${waReorderBtn}
          <button type="button" class="btn btn-xs btn-outline-secondary js-inv-edit" data-id="${esc(it.id)}" data-sku="${esc(it.sku || '')}" data-name="${esc(it.name)}" data-category="${esc(it.category)}" data-stock="${esc(qty)}" data-unit="${esc(it.unit || 'Boxes')}" data-reorder="${esc(reorder)}" data-unit-cost="${esc(unitCost > 0 ? unitCost : '')}" data-batch-no="${esc(batchNo)}" data-expiry-date="${esc(expiryDate)}" data-supplier-name="${esc(supplierName)}">Edit</button>
          <button type="button" class="btn btn-xs btn-outline-danger" data-undo-delete="/inventory/delete" data-undo-id="${esc(it.id)}" data-undo-target="#inventoryTableWrap" data-undo-toast="Inventory item deleted" data-ui-self-confirm="1">Delete</button>
        </div>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" class="text-center text-muted ui-empty-row">No inventory items recorded.</td></tr>';

  const expTotal = expiringSoonCount + expiredCount;
  const kpiStrip = `<div class="ui-inv-kpi-strip mb-3" role="region" aria-label="Inventory stock summary">
    <div class="ui-inv-kpi-card">
      <div class="ui-inv-kpi-label">Total Items</div>
      <div class="ui-inv-kpi-value tabular-nums">${esc(list.length)}</div>
    </div>
    <div class="ui-inv-kpi-card${lowStockCount > 0 ? ' is-warn' : ''}">
      <div class="ui-inv-kpi-label">Low Stock</div>
      <div class="ui-inv-kpi-value tabular-nums">${esc(lowStockCount)}</div>
    </div>
    <div class="ui-inv-kpi-card${expiredCount > 0 ? ' is-danger' : (expTotal > 0 ? ' is-warn' : '')}">
      <div class="ui-inv-kpi-label">Expiring &le;60d</div>
      <div class="ui-inv-kpi-value tabular-nums">${esc(expTotal)}${expiredCount > 0 ? ` <span class="ui-inv-kpi-sub">(${esc(expiredCount)} exp.)</span>` : ''}</div>
    </div>
    <div class="ui-inv-kpi-card">
      <div class="ui-inv-kpi-label">Est. Stock Value</div>
      <div class="ui-inv-kpi-value tabular-nums">${esc(formatINR(totalStockValue))}</div>
    </div>
  </div>`;

  const filterBar = `<div class="ui-inv-filter-bar mb-2" role="group" aria-label="Filter inventory stock">
    <button type="button" class="btn btn-xs btn-primary ui-inv-filter-chip js-inv-filter" data-inv-filter="all" aria-pressed="true">All <span class="tabular-nums">(${esc(list.length)})</span></button>
    <button type="button" class="btn btn-xs btn-outline-secondary ui-inv-filter-chip js-inv-filter" data-inv-filter="low" aria-pressed="false">Low Stock <span class="tabular-nums">(${esc(lowStockCount)})</span></button>
    <button type="button" class="btn btn-xs btn-outline-secondary ui-inv-filter-chip js-inv-filter" data-inv-filter="expiring" aria-pressed="false">Expiring &le;60d <span class="tabular-nums">(${esc(expTotal)})</span></button>
    ${expiredCount > 0 ? `<button type="button" class="btn btn-xs btn-outline-danger ui-inv-filter-chip js-inv-filter" data-inv-filter="expired" aria-pressed="false">Expired <span class="tabular-nums">(${esc(expiredCount)})</span></button>` : ''}
  </div>`;

  const emptyFilterRow = `<tr class="js-inv-filter-empty ui-d-none"><td colspan="7" class="text-center text-muted py-3">No inventory items match this filter.</td></tr>`;

  return `<div class="ui-inv-root" data-inv-needs-hydrate="${needsHydrate ? '1' : '0'}">${kpiStrip}${filterBar}<div class="table-responsive" tabindex="0"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>SKU</th><th>Item</th><th>Category</th><th>Batch / Expiry</th><th>Available</th><th>Status</th><th class="ui-w-190">Action</th></tr></thead><tbody>${rows}${emptyFilterRow}</tbody></table></div></div>`;
}

function buildLabOrderPanelHtml(patientId) {
  const p = findPatient(resolvePatientId(patientId, ''));
  const items = p ? state.labOrders.filter((o) => String(o.patientId) === String(p.id)) : state.labOrders;
  const labs = (state.suppliersList || []).map((l) => `<option value="${esc(l.name)}">${esc(l.name)}</option>`).join('');
  const patientFiles = p ? (state.patientFiles[p.id] || []) : [];
  const fileCheckboxesHtml = patientFiles.length
    ? `<div class="ui-lab-file-picker-grid mt-1" data-xray-gallery="1">${patientFiles.map((f) => {
        const isLegacy = f.isLegacyRef !== undefined ? Boolean(f.isLegacyRef) : !f.r2Key;
        const cat = f.category || (f.kind === 'report' ? 'Report' : 'Radiograph');
        const toothBadge = f.tooth ? `<span class="badge ui-badge ui-badge-teal tabular-nums">#${esc(f.tooth)}</span>` : '';
        const contentUrl = f.contentUrl || `/api/files/${encodeURIComponent(f.id)}/content`;
        const thumbUrl = f.thumbUrl || (f.hasThumb ? `/api/files/${encodeURIComponent(f.id)}/thumb` : contentUrl);
        const downloadUrl = f.downloadUrl || `/api/files/${encodeURIComponent(f.id)}/content?download=1`;
        const previewBtn = !isLegacy
          ? `<button type="button" class="btn btn-xs btn-outline-secondary js-xray-open ml-auto" data-file-id="${esc(f.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(f.title || f.fileName || '')}" data-category="${esc(cat)}" data-tooth="${esc(f.tooth || '')}" data-mime-type="${esc(f.mimeType || '')}" data-file-name="${esc(f.fileName || '')}" data-date="${esc(formatDisplayDate(f.date))}" data-notes="${esc(f.notes || '')}" aria-label="Preview ${esc(f.title || f.fileName || 'file')}">View</button>`
          : '';
        return `<div class="ui-lab-file-pick-item d-flex align-items-center p-2 border rounded mb-0 ui-gap-2 ui-bg-surface">
          <label class="ui-lab-file-pick-label d-flex align-items-center mb-0 flex-grow-1 ui-gap-2 ui-cursor-pointer ui-min-w-0">
            <input type="checkbox" name="fileIds" value="${esc(f.id)}" data-multi-checkbox="1">
            <span class="small ui-min-w-0 ui-flex-auto">
              <strong class="d-block text-truncate">${esc(f.title || f.fileName || 'Untitled')}</strong>
              <span class="text-muted">${esc(cat)}</span> ${toothBadge}
            </span>
          </label>
          ${previewBtn}
        </div>`;
      }).join('')}</div>`
    : `<div class="small text-muted py-1">No radiographs or files uploaded for this patient yet.</div>`;
  return renderClinicalPanelHtml({
    patient: p || { id: '', fullName: 'Clinic Lab Desk', fileNumber: 'ALL' }, title: 'Add Patient Lab Order', formId: 'uiAddLabOrderForm', actionUrl: '/patient/addpatientlaborder', submitLabel: 'Save Lab Order',
    fieldsHtml: `<div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labPartner">Lab Partner</label><input id="labPartner" name="labName" list="uiLabsMaster" class="form-control form-control-sm" required value="${esc((state.suppliersList && state.suppliersList[0] && state.suppliersList[0].name) || '')}" placeholder="Select or enter lab partner"><datalist id="uiLabsMaster">${labs}</datalist></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labWork">Prosthesis / Work</label><input id="labWork" name="title" class="form-control form-control-sm" required placeholder="Zirconia Crown / Model"></div>
    </div><div class="form-row">
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labTooth">Tooth (FDI)</label><input id="labTooth" name="tooth" class="form-control form-control-sm tabular-nums" placeholder="e.g. 16, 36"></div>
      <div class="col-md-6 mb-2"><label class="small mb-1" for="labCost">Cost</label><input id="labCost" name="cost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="" placeholder="0"></div>
    </div><div class="mb-2"><label class="small mb-1" for="labNotes">Shade &amp; Instructions</label><input id="labNotes" name="notes" class="form-control form-control-sm" placeholder="e.g., Shade A2, check bite clearance"></div>
    <div class="mb-2">
      <div class="d-flex justify-content-between align-items-center">
        <span class="small font-weight-bold ui-text-ink">Allot X-Rays / Files</span>
        <span class="small text-muted tabular-nums">${patientFiles.length} available</span>
      </div>
      ${fileCheckboxesHtml}
    </div>`,
    headers: ['Date', 'Lab Partner', 'Work &amp; Tooth', 'Cost &amp; Notes', 'Allotted X-Rays', 'Status'],
    rows: items.map((o) => {
      const workHtml = `<strong>${esc(o.title)}</strong>${o.tooth ? ` <span class="badge ui-badge ui-badge-teal ml-1 tabular-nums">#${esc(o.tooth)}</span>` : ''}`;
      const costVal = Number(o.cost || 0);
      const notesParts = [];
      if (costVal > 0) notesParts.push(`<div class="tabular-nums font-weight-bold">${esc(formatINR(costVal))}</div>`);
      if (o.message) notesParts.push(`<div class="small text-muted">${esc(o.message)}</div>`);
      const costNotesHtml = notesParts.join('') || '<span class="text-muted">—</span>';
      const afList = Array.isArray(o.allottedFiles) ? o.allottedFiles : [];
      const chipsHtml = afList.length
        ? `<div class="d-flex flex-wrap ui-gap-1" data-xray-gallery="1">${afList.map((af) => {
            const cat = af.category || 'File';
            const contentUrl = af.contentUrl || `/api/files/${encodeURIComponent(af.id)}/content`;
            const thumbUrl = af.thumbUrl || (af.hasThumb ? `/api/files/${encodeURIComponent(af.id)}/thumb` : contentUrl);
            const downloadUrl = af.downloadUrl || `/api/files/${encodeURIComponent(af.id)}/content?download=1`;
            const label = `${cat}${af.tooth ? ' #' + af.tooth : ''}`;
            return `<button type="button" class="ui-lab-file-chip js-xray-open" data-file-id="${esc(af.id)}" data-content-url="${esc(contentUrl)}" data-thumb-url="${esc(thumbUrl)}" data-download-url="${esc(downloadUrl)}" data-title="${esc(af.title || af.fileName || label)}" data-category="${esc(cat)}" data-tooth="${esc(af.tooth || '')}" data-mime-type="${esc(af.mimeType || '')}" data-file-name="${esc(af.fileName || '')}" title="${esc(af.title || af.fileName || label)}"><i class="fas ${af.mimeType === 'application/pdf' ? 'fa-file-pdf' : 'fa-x-ray'}" aria-hidden="true"></i><span>${esc(label)}</span></button>`;
          }).join('')}</div>`
        : '<span class="text-muted small">—</span>';
      return [esc(formatDisplayDate(o.date)), esc(o.labName), workHtml, costNotesHtml, chipsHtml, renderLabStatusChip(o.status)];
    }),
    emptyTitle: 'No lab orders recorded', emptyDesc: 'Create a prosthetic or diagnostic lab order above.'
  });
}

  return {
    buildLabOrderPanelHtml,
    buildInventoryTableHtml
  };
}

module.exports = { createLabViews };
