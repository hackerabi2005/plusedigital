(function () {
  var catsNav = document.getElementById('settingsCatsNav');
  var nav = document.getElementById('settingsTabsNav');
  var panel = document.getElementById('settingsWorkspacePanel');

  function setActiveCategory(cat) {
    if (catsNav) {
      catsNav.querySelectorAll('.ui-settings-cat').forEach(function (c) {
        var active = c.getAttribute('data-settings-cat') === cat;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
    if (nav) {
      nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
        t.hidden = t.getAttribute('data-settings-cat') !== cat;
      });
    }
  }

  function syncBreadcrumbCurrentTab(tab) {
    var cur = document.querySelector('.ui-breadcrumb [aria-current="page"]');
    if (!cur || !tab) return;
    var label = String(tab.textContent || '').trim();
    if (label) cur.textContent = 'Settings \u00B7 ' + label;
  }

  function setActiveTab(tab) {
    if (!nav || !tab) return;
    nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
      var active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
    syncBreadcrumbCurrentTab(tab);
  }

  function syncTabFromUrl(triggerFetch) {
    if (!nav || !panel) return;
    var rawTab = new URLSearchParams(window.location.search).get('tab') || 'users';
    var cleanKey = rawTab.replace(/[^a-z]/gi, '').toLowerCase() || 'users';
    var target = nav.querySelector('.ui-settings-tab[data-settings-key="' + cleanKey + '"]')
      || nav.querySelector('.ui-settings-tab[data-settings-key="users"]');
    if (!target) return;
    var key = target.getAttribute('data-settings-key') || 'users';
    setActiveCategory(target.getAttribute('data-settings-cat') || 'clinic');
    setActiveTab(target);
    var url = '/settings/' + encodeURIComponent(key) + '/table';
    if (panel.getAttribute('data-loaded-url') !== url && panel.getAttribute('data-loading-url') !== url) {
      if (triggerFetch || !panel.getAttribute('data-loaded-url')) {
        if (window.htmx && typeof window.htmx.ajax === 'function') {
          window.htmx.ajax('GET', url, { target: panel, swap: 'innerHTML' });
        } else {
          fetch(url, { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('Could not load settings tab (HTTP ' + r.status + ').');
              return r.text();
            })
            .then(function (html) {
              if (typeof window.uiSwapHtml === 'function') window.uiSwapHtml(panel, html);
              else { panel.innerHTML = html; if (window.htmx) window.htmx.process(panel); }
              panel.setAttribute('data-loaded-url', url);
            })
            .catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load settings.', 'error');
            });
        }
      }
    }
  }

  if (panel) {
    panel.addEventListener('htmx:beforeRequest', function (e) {
      var p = e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath;
      if (p && /\/settings\/[a-z]+\/table$/.test(p)) panel.setAttribute('data-loading-url', p);
    });
    panel.addEventListener('htmx:afterSwap', function (e) {
      var p = e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath;
      if (p && /\/settings\/[a-z]+\/table$/.test(p)) {
        panel.setAttribute('data-loaded-url', p);
        panel.removeAttribute('data-loading-url');
      } else if (p && /\/settings\/[a-z]+\/row\/.+\/edit$/.test(p)) {
        var row = (e.detail.elt && e.detail.elt.matches && e.detail.elt.matches('.ui-inline-edit-row'))
          ? e.detail.elt
          : panel.querySelector('.ui-inline-edit-row');
        var firstInput = row && row.querySelector('input, select');
        if (firstInput && typeof firstInput.focus === 'function') firstInput.focus();
      } else if (p && /\/settings\/[a-z]+\/(add|create)/.test(p)) {
        var qaRow = panel.querySelector('.ui-settings-quick-add');
        if (qaRow) {
          qaRow.querySelectorAll('input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"])').forEach(function (inp) {
            inp.value = '';
          });
          var firstQa = qaRow.querySelector('input:not([type="hidden"]), select');
          if (firstQa && typeof firstQa.focus === 'function') firstQa.focus();
        }
        refreshSettingsCounts();
      } else if (p && /\/settings\/[a-z]+\/(update|delete)/.test(p)) {
        refreshSettingsCounts();
      }
    });
    panel.addEventListener('keydown', function (e) {
      var qaRow = e.target && e.target.closest ? e.target.closest('.ui-settings-quick-add') : null;
      if (qaRow && e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        var qaTag = e.target.tagName;
        if (qaTag !== 'BUTTON' && qaTag !== 'A' && qaTag !== 'TEXTAREA') {
          var qaSubmit = qaRow.querySelector('.js-settings-quick-add-btn, button[type="submit"], button[hx-post]');
          if (qaSubmit) {
            e.preventDefault();
            qaSubmit.click();
          }
          return;
        }
      }
      var row = e.target && e.target.closest ? e.target.closest('.ui-inline-edit-row') : null;
      if (!row) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        var tag = e.target.tagName;
        if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA') return;
        var saveBtn = row.querySelector('.js-settings-inline-save');
        if (saveBtn) {
          e.preventDefault();
          saveBtn.click();
        }
      } else if (e.key === 'Escape') {
        var cancelBtn = row.querySelector('.js-settings-inline-cancel');
        if (cancelBtn) {
          e.preventDefault();
          cancelBtn.click();
        }
      }
    });
  }

  if (catsNav) {
    catsNav.addEventListener('click', function (e) {
      var catBtn = e.target && e.target.closest ? e.target.closest('.ui-settings-cat') : null;
      if (!catBtn || !nav) return;
      var cat = catBtn.getAttribute('data-settings-cat');
      if (!cat) return;
      setActiveCategory(cat);
      var firstTab = nav.querySelector('.ui-settings-tab[data-settings-cat="' + cat + '"]');
      if (firstTab && !firstTab.classList.contains('is-active')) {
        firstTab.click();
      }
    });
  }

  if (nav) {
    nav.addEventListener('click', function (e) {
      var tab = e.target && e.target.closest ? e.target.closest('.ui-settings-tab') : null;
      if (!tab) return;
      setActiveCategory(tab.getAttribute('data-settings-cat') || 'clinic');
      setActiveTab(tab);
    });
  }

  function refreshSettingsCounts() {
    fetch('/api/settings/counts', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('Could not load settings counts (HTTP ' + r.status + ').');
        return r.json();
      })
      .then(function (res) {
        if (!res || !nav) return;
        var byTab = res.byTab || res.counts || {};
        var byStoreKey = res.byStoreKey || res.counts || {};
        nav.querySelectorAll('.ui-settings-tab').forEach(function (tab) {
          var tabKey = tab.getAttribute('data-settings-key') || '';
          var storeKey = tab.getAttribute('data-store-key') || '';
          var count = Number(byTab[tabKey] != null ? byTab[tabKey] : (byStoreKey[storeKey] || 0));
          var dot = tab.querySelector('.settings-dot');
          if (dot) dot.classList.toggle('is-ready', count > 0);
        });
      }).catch(function (err) {
        if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh settings badges.', 'error');
      });
  }

  function wireShortcutsPreferenceToggle() {
    var toggles = document.querySelectorAll('#settingsSingleKeyShortcutsToggle, [data-ui-shortcuts-toggle], [data-setting-single-key-shortcuts]');
    if (!toggles.length) return;
    var enabled = true;
    try {
      var raw = window.localStorage.getItem('dentagram_single_key_shortcuts');
      if (raw === 'false' || raw === '0') enabled = false;
    } catch (err) {
      console.warn('Could not read shortcut preference:', err);
    }
    toggles.forEach(function (el) {
      if (el.type === 'checkbox') el.checked = enabled;
      else el.setAttribute('aria-pressed', enabled ? 'true' : 'false');
      el.addEventListener('change', function () {
        var nextOn = el.type === 'checkbox' ? Boolean(el.checked) : el.getAttribute('aria-pressed') !== 'true';
        try {
          window.localStorage.setItem('dentagram_single_key_shortcuts', nextOn ? 'true' : 'false');
        } catch (err) {
          if (window.uiNotify) window.uiNotify('Could not save keyboard shortcut preference.', 'error');
          return;
        }
        if (el.type !== 'checkbox') el.setAttribute('aria-pressed', nextOn ? 'true' : 'false');
        document.dispatchEvent(new CustomEvent('dentagram:shortcuts-pref-changed', { detail: { enabled: nextOn } }));
        if (window.uiNotify) window.uiNotify(nextOn ? 'Single-key shortcuts enabled.' : 'Single-key shortcuts disabled (Ctrl/Alt shortcuts remain active).', 'success');
      });
    });
  }

  var WEEK_DAYS_MON_SAT = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  var WEEK_DAYS_ALL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

  function normalizeDayKey(raw) {
    var s = String(raw || '').trim().toLowerCase().replace(/[^a-z]/g, '');
    var map = {
      mon: 'monday', monday: 'monday',
      tue: 'tuesday', tues: 'tuesday', tuesday: 'tuesday',
      wed: 'wednesday', wednesday: 'wednesday',
      thu: 'thursday', thur: 'thursday', thurs: 'thursday', thursday: 'thursday',
      fri: 'friday', friday: 'friday',
      sat: 'saturday', saturday: 'saturday',
      sun: 'sunday', sunday: 'sunday'
    };
    return map[s] || '';
  }

  function isCombinedWeekdayRange(raw) {
    return /^(?:mon(?:day)?)\s*(?:-|–|—|to)\s*(?:sat(?:urday)?|sun(?:day)?)$/i.test(String(raw || '').trim());
  }

  function postTimingsJson(url, payload) {
    return fetch(url, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || (d && d.ok === false)) {
          throw new Error((d && d.error) || ('Could not save timings (HTTP ' + r.status + ').'));
        }
        return d;
      });
    });
  }

  function readQuickAddTimingValues(container) {
    var qa = container && container.querySelector('tr[data-settings-quick-add="timings"]');
    if (!qa) return null;
    var slot1El = qa.querySelector('[name="slot1"]');
    var slot1 = slot1El ? String(slot1El.value || '').trim() : '';
    if (!slot1) return null;
    var slot2El = qa.querySelector('[name="slot2"]');
    var durEl = qa.querySelector('[name="slotDuration"]');
    var stEl = qa.querySelector('[name="status"]');
    return {
      slot1: slot1,
      slot2: slot2El ? String(slot2El.value || '').trim() : '',
      slotDuration: durEl ? String(durEl.value || '').trim() : '',
      status: stEl ? String(stEl.value || 'Open').trim() : 'Open'
    };
  }

  function collectExistingTimingRows(container) {
    var rows = [];
    if (!container) return rows;
    container.querySelectorAll('tbody tr:not(.ui-settings-quick-add) .js-settings-inline-edit[data-row]').forEach(function (btn) {
      try {
        var parsed = JSON.parse(btn.getAttribute('data-row') || '{}');
        if (parsed && parsed.id !== undefined) rows.push(parsed);
      } catch (_e) {}
    });
    return rows;
  }

  function refreshTimingsPanel() {
    if (!panel) return Promise.resolve();
    if (window.htmx && typeof window.htmx.ajax === 'function') {
      window.htmx.ajax('GET', '/settings/timings/table', { target: panel, swap: 'innerHTML' });
      return Promise.resolve();
    }
    return fetch('/settings/timings/table', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { if (!r.ok) throw new Error('Could not reload timings.'); return r.text(); })
      .then(function (html) {
        if (typeof window.uiSwapHtml === 'function') window.uiSwapHtml(panel, html);
        else panel.innerHTML = html;
      });
  }

  function handleCopyTimingsClick(btn) {
    if (!wsPanel) return;
    var scope = btn.getAttribute('data-copy-scope') === 'all' ? 'all' : 'mon-sat';
    var existingRows = collectExistingTimingRows(wsPanel);
    var source = null;
    if (btn.hasAttribute('data-row')) {
      try { source = JSON.parse(btn.getAttribute('data-row') || '{}'); } catch (_e) { source = null; }
    } else {
      source = readQuickAddTimingValues(wsPanel) || existingRows[0] || null;
    }
    if (!source || !String(source.slot1 || '').trim()) {
      if (window.uiNotify) window.uiNotify('Enter Morning hours first (or save a timing row) before copying.', 'error');
      var slot1Input = wsPanel.querySelector('tr[data-settings-quick-add="timings"] [name="slot1"]');
      if (slot1Input) slot1Input.focus();
      return;
    }
    var targetDays = scope === 'all' ? WEEK_DAYS_ALL : WEEK_DAYS_MON_SAT;
    var hours = {
      slot1: String(source.slot1 || '').trim(),
      slot2: String(source.slot2 || '').trim(),
      slotDuration: String(source.slotDuration || '').trim(),
      status: String(source.status || 'Open').trim() || 'Open'
    };
    var existingByDay = {};
    var combinedIdsToRemove = [];
    existingRows.forEach(function (row) {
      var dk = normalizeDayKey(row.day);
      if (dk && !existingByDay[dk]) existingByDay[dk] = row;
      else if (isCombinedWeekdayRange(row.day)) combinedIdsToRemove.push(String(row.id));
    });

    var allBtns = wsPanel.querySelectorAll('.js-timings-copy-btn');
    allBtns.forEach(function (b) { b.disabled = true; });
    var origText = btn.textContent;
    btn.textContent = 'Copying...';

    var chain = Promise.resolve();
    targetDays.forEach(function (dayName) {
      var match = existingByDay[normalizeDayKey(dayName)];
      chain = chain.then(function () {
        if (match) {
          return postTimingsJson('/settings/timings/update', {
            id: String(match.id),
            day: match.day || dayName,
            slot1: hours.slot1,
            slot2: hours.slot2,
            slotDuration: hours.slotDuration,
            status: hours.status
          });
        }
        return postTimingsJson('/settings/timings/add', {
          day: dayName,
          slot1: hours.slot1,
          slot2: hours.slot2,
          slotDuration: hours.slotDuration,
          status: hours.status
        });
      });
    });
    combinedIdsToRemove.forEach(function (cid) {
      chain = chain.then(function () {
        return postTimingsJson('/settings/timings/delete', { id: cid });
      });
    });

    chain.then(function () {
      refreshSettingsCounts();
      if (window.dentagramSync && typeof window.dentagramSync.notify === 'function') {
        window.dentagramSync.notify('settings');
      }
      if (window.uiNotify) {
        window.uiNotify(scope === 'all' ? 'Hours copied to all 7 days.' : 'Hours copied to Monday–Saturday.', 'success');
      }
      return refreshTimingsPanel();
    }).catch(function (err) {
      allBtns.forEach(function (b) { b.disabled = false; });
      btn.textContent = origText;
      if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not copy clinic hours.', 'error');
    });
  }

  function syncBillingPreview(form) {
    if (!form) return;
    var enabledEl = form.querySelector('#bsGstEnabled');
    var fieldsBox = form.querySelector('#bsGstFields');
    var modeEl = form.querySelector('#bsGstMode');
    var rateEl = form.querySelector('#bsGstRate');
    var previewEl = form.querySelector('#bsGstPreview');
    var on = Boolean(enabledEl && enabledEl.checked);
    if (fieldsBox) fieldsBox.hidden = !on;
    if (!previewEl) return;
    if (!on) {
      previewEl.textContent = 'Tax is off — invoices show 0% GST (standard for exempt healthcare services).';
      return;
    }
    var rate = parseFloat(rateEl && rateEl.value);
    if (!isFinite(rate) || rate < 0) rate = 0;
    if (modeEl && modeEl.value === 'igst') {
      previewEl.textContent = rate + '% GST applied as IGST ' + rate + '%.';
    } else {
      var half = Math.round((rate / 2) * 100) / 100;
      previewEl.textContent = rate + '% GST applied as CGST ' + half + '% + SGST ' + half + '%.';
    }
  }

  function showBillingFeedback(form, msg, isError) {
    var box = form && form.querySelector('#bsFeedback');
    if (!box) return;
    box.className = 'ui-alert mb-3 ' + (isError ? 'ui-alert-error' : 'ui-alert-success');
    box.setAttribute('role', isError ? 'alert' : 'status');
    box.textContent = msg;
    box.classList.remove('d-none');
  }

  function handleBillingFormSubmit(form) {
    var enabledEl = form.querySelector('#bsGstEnabled');
    var modeEl = form.querySelector('#bsGstMode');
    var rateEl = form.querySelector('#bsGstRate');
    var gstinEl = form.querySelector('#bsGstin');
    var upiEl = form.querySelector('#bsUpiId');
    var bankEl = form.querySelector('#bsBankDetails');
    var termsEl = form.querySelector('#bsInvoiceTerms');
    var saveBtn = form.querySelector('#bsSaveBtn');

    var gstEnabled = Boolean(enabledEl && enabledEl.checked);
    var rateVal = rateEl ? Number(rateEl.value || 0) : 0;
    if (rateEl) rateEl.removeAttribute('aria-invalid');
    if (gstEnabled && (!isFinite(rateVal) || rateVal < 0 || rateVal > 28)) {
      if (rateEl) { rateEl.setAttribute('aria-invalid', 'true'); rateEl.focus(); }
      showBillingFeedback(form, 'GST rate must be between 0% and 28%.', true);
      return;
    }

    var taxType = (modeEl && modeEl.value === 'igst') ? 'igst' : 'cgst_sgst';
    var payload = {
      taxEnabled: gstEnabled,
      taxType: taxType,
      taxRate: gstEnabled ? rateVal : 0,
      gstEnabled: gstEnabled,
      gstMode: taxType,
      gstRate: gstEnabled ? rateVal : 0,
      gstin: gstinEl ? String(gstinEl.value || '').trim().toUpperCase() : '',
      upiId: upiEl ? String(upiEl.value || '').trim() : '',
      bankDetails: bankEl ? String(bankEl.value || '').trim() : '',
      invoiceTerms: termsEl ? String(termsEl.value || '').trim() : ''
    };
    if (gstinEl) gstinEl.value = payload.gstin;

    var prevLabel = saveBtn ? saveBtn.textContent : '';
    if (saveBtn) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }

    fetch('/settings/billing/save', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify(payload)
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (d) {
        if (!r.ok || (d && d.ok === false)) {
          if (r.status === 404 || r.status === 405 || r.status === 501) {
            throw new Error('Billing & tax settings could not be saved yet on this server. Your entries remain on screen.');
          }
          throw new Error((d && d.error) || ('Could not save billing & tax settings (HTTP ' + r.status + ').'));
        }
        return d;
      });
    }).then(function () {
      showBillingFeedback(form, 'Billing & tax settings saved.', false);
      if (window.uiNotify) window.uiNotify('Billing & tax settings saved.', 'success');
      if (window.dentagramSync && typeof window.dentagramSync.notify === 'function') {
        window.dentagramSync.notify('settings');
      }
    }).catch(function (err) {
      var msg = (err && err.message) || 'Could not save billing & tax settings. Your entries remain on screen.';
      showBillingFeedback(form, msg, true);
      if (window.uiNotify) window.uiNotify(msg, 'error');
    }).finally(function () {
      if (saveBtn) { saveBtn.disabled = false; saveBtn.textContent = prevLabel || 'Save Billing & Tax Settings'; }
    });
  }

  var wsPanel = document.getElementById('settingsWorkspacePanel');
  if (wsPanel) {
    wsPanel.addEventListener('change', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('#billingSettingsForm') : null;
      if (form) syncBillingPreview(form);
    });
    wsPanel.addEventListener('input', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('#billingSettingsForm') : null;
      if (form) syncBillingPreview(form);
    });
    wsPanel.addEventListener('submit', function (e) {
      var form = e.target && e.target.closest ? e.target.closest('#billingSettingsForm') : null;
      if (form) {
        e.preventDefault();
        handleBillingFormSubmit(form);
      }
    });
    wsPanel.addEventListener('click', function (e) {
      var copyBtn = e.target && e.target.closest ? e.target.closest('.js-timings-copy-btn') : null;
      if (copyBtn) {
        e.preventDefault();
        handleCopyTimingsClick(copyBtn);
      }
    });
    wsPanel.addEventListener('htmx:beforeSwap', function (e) {
      var xhr = e.detail && e.detail.xhr;
      if (xhr && (xhr.status === 400 || xhr.status === 422)) {
        var ct = String(xhr.getResponseHeader('content-type') || '');
        if (ct.indexOf('text/html') !== -1 && String(xhr.responseText || '').trim()) {
          e.detail.shouldSwap = true;
          e.detail.isError = false;
        }
      }
    });
    function clearSettingsValidation(container) {
      if (!container) return;
      var prevAlert = container.querySelector('.js-settings-client-error');
      if (prevAlert) prevAlert.remove();
      container.querySelectorAll('[aria-invalid="true"]').forEach(function (f) {
        f.removeAttribute('aria-invalid');
      });
    }
    wsPanel.addEventListener('input', function (e) {
      var t = e.target;
      if (t && t.getAttribute && t.getAttribute('aria-invalid') === 'true' && t.checkValidity()) {
        t.removeAttribute('aria-invalid');
      }
    });
    wsPanel.addEventListener('htmx:beforeRequest', function (e) {
      var elt = e.detail && e.detail.elt;
      if (!elt || !elt.classList || !elt.classList.contains('js-settings-quick-add-btn')) return;
      var tr = elt.closest('tr.ui-settings-quick-add');
      if (!tr) return;
      var tableContainer = wsPanel.querySelector('#settingsTableContainer') || wsPanel;
      clearSettingsValidation(tableContainer);
      var fields = tr.querySelectorAll('input[required], select[required]');
      var invalidFields = [];
      for (var i = 0; i < fields.length; i++) {
        if (!fields[i].checkValidity()) {
          fields[i].setAttribute('aria-invalid', 'true');
          invalidFields.push(fields[i]);
        }
      }
      if (invalidFields.length) {
        e.preventDefault();
        var names = invalidFields.map(function (f) {
          var td = f.closest('td');
          return (td && td.getAttribute('data-label')) || f.getAttribute('name') || 'Required field';
        });
        var alertEl = document.createElement('div');
        alertEl.className = 'ui-alert ui-alert-error mb-2 js-settings-client-error';
        alertEl.setAttribute('role', 'alert');
        alertEl.textContent = 'Please complete required fields: ' + names.join(', ') + '.';
        tableContainer.insertBefore(alertEl, tableContainer.firstChild);
        invalidFields[0].focus();
      }
    });
  }

  function escStaff(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
    });
  }

  var staffCatalogCache = [];
  var staffRoleDefaultsCache = {};
  var staffListCache = [];

  function getStaffRoleDefaults(role) {
    var key = String(role || 'receptionist').toLowerCase();
    return (staffRoleDefaultsCache && staffRoleDefaultsCache[key]) || {};
  }

  function renderPermCheckboxesHtml(selectedMap, idPrefix) {
    if (!staffCatalogCache.length) return '<div class="small text-muted">Permission catalog unavailable.</div>';
    var groups = {};
    var order = [];
    staffCatalogCache.forEach(function (item) {
      var g = item.group || 'General';
      if (!groups[g]) { groups[g] = []; order.push(g); }
      groups[g].push(item);
    });
    return '<div class="row">' + order.map(function (g) {
      var items = groups[g].map(function (it) {
        var cid = idPrefix + '_' + it.key;
        var chk = selectedMap && selectedMap[it.key] ? ' checked' : '';
        return '<div class="col-12 col-sm-6 col-md-4 mb-1">' +
          '<label for="' + escStaff(cid) + '" class="d-flex align-items-start ui-gap-1-5 mb-0 ui-cursor-pointer" title="' + escStaff(it.description || '') + '">' +
            '<input id="' + escStaff(cid) + '" type="checkbox" class="js-staff-perm-cb mt-1" data-perm-key="' + escStaff(it.key) + '"' + chk + '>' +
            '<span><strong class="d-block ui-fs-12">' + escStaff(it.label || it.key) + '</strong></span>' +
          '</label>' +
        '</div>';
      }).join('');
      return '<div class="col-12 mb-2"><div class="text-muted ui-fs-12 font-weight-bold text-uppercase mb-1">' + escStaff(g) + '</div><div class="row">' + items + '</div></div>';
    }).join('') + '</div>';
  }

  function readPermCheckboxes(container, role) {
    var defs = getStaffRoleDefaults(role);
    var out = {};
    if (!container) return out;
    container.querySelectorAll('.js-staff-perm-cb[data-perm-key]').forEach(function (cb) {
      var k = cb.getAttribute('data-perm-key');
      if (k) out[k] = Boolean(cb.checked);
    });
    var overrideCount = 0;
    Object.keys(out).forEach(function (k) {
      if (Boolean(out[k]) !== Boolean(defs[k])) overrideCount += 1;
    });
    return { map: out, overrideCount: overrideCount };
  }

  function syncNewStaffPermsForm() {
    var grid = document.getElementById('staffPermsGrid');
    var roleEl = document.getElementById('staffRole');
    var sumEl = document.getElementById('staffPermsSummary');
    if (!grid) return;
    var role = roleEl ? roleEl.value : 'receptionist';
    grid.innerHTML = renderPermCheckboxesHtml(getStaffRoleDefaults(role), 'stNewPerm');
    if (sumEl) sumEl.textContent = '(' + role + ' defaults)';
  }

  function countStaffOverrides(st) {
    var role = String(st.role || 'receptionist').toLowerCase();
    var defs = getStaffRoleDefaults(role);
    var eff = st.effectivePermissions || st.permissions || {};
    var cnt = 0;
    staffCatalogCache.forEach(function (it) {
      var k = it.key;
      var defVal = Boolean(defs[k]);
      var curVal = eff[k] !== undefined ? Boolean(eff[k]) : defVal;
      if (curVal !== defVal) cnt += 1;
    });
    return cnt;
  }

  function loadStaffLogins() {
    var wrap = document.getElementById('staffAccountsTableWrap');
    if (!wrap) return;
    fetch('/api/staff', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Staff accounts unavailable.');
          return d;
        });
      })
      .then(function (d) {
        if (Array.isArray(d.permissionCatalog)) staffCatalogCache = d.permissionCatalog;
        if (d.roleDefaults && typeof d.roleDefaults === 'object') staffRoleDefaultsCache = d.roleDefaults;
        var grid = document.getElementById('staffPermsGrid');
        if (grid && !grid.querySelector('.js-staff-perm-cb')) syncNewStaffPermsForm();
        var list = Array.isArray(d.staff) ? d.staff : (Array.isArray(d.items) ? d.items : []);
        staffListCache = list;
        if (!list.length) {
          wrap.innerHTML = '<div class="small text-muted py-2">No separate staff logins configured yet.</div>';
          return;
        }
        var rows = list.map(function (st) {
          var active = st.isActive !== false && st.is_active !== 0;
          var pct = Number(st.commissionPct !== undefined ? st.commissionPct : (st.commission_pct || 0));
          var ovCnt = countStaffOverrides(st);
          var ovBadge = ovCnt > 0
            ? ' <span class="badge badge-light border ml-1 tabular-nums">' + ovCnt + ' custom override' + (ovCnt === 1 ? '' : 's') + '</span>'
            : '';
          return '<tr data-staff-row-id="' + escStaff(st.id) + '">' +
            '<td data-label="Name"><strong>' + escStaff(st.fullName || st.full_name || st.name) + '</strong></td>' +
            '<td data-label="Email">' + escStaff(st.email) + '</td>' +
            '<td data-label="Role"><span class="badge ui-badge ui-badge-teal">' + escStaff(st.role) + '</span>' + ovBadge + '</td>' +
            '<td data-label="Commission" class="tabular-nums">' + escStaff(pct) + '%</td>' +
            '<td data-label="Status"><span class="ui-status ' + (active ? 'ui-status-confirmed' : 'ui-status-cancelled') + '">' + (active ? 'Active' : 'Disabled') + '</span></td>' +
            '<td data-label="Action" class="ui-nowrap"><div class="d-inline-flex ui-gap-1">' +
              '<button type="button" class="btn btn-xs btn-outline-primary js-staff-edit-perms" data-staff-id="' + escStaff(st.id) + '">Permissions</button>' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-staff-toggle" data-staff-id="' + escStaff(st.id) + '" data-next-active="' + (active ? '0' : '1') + '">' + (active ? 'Disable' : 'Enable') + '</button>' +
              '<button type="button" class="btn btn-xs btn-outline-danger js-staff-delete" data-staff-id="' + escStaff(st.id) + '">Delete</button>' +
            '</div></td></tr>';
        }).join('');
        wrap.innerHTML = '<table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Commission</th><th>Status</th><th>Action</th></tr></thead><tbody>' + rows + '</tbody></table>';
      })
      .catch(function (err) {
        wrap.innerHTML = '<div class="small text-muted py-2">' + escStaff((err && err.message) || 'Could not load staff logins.') + '</div>';
      });
  }

  function showStaffFeedback(msg, isErr) {
    var fb = document.getElementById('staffFeedback');
    if (!fb) return;
    fb.className = 'small mb-2 ' + (isErr ? 'text-danger' : 'text-success');
    fb.setAttribute('role', isErr ? 'alert' : 'status');
    fb.textContent = msg;
    fb.classList.remove('ui-d-none');
  }

  if (panel) {
    panel.addEventListener('htmx:afterSwap', function () {
      if (document.getElementById('staffAccountsTableWrap')) loadStaffLogins();
    });
    panel.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'staffRole') {
        syncNewStaffPermsForm();
        return;
      }
      if (e.target && e.target.classList && e.target.classList.contains('js-staff-perm-cb') && e.target.closest('#staffPermsGrid')) {
        var roleEl = document.getElementById('staffRole');
        var sumEl = document.getElementById('staffPermsSummary');
        var res = readPermCheckboxes(document.getElementById('staffPermsGrid'), roleEl ? roleEl.value : 'receptionist');
        if (sumEl) sumEl.textContent = res.overrideCount > 0 ? ('(' + res.overrideCount + ' custom override' + (res.overrideCount === 1 ? '' : 's') + ')') : ('(' + (roleEl ? roleEl.value : 'role') + ' defaults)');
      }
    });
    panel.addEventListener('submit', function (e) {
      var sf = e.target && e.target.closest ? e.target.closest('#staffAccountForm') : null;
      if (!sf) return;
      e.preventDefault();
      var btn = document.getElementById('staffSaveBtn');
      if (btn) btn.disabled = true;
      var roleVal = (document.getElementById('staffRole') || {}).value || 'receptionist';
      var permRead = readPermCheckboxes(document.getElementById('staffPermsGrid'), roleVal);
      var payload = {
        fullName: (document.getElementById('staffFullName') || {}).value || '',
        email: (document.getElementById('staffEmail') || {}).value || '',
        role: roleVal,
        commissionPct: Number((document.getElementById('staffCommPct') || {}).value || 0),
        password: (document.getElementById('staffPassword') || {}).value || '',
        permissions: permRead.map
      };
      fetch('/api/staff/save', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify(payload)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) {
          if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not create staff login.');
          return d;
        });
      }).then(function () {
        sf.reset();
        syncNewStaffPermsForm();
        showStaffFeedback('Staff login created.', false);
        loadStaffLogins();
      }).catch(function (err) {
        showStaffFeedback((err && err.message) || 'Could not create staff login.', true);
      }).finally(function () { if (btn) btn.disabled = false; });
    });
    panel.addEventListener('click', function (e) {
      if (e.target && e.target.closest && e.target.closest('#staffRefreshBtn')) {
        loadStaffLogins();
        return;
      }
      var editPermsBtn = e.target && e.target.closest ? e.target.closest('.js-staff-edit-perms') : null;
      if (editPermsBtn) {
        var sId = editPermsBtn.getAttribute('data-staff-id');
        var st = staffListCache.find(function (x) { return String(x.id) === String(sId); });
        var tr = editPermsBtn.closest('tr');
        if (!st || !tr) return;
        var existingRow = document.getElementById('staffPermEditRow_' + sId);
        if (existingRow) { existingRow.remove(); return; }
        panel.querySelectorAll('.js-staff-perm-edit-row').forEach(function (r) { r.remove(); });
        var effMap = Object.assign({}, getStaffRoleDefaults(st.role), st.effectivePermissions || st.permissions || {});
        var edTr = document.createElement('tr');
        edTr.id = 'staffPermEditRow_' + sId;
        edTr.className = 'js-staff-perm-edit-row ui-bg-subtle';
        edTr.innerHTML = '<td colspan="6" class="p-3">' +
          '<div class="d-flex flex-wrap justify-content-between align-items-center mb-2 ui-gap-2">' +
            '<strong class="small">Permissions for ' + escStaff(st.fullName || st.email) + ' (' + escStaff(st.role) + ')</strong>' +
            '<div class="d-inline-flex ui-gap-1">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-staff-perm-reset" data-role="' + escStaff(st.role) + '">Reset to Role Defaults</button>' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-staff-perm-cancel">Cancel</button>' +
              '<button type="button" class="btn btn-xs btn-primary js-staff-perm-save" data-staff-id="' + escStaff(st.id) + '">Save Permissions</button>' +
            '</div>' +
          '</div>' +
          '<div class="js-staff-perm-edit-grid">' + renderPermCheckboxesHtml(effMap, 'stEd_' + String(sId).replace(/[^a-zA-Z0-9_-]/g, '')) + '</div>' +
        '</td>';
        tr.parentNode.insertBefore(edTr, tr.nextSibling);
        return;
      }
      var permCancel = e.target && e.target.closest ? e.target.closest('.js-staff-perm-cancel') : null;
      if (permCancel) {
        var rC = permCancel.closest('.js-staff-perm-edit-row');
        if (rC) rC.remove();
        return;
      }
      var permReset = e.target && e.target.closest ? e.target.closest('.js-staff-perm-reset') : null;
      if (permReset) {
        var rR = permReset.closest('.js-staff-perm-edit-row');
        var rRole = permReset.getAttribute('data-role') || 'receptionist';
        var rDefs = getStaffRoleDefaults(rRole);
        if (rR) {
          rR.querySelectorAll('.js-staff-perm-cb[data-perm-key]').forEach(function (cb) {
            cb.checked = Boolean(rDefs[cb.getAttribute('data-perm-key')]);
          });
        }
        return;
      }
      var permSave = e.target && e.target.closest ? e.target.closest('.js-staff-perm-save') : null;
      if (permSave) {
        var spId = permSave.getAttribute('data-staff-id');
        var stObj = staffListCache.find(function (x) { return String(x.id) === String(spId); });
        var edRow = permSave.closest('.js-staff-perm-edit-row');
        if (!stObj || !edRow) return;
        var nextPerms = readPermCheckboxes(edRow, stObj.role).map;
        permSave.disabled = true;
        fetch('/api/staff/save', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            id: stObj.id,
            fullName: stObj.fullName || stObj.full_name || '',
            email: stObj.email,
            role: stObj.role,
            commissionPct: Number(stObj.commissionPct !== undefined ? stObj.commissionPct : (stObj.commission_pct || 0)),
            permissions: nextPerms
          })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not update permissions.');
            return d;
          });
        }).then(function () {
          showStaffFeedback('Permissions updated for ' + (stObj.fullName || stObj.email) + '.', false);
          loadStaffLogins();
        }).catch(function (err) {
          showStaffFeedback((err && err.message) || 'Could not update permissions.', true);
          permSave.disabled = false;
        });
        return;
      }
      var tog = e.target && e.target.closest ? e.target.closest('.js-staff-toggle') : null;
      if (tog) {
        fetch('/api/staff/toggle', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ id: tog.getAttribute('data-staff-id'), isActive: tog.getAttribute('data-next-active') === '1' })
        }).then(function (r) { if (!r.ok) throw new Error('Could not update status.'); loadStaffLogins(); })
          .catch(function (err) { showStaffFeedback((err && err.message) || 'Failed.', true); });
        return;
      }
      var del = e.target && e.target.closest ? e.target.closest('.js-staff-delete') : null;
      if (del) {
        fetch('/api/staff/delete', {
          method: 'POST',
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ id: del.getAttribute('data-staff-id') })
        }).then(function (r) { if (!r.ok) throw new Error('Could not delete staff login.'); loadStaffLogins(); })
          .catch(function (err) { showStaffFeedback((err && err.message) || 'Failed.', true); });
      }
    });
  }

  syncTabFromUrl(false);
  wireShortcutsPreferenceToggle();
  if (document.getElementById('staffAccountsTableWrap')) loadStaffLogins();
  window.addEventListener('popstate', function () {
    syncTabFromUrl(true);
  });
  refreshSettingsCounts();
})();
