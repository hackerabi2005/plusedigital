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

  function setActiveTab(tab) {
    if (!nav || !tab) return;
    nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
      var active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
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

  var wsPanel = document.getElementById('settingsWorkspacePanel');
  if (wsPanel) {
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

  syncTabFromUrl(false);
  wireShortcutsPreferenceToggle();
  window.addEventListener('popstate', function () {
    syncTabFromUrl(true);
  });
  refreshSettingsCounts();
})();
