(function () {
  var wrap = document.getElementById('inventoryTableWrap');
  var box = document.getElementById('inventoryInlineEdit');
  var form = document.getElementById('inventoryEditForm');
  if (!wrap || !box || !form) return;

  var activeFilter = 'all';

  function ensureEditMetaFields() {
    if (document.getElementById('editInvBatch')) return;
    var row = document.createElement('div');
    row.className = 'col-12 mt-1';
    row.innerHTML =
      '<div class="form-row">' +
        '<div class="col-6 col-md-3 mb-2"><label for="editInvBatch" class="small text-muted mb-1">Batch No.</label><input id="editInvBatch" name="batchNo" class="form-control form-control-sm tabular-nums" maxlength="60" placeholder="e.g. LOT-2401"></div>' +
        '<div class="col-6 col-md-3 mb-2"><label for="editInvExpiry" class="small text-muted mb-1">Expiry Date</label><input id="editInvExpiry" name="expiryDate" class="form-control form-control-sm tabular-nums" maxlength="20" placeholder="DD/MM/YYYY"></div>' +
        '<div class="col-6 col-md-3 mb-2"><label for="editInvCost" class="small text-muted mb-1">Unit Cost</label><input id="editInvCost" name="unitCost" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" placeholder="0.00"></div>' +
        '<div class="col-6 col-md-3 mb-2"><label for="editInvSupplier" class="small text-muted mb-1">Supplier</label><input id="editInvSupplier" name="supplierName" class="form-control form-control-sm" maxlength="120" placeholder="Vendor name"></div>' +
      '</div>';
    form.appendChild(row);
  }
  ensureEditMetaFields();

  function applyInvFilter(filterKey) {
    activeFilter = filterKey || 'all';
    var buttons = wrap.querySelectorAll('.js-inv-filter');
    var hasActiveBtn = false;
    buttons.forEach(function (b) {
      if (b.getAttribute('data-inv-filter') === activeFilter) hasActiveBtn = true;
    });
    if (!hasActiveBtn) activeFilter = 'all';
    buttons.forEach(function (b) {
      var key = b.getAttribute('data-inv-filter');
      var on = key === activeFilter;
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
      if (key === 'expired') {
        b.classList.toggle('btn-danger', on);
        b.classList.toggle('btn-outline-danger', !on);
      } else {
        b.classList.toggle('btn-primary', on);
        b.classList.toggle('btn-outline-secondary', !on);
      }
    });
    var rows = Array.from(wrap.querySelectorAll('tbody tr[data-inv-id]'));
    var visible = 0;
    rows.forEach(function (tr) {
      var show = true;
      if (activeFilter === 'low') show = tr.getAttribute('data-inv-low') === '1';
      else if (activeFilter === 'expiring') show = tr.getAttribute('data-inv-expiring') === '1';
      else if (activeFilter === 'expired') show = tr.getAttribute('data-inv-expired') === '1';
      tr.classList.toggle('ui-d-none', !show);
      if (show) visible += 1;
    });
    var emptyRow = wrap.querySelector('.js-inv-filter-empty');
    if (emptyRow) {
      emptyRow.classList.toggle('ui-d-none', !(rows.length > 0 && visible === 0));
    }
  }

  function swapInventoryHtml(html) {
    if (window.uiSwapHtml) {
      window.uiSwapHtml(wrap, html);
    } else {
      wrap.innerHTML = html;
      if (window.htmx) window.htmx.process(wrap);
    }
    applyInvFilter(activeFilter);
  }

  function hydrateIfNeeded() {
    var root = wrap.querySelector('.ui-inv-root');
    if (!root || root.getAttribute('data-inv-needs-hydrate') !== '1') return;
    fetch('/api/inventory?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (d && d.ok && typeof d.html === 'string') {
          swapInventoryHtml(d.html);
        }
      })
      .catch(function () {});
  }

  wrap.addEventListener('htmx:afterSwap', function () {
    applyInvFilter(activeFilter);
  });

  wrap.addEventListener('click', function (e) {
    var filterBtn = e.target.closest('.js-inv-filter');
    if (filterBtn) {
      applyInvFilter(filterBtn.getAttribute('data-inv-filter') || 'all');
      return;
    }
    var btn = e.target.closest('.js-inv-edit');
    if (!btn) return;
    ensureEditMetaFields();
    document.getElementById('editInvId').value = btn.getAttribute('data-id') || '';
    document.getElementById('editInvSku').value = btn.getAttribute('data-sku') || '';
    document.getElementById('editInvName').value = btn.getAttribute('data-name') || '';
    document.getElementById('editInvCat').value = btn.getAttribute('data-category') || '';
    document.getElementById('editInvStock').value = btn.getAttribute('data-stock') || '0';
    document.getElementById('editInvUnit').value = btn.getAttribute('data-unit') || 'Boxes';
    document.getElementById('editInvReorder').value = btn.getAttribute('data-reorder') || '5';
    var batchEl = document.getElementById('editInvBatch');
    var expEl = document.getElementById('editInvExpiry');
    var costEl = document.getElementById('editInvCost');
    var supEl = document.getElementById('editInvSupplier');
    if (batchEl) batchEl.value = btn.getAttribute('data-batch-no') || '';
    if (expEl) expEl.value = btn.getAttribute('data-expiry-date') || '';
    if (costEl) costEl.value = btn.getAttribute('data-unit-cost') || '';
    if (supEl) supEl.value = btn.getAttribute('data-supplier-name') || '';
    box.classList.remove('ui-d-none');
    document.getElementById('editInvName').focus();
  });

  function closeInvEdit(refocus) {
    box.classList.add('ui-d-none');
    if (refocus) {
      var primaryInp = document.getElementById('invName');
      if (primaryInp && typeof primaryInp.focus === 'function') primaryInp.focus();
    }
  }

  document.getElementById('cancelInvEditBtn').addEventListener('click', function () { closeInvEdit(true); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && !box.classList.contains('ui-d-none')) {
      e.preventDefault();
      closeInvEdit(true);
    }
  });

  function parseTextError(txt, fallback) {
    var msg = fallback;
    try {
      var j = JSON.parse(txt);
      if (j && (j.error || j.message)) msg = j.error || j.message;
    } catch (_) {
      if (txt && txt.trim() && txt.trim().charAt(0) !== '<') msg = txt.trim();
    }
    return msg;
  }

  function normalizeDateKey(raw) {
    var s = String(raw || '').trim();
    var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (dmy) return String(dmy[3]) + '-' + String(dmy[2]).padStart(2, '0') + '-' + String(dmy[1]).padStart(2, '0');
    var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
    return '';
  }

  function rowMetaMatches(html, data) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html;
    var editBtn = Array.from(tmp.querySelectorAll('.js-inv-edit')).find(function (b) {
      return (b.getAttribute('data-id') || '') === String(data.id || '');
    });
    if (!editBtn) return true;
    var wantBatch = String(data.batchNo || '').trim();
    var wantSup = String(data.supplierName || '').trim();
    var wantExp = normalizeDateKey(data.expiryDate);
    var wantCostNum = data.unitCost !== undefined && String(data.unitCost).trim() !== '' ? Math.max(0, Number(data.unitCost) || 0) : 0;
    var gotBatch = String(editBtn.getAttribute('data-batch-no') || '').trim();
    var gotSup = String(editBtn.getAttribute('data-supplier-name') || '').trim();
    var gotExp = normalizeDateKey(editBtn.getAttribute('data-expiry-date'));
    var gotCostRaw = String(editBtn.getAttribute('data-unit-cost') || '').trim();
    var gotCostNum = gotCostRaw !== '' ? Math.max(0, Number(gotCostRaw) || 0) : 0;
    if (wantBatch !== gotBatch || wantSup !== gotSup) return false;
    if (wantExp !== gotExp) return false;
    if (Math.abs(wantCostNum - gotCostNum) > 0.005) return false;
    return true;
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var sb = form.querySelector('button[type="submit"]');
    if (sb && sb.disabled) return;
    if (sb) { sb.disabled = true; sb.setAttribute('aria-busy', 'true'); }
    var data = Object.fromEntries(new FormData(form).entries());
    fetch('/inventory/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(data)
    })
      .then(function (r) {
        return r.text().then(function (txt) {
          if (!r.ok) throw new Error(parseTextError(txt, 'Could not update inventory item.'));
          return txt;
        });
      })
      .then(function (html) {
        var hasMetaFields = data.batchNo !== undefined || data.expiryDate !== undefined || data.unitCost !== undefined || data.supplierName !== undefined;
        if (hasMetaFields && !rowMetaMatches(html, data)) {
          return fetch('/inventory/meta', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              id: data.id,
              batchNo: data.batchNo,
              expiryDate: data.expiryDate,
              unitCost: data.unitCost,
              supplierName: data.supplierName
            })
          }).then(function (r) {
            return r.text().then(function (txt) {
              if (!r.ok) throw new Error(parseTextError(txt, 'Stock updated, but batch/expiry details could not be saved.'));
              return txt;
            });
          });
        }
        return html;
      })
      .then(function (finalHtml) {
        closeInvEdit(true);
        swapInventoryHtml(finalHtml);
        if (window.uiNotify) window.uiNotify('Inventory updated', 'success');
      })
      .catch(function (err) {
        if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update inventory item.', 'error');
      })
      .finally(function () {
        if (sb) { sb.disabled = false; sb.removeAttribute('aria-busy'); }
      });
  });

  hydrateIfNeeded();
})();
