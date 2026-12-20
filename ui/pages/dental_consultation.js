if (!window.$) {
  window.$ = function (arg) {
    if (typeof arg === 'function') document.addEventListener('DOMContentLoaded', arg);
    var chain = {
      click: function () { return chain; },
      removeClass: function () { return chain; },
      addClass: function () { return chain; },
      attr: function () { return chain; },
      hide: function () { return chain; },
      show: function () { return chain; },
      val: function () { return ''; },
      text: function () { return ''; }
    };
    return chain;
  };
}

(function () {
    'use strict';

    var currentPatient = null;

    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function todayDDMMYYYY() {
      try {
        var iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        var parts = iso.split('-');
        if (parts.length === 3) return parts[2] + '/' + parts[1] + '/' + parts[0];
      } catch (e) {}
      var d = new Date();
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }

    function resolvePatientId() {
      var params = new URLSearchParams(window.location.search);
      var fromUrl = (params.get('patientid') || params.get('patientID') || params.get('PatientID') || '').trim();
      if (fromUrl) return fromUrl;
      var inp = document.getElementById('patientID');
      var val = (inp && inp.value || '').trim();
      if (val && !/^0+$/.test(val)) return val;
      return '';
    }

    function getLayoutMode() {
      if (window.innerWidth >= 1200) return 'desktop';
      if (window.innerWidth >= 768) return 'tablet';
      return 'mobile';
    }

    function isEditableFocusedIn(el) {
      var ae = document.activeElement;
      return Boolean(el && ae && el.contains(ae) && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName));
    }

    function setRailDrawerOpen(open) {
      var railEl = document.getElementById('dcVisitRail');
      var backdrop = document.getElementById('dcVisitRailBackdrop');
      var toggleBtn = document.getElementById('dcRailToggleBtn');
      var isOpen = Boolean(open) && getLayoutMode() === 'tablet';
      if (railEl) railEl.classList.toggle('is-open', isOpen);
      if (backdrop) {
        backdrop.classList.toggle('is-open', isOpen);
        backdrop.setAttribute('aria-hidden', isOpen ? 'false' : 'true');
      }
      if (toggleBtn) toggleBtn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    }

    function updateVisitRailSummary() {
      var sec2 = document.getElementById('section2');
      var sec3 = document.getElementById('section3');
      var sec4 = document.getElementById('section4');
      var procCount = sec2 ? sec2.querySelectorAll('.js-proc-edit').length : 0;
      var rxCount = sec3 ? sec3.querySelectorAll('.js-rx-delete').length : 0;
      var unbilledCount = sec4 ? sec4.querySelectorAll('.js-unbilled-proc-cb:not(:disabled)').length : 0;

      var procBadge = document.getElementById('dcRailProcCount');
      if (procBadge) procBadge.textContent = String(procCount);
      var rxBadge = document.getElementById('dcRailRxCount');
      if (rxBadge) rxBadge.textContent = String(rxCount);

      var toggleBadge = document.getElementById('dcRailToggleBadge');
      if (toggleBadge) {
        var totalItems = procCount + rxCount;
        toggleBadge.textContent = String(totalItems);
        toggleBadge.classList.toggle('d-none', totalItems === 0);
      }

      var dueText = '';
      if (sec4) {
        var dueBadge = sec4.querySelector('[data-billing-badges] .badge-warning, [data-billing-badges] .badge-secondary');
        if (dueBadge) {
          dueText = String(dueBadge.textContent || '').replace(/^Balance Due:\s*/i, 'Due ').trim();
        }
      }
      var billBadge = document.getElementById('dcRailBillSummary');
      if (billBadge) {
        billBadge.textContent = dueText || (unbilledCount > 0 ? (unbilledCount + ' unbilled') : 'Pending');
      }
      var sumEl = document.getElementById('dcRailSummaryText');
      if (sumEl) {
        var parts = [];
        if (procCount > 0) parts.push(procCount + (procCount === 1 ? ' proc' : ' procs'));
        if (unbilledCount > 0) parts.push(unbilledCount + ' unbilled');
        if (rxCount > 0) parts.push(rxCount + ' Rx');
        if (dueText) parts.push(dueText);
        sumEl.textContent = parts.length ? parts.join(' \u00B7 ') : 'Ready to bill';
      }
    }

    function hydrateProcedureCatalog() {
      var dl = document.getElementById('dcProcCatalog');
      var nameInp = document.getElementById('procName');
      var costInp = document.getElementById('procCost');
      if (!dl || !nameInp) return;
      function fill(list) {
        if (!Array.isArray(list) || !list.length) return;
        dl.innerHTML = list.map(function (pr) {
          var costNum = String(pr.cost || '').replace(/[^\d.]/g, '');
          return '<option value="' + esc(pr.name) + '" data-cost="' + esc(costNum) + '">' + esc(pr.name) + (pr.cost ? ' (' + esc(pr.cost) + ')' : '') + '</option>';
        }).join('');
        if (!nameInp.dataset.dcCatalogBound) {
          nameInp.dataset.dcCatalogBound = '1';
          nameInp.addEventListener('input', function () {
            if (!costInp || costInp.value) return;
            var match = qsa('option', dl).find(function (o) { return o.value === nameInp.value; });
            if (match && match.getAttribute('data-cost')) costInp.value = match.getAttribute('data-cost');
          });
        }
      }
      var snap = window.pulseLocalStore && window.pulseLocalStore.getSnapshot && window.pulseLocalStore.getSnapshot();
      var cached = snap && snap.state && snap.state.proceduresMasterList;
      if (Array.isArray(cached) && cached.length) {
        fill(cached);
      } else {
        var req = (window.pulseLocalStore && typeof window.pulseLocalStore.sync === 'function')
          ? window.pulseLocalStore.sync()
          : fetch('/api/local-store', { credentials: 'same-origin' }).then(function (r) { return r.ok ? r.json() : null; });
        req
          .then(function (d) { if (d && d.state) fill(d.state.proceduresMasterList); })
          .catch(function () {});
      }
    }

    function enhanceBillingWithWasm() {
      var sec4 = document.getElementById('section4');
      if (!sec4) return;
      var billForm = sec4.querySelector('form[hx-post="/patient/savebill"]');
      if (billForm) billForm.setAttribute('novalidate', '');
      var rows = qsa('tbody tr[data-cost]', sec4);
      var oldPill = document.getElementById('dcWasmBillingSummary');
      if (oldPill) oldPill.remove();
      if (!rows.length || !window.pulseWasm || typeof window.pulseWasm.batchInvoiceTotals !== 'function') return;

      var items = rows.map(function (tr) {
        var cost = Number(tr.getAttribute('data-cost') || 0) || 0;
        var net = Number(tr.getAttribute('data-total') || cost) || 0;
        return { cost: cost, discount: Math.max(0, cost - net) };
      });
      var sum = window.pulseWasm.batchInvoiceTotals(items);
      var badgeHost = sec4.querySelector('[data-billing-badges]');
      var hdr = badgeHost || sec4.querySelector('.d-flex');
      if (hdr && sum) {
        if (!badgeHost) {
          hdr.classList.add('flex-wrap');
          if (!hdr.style.gap) hdr.style.gap = '8px';
        }
        var pill = document.createElement('span');
        pill.id = 'dcWasmBillingSummary';
        pill.className = 'badge badge-pill badge-info tabular-nums';
        var netFmt = (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function')
          ? window.dentagramCurrency.formatMoney(sum.net || 0)
          : (((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '₹') + Number(sum.net || 0).toLocaleString('en-IN'));
        pill.textContent = sum.count + (sum.count === 1 ? ' item' : ' items') + ' · Net ' + netFmt;
        hdr.appendChild(pill);
      }
    }

    function hydrateConsultationHeader(pid) {
      var cDate = document.getElementById('consultationDate');
      var cId = document.getElementById('consultationID');
      if (cDate && !cDate.value) cDate.value = todayDDMMYYYY();
      if (cId && !cId.value) cId.value = String(Date.now()).slice(-7);

      var chartHref = '/patient/detail?patientid=' + encodeURIComponent(pid);
      var backLink = document.getElementById('dcBackToChart');
      var nameLink = document.getElementById('dcPatientNameLink');
      if (backLink) backLink.href = chartHref;
      if (nameLink) nameLink.href = chartHref;

      Promise.all([
        fetch('/api/patients?q=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { patients: [] }; }).catch(function () { return { patients: [] }; }),
        fetch('/patient/getmedicalconditionlist?patientID=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : []; }).catch(function () { return []; })
      ]).then(function (pair) {
        var res = pair[0];
        var conds = Array.isArray(pair[1]) ? pair[1] : [];
        var p = ((res && res.patients) || []).find(function (pt) { return String(pt.id) === String(pid); }) || null;
        var resolveP = p
          ? Promise.resolve(p)
          : fetch('/patient/editotherinformation?patientID=' + encodeURIComponent(pid) + '&format=json', { headers: { 'Accept': 'application/json' }, credentials: 'same-origin', cache: 'no-store' })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (d) { return (d && d.patient) || null; })
              .catch(function () { return null; });
        return resolveP.then(function (resolvedPatient) {
          p = resolvedPatient;
          if (p) {
            currentPatient = p;
            window.__DC_CURRENT_PATIENT__ = p;
            var av = document.getElementById('dcPatientAvatar');
            if (av) av.textContent = ((p.avatar || (p.firstName || 'P')[0] || 'P')).toUpperCase();
            var fnEl = document.getElementById('PatientFirstName');
            var lnEl = document.getElementById('PatientLastName');
            var fnumEl = document.getElementById('PatientFileNumber');
            if (fnEl) fnEl.textContent = (p.title ? p.title + ' ' : '') + (p.firstName || '') + (p.lastName ? ' ' : '');
            if (lnEl) lnEl.textContent = p.lastName || '';
            if (fnumEl) fnumEl.textContent = p.fileNumber ? (' · #' + p.fileNumber) : '';
            var mobEl = document.getElementById('dcHeaderMobile');
            if (mobEl) mobEl.textContent = p.mobile || '--';
            var addedEl = document.getElementById('dcHeaderAdded');
            if (addedEl) {
              var rawAdded = String(p.addedDate || '').trim();
              var dm = rawAdded.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
              if (dm) {
                var mn = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][parseInt(dm[2], 10) - 1] || dm[2];
                addedEl.textContent = String(parseInt(dm[1], 10)).padStart(2, '0') + ' ' + mn + ' ' + dm[3];
              } else {
                addedEl.textContent = rawAdded || '--';
              }
            }
          }
          var banner = document.getElementById('dcHeaderAllergyBanner');
          if (banner) {
            var names = [];
            var seen = Object.create(null);
            function pushAlert(raw) {
              var clean = String(raw || '').trim();
              if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
              var key = clean.toLowerCase();
              if (seen[key]) return;
              seen[key] = true;
              names.push(clean);
            }
            function addAlertField(val) {
              if (!val) return;
              if (Array.isArray(val)) {
                val.forEach(function (item) {
                  if (item && typeof item === 'object') pushAlert(item.name || item.label || item.title || '');
                  else pushAlert(item);
                });
                return;
              }
              var s = String(val).trim();
              if (!s || /^(none|nil|n\/a|na|no known allergies)$/i.test(s)) return;
              if (s.charAt(0) === '[') {
                try {
                  var parsed = JSON.parse(s);
                  if (Array.isArray(parsed)) {
                    addAlertField(parsed);
                    return;
                  }
                } catch (e) {
                  s = s.replace(/^\[|\]$/g, '').replace(/"/g, '');
                }
              }
              s.split(/[,;\n]+/).forEach(pushAlert);
            }
            conds.forEach(function (c) { if (c && c.name) pushAlert(c.name); });
            [p && p.allergies, p && p.medicalAlerts, p && p.medicalHistory, p && p.medicalConditions].forEach(addAlertField);
            if (!names.length) {
              banner.className = 'ui-alert-pill-clear';
              banner.removeAttribute('data-rx-allergies');
              banner.innerHTML = '<i class="fas fa-shield-alt" aria-hidden="true"></i> No known allergies';
            } else {
              var hasCrit = conds.some(function (c) { return /high|critical|severe/i.test(String(c.alertLevel || '')); })
                || names.some(function (n) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl/i.test(String(n)); });
              banner.className = hasCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high';
              banner.setAttribute('data-rx-allergies', JSON.stringify(names));
              banner.innerHTML = '<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ' + esc(names.join(', '));
            }
          }
        });
      });
    }

    var dcActiveDialogReload = null;
    var dcModalDelegated = false;

    function ensureDcModalDelegation() {
      if (dcModalDelegated) return;
      var bodyEl = document.getElementById('dcClinicalModalBody');
      if (!bodyEl) return;
      dcModalDelegated = true;
      bodyEl.addEventListener('click', function (e) {
        var delBtn = e.target && e.target.closest ? e.target.closest('.js-arch-note-delete') : null;
        if (!delBtn || delBtn.disabled) return;
        var noteId = delBtn.getAttribute('data-note-id') || '';
        var arch = delBtn.getAttribute('data-arch') || '';
        var cid = delBtn.getAttribute('data-consultation-id') || '';
        var pid = delBtn.getAttribute('data-patient-id') || resolvePatientId();
        if (!noteId) return;
        var runDel = function () {
          delBtn.disabled = true;
          fetch('/dental/deletearchnote', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: noteId, patientId: pid, arch: arch, consultationId: cid })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          }).then(function (res) {
            if (!res.ok || (res.data && res.data.ok === false)) {
              throw new Error((res.data && res.data.error) || 'Could not delete arch note.');
            }
            var msg = (res.data && res.data.message) || ((arch || 'Arch') + ' note deleted.');
            if (window.dentagramSync) window.dentagramSync.notify('clinical');
            if (typeof dcActiveDialogReload === 'function') dcActiveDialogReload(msg);
          }).catch(function (err) {
            var emsg = (err && err.message) || 'Could not delete arch note.';
            var fb = bodyEl.querySelector('.ui-clinical-feedback');
            if (fb) {
              fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
              fb.textContent = emsg;
            } else if (window.uiNotify) {
              window.uiNotify(emsg, 'error');
            }
            if (document.contains(delBtn)) delBtn.disabled = false;
          });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Delete ' + (arch || 'Arch') + ' Note',
            message: 'Permanently delete this saved arch note?',
            confirmLabel: 'Delete',
            danger: true
          }).then(function (ok) { if (ok) runDel(); });
        } else {
          runDel();
        }
      });
    }

    function openClinicalDialog(title, url, opener, prefillTeeth) {
      ensureDcModalDelegation();
      var titleEl = document.getElementById('dcClinicalModalTitle');
      var bodyEl = document.getElementById('dcClinicalModalBody');
      if (titleEl) titleEl.textContent = title;
      if (bodyEl) bodyEl.innerHTML = '<div class="p-3 text-muted small">Loading...</div>';
      if (window.uiOpenModal) window.uiOpenModal('#dcClinicalModal', opener);

      function loadDialogBody(savedMessage) {
        fetch(url + (url.indexOf('?') !== -1 ? '&' : '?') + '_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            if (!bodyEl) return;
            bodyEl.innerHTML = html;
            if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
              window.dentagramFileUploader.initAll(bodyEl);
            }
            if (prefillTeeth) {
              var tInput = bodyEl.querySelector('input[name="teeth"]');
              if (tInput && !tInput.value.trim()) tInput.value = prefillTeeth;
            }
            if (savedMessage) {
              var fb = bodyEl.querySelector('.ui-clinical-feedback');
              if (fb) {
                fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
                fb.textContent = savedMessage;
              }
            }
            var form = bodyEl.querySelector('form');
            if (form) {
              form.addEventListener('ui:clinical-saved', function (ev) {
                var activePid = resolvePatientId();
                if (activePid) hydrateConsultationHeader(activePid);
                ['section2', 'section3', 'section4'].forEach(function (sid) {
                  var pane = document.getElementById(sid);
                  if (pane) pane.removeAttribute('data-dc-ssr-fresh');
                });
                var rxTab = document.getElementById('tab3');
                if (rxTab && rxTab.classList.contains('active')) activateTab(rxTab);
                loadDialogBody((ev && ev.detail && ev.detail.message) || 'Saved to clinic record.');
              });
            }
          }).catch(function () {
            if (bodyEl) bodyEl.innerHTML = '<div class="alert alert-danger m-0">Unable to load clinical dialog.</div>';
          });
      }
      dcActiveDialogReload = loadDialogBody;
      loadDialogBody('');
    }
    window.dcOpenClinicalDialog = openClinicalDialog;

    function hydrateRailPane(target) {
      if (!target) return;
      if (window.htmx) window.htmx.process(target);
      if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
        window.dentagramFileUploader.initAll(target);
      }
      if (target.id === 'section2') hydrateProcedureCatalog();
      if (target.id === 'section4') {
        enhanceBillingWithWasm();
        if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(target);
      }
      if (target.id === 'section7') {
        var xrayForm = target.querySelector('form');
        if (xrayForm) {
          xrayForm.addEventListener('ui:clinical-saved', function () {
            var t7 = document.getElementById('tab7');
            if (t7) activateTab(t7);
          });
        }
      }
      updateVisitRailSummary();
    }

    function preloadVisitRail() {
      var pid = resolvePatientId();
      if (!pid || getLayoutMode() === 'mobile') return;
      var items = [
        { sel: '#section2', url: '/dental/procedures' },
        { sel: '#section3', url: '/dental/prescriptionremedies' },
        { sel: '#section4', url: '/dental/billing' }
      ];
      items.forEach(function (item) {
        var pane = document.querySelector(item.sel);
        if (!pane) return;
        if (pane.innerHTML.trim()) {
          if (item.sel === '#section2') hydrateProcedureCatalog();
          if (item.sel === '#section4') {
            enhanceBillingWithWasm();
            if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(pane);
          }
          updateVisitRailSummary();
          return;
        }
        fetch(item.url + '?patientid=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            if (!html || isEditableFocusedIn(pane) || pane.innerHTML.trim()) return;
            pane.innerHTML = html;
            hydrateRailPane(pane);
          }).catch(function () {});
      });
    }

    function showAllRailCards() {
      ['2', '3', '4'].forEach(function (n) {
        var card = document.getElementById('dcRailCard' + n);
        if (card) card.classList.remove('d-none');
        var pane = document.getElementById('section' + n);
        if (pane) {
          pane.classList.remove('d-none');
          pane.classList.add('active', 'show');
        }
      });
    }

    function focusRailCard(targetSel) {
      var num = targetSel.replace('#section', '');
      var card = document.getElementById('dcRailCard' + num);
      if (card) {
        card.open = true;
        try { card.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_e) {}
      }
    }

    function activateTab(tabEl) {
      if (!tabEl) return;
      var targetSel = tabEl.getAttribute('href');
      var url = tabEl.getAttribute('data-dc-url');
      var pid = resolvePatientId();
      var mode = getLayoutMode();
      var isRailTab = targetSel === '#section2' || targetSel === '#section3' || targetSel === '#section4';
      var isChartTab = targetSel === '#section1';
      var isFullTab = targetSel === '#section5' || targetSel === '#section6' || targetSel === '#section7';

      qsa('.tsTabs', document.getElementById('tabs1')).forEach(function (t) {
        var on = t === tabEl;
        t.classList.toggle('active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });

      var splitEl = document.getElementById('dcSplitLayout');
      var railEl = document.getElementById('dcVisitRail');
      var chartPane = document.getElementById('section1');

      if (mode === 'desktop' && splitEl && railEl) {
        setRailDrawerOpen(false);
        splitEl.classList.toggle('is-full-mode', isFullTab);
        if (chartPane) {
          var showChart = isChartTab || isRailTab;
          chartPane.classList.toggle('active', showChart);
          chartPane.classList.toggle('show', showChart);
          chartPane.classList.toggle('d-none', !showChart);
        }
        railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) {
          showAllRailCards();
          if (isRailTab) {
            railEl.dataset.activePane = targetSel;
            focusRailCard(targetSel);
          }
        }
        ['#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
      } else if (mode === 'tablet' && splitEl && railEl) {
        splitEl.classList.remove('is-full-mode');
        if (chartPane) {
          var showChartTab = isChartTab || isRailTab;
          chartPane.classList.toggle('active', showChartTab);
          chartPane.classList.toggle('show', showChartTab);
          chartPane.classList.toggle('d-none', !showChartTab);
        }
        railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) {
          showAllRailCards();
          if (isRailTab) {
            railEl.dataset.activePane = targetSel;
            setRailDrawerOpen(true);
            focusRailCard(targetSel);
          } else {
            setRailDrawerOpen(false);
          }
        } else {
          setRailDrawerOpen(false);
        }
        ['#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
      } else {
        setRailDrawerOpen(false);
        if (splitEl) splitEl.classList.remove('is-full-mode');
        if (railEl) railEl.classList.toggle('d-none', !isRailTab);
        if (chartPane) {
          chartPane.classList.toggle('active', isChartTab);
          chartPane.classList.toggle('show', isChartTab);
          chartPane.classList.toggle('d-none', !isChartTab);
        }
        ['2', '3', '4'].forEach(function (n) {
          var card = document.getElementById('dcRailCard' + n);
          var pane = document.getElementById('section' + n);
          var show = ('#section' + n) === targetSel;
          if (card) {
            card.classList.toggle('d-none', !show);
            if (show) card.open = true;
          }
          if (pane) {
            pane.classList.toggle('active', show);
            pane.classList.toggle('show', show);
            pane.classList.toggle('d-none', !show);
          }
        });
        ['#section5', '#section6', '#section7'].forEach(function (sel) {
          var pane = document.querySelector(sel);
          if (!pane) return;
          var show = sel === targetSel;
          pane.classList.toggle('active', show);
          pane.classList.toggle('show', show);
          pane.classList.toggle('d-none', !show);
        });
      }

      if (url && targetSel && pid) {
        var existingTarget = document.querySelector(targetSel);
        var isStaticFirstSwitch = existingTarget && existingTarget.getAttribute('data-dc-ssr-fresh') === '1' && (targetSel === '#section2' || targetSel === '#section3');
        if (isStaticFirstSwitch) {
          existingTarget.removeAttribute('data-dc-ssr-fresh');
          if (targetSel === '#section2') hydrateProcedureCatalog();
          if (targetSel === '#section4') enhanceBillingWithWasm();
          updateVisitRailSummary();
          return;
        }
        fetch(url + '?patientid=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            var target = document.querySelector(targetSel);
            if (target) {
              if (isEditableFocusedIn(target)) return;
              target.innerHTML = html;
              hydrateRailPane(target);
            }
          }).catch(function () {});
      } else if (targetSel === '#section2') {
        hydrateProcedureCatalog();
      } else if (targetSel === '#section4') {
        enhanceBillingWithWasm();
        updateVisitRailSummary();
      }
    }

    function syncRailResponsiveLayout() {
      var activeTab = document.querySelector('#tabs1 .tsTabs.active') || document.getElementById('tab1');
      if (!activeTab) return;
      var targetSel = activeTab.getAttribute('href') || '#section1';
      var isRailTab = targetSel === '#section2' || targetSel === '#section3' || targetSel === '#section4';
      var isFullTab = targetSel === '#section5' || targetSel === '#section6' || targetSel === '#section7';
      var mode = getLayoutMode();
      var splitEl = document.getElementById('dcSplitLayout');
      var railEl = document.getElementById('dcVisitRail');
      var chartPane = document.getElementById('section1');

      if (mode === 'desktop') {
        setRailDrawerOpen(false);
        if (splitEl) splitEl.classList.toggle('is-full-mode', isFullTab);
        if (chartPane) chartPane.classList.toggle('d-none', isFullTab);
        if (railEl) railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) showAllRailCards();
        preloadVisitRail();
      } else if (mode === 'tablet') {
        if (splitEl) splitEl.classList.remove('is-full-mode');
        if (chartPane) chartPane.classList.toggle('d-none', isFullTab);
        if (railEl) railEl.classList.toggle('d-none', isFullTab);
        if (!isFullTab) showAllRailCards();
        preloadVisitRail();
      } else {
        setRailDrawerOpen(false);
        if (splitEl) splitEl.classList.remove('is-full-mode');
        if (chartPane) chartPane.classList.toggle('d-none', targetSel !== '#section1');
        if (railEl) railEl.classList.toggle('d-none', !isRailTab);
        ['2', '3', '4'].forEach(function (n) {
          var card = document.getElementById('dcRailCard' + n);
          var show = ('#section' + n) === targetSel;
          if (card) {
            card.classList.toggle('d-none', !show);
            if (show) card.open = true;
          }
        });
      }
    }

    document.addEventListener('click', function (ev) {
      var fuChip = ev.target && ev.target.closest ? ev.target.closest('.js-dc-fu-preset') : null;
      if (fuChip) {
        var fInp = document.getElementById('followDate');
        if (fInp) {
          var istIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          var parts = istIso.split('-').map(Number);
          var dt = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
          var dAdd = Number(fuChip.getAttribute('data-fu-days') || 0);
          var mAdd = Number(fuChip.getAttribute('data-fu-months') || 0);
          if (dAdd) dt.setUTCDate(dt.getUTCDate() + dAdd);
          if (mAdd) dt.setUTCMonth(dt.getUTCMonth() + mAdd);
          fInp.value = String(dt.getUTCDate()).padStart(2, '0') + '/' + String(dt.getUTCMonth() + 1).padStart(2, '0') + '/' + dt.getUTCFullYear();
          fInp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return;
      }
      var procChip = ev.target && ev.target.closest ? ev.target.closest('.js-proc-quick-chip') : null;
      if (procChip) {
        var pNameInp = document.getElementById('procName');
        var pCostInp = document.getElementById('procCost');
        var pToothInp = document.getElementById('procTooth');
        if (pNameInp) pNameInp.value = procChip.getAttribute('data-proc-name') || '';
        if (pCostInp) pCostInp.value = procChip.getAttribute('data-proc-cost') || '';
        if (pToothInp && !pToothInp.value) {
          var selTeeth = qsa('#desktopDentalChart .tooth[aria-pressed="true"], #mobileDentalChart .tooth[aria-pressed="true"]')
            .map(function (el) { return el.getAttribute('data-tooth') || ''; })
            .filter(Boolean);
          if (selTeeth.length) pToothInp.value = Array.from(new Set(selTeeth)).join(',');
        }
        if (pNameInp) pNameInp.focus();
      }
    });

    document.addEventListener('DOMContentLoaded', function () {
      var workspace = document.getElementById('dcWorkspace');
      if (!workspace) return;
      var pid = resolvePatientId();
      if (!pid) {
        workspace.classList.add('d-none');
        var emp = document.getElementById('dcEmptyState');
        if (emp) {
          emp.classList.remove('d-none');
          emp.innerHTML =
            '<div class="ui-empty-state" role="status">' +
              '<p class="ui-empty-state-title">Select a patient before starting chairside charting</p>' +
              '<p class="ui-empty-state-desc">Open Patient Search or register a patient first to launch Dental Consultation.</p>' +
              '<div class="ui-empty-state-actions">' +
                '<a href="/home/search" class="btn btn-sm btn-primary">Open Patient Search</a>' +
                '<a href="/home/index#quickAdd" class="btn btn-sm btn-outline-secondary">Register Patient</a>' +
              '</div>' +
            '</div>';
        }
        return;
      }

      hydrateConsultationHeader(pid);
      ['section2', 'section3'].forEach(function (sid) {
        var el = document.getElementById(sid);
        if (el && el.children.length > 0) el.setAttribute('data-dc-ssr-fresh', '1');
      });
      hydrateProcedureCatalog();
      enhanceBillingWithWasm();
      updateVisitRailSummary();

      var headerCard = document.getElementById('dcHeaderCard');
      if (headerCard) {
        var headerScrolled = false;
        var syncHeaderScroll = function () {
          var y = window.scrollY || 0;
          if (!headerScrolled && y > 140) headerScrolled = true;
          else if (headerScrolled && y < 32) headerScrolled = false;
          headerCard.classList.toggle('is-scrolled', headerScrolled);
        };
        syncHeaderScroll();
        window.addEventListener('scroll', syncHeaderScroll, { passive: true });
      }

      var railToggleBtn = document.getElementById('dcRailToggleBtn');
      var railCloseBtn = document.getElementById('dcRailCloseBtn');
      var railBackdrop = document.getElementById('dcVisitRailBackdrop');
      if (railToggleBtn) {
        railToggleBtn.addEventListener('click', function () {
          var railEl = document.getElementById('dcVisitRail');
          var nextOpen = !(railEl && railEl.classList.contains('is-open'));
          setRailDrawerOpen(nextOpen);
          if (nextOpen) {
            preloadVisitRail();
            if (railCloseBtn) {
              setTimeout(function () { try { railCloseBtn.focus(); } catch (_e) {} }, 60);
            }
          }
        });
      }
      if (railCloseBtn) {
        railCloseBtn.addEventListener('click', function () {
          setRailDrawerOpen(false);
          if (railToggleBtn) { try { railToggleBtn.focus(); } catch (_e) {} }
        });
      }
      if (railBackdrop) {
        railBackdrop.addEventListener('click', function () { setRailDrawerOpen(false); });
      }

      var railJumpBtn = document.getElementById('dcRailJumpBillingBtn');
      if (railJumpBtn) {
        railJumpBtn.addEventListener('click', function () {
          if (getLayoutMode() === 'tablet') setRailDrawerOpen(true);
          var card4 = document.getElementById('dcRailCard4');
          if (card4) card4.open = true;
          var sec4 = document.getElementById('section4');
          if (card4) {
            try { card4.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_e) {}
          }
          if (sec4) {
            var firstInp = sec4.querySelector('input:not([type="hidden"]):not([disabled])');
            if (firstInp) { try { firstInp.focus(); } catch (_e) {} }
          }
        });
      }
      var railCompleteBtn = document.getElementById('dcRailCompleteBtn');
      if (railCompleteBtn) {
        railCompleteBtn.addEventListener('click', function () {
          var mainBtn = document.getElementById('completeConsultation');
          if (mainBtn && !mainBtn.disabled) mainBtn.click();
        });
      }

      var tabBar = document.getElementById('tabs1');
      if (tabBar) {
        tabBar.addEventListener('click', function (e) {
          var link = e.target && e.target.closest ? e.target.closest('.tsTabs') : null;
          if (!link) return;
          e.preventDefault();
          e.stopImmediatePropagation();
          activateTab(link);
        });
      }
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          var railEl = document.getElementById('dcVisitRail');
          if (railEl && railEl.classList.contains('is-open')) {
            e.preventDefault();
            setRailDrawerOpen(false);
            if (railToggleBtn) { try { railToggleBtn.focus(); } catch (_e) {} }
            return;
          }
        }
        if (!e.altKey || e.ctrlKey || e.metaKey) return;
        var tgt = e.target;
        if (tgt && /^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName)) return;
        var n = parseInt(e.key, 10);
        if (n >= 1 && n <= 5) {
          var t = document.getElementById('tab' + n);
          if (t) { e.preventDefault(); activateTab(t); }
        }
      });

      function refreshConsultBillingPane() {
        var curPid = resolvePatientId();
        var sec4 = document.getElementById('section4');
        if (!curPid || !sec4) return;
        fetch('/dental/billing?patientid=' + encodeURIComponent(curPid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            if (!html || !sec4 || isEditableFocusedIn(sec4)) return;
            sec4.innerHTML = html;
            if (window.htmx) window.htmx.process(sec4);
            enhanceBillingWithWasm();
            if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(sec4);
            updateVisitRailSummary();
          }).catch(function () {});
      }
      window.dcRefreshBillingPane = refreshConsultBillingPane;

      document.body.addEventListener('htmx:afterSwap', function (evt) {
        var tid = evt.detail && evt.detail.target && evt.detail.target.id;
        if (tid === 'section2') {
          hydrateProcedureCatalog();
          refreshConsultBillingPane();
          updateVisitRailSummary();
        } else if (tid === 'section3') {
          updateVisitRailSummary();
        } else if (tid === 'section4') {
          enhanceBillingWithWasm();
          if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(evt.detail.target);
          updateVisitRailSummary();
        }
      });
      window.dcActivateTabById = function (tabId) {
        var t = document.getElementById(tabId);
        if (t) activateTab(t);
      };

      var medCondBtn = document.getElementById('medicalConditions');
      if (medCondBtn) {
        medCondBtn.addEventListener('click', function (e) {
          openClinicalDialog('Medical History & Allergies', '/patient/editotherinformation?patientID=' + encodeURIComponent(pid), e.currentTarget);
        });
      }

      var vitalsBtn = document.getElementById('dcBtnVitals');
      if (vitalsBtn) {
        vitalsBtn.addEventListener('click', function (e) {
          openClinicalDialog('Patient Vitals', '/patient/addpatientvitals1?patientID=' + encodeURIComponent(pid), e.currentTarget);
        });
      }

      var xraysBtn = document.getElementById('dcBtnXrays');
      if (xraysBtn) {
        xraysBtn.addEventListener('click', function () {
          var t7 = document.getElementById('tab7');
          if (t7) {
            activateTab(t7);
            try { t7.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); } catch (_e) {}
          }
        });
      }

      document.addEventListener('dentagram:files-updated', function () {
        var t7 = document.getElementById('tab7');
        if (t7 && t7.classList.contains('active')) activateTab(t7);
      });

      var schedBtn = document.getElementById('scheduleAppointmentTop');
      if (schedBtn) {
        schedBtn.addEventListener('click', function () {
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({ patientId: pid, patientName: currentPatient ? currentPatient.fullName : '' });
          }
        });
      }

      var completeBtn = document.getElementById('completeConsultation');
      if (completeBtn) {
        var peakBar = document.getElementById('dcPeakEndBar');
        var peakUndoBtn = document.getElementById('dcPeakUndo');
        var peakPrintBtn = document.getElementById('dcPeakPrintRx');
        var peakReceiptBtn = document.getElementById('dcPeakReceipt');
        var peakRecallBtn = document.getElementById('dcPeakBookRecall');
        var peakWaLink = document.getElementById('dcPeakWhatsApp');
        var peakNextLink = document.getElementById('dcPeakNextPatient');
        if (peakPrintBtn) peakPrintBtn.addEventListener('click', function () { var t5 = document.getElementById('tab5'); if (t5) activateTab(t5); setTimeout(function () { try { window.print(); } catch (_e) {} }, 250); });
        if (peakReceiptBtn) peakReceiptBtn.addEventListener('click', function () { var t4 = document.getElementById('tab4'); if (t4) activateTab(t4); });
        if (peakRecallBtn) {
          peakRecallBtn.addEventListener('click', function () {
            var d = new Date(Date.now() + 7 * 86400000);
            var ddmm = String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
            var fuInp = document.getElementById('followDate');
            if (window.uiOpenQuickBook) {
              window.uiOpenQuickBook({ patientId: pid, patientName: currentPatient ? currentPatient.fullName : '', date: (fuInp && fuInp.value.trim()) || ddmm });
            }
          });
        }

        completeBtn.addEventListener('click', function () {
          var btn = this;
          var fDate = (document.getElementById('followDate') || {}).value || '';
          var cid = (document.getElementById('consultationID') || {}).value || String(Date.now());
          var cDate = (document.getElementById('consultationDate') || {}).value || todayDDMMYYYY();
          var urlParams = new URLSearchParams(window.location.search);
          var apptIdParam = (urlParams.get('appointmentid') || urlParams.get('appointmentID') || '').trim();
          var undone = false;

          var showPeakBar = function (nextPatient) {
            if (!peakBar) return;
            peakBar.classList.remove('d-none');
            peakBar.classList.add('d-flex');
            if (peakWaLink) {
              var mob = currentPatient ? String(currentPatient.mobile || '').replace(/\D/g, '') : '';
              var waPhone = mob.length === 10 ? ('91' + mob) : mob;
              var msg = 'Thank you for visiting ' + ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic') + (fDate ? ('. Your follow-up is scheduled for ' + fDate + '.') : '.');
              peakWaLink.href = 'https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(msg);
            }
            if (peakNextLink) {
              if (nextPatient && nextPatient.id) {
                peakNextLink.href = '/dental/consultation?patientid=' + encodeURIComponent(String(nextPatient.id));
                peakNextLink.textContent = 'Next Patient: ' + String(nextPatient.name || 'Patient') + ' \u2192';
                peakNextLink.classList.remove('d-none');
              } else {
                peakNextLink.classList.add('d-none');
              }
            }
          };

          var doComplete = function () {
            if (undone) return;
            btn.disabled = true;
            Promise.resolve(typeof window.dcFlushExamIfDirty === 'function' ? window.dcFlushExamIfDirty() : null)
              .catch(function () {})
              .then(function () {
                return fetch('/dental/completeconsultation', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({
                    consultationID: cid,
                    patientID: pid,
                    appointmentID: apptIdParam || undefined,
                    consultationDate: cDate,
                    followupDate: fDate,
                    selectChart: (document.getElementById('selectChart') || {}).value || 'adult'
                  })
                });
              }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            }).then(function (wrap) {
              if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                var cErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not complete consultation.'));
                cErr.status = wrap.status || 400;
                throw cErr;
              }
              btn.innerHTML = '<i class="fas fa-check mr-1" aria-hidden="true"></i>Completed';
              btn.classList.remove('btn-primary');
              btn.classList.add('btn-success');
              if (peakUndoBtn) peakUndoBtn.classList.add('d-none');
              if (window.dentagramSync) window.dentagramSync.notify('consultation');
              if (window.pulseLocalStore) window.pulseLocalStore.sync(true);
              showPeakBar(wrap.data && wrap.data.nextPatient);
              var histTab = document.getElementById('tab6');
              if (histTab && histTab.classList.contains('active')) activateTab(histTab);
            }).catch(function (err) {
              btn.disabled = false;
              if (err && err.status === 401) {
                if (window.uiNotify) window.uiNotify('Session expired. Sign in in a new tab to preserve your consultation draft, then retry.', 'error');
                return;
              }
              var msg = window.uiFormatFriendlyError
                ? window.uiFormatFriendlyError(err, 'Could not complete consultation.')
                : ((err && err.message) || 'Could not complete consultation.');
              if (window.uiNotify) window.uiNotify(msg, 'error');
            });
          };

          var resetBtn = function () {
            undone = true;
            btn.disabled = false;
            btn.innerHTML = '<i class="fas fa-check-circle mr-1" aria-hidden="true"></i>Complete Consultation';
            btn.classList.add('btn-primary');
            btn.classList.remove('btn-success');
            if (peakBar) { peakBar.classList.add('d-none'); peakBar.classList.remove('d-flex'); }
            if (peakUndoBtn) peakUndoBtn.classList.add('d-none');
            if (peakNextLink) peakNextLink.classList.add('d-none');
          };

          btn.innerHTML = '<i class="fas fa-check mr-1" aria-hidden="true"></i>Saving...';
          showPeakBar(null);
          if (peakUndoBtn) {
            peakUndoBtn.classList.remove('d-none');
            peakUndoBtn._dcFallbackReset = resetBtn;
            if (!peakUndoBtn.dataset.dcUndoBound) {
              peakUndoBtn.dataset.dcUndoBound = '1';
              peakUndoBtn.addEventListener('click', function () {
                if (peakUndoBtn.dataset.uiUndoBound === '1') return;
                if (typeof peakUndoBtn._dcFallbackReset === 'function') peakUndoBtn._dcFallbackReset();
              });
            }
          }
          if (typeof window.showToast === 'function') {
            window.showToast('Consultation completed & cloud synced.', {
              variant: 'success',
              actionLabel: 'Undo',
              durationMs: 8000,
              onAction: resetBtn,
              onCommit: doComplete
            });
          } else {
            doComplete();
          }
        });
      }

      syncRailResponsiveLayout();
      var resizeTimer = null;
      window.addEventListener('resize', function () {
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(syncRailResponsiveLayout, 100);
      });
    });
  })();
