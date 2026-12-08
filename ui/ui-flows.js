/* ui/ui-flows.js - Clinical UX flows: drawer, account menu, mobile search, WASM Ctrl+K search, in-page Quick-Book, confirms, HTMX feedback & localStorage backup/clear */
(function (window, document) {
  'use strict';

  var LOCAL_STORE_KEY = 'pulse.clinicStateSnapshot';
  var patientsCache = null;
  var patientsCacheAt = 0;

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function showToast(msg, variant) {
    if (!msg) return;
    var el = document.querySelector('.ui-flow-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'ui-flow-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.dataset.variant = variant || 'info';
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.display = 'none'; }, 3200);
  }

  function showErrorBanner(msg) {
    if (!msg) return;
    var host = document.querySelector('main, .content-wrapper, .right-side, #contentPadding') || document.body;
    var banner = document.getElementById('uiGlobalErrorBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'uiGlobalErrorBanner';
      banner.className = 'ui-error-banner';
      banner.setAttribute('role', 'alert');
      banner.style.margin = '12px 16px';
      host.insertBefore(banner, host.firstChild);
    }
    banner.innerHTML = '<div style="flex:1;">' + escHtml(msg) + '</div>' +
      '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" aria-label="Dismiss error">Dismiss</button>';
    banner.style.display = 'flex';
    var dismissBtn = banner.querySelector('button');
    if (dismissBtn) dismissBtn.addEventListener('click', function () { banner.style.display = 'none'; });
  }

  function syncLocalStoreSnapshot() {
    patientsCache = null;
    patientsCacheAt = 0;
    if (!window.fetch) return Promise.resolve(null);
    return window.fetch('/api/local-store', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (p) {
        if (p && p.state) {
          try {
            window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify({
              savedAt: p.savedAt || new Date().toISOString(),
              counts: p.counts || {},
              state: p.state
            }));
          } catch (e) {}
          try {
            document.dispatchEvent(new CustomEvent('pulse:local-store-sync', { detail: p }));
          } catch (err) {}
        }
        return p;
      })
      .catch(function () { return null; });
  }

  function getLocalStoreSnapshot() {
    try { return JSON.parse(window.localStorage.getItem(LOCAL_STORE_KEY) || 'null'); } catch (e) { return null; }
  }

  function postLocalStore(path, payload, msg) {
    return window.fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload || {})
    }).then(function (r) {
      if (!r.ok) {
        var err = new Error('HTTP ' + r.status);
        err.status = r.status;
        throw err;
      }
      return r.json();
    }).then(function (res) {
      return syncLocalStoreSnapshot().then(function () {
        if (msg) showToast(msg, 'success');
        return res;
      });
    });
  }

  function clearAllPatientData() {
    patientsCache = null;
    patientsCacheAt = 0;
    return postLocalStore('/api/local-store/clear-patients', {}, null)
      .catch(function (err) {
        if (err && err.status === 404) {
          return postLocalStore('/api/local-store/reset', {}, null);
        }
        throw err;
      })
      .then(function (res) {
        try { window.localStorage.removeItem(LOCAL_STORE_KEY); } catch (e) {}
        return syncLocalStoreSnapshot().then(function () {
          showToast('All local patient records cleared.', 'info');
          return res;
        });
      });
  }

  function exportLocalBackup(filename) {
    if (!window.fetch) return Promise.resolve({ ok: false });
    return window.fetch('/api/local-store', { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to export local backup');
        return r.json();
      })
      .then(function (data) {
        var json = JSON.stringify(data, null, 2);
        var blob = new Blob([json], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = filename || ('pulse-clinic-backup-' + stamp + '.json');
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          a.remove();
          URL.revokeObjectURL(url);
        }, 250);
        showToast('Local clinic backup JSON downloaded.', 'success');
        return { ok: true, counts: data.counts || {} };
      });
  }

  function importLocalBackup(jsonOrObj) {
    var payload = jsonOrObj;
    if (typeof jsonOrObj === 'string') {
      try { payload = JSON.parse(jsonOrObj); } catch (e) { return Promise.reject(new Error('Invalid JSON backup file.')); }
    }
    if (!payload || typeof payload !== 'object') {
      return Promise.reject(new Error('Backup payload must be a JSON object.'));
    }
    var statePayload = payload.state && typeof payload.state === 'object' ? payload.state : payload;
    return postLocalStore('/api/local-store/import', { state: statePayload }, 'Local clinic backup restored.');
  }

  function scorePatientWasm(query, text) {
    if (window.pulseWasm && typeof window.pulseWasm.scoreMatch === 'function') {
      return window.pulseWasm.scoreMatch(query, text);
    }
    var idx = String(text || '').toLowerCase().indexOf(String(query || '').toLowerCase());
    return idx === 0 ? 100 : (idx > 0 ? 60 : 0);
  }

  function fetchPatientsList() {
    patientsCache = null;
    patientsCacheAt = 0;
    return window.fetch('/api/patients?active=true', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.patients)) {
          patientsCache = data.patients;
          patientsCacheAt = Date.now();
          return patientsCache;
        }
        return window.fetch('/home/patientsearch?term=', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r2) { return r2.ok ? r2.json() : []; })
          .then(function (arr) {
            patientsCache = (Array.isArray(arr) ? arr : []).map(function (line) {
              var parts = String(line).split(' - ');
              return { id: parts[0] || '', fullName: parts[1] || line, mobile: parts[2] || '', fileNumber: parts[3] || '' };
            });
            patientsCacheAt = Date.now();
            return patientsCache;
          });
      })
      .catch(function () { return []; });
  }

  /* 1. Mobile / Tablet Off-Canvas Navigation Drawer (<= 991px) */
  var lastDrawerTrigger = null;

  function ensureSidebarBackdrop() {
    var bd = document.querySelector('.ui-sidebar-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.className = 'ui-sidebar-backdrop';
      bd.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bd);
    }
    if (!bd.dataset.uiBdBound) {
      bd.dataset.uiBdBound = '1';
      bd.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); });
      bd.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer(true);
      });
    }
    return bd;
  }

  function setDrawerTriggersExpanded(val) {
    document.querySelectorAll('#dekstopMenuIcon, [data-toggle="offcanvas"]').forEach(function (el) {
      el.setAttribute('aria-expanded', val ? 'true' : 'false');
    });
  }

  function openDrawer(trigger) {
    if (window.innerWidth > 991) return;
    var drawer = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
    if (!drawer) return;
    closeAccountMenu(false);
    lastDrawerTrigger = trigger || document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
    var bd = ensureSidebarBackdrop();
    document.body.classList.add('sidebar-open', 'ui-drawer-open');
    drawer.classList.add('is-open');
    bd.classList.add('is-open');
    setDrawerTriggersExpanded(true);
    setTimeout(function () {
      if (window.uiA11y && window.uiA11y.focusInto) {
        window.uiA11y.focusInto(drawer);
      } else {
        var firstLink = drawer.querySelector('a[href], button:not([disabled])');
        if (firstLink) try { firstLink.focus(); } catch (e) {}
      }
    }, 30);
  }

  function closeDrawer(restoreFocus) {
    var drawer = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
    var bd = document.querySelector('.ui-sidebar-backdrop');
    document.body.classList.remove('sidebar-open', 'ui-drawer-open');
    if (drawer) drawer.classList.remove('is-open');
    if (bd) bd.classList.remove('is-open');
    setDrawerTriggersExpanded(false);
    if (restoreFocus) {
      var trig = lastDrawerTrigger || document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
      if (trig && document.contains(trig)) {
        setTimeout(function () { try { trig.focus(); } catch (e) {} }, 30);
      }
    }
  }

  function toggleDrawer(trigger) {
    if (window.innerWidth > 991) return;
    var isOpen = document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open');
    if (isOpen) closeDrawer(true);
    else openDrawer(trigger);
  }

  function wireMobileDrawer() {
    document.addEventListener('click', function (e) {
      if (window.innerWidth > 991) return;
      var trig = e.target && e.target.closest ? e.target.closest('#dekstopMenuIcon, [data-toggle="offcanvas"]') : null;
      if (trig) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleDrawer(trig);
        return;
      }
      var bdHit = e.target && e.target.closest ? e.target.closest('.ui-sidebar-backdrop') : null;
      if (bdHit && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDrawer(true);
        return;
      }
      var navLink = e.target && e.target.closest ? e.target.closest('#dekstopmenu a[href], aside.main-sidebar a[href]') : null;
      if (navLink && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        closeDrawer(false);
      }
    }, true);

    window.addEventListener('resize', function () {
      if (window.innerWidth > 991 && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        closeDrawer(false);
      }
    });
  }

  /* 1b. Canonical Account Dropdown (#UserdropdownMenuButton & Mobile variant) */
  function getAccountMenuPairs() {
    var pairs = [];
    var dBtn = document.getElementById('UserdropdownMenuButton');
    var dCard = document.getElementById('UserdropdownMenuCard');
    if (dBtn && dCard) pairs.push({ btn: dBtn, card: dCard });
    var mBtn = document.getElementById('UserdropdownMenuButtonMobile');
    var mCard = document.getElementById('UserdropdownMenuCardMobile');
    if (mBtn && mCard) pairs.push({ btn: mBtn, card: mCard });
    return pairs;
  }

  function closeAccountMenu(restoreFocus) {
    getAccountMenuPairs().forEach(function (pair) {
      var wasOpen = pair.card.style.display === 'block' || pair.card.classList.contains('is-open');
      pair.card.style.display = 'none';
      pair.card.classList.remove('is-open');
      pair.card.setAttribute('aria-hidden', 'true');
      pair.btn.setAttribute('aria-expanded', 'false');
      if (wasOpen && restoreFocus && document.contains(pair.btn)) {
        try { pair.btn.focus(); } catch (e) {}
      }
    });
  }

  function toggleAccountMenu(btn, card) {
    if (!btn || !card) return;
    var isOpen = card.style.display === 'block' || card.classList.contains('is-open');
    closeAccountMenu(false);
    if (!isOpen) {
      card.style.display = 'block';
      card.classList.add('is-open');
      card.setAttribute('aria-hidden', 'false');
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  function wireAccountDropdown() {
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('#UserdropdownMenuButton, #UserdropdownMenuButtonMobile') : null;
      if (btn) {
        var cardId = btn.id === 'UserdropdownMenuButtonMobile' ? 'UserdropdownMenuCardMobile' : 'UserdropdownMenuCard';
        var card = document.getElementById(cardId) || btn.parentElement.querySelector('.accountSettingMenuCard, .accountSettingMenuCardMobile, [role="menu"]');
        if (card) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          toggleAccountMenu(btn, card);
          return;
        }
      }

      var inCard = e.target && e.target.closest ? e.target.closest('#UserdropdownMenuCard, #UserdropdownMenuCardMobile') : null;
      if (!inCard) {
        closeAccountMenu(false);
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      var activeCard = document.querySelector('#UserdropdownMenuCard[style*="display: block"], #UserdropdownMenuCardMobile[style*="display: block"], #UserdropdownMenuCard.is-open, #UserdropdownMenuCardMobile.is-open');
      if (!activeCard) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAccountMenu(true);
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (activeCard.contains(document.activeElement) || document.activeElement.id === 'UserdropdownMenuButton' || document.activeElement.id === 'UserdropdownMenuButtonMobile')) {
        var items = Array.prototype.slice.call(activeCard.querySelectorAll('a[href], button:not([disabled]), [role="menuitem"]'));
        if (!items.length) return;
        e.preventDefault();
        var cur = items.indexOf(document.activeElement);
        var next = e.key === 'ArrowDown'
          ? (cur < 0 ? 0 : (cur + 1) % items.length)
          : (cur <= 0 ? items.length - 1 : cur - 1);
        try { items[next].focus(); } catch (err) {}
      }
    });
  }

  /* 1c. Unified Mobile Search Bar Toggle & Submit (#mobSearch / #desktopSearch) */
  function wireMobileSearch() {
    var mobBar = document.getElementById('mobSearch');
    function syncMobBarState() {
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      if (window.innerWidth <= 991) {
        mobBar.style.display = 'flex';
        mobBar.setAttribute('aria-hidden', 'false');
      } else {
        mobBar.style.display = 'none';
        mobBar.setAttribute('aria-hidden', 'true');
      }
    }
    syncMobBarState();
    window.addEventListener('resize', syncMobBarState);

    document.addEventListener('click', function (e) {
      var toggle = e.target && e.target.closest ? e.target.closest('[data-ui-mob-search-toggle], #uiMobileSearchToggle') : null;
      if (!toggle) return;
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      e.preventDefault();
      var open = window.getComputedStyle(mobBar).display === 'none';
      mobBar.style.display = open ? 'flex' : 'none';
      mobBar.setAttribute('aria-hidden', open ? 'false' : 'true');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var inp = mobBar.querySelector('input');
        if (inp) try { inp.focus(); } catch (err) {}
      }
    });

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form || !form.matches) return;
      if (!form.matches('#desktopSearch, #mobSearch form')) return;
      var input = form.querySelector('input[type="search"], input[type="text"]');
      var q = (input && input.value || '').trim();
      var openDropdown = form.querySelector('.ui-search-dropdown[role="listbox"]');
      if (openDropdown && openDropdown.style.display !== 'none') {
        var act = openDropdown.querySelector('.ui-search-item.is-active[role="option"]');
        var targetUrl = act && act.getAttribute('data-detail-url');
        if (targetUrl) {
          e.preventDefault();
          window.location.href = targetUrl;
          return;
        }
      }
      e.preventDefault();
      window.location.href = q ? ('/home/search?q=' + encodeURIComponent(q)) : '/home/search';
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var input = e.target;
      if (!input || !input.closest || !input.closest('#mobSearch')) return;
      if (input.form) return; // handled by submit listener
      var parent = input.parentElement;
      var dd = parent && parent.querySelector('.ui-search-dropdown');
      if (dd && dd.style.display !== 'none') {
        var act = dd.querySelector('.ui-search-item.is-active[role="option"]');
        if (act) return; // global dropdown handler handles it
      }
      e.preventDefault();
      var q = (input.value || '').trim();
      window.location.href = q ? ('/home/search?q=' + encodeURIComponent(q)) : '/home/search';
    });
  }

  /* 2. Reusable Accessible Confirmation Modal */
  function openConfirmModal(opts) {
    var cfg = opts || {};
    var prevFocus = document.activeElement;
    return new Promise(function (resolve) {
      var backdrop = document.createElement('div');
      backdrop.className = 'ui-modal-backdrop';
      backdrop.setAttribute('data-ui-modal', 'open');

      var dialog = document.createElement('div');
      dialog.className = 'ui-confirm-dialog';
      dialog.setAttribute('role', 'alertdialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', 'uiConfirmTitle');
      dialog.setAttribute('aria-describedby', 'uiConfirmBody');

      var confirmClass = cfg.danger !== false ? 'ui-btn ui-btn-danger' : 'ui-btn ui-btn-primary';
      dialog.innerHTML =
        '<div class="ui-confirm-dialog-header" id="uiConfirmTitle">' + escHtml(cfg.title || 'Confirm Action') + '</div>' +
        '<div class="ui-confirm-dialog-body" id="uiConfirmBody">' + escHtml(cfg.message || 'Are you sure you want to proceed?') + '</div>' +
        '<div class="ui-confirm-dialog-actions">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">' + escHtml(cfg.cancelLabel || 'Cancel') + '</button>' +
          '<button type="button" class="' + confirmClass + '" data-ui-modal-confirm="1">' + escHtml(cfg.confirmLabel || 'Confirm') + '</button>' +
        '</div>';

      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);

      var finished = false;
      function finish(result) {
        if (finished) return;
        finished = true;
        if (typeof window.uiCloseModal === 'function') {
          window.uiCloseModal(backdrop, { openerEl: prevFocus });
        } else if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
          try { prevFocus.focus(); } catch (e) {}
        }
        backdrop.remove();
        resolve(result);
      }

      if (typeof window.uiOpenModal === 'function') {
        window.uiOpenModal(backdrop, prevFocus);
      } else {
        setTimeout(function () {
          var btn = dialog.querySelector('[data-ui-modal-close]');
          if (btn) try { btn.focus(); } catch (e) {}
        }, 20);
      }

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish(false);
      });
      backdrop.addEventListener('ui:escape-modal', function (ev) {
        ev.preventDefault();
        finish(false);
      });
      backdrop.addEventListener('ui:modal-close', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-close]').addEventListener('click', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-confirm]').addEventListener('click', function () { finish(true); });
    });
  }

  function detectDestructiveControl(el) {
    if (!el || el.closest('.ui-confirm-dialog, .ui-quickbook-dialog')) return null;
    if (el.hasAttribute('data-ui-self-confirm') || el.id === 'btnDeactivatePatientAction' || el.id === 'removeConditions' || el.id === 'clearLocalPatientsBtn') return null;
    if (el.hasAttribute('data-ui-confirm')) {
      return {
        title: el.getAttribute('data-ui-confirm-title') || 'Confirm Action',
        message: el.getAttribute('data-ui-confirm') || 'Are you sure you want to continue?',
        confirmLabel: el.getAttribute('data-ui-confirm-label') || 'Confirm',
        danger: true
      };
    }
    var text = (el.textContent || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    var lower = text.toLowerCase();
    var id = (el.id || '').toLowerCase();
    var cls = String(el.className || '').toLowerCase();
    var hx = (el.getAttribute('hx-post') || el.getAttribute('hx-get') || '').toLowerCase();

    if (/patientcheckout/.test(hx) || (lower === 'out' && el.closest('#todayCheckin, #AppointmentListTable'))) {
      return { title: 'Check Out Patient', message: 'Mark this patient as checked out from the clinic?', confirmLabel: 'Check Out', danger: true };
    }
    if (/cancel appointment|cancelappt|deleteevent/.test(lower + ' ' + id + ' ' + cls + ' ' + hx)) {
      return { title: 'Cancel Appointment', message: 'Are you sure you want to cancel this appointment?', confirmLabel: 'Cancel Appointment', danger: true };
    }
    if (/deactivate patient/.test(lower) || /patient\/deactivate/.test(hx)) {
      return { title: 'Deactivate Patient', message: 'Deactivate this patient record? You can reactivate it later from Search.', confirmLabel: 'Deactivate', danger: true };
    }
    if (/remove all conditions/.test(lower)) {
      return { title: 'Remove All Conditions', message: 'Remove all charted dental conditions for this patient?', confirmLabel: 'Remove All', danger: true };
    }
    if (/clear all patient data|clear patients|reset demo data|reset local/.test(lower) || /local-store\/(reset|clear-patients)/.test(hx)) {
      return {
        title: 'Clear All Patient Data',
        message: 'Clear all local patient records, appointments, clinical charts, and bills? Clinic settings and practitioner details remain intact.',
        confirmLabel: 'Clear All Data',
        danger: true
      };
    }
    return null;
  }

  function wireDestructiveConfirmations() {
    document.addEventListener('htmx:confirm', function (e) {
      var elt = e.detail && e.detail.elt;
      var msg = (e.detail && e.detail.question) || (elt && elt.getAttribute('data-ui-confirm'));
      if (!msg) return;
      e.preventDefault();
      openConfirmModal({
        title: (elt && elt.getAttribute('data-ui-confirm-title')) || 'Confirm Action',
        message: msg,
        confirmLabel: (elt && elt.getAttribute('data-ui-confirm-label')) || 'Confirm',
        danger: true
      }).then(function (ok) {
        if (ok && e.detail && typeof e.detail.issueRequest === 'function') {
          e.detail.issueRequest(true);
        }
      });
    });

    document.addEventListener('click', function (e) {
      var target = e.target && e.target.closest ? e.target.closest('button, a, input[type="submit"], input[type="button"], [data-ui-confirm]') : null;
      if (!target) return;
      if (target.dataset.uiConfirmed === '1') {
        delete target.dataset.uiConfirmed;
        return;
      }
      if (target.hasAttribute('hx-confirm')) return;
      var spec = detectDestructiveControl(target);
      if (!spec) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openConfirmModal(spec).then(function (ok) {
        if (!ok) return;
        target.dataset.uiConfirmed = '1';
        target.click();
      });
    }, true);
  }

  /* 3. True In-Page Quick-Book Appointment Modal */
  function hydrateQuickBookSafety(dialog, patientId) {
    var safetyEl = dialog.querySelector('#uiQuickBookSafety');
    if (!safetyEl) return;
    if (!patientId) {
      safetyEl.style.display = 'none';
      safetyEl.textContent = '';
      return;
    }
    safetyEl.style.display = 'block';
    safetyEl.textContent = 'Checking patient safety alerts...';
    window.fetch('/patient/getmedicalconditionlist?patientid=' + encodeURIComponent(patientId), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : []; })
      .then(function (list) {
        var items = Array.isArray(list) ? list : [];
        if (!items.length) {
          safetyEl.className = 'ui-alert ui-alert-success mb-3';
          safetyEl.textContent = 'Safety Summary: No recorded medical allergies or alerts.';
        } else {
          var names = items.map(function (c) {
            return typeof c === 'string' ? c : (c.name || c.conditionName || c.title || JSON.stringify(c));
          }).filter(Boolean);
          safetyEl.className = 'ui-alert ui-alert-error mb-3';
          safetyEl.textContent = 'Medical Alerts: ' + names.join(', ');
        }
      })
      .catch(function () {
        safetyEl.className = 'ui-alert ui-alert-info mb-3';
        safetyEl.textContent = 'Safety Summary: Unable to load medical alerts.';
      });
  }

  function refreshActiveScheduleViews(bookedDate) {
    var todayEl = document.getElementById('todayAppointment');
    if (todayEl) {
      window.fetch('/home/todayappointments', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            todayEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(todayEl);
            var countMatch = html.match(/Scheduled Appointments \((\d+)\)/);
            if (countMatch) {
              document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = countMatch[1]; });
            }
          }
        })
        .catch(function () {});
    }
    var checkinEl = document.getElementById('todayCheckin');
    if (checkinEl) {
      window.fetch('/home/todaycheckins', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            checkinEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(checkinEl);
          }
        })
        .catch(function () {});
    }
    window.fetch('/home/getpatientcheckincount', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.text() : ''; })
      .then(function (cnt) {
        var n = parseInt(cnt, 10);
        if (!isNaN(n)) {
          document.querySelectorAll('.todayCheckInCount').forEach(function (el) { el.textContent = String(n); });
        }
      })
      .catch(function () {});
    var timingsEl = document.getElementById('AppointmentTimingsdiv');
    if (timingsEl) {
      var activeCard = document.querySelector('#appointmentDayScroll .selectedDayScrollItem, #appointmentDayScroll .DayScrollItem.active');
      var activeDate = (activeCard && activeCard.getAttribute('data-appointmentdate')) || bookedDate || '';
      window.fetch('/home/getappointmenttimings' + (activeDate ? '?date=' + encodeURIComponent(activeDate) : ''), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            timingsEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(timingsEl);
          }
        })
        .catch(function () {});
    }
    var recentEl = document.getElementById('recentActivity');
    if (recentEl) {
      window.fetch('/home/getrecentactivity', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            recentEl.innerHTML = html;
            var rows = recentEl.querySelectorAll('tr.dashboardPatientDetail').length;
            var cntEl = document.getElementById('recentActivityCount');
            if (cntEl && rows) cntEl.textContent = String(rows);
          }
        })
        .catch(function () {});
    }
    if (window.jQuery && window.jQuery('#calendar').length && typeof window.jQuery('#calendar').fullCalendar === 'function') {
      try { window.jQuery('#calendar').fullCalendar('refetchEvents'); } catch (e) {}
    }
    var listContainer = document.getElementById('AppointmentListContainer') || document.getElementById('AppointmentList');
    if (listContainer && window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0) {
      window.fetch('/home/appointmentlist?partial=true', { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            listContainer.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(listContainer);
          }
        })
        .catch(function () {});
    }
  }

  function parseTime12h(raw) {
    var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
    var m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
    if (m12) {
      var h = parseInt(m12[1], 10);
      var min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
      if (h < 1) h = 12;
      if (h > 12) h = ((h - 1) % 12) + 1;
      return {
        hour: h,
        minute: min,
        period: m12[3],
        label: String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') + ' ' + m12[3]
      };
    }
    var m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
    if (m24) {
      var h24 = parseInt(m24[1], 10);
      var min24 = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
      var per = h24 >= 12 ? 'PM' : 'AM';
      var h12 = h24 % 12 || 12;
      return {
        hour: h12,
        minute: min24,
        period: per,
        label: String(h12).padStart(2, '0') + ':' + String(min24).padStart(2, '0') + ' ' + per
      };
    }
    return { hour: 9, minute: 0, period: 'AM', label: '09:00 AM' };
  }

  function buildCustomScrollableTimePicker(hostEl, timeInput, dateInput, initialBooked) {
    if (!hostEl || !timeInput) return;
    var bookedSet = new Set((Array.isArray(initialBooked) ? initialBooked : []).map(function (t) { return parseTime12h(t).label; }));
    var current = parseTime12h(timeInput.value || '09:00 AM');
    var activePeriodTab = (current.period === 'AM' || (current.period === 'PM' && current.hour === 12)) ? 'morning'
      : (current.hour < 4 ? 'afternoon' : 'evening');

    var hours = [];
    for (var h = 1; h <= 12; h++) hours.push(h);
    var minutes = [];
    for (var m = 0; m < 60; m += 5) minutes.push(m);
    var periods = ['AM', 'PM'];

    var quickRanges = {
      morning: { startH: 9, endH: 12 },
      afternoon: { startH: 13, endH: 15 },
      evening: { startH: 16, endH: 20 }
    };

    function genSlotsFor(tabKey) {
      var r = quickRanges[tabKey] || quickRanges.morning;
      var out = [];
      for (var hh = r.startH; hh <= r.endH; hh++) {
        for (var mm = 0; mm < 60; mm += 15) {
          var mer = hh >= 12 ? 'PM' : 'AM';
          var h12 = hh % 12 || 12;
          out.push(String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' ' + mer);
        }
      }
      return out;
    }

    hostEl.innerHTML =
      '<div class="ui-time-picker">' +
        '<div class="ui-tp-wheel-box">' +
          '<div class="ui-tp-head">' +
            '<span class="ui-tp-title">Custom Time</span>' +
            '<span class="ui-tp-live tabular-nums" data-tp-live="1">' + escHtml(current.label) + '</span>' +
          '</div>' +
          '<div class="ui-tp-wheels" role="group" aria-label="Scrollable hour, minute, and AM/PM picker">' +
            '<div class="ui-tp-col">' +
              '<div class="ui-tp-col-label">Hr</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="hour" tabindex="0" aria-label="Select hour">' +
                hours.map(function (hr) {
                  var lbl = String(hr).padStart(2, '0');
                  return '<button type="button" class="ui-tp-opt tabular-nums" data-val="' + hr + '">' + lbl + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="ui-tp-col">' +
              '<div class="ui-tp-col-label">Min</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="minute" tabindex="0" aria-label="Select minute">' +
                minutes.map(function (mn) {
                  var lbl = String(mn).padStart(2, '0');
                  return '<button type="button" class="ui-tp-opt tabular-nums" data-val="' + mn + '">' + lbl + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="ui-tp-col ui-tp-col-mer">' +
              '<div class="ui-tp-col-label">AM/PM</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="period" tabindex="0" aria-label="Select AM or PM">' +
                periods.map(function (pr) {
                  return '<button type="button" class="ui-tp-opt" data-val="' + pr + '">' + pr + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ui-tp-slots-box">' +
          '<div class="ui-tp-head">' +
            '<div class="ui-tp-tabs" role="tablist" aria-label="Quick slot period">' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="morning" role="tab">Morning</button>' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="afternoon" role="tab">Afternoon</button>' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="evening" role="tab">Evening</button>' +
            '</div>' +
          '</div>' +
          '<div class="ui-tp-slots-grid" data-tp-slots="1" tabindex="0" aria-label="Scrollable quick time slots"></div>' +
        '</div>' +
      '</div>';

    var liveBadge = hostEl.querySelector('[data-tp-live]');
    var slotsGrid = hostEl.querySelector('[data-tp-slots]');

    function scrollOptionIntoView(wheel, opt) {
      if (!wheel || !opt) return;
      var targetTop = opt.offsetTop - (wheel.clientHeight / 2) + (opt.offsetHeight / 2);
      wheel.scrollTo({ top: Math.max(0, targetTop), behavior: 'smooth' });
    }

    function renderQuickSlots() {
      if (!slotsGrid) return;
      hostEl.querySelectorAll('[data-tp-tab]').forEach(function (t) {
        var on = t.getAttribute('data-tp-tab') === activePeriodTab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.setAttribute('tabindex', on ? '0' : '-1');
      });
      var list = genSlotsFor(activePeriodTab);
      slotsGrid.innerHTML = list.map(function (slot) {
        var isBooked = bookedSet.has(slot);
        var isSel = slot === current.label;
        return '<button type="button" class="ui-tp-slot tabular-nums' + (isBooked ? ' is-booked' : '') + (isSel ? ' is-selected' : '') + '" data-tp-slot="' + escHtml(slot) + '" title="' + (isBooked ? 'Already booked — click to select anyway' : 'Select ' + slot) + '">' +
          (isBooked ? '<span class="ui-tp-slot-dot" aria-hidden="true"></span>' : '') +
          '<span>' + escHtml(slot) + '</span>' +
        '</button>';
      }).join('');
    }

    function syncVisualState(shouldScroll) {
      current.label = String(current.hour).padStart(2, '0') + ':' + String(current.minute).padStart(2, '0') + ' ' + current.period;
      timeInput.value = current.label;
      if (liveBadge) liveBadge.textContent = current.label;

      var nearestMin = Math.round(current.minute / 5) * 5;
      if (nearestMin >= 60) nearestMin = 55;

      [
        { key: 'hour', val: String(current.hour) },
        { key: 'minute', val: String(nearestMin) },
        { key: 'period', val: String(current.period) }
      ].forEach(function (spec) {
        var wheel = hostEl.querySelector('[data-tp-wheel="' + spec.key + '"]');
        if (!wheel) return;
        var matched = null;
        wheel.querySelectorAll('.ui-tp-opt').forEach(function (btn) {
          var isAct = btn.getAttribute('data-val') === spec.val;
          btn.classList.toggle('is-selected', isAct);
          btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
          if (isAct) matched = btn;
        });
        if (shouldScroll && matched) scrollOptionIntoView(wheel, matched);
      });

      renderQuickSlots();
    }

    hostEl.addEventListener('click', function (e) {
      var opt = e.target && e.target.closest ? e.target.closest('.ui-tp-opt') : null;
      if (opt) {
        var wheel = opt.closest('[data-tp-wheel]');
        var kind = wheel && wheel.getAttribute('data-tp-wheel');
        var v = opt.getAttribute('data-val');
        if (kind === 'hour') current.hour = parseInt(v, 10);
        else if (kind === 'minute') current.minute = parseInt(v, 10);
        else if (kind === 'period') current.period = v;
        if (current.period === 'AM' || (current.period === 'PM' && current.hour === 12)) activePeriodTab = 'morning';
        else if (current.hour < 4) activePeriodTab = 'afternoon';
        else activePeriodTab = 'evening';
        syncVisualState(true);
        return;
      }
      var tab = e.target && e.target.closest ? e.target.closest('[data-tp-tab]') : null;
      if (tab) {
        activePeriodTab = tab.getAttribute('data-tp-tab') || 'morning';
        renderQuickSlots();
        return;
      }
      var slotBtn = e.target && e.target.closest ? e.target.closest('[data-tp-slot]') : null;
      if (slotBtn) {
        current = parseTime12h(slotBtn.getAttribute('data-tp-slot'));
        syncVisualState(true);
      }
    });

    timeInput.addEventListener('change', function () {
      current = parseTime12h(timeInput.value);
      syncVisualState(true);
    });

    if (dateInput) {
      dateInput.addEventListener('change', function () {
        var dVal = (dateInput.value || '').trim();
        if (!dVal) return;
        window.fetch('/api/booked-times?date=' + encodeURIComponent(dVal), { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : null; })
          .then(function (data) {
            if (data && Array.isArray(data.bookedTimes)) {
              bookedSet = new Set(data.bookedTimes.map(function (t) { return parseTime12h(t).label; }));
              renderQuickSlots();
            }
          })
          .catch(function () {});
      });
    }

    syncVisualState(false);
    setTimeout(function () { syncVisualState(true); }, 30);
  }

  function openQuickBookModal(opts, dateArg, timeArg) {
    var cfg = (opts && typeof opts === 'object') ? opts : { patientId: opts, date: dateArg, time: timeArg };
    var prevFocus = document.activeElement;
    var existing = document.getElementById('uiQuickBookBackdrop');
    if (existing) {
      if (typeof window.uiCloseModal === 'function') window.uiCloseModal(existing, { restoreFocus: false });
      existing.remove();
    }
    closeBookedSlotPopover();

    var isEdit = Boolean(cfg.eventId && String(cfg.eventId) !== '0');
    var backdrop = document.createElement('div');
    backdrop.id = 'uiQuickBookBackdrop';
    backdrop.className = 'ui-modal-backdrop';
    backdrop.setAttribute('data-ui-modal', 'open');

    var dialog = document.createElement('div');
    dialog.className = 'ui-confirm-dialog ui-quickbook-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'uiQuickBookTitle');

    dialog.innerHTML =
      '<div class="ui-confirm-dialog-header" style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
        '<span id="uiQuickBookTitle">' + (isEdit ? 'Edit Appointment' : 'Book Appointment') + '</span>' +
        '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-ui-modal-close="1" aria-label="Close booking modal">&times;</button>' +
      '</div>' +
      '<div id="uiQuickBookModalBody" class="ui-confirm-dialog-body ui-qb-scroll-body">' +
        '<div class="ui-loading-skeleton" style="height:180px;border-radius:8px;" aria-label="Loading booking form"></div>' +
      '</div>' +
      '<div class="ui-confirm-dialog-actions ui-qb-footer">' +
        '<div class="ui-qb-footer-left" id="uiQbFooterLeft"></div>' +
        '<div class="ui-qb-footer-right">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">Cancel</button>' +
          '<button type="button" class="ui-btn ui-btn-primary" id="uiQuickBookSubmitBtn">' + (isEdit ? 'Update Appointment' : 'Save Appointment') + '</button>' +
        '</div>' +
      '</div>';

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    var closed = false;
    function closeModal() {
      if (closed) return;
      closed = true;
      if (typeof window.uiCloseModal === 'function') {
        window.uiCloseModal(backdrop, { openerEl: prevFocus });
      } else if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (e) {}
      }
      backdrop.remove();
    }

    if (typeof window.uiOpenModal === 'function') {
      window.uiOpenModal(backdrop, prevFocus);
    }

    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
    backdrop.addEventListener('ui:escape-modal', function (ev) {
      ev.preventDefault();
      closeModal();
    });
    backdrop.addEventListener('ui:modal-close', closeModal);
    dialog.querySelectorAll('[data-ui-modal-close]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });

    var qs = [];
    if (cfg.patientId) qs.push('patientid=' + encodeURIComponent(cfg.patientId));
    if (cfg.eventId) qs.push('eventID=' + encodeURIComponent(cfg.eventId));
    if (cfg.date) qs.push('date=' + encodeURIComponent(cfg.date));
    if (cfg.time) qs.push('time=' + encodeURIComponent(cfg.time));

    var bodyEl = dialog.querySelector('#uiQuickBookModalBody');
    var submitBtn = dialog.querySelector('#uiQuickBookSubmitBtn');
    var footerLeft = dialog.querySelector('#uiQbFooterLeft');

    window.fetch('/calendar/bookpatientappointment' + (qs.length ? '?' + qs.join('&') : ''), { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load appointment form');
        return r.text();
      })
      .then(function (html) {
        bodyEl.innerHTML = html;
        var wrap = bodyEl.querySelector('.ui-quick-book-body');
        var pidInput = bodyEl.querySelector('#bookPatientId');
        var isNewInput = bodyEl.querySelector('#bookIsNewPatient');
        var resolvedPid = (pidInput && pidInput.value) || cfg.patientId || '';
        hydrateQuickBookSafety(dialog, resolvedPid);

        if (isEdit && footerLeft) {
          footerLeft.innerHTML =
            '<button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="uiQbCancelApptBtn">Cancel Appointment</button>' +
            (resolvedPid ? '<a href="/dental/consultation?patientid=' + encodeURIComponent(resolvedPid) + '" class="ui-btn ui-btn-secondary ui-btn-sm">Consult</a>' : '');
          var cancelBtn = footerLeft.querySelector('#uiQbCancelApptBtn');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', function () {
              openConfirmModal({
                title: 'Cancel Appointment',
                message: 'Are you sure you want to cancel this appointment?',
                confirmLabel: 'Cancel Appointment',
                danger: true
              }).then(function (ok) {
                if (!ok) return;
                window.fetch('/calendar/deleteevent', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({ EventID: cfg.eventId })
                }).then(function () {
                  closeModal();
                  refreshActiveScheduleViews(cfg.date || '');
                  syncLocalStoreSnapshot();
                  showToast('Appointment cancelled.', 'info');
                });
              });
            });
          }
        }

        // Mode switcher: Existing Patient vs New Patient
        var modeTabs = bodyEl.querySelectorAll('[data-qb-mode]');
        var existingFields = bodyEl.querySelector('#uiQbExistingFields');
        var newFields = bodyEl.querySelector('#uiQbNewFields');
        modeTabs.forEach(function (tab) {
          tab.addEventListener('click', function () {
            var mode = tab.getAttribute('data-qb-mode');
            var toNew = mode === 'new';
            modeTabs.forEach(function (t) {
              var on = t === tab;
              t.classList.toggle('is-active', on);
              t.setAttribute('aria-selected', on ? 'true' : 'false');
              t.setAttribute('tabindex', on ? '0' : '-1');
            });
            if (isNewInput) isNewInput.value = toNew ? '1' : '0';
            if (existingFields) existingFields.style.display = toNew ? 'none' : '';
            if (newFields) newFields.style.display = toNew ? '' : 'none';
            var errEl = bodyEl.querySelector('#uiQuickBookError');
            if (errEl) errEl.style.display = 'none';
            if (toNew) {
              hydrateQuickBookSafety(dialog, '');
              var fnEl = bodyEl.querySelector('#qbFirstName');
              if (fnEl) try { fnEl.focus(); } catch (e) {}
            } else {
              var etEl = bodyEl.querySelector('#eventTitle');
              if (etEl) try { etEl.focus(); } catch (e) {}
            }
          });
        });

        // Live searchable existing-patient autocomplete dropdown inside modal
        var titleInput = bodyEl.querySelector('#eventTitle');
        var mobileInput = bodyEl.querySelector('#mobile');
        var locSelect = bodyEl.querySelector('#Lname');
        var sugBox = bodyEl.querySelector('#uiQbPatientSuggestions');

        if (titleInput && !titleInput.readOnly && sugBox) {
          function hideSuggestions() { sugBox.style.display = 'none'; }
          function renderSuggestions(q) {
            fetchPatientsList().then(function (list) {
              if (!list.length) {
                sugBox.innerHTML =
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No patients registered yet &mdash; add a patient first.</span>' +
                    '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-qb-switch-new="1">+ New Patient</button>' +
                  '</div>';
                var swEmpty = sugBox.querySelector('[data-qb-switch-new]');
                if (swEmpty) {
                  swEmpty.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  swEmpty.addEventListener('click', function () {
                    hideSuggestions();
                    var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
                    if (newTab) newTab.click();
                  });
                }
                sugBox.style.display = 'block';
                return;
              }
              var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
                ? window.pulseWasm.rankPatients(q, list, 6)
                : list.filter(function (p) {
                    return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
                  }).slice(0, 6).map(function (p) { return { item: p, score: 60 }; });
              if (!ranked.length) {
                sugBox.innerHTML =
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No matching patient.</span>' +
                    '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qb-switch-new="1">+ Add as New Patient</button>' +
                  '</div>';
                var sw = sugBox.querySelector('[data-qb-switch-new]');
                if (sw) {
                  sw.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  sw.addEventListener('click', function () {
                    hideSuggestions();
                    var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
                    if (newTab) newTab.click();
                    var fn = bodyEl.querySelector('#qbFirstName');
                    if (fn && titleInput.value) fn.value = titleInput.value.trim();
                    var nm = bodyEl.querySelector('#qbNewMobile');
                    if (nm && mobileInput && mobileInput.value) nm.value = mobileInput.value.trim();
                  });
                }
                sugBox.style.display = 'block';
                return;
              }
              sugBox.innerHTML = ranked.map(function (r) {
                var p = r.item;
                return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '" data-loc="' + escHtml(p.locationId || '1395') + '">' +
                  '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
                  '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
                '</button>';
              }).join('');
              sugBox.querySelectorAll('.ui-qb-sug-item').forEach(function (itemBtn) {
                itemBtn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                itemBtn.addEventListener('click', function () {
                  var pid = itemBtn.getAttribute('data-pid') || '';
                  titleInput.value = itemBtn.getAttribute('data-name') || '';
                  if (pidInput) pidInput.value = pid;
                  if (mobileInput) mobileInput.value = itemBtn.getAttribute('data-mobile') || '';
                  if (locSelect && itemBtn.getAttribute('data-loc')) locSelect.value = itemBtn.getAttribute('data-loc');
                  hideSuggestions();
                  hydrateQuickBookSafety(dialog, pid);
                });
              });
              sugBox.style.display = 'block';
            });
          }

          titleInput.addEventListener('focus', function () { renderSuggestions((titleInput.value || '').trim()); });
          titleInput.addEventListener('input', function () {
            if (pidInput) pidInput.value = '';
            renderSuggestions((titleInput.value || '').trim());
          });
          titleInput.addEventListener('blur', function () { setTimeout(hideSuggestions, 160); });
        }

        // Zero-patient auto-switch to "New Patient" tab with inline notice ([D3])
        if (!resolvedPid && !isEdit) {
          fetchPatientsList().then(function (list) {
            if (!document.contains(dialog)) return;
            if (!list.length) {
              var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
              if (newTab) {
                newTab.click();
                if (newFields && !bodyEl.querySelector('#uiQuickBookEmptyNotice')) {
                  var notice = document.createElement('div');
                  notice.id = 'uiQuickBookEmptyNotice';
                  notice.className = 'ui-alert ui-alert-info';
                  notice.style.gridColumn = '1 / -1';
                  notice.textContent = 'No patients registered yet — add patient details below to register & book in one step.';
                  newFields.insertBefore(notice, newFields.firstChild);
                }
              }
            }
          });
        }

        // Mount Custom Scrollable Time Picker
        var pickerHost = bodyEl.querySelector('#uiQbTimePickerHost');
        var timeInput = bodyEl.querySelector('#eventTime');
        var dateInput = bodyEl.querySelector('#eventDate');
        var initialBooked = [];
        try {
          initialBooked = JSON.parse((wrap && wrap.getAttribute('data-booked-times')) || '[]');
        } catch (e) {}
        buildCustomScrollableTimePicker(pickerHost, timeInput, dateInput, initialBooked);

        if (window.uiA11y && window.uiA11y.enhance) window.uiA11y.enhance();
        if (window.uiA11y && window.uiA11y.focusInto) window.uiA11y.focusInto(dialog);
      })
      .catch(function (err) {
        bodyEl.innerHTML = '<div class="ui-error-banner" role="alert">' + escHtml(err.message || 'Could not load booking form.') + '</div>';
      });

    submitBtn.addEventListener('click', function () {
      var errEl = bodyEl.querySelector('#uiQuickBookError');
      var isNew = (bodyEl.querySelector('#bookIsNewPatient') && bodyEl.querySelector('#bookIsNewPatient').value === '1');
      var titleEl = bodyEl.querySelector('#eventTitle');
      var mobileEl = bodyEl.querySelector('#mobile');
      var fnEl = bodyEl.querySelector('#qbFirstName');
      var lnEl = bodyEl.querySelector('#qbLastName');
      var newMobEl = bodyEl.querySelector('#qbNewMobile');
      var genderChecked = bodyEl.querySelector('input[name="qbGender"]:checked');
      var dateEl = bodyEl.querySelector('#eventDate');
      var timeEl = bodyEl.querySelector('#eventTime');
      var durEl = bodyEl.querySelector('#eventDuration');
      var docEl = bodyEl.querySelector('#Dname');
      var locEl = bodyEl.querySelector('#Lname');
      var treatEl = bodyEl.querySelector('#treatment');
      var pidEl = bodyEl.querySelector('#bookPatientId');
      var eidEl = bodyEl.querySelector('#bookEventId');

      var dateVal = (dateEl && dateEl.value || '').trim();
      var timeVal = parseTime12h((timeEl && timeEl.value || '').trim()).label;
      if (timeEl) timeEl.value = timeVal;

      var firstNameVal = (fnEl && fnEl.value || '').trim();
      var lastNameVal = (lnEl && lnEl.value || '').trim();
      var titleVal = isNew ? (firstNameVal + (lastNameVal ? ' ' + lastNameVal : '')).trim() : (titleEl && titleEl.value || '').trim();
      var rawMob = isNew ? (newMobEl && newMobEl.value || '') : (mobileEl && mobileEl.value || '');
      var cleanMob = rawMob.replace(/\D/g, '').slice(-10);

      var missing = [];
      if (isNew) {
        if (!firstNameVal) missing.push({ el: fnEl, msg: 'First name is required.' });
        if (cleanMob.length !== 10) missing.push({ el: newMobEl, msg: 'Enter a valid 10-digit mobile number.' });
      } else {
        if (!titleVal) missing.push({ el: titleEl, msg: 'Patient name is required.' });
      }
      if (!dateVal) missing.push({ el: dateEl, msg: 'Appointment date is required.' });
      if (!timeVal) missing.push({ el: timeEl, msg: 'Appointment time is required.' });

      if (missing.length) {
        if (errEl) {
          errEl.textContent = missing.map(function (m) { return m.msg; }).join(' ');
          errEl.style.display = 'block';
        }
        if (missing[0].el) try { missing[0].el.focus(); } catch (e) {}
        return;
      }
      if (errEl) errEl.style.display = 'none';

      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      var oldLabel = submitBtn.textContent;
      submitBtn.textContent = 'Saving...';

      var payload = {
        EventID: (eidEl && eidEl.value) || '0',
        PatientID: isNew ? '' : ((pidEl && pidEl.value) || cfg.patientId || ''),
        IsNewPatient: isNew,
        Title: titleVal,
        NewEventTitle: titleVal,
        FirstName: isNew ? firstNameVal : '',
        LastName: isNew ? lastNameVal : '',
        Gender: (genderChecked && genderChecked.value) || '1',
        Mobile: cleanMob || rawMob.trim(),
        UserID: (docEl && docEl.value) || '17472',
        DoctorID: (docEl && docEl.value) || '17472',
        Location: (locEl && locEl.value) || '1395',
        NewEventDate: dateVal,
        NewEventTime: timeVal,
        NewEventDuration: (durEl && durEl.value) || '15',
        Treatment: (treatEl && treatEl.value || 'Consultation').trim()
      };

      window.fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          return r.text().then(function (txt) {
            if (!r.ok || String(txt || '').trim() !== 'True') {
              throw new Error(String(txt || '').trim() || ('Server returned HTTP ' + r.status));
            }
            return txt;
          });
        })
        .then(function () {
          closeModal();
          refreshActiveScheduleViews(dateVal);
          syncLocalStoreSnapshot();
          showToast((isEdit ? 'Updated appointment for ' : 'Appointment booked for ') + titleVal + ' (' + dateVal + ' · ' + timeVal + ').', 'success');
        })
        .catch(function (err) {
          if (errEl) {
            errEl.textContent = err.message || 'Could not save appointment. Please try again.';
            errEl.style.display = 'block';
          }
          submitBtn.disabled = false;
          submitBtn.removeAttribute('aria-busy');
          submitBtn.textContent = oldLabel;
        });
    });
  }

  /* Dashboard Slot Helpers: Day Selection, WASM Slot Period Filter & Anchored Booked Slot Popover */
  function selectDayCard(el) {
    if (!el) return;
    var root = el.closest('#appointmentDayScroll') || document;
    root.querySelectorAll('.DayScrollItem').forEach(function (item) {
      var on = item === el;
      item.classList.toggle('active', on);
      item.classList.toggle('selectedDayScrollItem', on);
      item.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function filterSlotPeriod(btn, period) {
    if (!btn) return;
    var wrap = btn.closest('.ui-slots-wrap');
    if (!wrap) return;
    wrap.querySelectorAll('.ui-slot-filter').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
    });

    if (window.pulseWasm && typeof window.pulseWasm.filterSlotMask === 'function') {
      var slotModels = [];
      wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
        var secPeriod = sec.getAttribute('data-slot-period') || 'morning';
        sec.querySelectorAll('.AppointmentTime').forEach(function (slotEl) {
          slotModels.push({
            period: secPeriod,
            booked: slotEl.getAttribute('data-booked') === 'true' || slotEl.classList.contains('HasAppointment')
          });
        });
      });
      var tally = window.pulseWasm.filterSlotMask(slotModels, period || 'all', true);
      var tallyEl = wrap.querySelector('.ui-slots-tally');
      if (tallyEl) {
        tallyEl.textContent = tally.openCount + ' open' + (tally.bookedCount ? ' · ' + tally.bookedCount + ' booked' : '');
      }
    }

    wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
      var p = sec.getAttribute('data-slot-period');
      sec.style.display = (period === 'all' || p === period) ? '' : 'none';
    });
  }

  function closeBookedSlotPopover() {
    var existing = document.getElementById('uiBookedSlotPopover');
    if (existing) existing.remove();
  }

  function wireBookedSlotPopovers() {
    document.addEventListener('click', function (e) {
      var pop = document.getElementById('uiBookedSlotPopover');
      if (pop && pop.contains(e.target)) return;
      var slot = e.target && e.target.closest ? e.target.closest('.AppointmentTime.HasAppointment, .AppointmentTime.bookedAppointment') : null;
      if (!slot) {
        closeBookedSlotPopover();
        return;
      }
      e.preventDefault();
      closeBookedSlotPopover();
      var dt = slot.getAttribute('data-appointmentdate') || '';
      var tm = slot.getAttribute('data-time') || slot.textContent.trim();
      var box = document.createElement('div');
      box.id = 'uiBookedSlotPopover';
      box.className = 'ui-slot-popover';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Booked appointment details');
      box.innerHTML = '<div style="padding:12px;font-size:13px;color:var(--ui-muted);">Loading appointment details...</div>';
      document.body.appendChild(box);

      var rect = slot.getBoundingClientRect();
      var top = rect.bottom + 8;
      var left = Math.min(window.innerWidth - 300, Math.max(12, rect.left));
      if (top + 220 > window.innerHeight) top = Math.max(64, rect.top - 220);
      box.style.top = top + 'px';
      box.style.left = left + 'px';

      window.fetch('/home/getappointmentdetailspopover?date=' + encodeURIComponent(dt) + '&time=' + encodeURIComponent(tm), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html && document.contains(box)) box.innerHTML = html;
        })
        .catch(function () {});
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeBookedSlotPopover();
    });
  }

  function disableLegacyAutocomplete(input) {
    if (!window.jQuery || !input) return;
    try {
      var $el = window.jQuery(input);
      if ($el.data('ui-autocomplete') || $el.data('uiAutocomplete') || $el.data('autocomplete')) {
        $el.autocomplete('destroy');
      }
      $el.removeClass('ui-autocomplete-input');
    } catch (e) {}
  }

  /* 4. Live WASM-Ranked Global Patient Search Dropdown (Ctrl+K / /) */
  function wireGlobalSearchDropdown() {
    var inputs = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
    inputs.forEach(function (input, idx) {
      if (input.dataset.uiSearchBound) return;
      input.dataset.uiSearchBound = '1';
      disableLegacyAutocomplete(input);
      setTimeout(function () { disableLegacyAutocomplete(input); }, 50);
      setTimeout(function () { disableLegacyAutocomplete(input); }, 350);
      if (!input.getAttribute('placeholder') || /Search Name, Mobile Number, File Number/i.test(input.getAttribute('placeholder'))) {
        input.setAttribute('placeholder', 'Search patients, mobile, file # (Ctrl+K)');
      }

      var listboxId = 'uiGlobalSearchListbox' + (idx ? '-' + idx : '');
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      input.setAttribute('aria-controls', listboxId);

      var parent = input.parentElement;
      if (parent && window.getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }

      var dropdown = document.createElement('div');
      dropdown.id = listboxId;
      dropdown.className = 'ui-search-dropdown';
      dropdown.setAttribute('role', 'listbox');
      dropdown.setAttribute('aria-label', 'Patient search results');
      dropdown.style.display = 'none';
      if (parent) parent.appendChild(dropdown);

      var activeIndex = -1;
      var currentMatches = [];
      var debounceTimer = null;

      function closeDropdown() {
        dropdown.style.display = 'none';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        activeIndex = -1;
      }

      function setActiveIndex(nextIdx) {
        var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
        if (!items.length) { activeIndex = -1; return; }
        activeIndex = ((nextIdx % items.length) + items.length) % items.length;
        items.forEach(function (el, i) {
          var isAct = i === activeIndex;
          el.classList.toggle('is-active', isAct);
          el.setAttribute('aria-selected', isAct ? 'true' : 'false');
          if (isAct) {
            input.setAttribute('aria-activedescendant', el.id);
            el.scrollIntoView({ block: 'nearest' });
          }
        });
      }

      function navigateToRegisterPatient() {
        closeDropdown();
        var addModalBtn = document.getElementById('btnOpenAddPatientModal');
        if (addModalBtn) {
          addModalBtn.click();
          return;
        }
        var firstName = document.getElementById('firstName2') || document.getElementById('FirstName') || document.querySelector('#quickAdd input:not([type="hidden"])');
        if (firstName) {
          firstName.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstName.focus();
        } else {
          window.location.href = '/home/index#quickAdd';
        }
      }

      function renderResults(query, patients) {
        var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
          ? window.pulseWasm.rankPatients(query, patients, 8)
          : patients.filter(function (p) {
              return !query || scorePatientWasm(query, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
            }).slice(0, 8).map(function (p) { return { item: p, score: 60 }; });

        currentMatches = ranked.map(function (r) { return r.item; });
        activeIndex = -1;

        if (!patients.length) {
          dropdown.innerHTML =
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">No patients yet</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">Register Patient</button>' +
            '</div>';
          var regBtn = dropdown.querySelector('[data-ui-quick-add]');
          if (regBtn) {
            regBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
            regBtn.addEventListener('click', navigateToRegisterPatient);
          }
          dropdown.style.display = 'block';
          input.setAttribute('aria-expanded', 'true');
          return;
        }

        if (!currentMatches.length) {
          dropdown.innerHTML =
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">No patients found for &ldquo;' + escHtml(query) + '&rdquo;</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">Register Patient</button>' +
            '</div>';
          var qaBtn = dropdown.querySelector('[data-ui-quick-add]');
          if (qaBtn) {
            qaBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
            qaBtn.addEventListener('click', navigateToRegisterPatient);
          }
          dropdown.style.display = 'block';
          input.setAttribute('aria-expanded', 'true');
          return;
        }

        dropdown.innerHTML = currentMatches.map(function (p, i) {
          var optId = listboxId + '-opt-' + i;
          var detailUrl = '/patient/detail?patientid=' + encodeURIComponent(p.id);
          var consultUrl = '/dental/consultation?patientid=' + encodeURIComponent(p.id);
          return '<div class="ui-search-item" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(detailUrl) + '" data-consult-url="' + escHtml(consultUrl) + '">' +
            '<div style="min-width:0;flex:1;">' +
              '<div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(p.fullName || 'Patient') + '</div>' +
              '<div style="font-size:12px;color:var(--ui-muted);" class="tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' &middot; #' + escHtml(p.fileNumber) : '') + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:6px;flex-shrink:0;">' +
              '<a href="' + escHtml(detailUrl) + '" class="ui-btn ui-btn-secondary ui-btn-sm" tabindex="-1">EMR</a>' +
              '<a href="' + escHtml(consultUrl) + '" class="ui-btn ui-btn-primary ui-btn-sm" tabindex="-1">Consult</a>' +
            '</div>' +
          '</div>';
        }).join('');

        dropdown.querySelectorAll('.ui-search-item[role="option"]').forEach(function (row, i) {
          row.querySelectorAll('a').forEach(function (lnk) {
            lnk.addEventListener('mousedown', function (e) { e.preventDefault(); });
          });
          row.addEventListener('mousedown', function (e) {
            if (e.target && e.target.closest('a')) return;
            e.preventDefault();
            var url = row.getAttribute('data-detail-url');
            if (url) window.location.href = url;
          });
          row.addEventListener('mouseenter', function () { setActiveIndex(i); });
        });

        dropdown.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
        setActiveIndex(0);
      }

      var blurCloseTimer = null;
      var searchSeq = 0;
      function scheduleBlurClose() {
        clearTimeout(blurCloseTimer);
        blurCloseTimer = setTimeout(function () {
          var ae = document.activeElement;
          if (ae !== input && !dropdown.contains(ae)) closeDropdown();
        }, 120);
      }

      function runSearch() {
        var seq = ++searchSeq;
        var q = (input.value || '').trim();
        fetchPatientsList().then(function (list) {
          if (seq !== searchSeq) return;
          if (document.activeElement !== input && !dropdown.contains(document.activeElement)) return;
          renderResults(q, list);
        });
      }

      var advLink = parent && parent.querySelector('.btnAdvace-search');
      if (advLink) {
        advLink.addEventListener('mousedown', function () { closeDropdown(); });
        advLink.addEventListener('click', function (e) {
          var q = (input.value || '').trim();
          if (q) {
            e.preventDefault();
            window.location.href = '/home/search?q=' + encodeURIComponent(q);
          }
        });
      }

      input.addEventListener('focus', function () {
        clearTimeout(blurCloseTimer);
        disableLegacyAutocomplete(input);
        runSearch();
      });

      input.addEventListener('blur', scheduleBlurClose);
      dropdown.addEventListener('focusin', function () { clearTimeout(blurCloseTimer); });
      dropdown.addEventListener('focusout', scheduleBlurClose);

      input.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        runSearch();
      });
      input.addEventListener('search', function () {
        clearTimeout(debounceTimer);
        runSearch();
      });

      input.addEventListener('keydown', function (e) {
        if (dropdown.style.display === 'none') {
          if (e.key === 'ArrowDown') { e.preventDefault(); runSearch(); }
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex(activeIndex + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex(activeIndex - 1);
        } else if (e.key === 'Enter') {
          var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
          var chosen = items[activeIndex >= 0 ? activeIndex : 0];
          if (chosen) {
            e.preventDefault();
            var targetUrl = e.shiftKey ? chosen.getAttribute('data-consult-url') : chosen.getAttribute('data-detail-url');
            if (targetUrl) window.location.href = targetUrl;
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeDropdown();
        }
      });

      document.addEventListener('click', function (e) {
        if (!dropdown.contains(e.target) && e.target !== input) closeDropdown();
      });
    });
  }

  /* 5. Search Page WASM Table Filter & DataTables Dedupe */
  function dedupeDataTablesLength() {
    var lengths = document.querySelectorAll('.dataTables_length');
    for (var i = 1; i < lengths.length; i++) lengths[i].style.display = 'none';
  }

  function wireSearchPage() {
    dedupeDataTablesLength();
    setTimeout(dedupeDataTablesLength, 150);
    if (window.jQuery) window.jQuery(document).on('init.dt draw.dt', dedupeDataTablesLength);
    // Dedicated /home/search controller manages pagination, WASM filtering, and empty state directly
    if (document.getElementById('searchTableBody')) return;
    var table = document.getElementById('searchTable') || document.getElementById('livePatientsTable');
    if (!table) return;
    var btn = document.getElementById('btnSearch');
    var fieldIds = ['firstName', 'lastName', 'fileNumber', 'cellPhone', 'email'];
    function filterRows() {
      var parts = fieldIds.map(function (id) {
        var el = document.getElementById(id);
        return (el && el.value || '').trim();
      }).filter(Boolean);
      var q = parts.join(' ').trim();
      var tbody = table.querySelector('tbody');
      if (!tbody) return;
      var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
      if (!rows.length) return;
      if (!q) {
        rows.forEach(function (tr) { tr.style.display = ''; });
        return;
      }
      var res = (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function')
        ? window.pulseWasm.filterRecords(rows, {
            query: q,
            getText: function (tr) { return tr.textContent || ''; }
          })
        : null;
      if (res) {
        var matchedSet = new Set(res.indices);
        res.items.forEach(function (tr) {
          tr.style.display = '';
          tbody.appendChild(tr);
        });
        rows.forEach(function (tr, idx) {
          if (!matchedSet.has(idx)) tr.style.display = 'none';
        });
        return;
      }
      var scored = rows.map(function (tr) {
        var text = tr.textContent || '';
        var allMatch = parts.every(function (p) { return scorePatientWasm(p, text) > 0; });
        return { tr: tr, score: allMatch ? scorePatientWasm(parts[0], text) : 0 };
      });
      scored.sort(function (a, b) { return b.score - a.score; });
      scored.forEach(function (item) {
        item.tr.style.display = item.score > 0 ? '' : 'none';
        tbody.appendChild(item.tr);
      });
    }
    fieldIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', filterRows);
    });
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); e.stopImmediatePropagation(); filterRows(); }, true);
  }

  /* 6. Scroll Motion & Back-to-Top Button */
  function wireScrollMotion() {
    var ticking = false;
    function onScroll() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      document.body.classList.toggle('ui-scrolled', y > 16);
      document.body.classList.toggle('ui-scrolled-deep', y > 320);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
    }, { passive: true });
    onScroll();

    var strip = document.querySelector('#appointmentDayScroll .appointmentDays');
    if (strip) {
      strip.addEventListener('wheel', function (e) {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.scrollWidth > strip.clientWidth) {
          e.preventDefault();
          strip.scrollBy({ left: e.deltaY, behavior: 'smooth' });
        }
      }, { passive: false });
    }

    if (!document.querySelector('.ui-scroll-top')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-scroll-top';
      btn.setAttribute('aria-label', 'Scroll to top');
      btn.title = 'Back to top';
      btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
      btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      document.body.appendChild(btn);
    }
  }

  /* 7. Unified HTMX Feedback, Shortcuts, Quick-Book Trigger & Local Storage Sync */
  function findVisibleSearchInput() {
    var candidates = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
    for (var i = 0; i < candidates.length; i++) {
      if (isElementVisible(candidates[i])) return candidates[i];
    }
    return candidates[0] || null;
  }

  function wireShortcutsAndSync() {
    syncLocalStoreSnapshot();

    document.addEventListener('htmx:beforeRequest', function (e) {
      var elt = e.detail && e.detail.elt;
      var target = e.detail && e.detail.target;
      if (elt) { elt.setAttribute('aria-busy', 'true'); elt.classList.add('is-loading'); }
      if (target) { target.setAttribute('aria-busy', 'true'); }
    });

    document.addEventListener('htmx:afterRequest', function (e) {
      var elt = e.detail && e.detail.elt;
      var target = e.detail && e.detail.target;
      if (elt) { elt.removeAttribute('aria-busy'); elt.classList.remove('is-loading'); }
      if (target) { target.removeAttribute('aria-busy'); }
      var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
      if (method === 'POST') {
        syncLocalStoreSnapshot();
        var toastMsg = elt && elt.getAttribute('data-ui-toast');
        if (toastMsg) showToast(toastMsg, 'success');
      }
    });

    document.addEventListener('htmx:responseError', function (e) {
      var status = e.detail && e.detail.xhr && e.detail.xhr.status;
      var msg = 'Request failed' + (status ? ' (HTTP ' + status + ')' : '') + '. Please try again.';
      showErrorBanner(msg);
      showToast(msg, 'error');
    });

    document.addEventListener('htmx:sendError', function () {
      var msg = 'Unable to reach local clinic server. Check that Pulse Clinic is running.';
      showErrorBanner(msg);
      showToast(msg, 'error');
    });

    if (window.jQuery) {
      window.jQuery(document).on('ajaxComplete.uiLocalStore', function (_e, _x, s) {
        var u = (s && s.url || '').toLowerCase();
        if ((s && s.type || 'GET').toUpperCase() === 'POST' || /checkin|checkout|saveevent|deleteevent|quickaddpatient|payment/.test(u)) {
          syncLocalStoreSnapshot();
        }
      });
    }

    document.addEventListener('click', function (e) {
      var qb = e.target && e.target.closest ? e.target.closest('[data-ui-quickbook]') : null;
      if (!qb) return;
      e.preventDefault();
      openQuickBookModal({
        patientId: qb.getAttribute('data-patient-id') || '',
        date: qb.getAttribute('data-date') || '',
        time: qb.getAttribute('data-time') || ''
      });
    });

    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !/input|textarea|select/.test(tag))) {
        var box = findVisibleSearchInput();
        if (box) {
          e.preventDefault();
          box.focus();
          if (typeof box.select === 'function') box.select();
        }
      }
    });
  }

  window.uiNotify = showToast;
  window.uiShowError = showErrorBanner;
  window.uiConfirm = openConfirmModal;
  window.uiOpenDrawer = openDrawer;
  window.uiCloseDrawer = closeDrawer;
  window.uiToggleDrawer = toggleDrawer;
  window.uiToggleAccountMenu = toggleAccountMenu;
  window.uiCloseAccountMenu = closeAccountMenu;
  window.uiOpenQuickBook = openQuickBookModal;
  window.uiSelectDayCard = selectDayCard;
  window.uiFilterSlotPeriod = filterSlotPeriod;
  window.pulseLocalStore = {
    sync: syncLocalStoreSnapshot,
    getSnapshot: getLocalStoreSnapshot,
    clearAll: clearAllPatientData,
    exportBackup: exportLocalBackup,
    importBackup: importLocalBackup,
    reset: function (opts) {
      if (opts && opts.full) {
        return postLocalStore('/api/local-store/reset', {}, 'Local clinic store reset to zero-patient state.');
      }
      return clearAllPatientData();
    },
    restoreFromBrowser: function () {
      var snap = getLocalStoreSnapshot();
      return snap && snap.state
        ? postLocalStore('/api/local-store/import', { state: snap.state }, 'Restored clinic data from browser localStorage.')
        : Promise.resolve({ ok: false, reason: 'no_snapshot' });
    }
  };

  function enhanceSelectCarets(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var selects = scope.querySelectorAll('select:not([multiple]):not([size]), select[size="1"]:not([multiple])');
    selects.forEach(function (sel) {
      if (!sel || !sel.parentNode) return;
      if (sel.closest && sel.closest('.dropdownjs, .sol-container')) return;
      var p = sel.parentNode;
      if (p.classList && p.classList.contains('ui-select-wrap')) return;
      var wrap = document.createElement('span');
      wrap.className = 'ui-select-wrap';
      if (sel.classList.contains('ui-srch-size') || sel.classList.contains('ui-dc-select-auto')) {
        wrap.classList.add('is-auto');
      }
      if (sel.style.flex) wrap.style.flex = sel.style.flex;
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
      p.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      var caret = document.createElement('span');
      caret.className = 'ui-select-caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5l3 3 3-3"/></svg>';
      wrap.appendChild(caret);
    });
  }

  function wireSelectCarets() {
    enhanceSelectCarets(document);
    if (window.MutationObserver && document.body) {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            if (added[j] && added[j].nodeType === 1) enhanceSelectCarets(added[j]);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  function boot() {
    wireMobileDrawer();
    wireAccountDropdown();
    wireMobileSearch();
    wireDestructiveConfirmations();
    wireGlobalSearchDropdown();
    wireShortcutsAndSync();
    wireSearchPage();
    wireScrollMotion();
    wireBookedSlotPopovers();
    wireSelectCarets();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
