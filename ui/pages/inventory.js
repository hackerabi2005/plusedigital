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

  /* Procedure-Consumable Links & 1-Click Deduct */
  function escInv(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  var linksCard = document.getElementById('inventoryProcLinksCard');
  if (!linksCard) {
    linksCard = document.createElement('section');
    linksCard.id = 'inventoryProcLinksCard';
    linksCard.className = 'card p-3 mt-3';
    linksCard.setAttribute('aria-labelledby', 'invProcLinksHeading');
    linksCard.innerHTML =
      '<div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">' +
        '<div>' +
          '<h2 id="invProcLinksHeading" class="h6 m-0 ui-fw-700"><i class="fas fa-link mr-1 ui-text-teal" aria-hidden="true"></i>Procedure Consumable Links &amp; 1-Click Deduct</h2>' +
          '<p class="small text-muted m-0">Map consumables per procedure and deduct stock in one tap after chairside visits.</p>' +
        '</div>' +
      '</div>' +
      '<div id="invLinkFeedback" class="small mb-2 ui-d-none" role="status"></div>' +
      '<form id="invLinkForm" class="form-row align-items-end mb-2">' +
        '<div class="col-12 col-md-4 mb-2"><label for="invLinkProcName" class="small text-muted mb-1">Procedure Name</label><input id="invLinkProcName" type="text" class="form-control form-control-sm" placeholder="e.g. Root Canal Treatment" maxlength="160" required></div>' +
        '<div class="col-12 col-md-4 mb-2"><label for="invLinkItemId" class="small text-muted mb-1">Inventory Item</label><select id="invLinkItemId" class="form-control form-control-sm" required><option value="">Loading items&hellip;</option></select></div>' +
        '<div class="col-6 col-md-2 mb-2"><label for="invLinkQty" class="small text-muted mb-1">Qty / Use</label><input id="invLinkQty" type="number" min="0.01" max="1000" step="0.01" class="form-control form-control-sm tabular-nums" value="1" required></div>' +
        '<div class="col-6 col-md-2 mb-2"><button type="submit" id="invLinkSaveBtn" class="btn btn-sm btn-primary btn-block">Link</button></div>' +
      '</form>' +
      '<div id="invLinksWrap" class="table-responsive"><div class="small text-muted py-2">Loading links&hellip;</div></div>';
    box.parentNode.insertBefore(linksCard, box.nextSibling);
  }

  var invItemsCache = [];
  var invLinksCache = [];

  function showLinkFeedback(msg, isErr) {
    var fb = document.getElementById('invLinkFeedback');
    if (!fb) return;
    fb.className = 'small mb-2 ' + (isErr ? 'text-danger' : 'text-success');
    fb.setAttribute('role', isErr ? 'alert' : 'status');
    fb.textContent = msg;
    fb.classList.remove('ui-d-none');
  }

  function renderProcLinks() {
    var sel = document.getElementById('invLinkItemId');
    if (sel) {
      var prev = sel.value;
      sel.innerHTML = invItemsCache.length
        ? invItemsCache.map(function (it) {
            return '<option value="' + escInv(it.id) + '">' + escInv(it.name) + ' (' + escInv(it.stock) + ' ' + escInv(it.unit || 'units') + ')</option>';
          }).join('')
        : '<option value="">Add an inventory item first</option>';
      if (prev && Array.prototype.some.call(sel.options, function (o) { return o.value === prev; })) {
        sel.value = prev;
      }
    }
    var linksWrap = document.getElementById('invLinksWrap');
    if (!linksWrap) return;
    if (!invLinksCache.length) {
      linksWrap.innerHTML = '<div class="small text-muted py-2">No consumables linked to procedures yet.</div>';
      return;
    }
    var byId = {};
    invItemsCache.forEach(function (it) { byId[String(it.id)] = it; });
    var rows = invLinksCache.map(function (lk) {
      var procName = lk.procedureName || lk.procedure_name || '';
      var invId = String(lk.inventoryId || lk.inventory_id || '');
      var qty = Number(lk.qtyPerUse !== undefined ? lk.qtyPerUse : (lk.qty_per_use || 1));
      var item = byId[invId];
      var itemLabel = item ? (item.name + ' (' + item.stock + ' ' + (item.unit || 'units') + ')') : ('Item #' + invId);
      return '<tr>' +
        '<td data-label="Procedure"><strong>' + escInv(procName) + '</strong></td>' +
        '<td data-label="Consumable">' + escInv(itemLabel) + '</td>' +
        '<td data-label="Qty / Use" class="tabular-nums">' + escInv(qty) + '</td>' +
        '<td data-label="Action" class="ui-nowrap"><div class="d-inline-flex ui-gap-1">' +
          '<button type="button" class="btn btn-xs btn-outline-primary js-inv-deduct-proc" data-proc="' + escInv(procName) + '">Deduct 1x</button>' +
          '<button type="button" class="btn btn-xs btn-outline-danger js-inv-link-del" data-link-id="' + escInv(lk.id) + '">Remove</button>' +
        '</div></td></tr>';
    }).join('');
    linksWrap.innerHTML = '<table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Procedure</th><th>Consumable</th><th>Qty / Use</th><th>Action</th></tr></thead><tbody>' + rows + '</tbody></table>';
  }

  function loadInventoryAndLinks(alsoSwapTable) {
    fetch('/api/inventory?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (d) {
        if (!d || !d.ok) return;
        invItemsCache = Array.isArray(d.items) ? d.items : [];
        invLinksCache = Array.isArray(d.links) ? d.links : [];
        if (alsoSwapTable && typeof d.html === 'string') {
          swapInventoryHtml(d.html);
        }
        renderProcLinks();
      })
      .catch(function () {});
  }

  var linkForm = document.getElementById('invLinkForm');
  if (linkForm) {
    linkForm.addEventListener('submit', function (e) {
      e.preventDefault();
      var procName = (document.getElementById('invLinkProcName').value || '').trim();
      var invId = (document.getElementById('invLinkItemId').value || '').trim();
      var qty = Number(document.getElementById('invLinkQty').value || 1);
      if (!procName || !invId) return showLinkFeedback('Select an inventory item and enter a procedure name.', true);
      var btn = document.getElementById('invLinkSaveBtn');
      if (btn) btn.disabled = true;
      fetch('/inventory/link/save', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ procedureName: procName, inventoryId: invId, qtyPerUse: qty })
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not link consumable.');
            return d;
          });
        })
        .then(function (d) {
          if (Array.isArray(d.links)) {
            invLinksCache = d.links;
            renderProcLinks();
          } else {
            loadInventoryAndLinks(false);
          }
          linkForm.reset();
          document.getElementById('invLinkQty').value = '1';
          showLinkFeedback('Consumable linked to procedure.', false);
          if (window.uiNotify) window.uiNotify('Consumable linked.', 'success');
        })
        .catch(function (err) {
          showLinkFeedback((err && err.message) || 'Could not link consumable.', true);
        })
        .finally(function () { if (btn) btn.disabled = false; });
    });
  }

  linksCard.addEventListener('click', function (e) {
    var deductBtn = e.target.closest('.js-inv-deduct-proc');
    if (deductBtn) {
      var proc = deductBtn.getAttribute('data-proc') || '';
      if (!proc) return;
      deductBtn.disabled = true;
      fetch('/inventory/deduct', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ procedureName: proc, multiplier: 1 })
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not deduct stock.');
            return d;
          });
        })
        .then(function (d) {
          var cnt = Number(d.deductedCount || 0);
          showLinkFeedback('Deducted ' + cnt + ' linked item' + (cnt === 1 ? '' : 's') + ' for ' + proc + '.', false);
          if (window.uiNotify) window.uiNotify('Stock deducted for ' + proc + '.', 'success');
          loadInventoryAndLinks(true);
        })
        .catch(function (err) {
          showLinkFeedback((err && err.message) || 'Could not deduct stock.', true);
        })
        .finally(function () { if (document.contains(deductBtn)) deductBtn.disabled = false; });
      return;
    }
    var delBtn = e.target.closest('.js-inv-link-del');
    if (delBtn) {
      var id = delBtn.getAttribute('data-link-id') || '';
      if (!id) return;
      delBtn.disabled = true;
      fetch('/inventory/link/delete', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ id: id })
      })
        .then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not remove link.');
            return d;
          });
        })
        .then(function () {
          invLinksCache = invLinksCache.filter(function (lk) { return String(lk.id) !== String(id); });
          renderProcLinks();
          showLinkFeedback('Link removed.', false);
        })
        .catch(function (err) {
          showLinkFeedback((err && err.message) || 'Could not remove link.', true);
        })
        .finally(function () { if (document.contains(delBtn)) delBtn.disabled = false; });
    }
  });

  wrap.addEventListener('htmx:afterSwap', function () {
    applyInvFilter(activeFilter);
    loadInventoryAndLinks(false);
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
  loadInventoryAndLinks(false);
})();
