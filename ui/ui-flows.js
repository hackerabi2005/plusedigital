/* ui/ui-flows.js - Clinical UX flows: mobile drawer, in-page Quick-Book, WASM Ctrl+K search, confirms, HTMX feedback & localStorage sync */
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
    }).then(function (r) { return r.json(); }).then(function (res) {
      return syncLocalStoreSnapshot().then(function () { showToast(msg); return res; });
    });
  }

  function scorePatientWasm(query, text) {
    if (window.pulseWasm && typeof window.pulseWasm.scoreMatch === 'function') {
      return window.pulseWasm.scoreMatch(query, text);
    }
    var idx = String(text || '').toLowerCase().indexOf(String(query || '').toLowerCase());
    return idx === 0 ? 100 : (idx > 0 ? 60 : 0);
  }

  function fetchPatientsList() {
    if (patientsCache && (Date.now() - patientsCacheAt) < 30000) {
      return Promise.resolve(patientsCache);
    }
    return window.fetch('/api/patients?active=true', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (data && Array.isArray(data.patients)) {
          patientsCache = data.patients;
          patientsCacheAt = Date.now();
          return patientsCache;
        }
        return window.fetch('/home/patientsearch?term=', { credentials: 'same-origin' })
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

      function finish(result) {
        backdrop.remove();
        if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
          try { prevFocus.focus(); } catch (e) {}
        }
        resolve(result);
      }

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish(false);
      });
      backdrop.addEventListener('ui:escape-modal', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-close]').addEventListener('click', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-confirm]').addEventListener('click', function () { finish(true); });

      setTimeout(function () {
        var btn = dialog.querySelector('[data-ui-modal-close]');
        if (btn) try { btn.focus(); } catch (e) {}
      }, 20);
    });
  }

  function detectDestructiveControl(el) {
    if (!el || el.closest('.ui-confirm-dialog, .ui-quickbook-dialog')) return null;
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
    if (/reset demo data|reset local/.test(lower) || /local-store\/reset/.test(hx)) {
      return { title: 'Reset Demo Data', message: 'Reset local clinic data back to default seed records? Unsaved changes will be lost.', confirmLabel: 'Reset Data', danger: true };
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
      // If HTMX handles confirmation via hx-confirm, let htmx:confirm do it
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
        .then(function (html) { if (html) todayEl.innerHTML = html; })
        .catch(function () {});
    }
    var timingsEl = document.getElementById('AppointmentTimingsdiv');
    if (timingsEl) {
      var d = bookedDate || '';
      window.fetch('/home/getappointmenttimings' + (d ? '?date=' + encodeURIComponent(d) : ''), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) { if (html) timingsEl.innerHTML = html; })
        .catch(function () {});
    }
    if (window.jQuery && window.jQuery('#calendar').length && typeof window.jQuery('#calendar').fullCalendar === 'function') {
      try { window.jQuery('#calendar').fullCalendar('refetchEvents'); } catch (e) {}
    }
    var listContainer = document.getElementById('AppointmentListContainer');
    if (listContainer && window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0) {
      window.fetch(window.location.href, { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          var doc = new window.DOMParser().parseFromString(html, 'text/html');
          var next = doc.getElementById('AppointmentListContainer');
          if (next) listContainer.innerHTML = next.innerHTML;
        })
        .catch(function () {});
    }
  }

  function openQuickBookModal(opts, dateArg, timeArg) {
    var cfg = (opts && typeof opts === 'object') ? opts : { patientId: opts, date: dateArg, time: timeArg };
    var prevFocus = document.activeElement;
    var existing = document.getElementById('uiQuickBookBackdrop');
    if (existing) existing.remove();

    var backdrop = document.createElement('div');
    backdrop.id = 'uiQuickBookBackdrop';
    backdrop.className = 'ui-modal-backdrop';
    backdrop.setAttribute('data-ui-modal', 'open');

    var dialog = document.createElement('div');
    dialog.className = 'ui-confirm-dialog ui-quickbook-dialog';
    dialog.style.maxWidth = '560px';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'uiQuickBookTitle');

    dialog.innerHTML =
      '<div class="ui-confirm-dialog-header" style="display:flex;align-items:center;justify-content:space-between;">' +
        '<span id="uiQuickBookTitle">Quick-Book Appointment</span>' +
        '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-ui-modal-close="1" aria-label="Close Quick-Book modal">&times;</button>' +
      '</div>' +
      '<div id="uiQuickBookModalBody" class="ui-confirm-dialog-body">' +
        '<div class="ui-loading-skeleton" style="height:120px;border-radius:8px;" aria-label="Loading booking form"></div>' +
      '</div>' +
      '<div class="ui-confirm-dialog-actions">' +
        '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">Cancel</button>' +
        '<button type="button" class="ui-btn ui-btn-primary" id="uiQuickBookSubmitBtn">Save Appointment</button>' +
      '</div>';

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    function closeModal() {
      backdrop.remove();
      if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (e) {}
      }
    }

    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
    backdrop.addEventListener('ui:escape-modal', closeModal);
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

    window.fetch('/calendar/bookpatientappointment' + (qs.length ? '?' + qs.join('&') : ''), { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load appointment form');
        return r.text();
      })
      .then(function (html) {
        bodyEl.innerHTML = html;
        var pidInput = bodyEl.querySelector('#bookPatientId');
        var resolvedPid = (pidInput && pidInput.value) || cfg.patientId || '';
        hydrateQuickBookSafety(dialog, resolvedPid);

        // If no patient pre-selected, allow quick patient lookup by typing in #eventTitle
        var titleInput = bodyEl.querySelector('#eventTitle');
        if (titleInput && !titleInput.readOnly) {
          titleInput.setAttribute('placeholder', 'Enter or select patient name');
          titleInput.addEventListener('blur', function () {
            var q = (titleInput.value || '').trim();
            if (!q) return;
            fetchPatientsList().then(function (list) {
              var ranked = window.pulseWasm && window.pulseWasm.rankPatients
                ? window.pulseWasm.rankPatients(q, list, 1)
                : [];
              if (ranked.length && ranked[0].score >= 80) {
                var p = ranked[0].item;
                if (pidInput) pidInput.value = p.id || '';
                var mob = bodyEl.querySelector('#mobile');
                if (mob && !mob.value && p.mobile) mob.value = p.mobile;
                hydrateQuickBookSafety(dialog, p.id);
              }
            });
          });
        }

        if (window.uiA11y && window.uiA11y.focusInto) window.uiA11y.focusInto(dialog);
      })
      .catch(function (err) {
        bodyEl.innerHTML = '<div class="ui-error-banner" role="alert">' + escHtml(err.message || 'Could not load Quick-Book form.') + '</div>';
      });

    submitBtn.addEventListener('click', function () {
      var errEl = bodyEl.querySelector('#uiQuickBookError');
      var titleEl = bodyEl.querySelector('#eventTitle');
      var mobileEl = bodyEl.querySelector('#mobile');
      var dateEl = bodyEl.querySelector('#eventDate');
      var timeEl = bodyEl.querySelector('#eventTime');
      var durEl = bodyEl.querySelector('#eventDuration');
      var docEl = bodyEl.querySelector('#Dname');
      var locEl = bodyEl.querySelector('#Lname');
      var treatEl = bodyEl.querySelector('#treatment');
      var pidEl = bodyEl.querySelector('#bookPatientId');
      var eidEl = bodyEl.querySelector('#bookEventId');

      var titleVal = (titleEl && titleEl.value || '').trim();
      var dateVal = (dateEl && dateEl.value || '').trim();
      var timeVal = (timeEl && timeEl.value || '').trim();

      var missing = [];
      if (!titleVal) missing.push({ el: titleEl, msg: 'Patient name is required.' });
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
        PatientID: (pidEl && pidEl.value) || cfg.patientId || '',
        NewEventTitle: titleVal,
        Mobile: (mobileEl && mobileEl.value || '').trim(),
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
          if (!r.ok) throw new Error('Server returned HTTP ' + r.status);
          return r.text();
        })
        .then(function () {
          closeModal();
          refreshActiveScheduleViews(dateVal);
          syncLocalStoreSnapshot();
          showToast('Appointment booked for ' + titleVal + ' (' + dateVal + ' ' + timeVal + ').', 'success');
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

      function renderResults(query, patients) {
        var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
          ? window.pulseWasm.rankPatients(query, patients, 8)
          : patients.filter(function (p) {
              return !query || scorePatientWasm(query, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
            }).slice(0, 8).map(function (p) { return { item: p, score: 60 }; });

        currentMatches = ranked.map(function (r) { return r.item; });
        activeIndex = -1;

        if (!currentMatches.length) {
          dropdown.innerHTML =
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">No patients found for &ldquo;' + escHtml(query) + '&rdquo;</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">Quick Add</button>' +
            '</div>';
          var qaBtn = dropdown.querySelector('[data-ui-quick-add]');
          if (qaBtn) {
            qaBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
            qaBtn.addEventListener('click', function () {
              closeDropdown();
              var firstName = document.getElementById('FirstName') || document.querySelector('#quickAdd input');
              if (firstName) { firstName.scrollIntoView({ behavior: 'smooth', block: 'center' }); firstName.focus(); }
              else { window.location.href = '/home/index#quickAdd'; }
            });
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

      function runSearch() {
        var q = (input.value || '').trim();
        fetchPatientsList().then(function (list) {
          if (document.activeElement !== input && !dropdown.contains(document.activeElement)) return;
          renderResults(q, list);
        });
      }

      input.addEventListener('focus', function () {
        disableLegacyAutocomplete(input);
        runSearch();
      });

      input.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        debounceTimer = setTimeout(runSearch, 110);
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
    var table = document.getElementById('searchTable');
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
      var scored = rows.map(function (tr) {
        if (!q) return { tr: tr, score: 100 };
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
        var box = document.querySelector('#dashboardGlobalSearch, .searchfield, .searchfield1');
        if (box) {
          e.preventDefault();
          box.focus();
          box.select();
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
  window.uiOpenQuickBook = openQuickBookModal;
  window.pulseLocalStore = {
    sync: syncLocalStoreSnapshot,
    getSnapshot: getLocalStoreSnapshot,
    reset: function () { return postLocalStore('/api/local-store/reset', {}, 'Local clinic store reset to seed data.'); },
    restoreFromBrowser: function () {
      var snap = getLocalStoreSnapshot();
      return snap && snap.state
        ? postLocalStore('/api/local-store/import', { state: snap.state }, 'Restored clinic data from browser localStorage.')
        : Promise.resolve({ ok: false, reason: 'no_snapshot' });
    }
  };

  function boot() {
    wireMobileDrawer();
    wireDestructiveConfirmations();
    wireGlobalSearchDropdown();
    wireShortcutsAndSync();
    wireSearchPage();
    wireScrollMotion();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
