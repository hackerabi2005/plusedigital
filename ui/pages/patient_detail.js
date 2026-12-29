(function () {
    'use strict';

    var currentPatient = null;
    var currentPatientConditions = [];
    var activePrimaryTab = 'timeline';
    var activeFilter = 'all';
    var viewMode = 'board';
    var loadedTimelineSource = 'all';
    var pdInlineReload = null;

    function qs(sel, root) { return (root || document).querySelector(sel); }
    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function esc(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function swapHtml(el, html) {
      if (!el) return;
      if (typeof window.uiSwapHtml === 'function') {
        window.uiSwapHtml(el, html);
      } else {
        el.innerHTML = html;
        if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
      }
    }
    function openPdDrawer(title, opener) {
      var modal = document.getElementById('pdActionModal');
      var titleEl = document.getElementById('pdActionModalTitle');
      if (titleEl && title) titleEl.textContent = title;
      if (modal) modal.classList.add('ui-drawer');
      if (window.uiOpenModal && modal) window.uiOpenModal(modal, opener);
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

    function getCurSymbol() {
      return (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '₹';
    }
    function getCurCode() {
      return (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency) || 'INR';
    }
    function formatINR(n) {
      if (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function') {
        return window.dentagramCurrency.formatMoney(n);
      }
      if (window.uiFormatINR) return window.uiFormatINR(n);
      var num = Number(n);
      var sym = getCurSymbol();
      if (!Number.isFinite(num)) return sym + '0';
      var r = Math.round((num + Number.EPSILON) * 100) / 100;
      var isWhole = Math.abs(r - Math.trunc(r)) < 1e-9;
      var loc = getCurCode() === 'INR' ? 'en-IN' : 'en-US';
      return sym + r.toLocaleString(loc, isWhole ? { maximumFractionDigits: 0 } : { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    }

    function hydrateHeaderSummary(p) {
      currentPatient = p;
      window.__PD_CURRENT_PATIENT__ = p;
      var pid = p ? String(p.id) : '';
      var inp = document.getElementById('patientID');
      if (inp && pid) inp.value = pid;

      var fullName = p ? String(p.fullName || ((p.title || '') + ' ' + (p.firstName || '') + ' ' + (p.lastName || '')).trim()) : 'Patient';
      var avatarEl = document.getElementById('pdPatientAvatar');
      if (avatarEl && p) avatarEl.textContent = ((p.avatar || (p.firstName || 'P')[0] || 'P')).toUpperCase();
      var fnEl = document.getElementById('PatientFirstName');
      var lnEl = document.getElementById('PatientLastName');
      var fileEl = document.getElementById('PatientFileNumber');
      var ageGenEl = document.getElementById('pdHeaderAgeGender');
      if (fnEl && p) fnEl.textContent = (p.title ? p.title + ' ' : '') + (p.firstName || '') + (p.lastName ? ' ' : '');
      if (lnEl && p) lnEl.textContent = p.lastName || '';
      if (fileEl && p) fileEl.textContent = p.fileNumber ? (' · #' + p.fileNumber) : '';
      if (ageGenEl && p) {
        var ageNum = null;
        var rawDob = String(p.dob || '').trim();
        if (rawDob) {
          var yr = 0, mo = 0, dy = 0;
          var isoM = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          var dmyM = rawDob.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
          if (isoM) { yr = Number(isoM[1]); mo = Number(isoM[2]); dy = Number(isoM[3]); }
          else if (dmyM) { dy = Number(dmyM[1]); mo = Number(dmyM[2]); yr = Number(dmyM[3]); }
          if (yr >= 1900 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
            var bd = new Date(yr, mo - 1, dy);
            var nowD = new Date();
            if (!isNaN(bd.getTime()) && bd.getFullYear() === yr && bd.getMonth() === mo - 1 && bd.getDate() === dy && bd.getTime() <= nowD.getTime()) {
              var yrs = nowD.getFullYear() - bd.getFullYear();
              var mDiff = nowD.getMonth() - bd.getMonth();
              if (mDiff < 0 || (mDiff === 0 && nowD.getDate() < bd.getDate())) yrs -= 1;
              ageNum = Math.max(0, yrs);
            }
          }
        }
        if (ageNum === null && p.age !== undefined && p.age !== null && String(p.age).trim() !== '' && Number.isFinite(Number(p.age))) {
          ageNum = Math.max(0, Math.floor(Number(p.age)));
        }
        var gRaw = String(p.gender || '').trim().toLowerCase();
        var gShort = (gRaw === '2' || gRaw === 'female' || gRaw === 'f') ? 'F' : ((gRaw === '1' || gRaw === 'male' || gRaw === 'm') ? 'M' : ((gRaw === '3' || gRaw === 'other' || gRaw === 'o') ? 'Other' : ''));
        var demoParts = [];
        if (ageNum !== null) demoParts.push(ageNum + 'y');
        if (gShort) demoParts.push(gShort);
        ageGenEl.textContent = demoParts.length ? (' · ' + demoParts.join(' · ')) : '';
      }
      var mobEl = document.getElementById('pdHeaderMobile');
      if (mobEl && p) mobEl.textContent = p.mobile || '--';
      var locEl = document.getElementById('pdHeaderLocation');
      if (locEl && p) locEl.textContent = p.locationName || '--';

      if (pid) {
        ['ListItemStartConsultation', 'mobileStartConsultationBtn'].forEach(function (id) {
          var a = document.getElementById(id);
          if (a) a.href = '/dental/consultation?patientid=' + encodeURIComponent(pid);
        });
        var commA = document.getElementById('ListItemPatientComm');
        if (commA) commA.href = '/patient/patientcommunication?PatientID=' + encodeURIComponent(pid);
      }

      var deactBtn = document.getElementById('btnDeactivatePatientAction');
      var deactLbl = document.getElementById('pdDeactivateLabel');
      if (deactBtn && deactLbl && p) {
        var isActive = p.active !== false;
        deactBtn.setAttribute('data-active', isActive ? 'true' : 'false');
        deactLbl.textContent = isActive ? 'Deactivate Patient' : 'Reactivate Patient';
        deactBtn.classList.toggle('btn-outline-danger', isActive);
        deactBtn.classList.toggle('btn-outline-success', !isActive);
      }

      if (pid) {
        fetch('/patient/getaddbill?patientID=' + encodeURIComponent(pid) + '&format=json', {
          headers: { 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store'
        }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
          var pendingEl = document.getElementById('pdHeaderPending');
          var glyphEl = document.getElementById('pdHeaderCurrencyGlyph');
          if (glyphEl) {
            glyphEl.textContent = (typeof window.uiCurrencySymbol === 'function')
              ? window.uiCurrencySymbol()
              : getCurSymbol();
          }
          if (!pendingEl || !d) return;
          var amt = d.pending;
          if (window.pulseWasm && typeof window.pulseWasm.pendingBalance === 'function' && Array.isArray(d.bills)) {
            amt = window.pulseWasm.pendingBalance(d.bills);
          }
          pendingEl.textContent = formatINR(amt || 0);
        }).catch(function (err) {
          console.warn('Pending balance load failed:', err);
        });

        fetch('/patient/getmedicalconditionlist?patientID=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : []; })
          .then(function (conds) {
            var banner = document.getElementById('pdHeaderAllergyBanner');
            if (!banner) return;
            var list = Array.isArray(conds) ? conds : [];
            currentPatientConditions = list;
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
            list.forEach(function (c) { if (c && c.name) pushAlert(c.name); });
            [p && p.allergies, p && p.medicalAlerts, p && p.medicalHistory, p && p.medicalConditions].forEach(addAlertField);
            if (!names.length) {
              banner.className = 'ui-alert-pill-clear';
              banner.removeAttribute('data-rx-allergies');
              banner.innerHTML = '<i class="fas fa-shield-alt" aria-hidden="true"></i> No known allergies';
              return;
            }
            var hasCrit = list.some(function (c) { return /high|critical|severe/i.test(String(c.alertLevel || '')); })
              || names.some(function (n) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl/i.test(String(n)); });
            banner.className = hasCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high';
            banner.setAttribute('data-rx-allergies', JSON.stringify(names));
            banner.innerHTML = '<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ' + esc(names.join(', '));
          }).catch(function (err) {
            console.warn('Allergy conditions load failed:', err);
          });
      }
    }

    function applyTimelineFilter() {
      var host = document.getElementById('divid');
      if (!host) return;
      if (loadedTimelineSource === 'files') return;
      var oldEmpty = document.getElementById('pdFilterEmptyState');
      if (oldEmpty) oldEmpty.remove();
      if (viewMode === 'table') {
        var tableRows = qsa('#pdTableViewTable tbody tr[data-category]', host);
        if (!tableRows.length) return;
        var visTable = 0;
        tableRows.forEach(function (tr) {
          var cat = String(tr.getAttribute('data-category') || '').toLowerCase();
          var ok = activeFilter === 'all' || cat === activeFilter;
          tr.style.display = ok ? '' : 'none';
          if (ok) visTable += 1;
        });
        var tblCard = host.querySelector('.card');
        if (tblCard) tblCard.style.display = visTable ? '' : 'none';
        if (!visTable) {
          var emptyLblT = activeFilter === 'consultation'
            ? 'consultations or dental notes'
            : (activeFilter === 'appointment'
                ? 'appointments'
                : (activeFilter === 'billing'
                    ? 'billing invoices'
                    : (activeFilter === 'lab'
                        ? 'lab orders'
                        : (activeFilter === 'files' ? 'X-rays or files' : 'records'))));
          var boxT = document.createElement('div');
          boxT.id = 'pdFilterEmptyState';
          boxT.className = 'card p-4';
          boxT.innerHTML =
            '<div class="ui-empty-state" role="status">' +
              '<p class="ui-empty-state-title mb-1">No ' + emptyLblT + ' recorded yet</p>' +
              '<p class="ui-empty-state-desc mb-3">Switch back to All to view all chart activity.</p>' +
              '<div class="ui-empty-state-actions"><button type="button" class="btn btn-sm btn-outline-secondary" id="pdResetTimelineFilterBtn">Show All Activity</button></div>' +
            '</div>';
          host.appendChild(boxT);
        }
        return;
      }
      var cards = qsa('#divid li.PDCard');
      if (!cards.length) return;
      var visibleCount = 0;
      cards.forEach(function (li) {
        var entries = qsa('.ui-visit-entry[data-entry-cat]', li);
        var countBadge = li.querySelector('.js-visit-entry-count');
        if (entries.length) {
          var matchCount = 0;
          entries.forEach(function (entry) {
            var cat = String(entry.getAttribute('data-entry-cat') || '').toLowerCase();
            var showEntry = (activeFilter === 'all' || activeFilter === 'sms') || cat === activeFilter;
            entry.classList.toggle('d-none', !showEntry);
            if (showEntry) matchCount += 1;
          });
          li.classList.toggle('d-none', matchCount === 0);
          li.style.display = matchCount > 0 ? '' : 'none';
          if (countBadge) countBadge.textContent = matchCount + (matchCount === 1 ? ' item' : ' items');
          if (matchCount > 0) visibleCount += 1;
          return;
        }
        if (activeFilter === 'all' || activeFilter === 'sms') {
          li.classList.remove('d-none');
          li.style.display = '';
          visibleCount += 1;
          return;
        }
        var cls = li.className.toLowerCase();
        var match = true;
        if (activeFilter === 'appointment') match = cls.indexOf('appointment') !== -1;
        else if (activeFilter === 'billing') match = cls.indexOf('billing') !== -1;
        else if (activeFilter === 'lab') match = cls.indexOf('laborder') !== -1;
        else if (activeFilter === 'files') match = cls.indexOf('filelist') !== -1;
        else if (activeFilter === 'consultation') match = cls.indexOf('appointment') === -1 && cls.indexOf('billing') === -1 && cls.indexOf('laborder') === -1 && cls.indexOf('filelist') === -1 && cls.indexOf('sms') === -1;
        li.classList.toggle('d-none', !match);
        li.style.display = match ? '' : 'none';
        if (match) visibleCount += 1;
      });
      var timelineList = host.querySelector('ul.timeline');
      if (timelineList) timelineList.style.display = visibleCount ? '' : 'none';
      if (!visibleCount) {
        var emptyLabel = activeFilter === 'consultation'
          ? 'consultations or dental notes'
          : (activeFilter === 'appointment'
              ? 'appointments'
              : (activeFilter === 'billing'
                  ? 'billing invoices'
                  : (activeFilter === 'lab'
                      ? 'lab orders'
                      : (activeFilter === 'files' ? 'X-rays or files' : 'records'))));
        var box = document.createElement('div');
        box.id = 'pdFilterEmptyState';
        box.className = 'card p-4';
        box.innerHTML =
          '<div class="ui-empty-state" role="status">' +
            '<p class="ui-empty-state-title mb-1">No ' + emptyLabel + ' recorded yet</p>' +
            '<p class="ui-empty-state-desc mb-3">Switch back to All to view all chart activity or start a dental consultation.</p>' +
            '<div class="ui-empty-state-actions">' +
              '<button type="button" class="btn btn-sm btn-outline-secondary" id="pdResetTimelineFilterBtn">Show All Activity</button>' +
              '<a href="/dental/consultation?patientid=' + encodeURIComponent(resolvePatientId()) + '" class="btn btn-sm btn-primary">Start Dental Consultation</a>' +
            '</div>' +
          '</div>';
        host.appendChild(box);
      }
    }

    function updateFilesBadges(count) {
      var n = Math.max(0, Number(count) || 0);
      ['pdFilesTabCount', 'pdRailFilesCount'].forEach(function (id) {
        var el = document.getElementById(id);
        if (!el) return;
        el.textContent = String(n);
        el.classList.toggle('d-none', n === 0);
      });
    }

    function refreshPatientFileCount(pid) {
      var targetPid = pid || resolvePatientId();
      if (!targetPid) return;
      fetch('/api/patients/' + encodeURIComponent(targetPid) + '/files?_ts=' + Date.now(), {
        credentials: 'same-origin',
        cache: 'no-store'
      })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && Array.isArray(d.items)) updateFilesBadges(d.items.length);
        })
        .catch(function (err) {
          console.warn('File count load failed:', err);
        });
    }

    function loadTimelineView(mode) {
      var pid = resolvePatientId();
      if (!pid) return;
      var host = document.getElementById('divid');
      if (!host) return;
      if (mode === 'files') {
        fetch('/patient/addpatientfile?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), {
          credentials: 'same-origin',
          cache: 'no-store'
        })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            swapHtml(host, '<div class="card p-3" id="pdTimelineFilesCard"><h2 class="h6 mb-3 ui-fw-600 ui-text-ink">Radiographs, X-Rays &amp; Files</h2>' + html + '</div>');
            loadedTimelineSource = 'files';
            if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
              window.dentagramFileUploader.initAll(host);
            }
            var form = host.querySelector('form');
            if (form) {
              form.addEventListener('ui:clinical-saved', function () {
                if (form.getAttribute('data-r2-uploader-form') === '1' || (form.closest && form.closest('[data-r2-uploader-bound="1"]'))) {
                  return;
                }
                loadTimelineView('files');
              });
            }
            refreshPatientFileCount(pid);
          }).catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load patient files.', 'error');
          });
        return;
      }
      var nextSource = viewMode === 'table' ? 'table' : (mode === 'sms' ? 'sms' : 'all');
      var url = viewMode === 'table'
        ? '/patient/gettableview?patientID=' + encodeURIComponent(pid)
        : (mode === 'sms'
            ? '/patient/gettimelinesmsview?patientID=' + encodeURIComponent(pid) + '&flagSM=1'
            : '/patient/gettimelineview?patientID=' + encodeURIComponent(pid) + '&flagA=all');
      fetch(url, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          swapHtml(host, html);
          loadedTimelineSource = nextSource;
          applyTimelineFilter();
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load timeline.', 'error');
        });
    }

    function refreshAccordionsAndBilling() {
      var pid = resolvePatientId();
      if (!pid) return;
      fetch('/patient/getbillinginformation?patientID=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          var b = document.getElementById('billingDetail');
          if (b) swapHtml(b, html);
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh billing summary.', 'error');
        });
      fetch('/patient/getpatientinformation?patientID=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          var acc = document.getElementById('PatientDetailsAccordions');
          if (acc) swapHtml(acc, html);
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh patient details.', 'error');
        });
      fetch('/api/patients?q=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : { patients: [] }; })
        .then(function (res) {
          var found = ((res && res.patients) || []).find(function (p) { return String(p.id) === String(pid); });
          if (found) hydrateHeaderSummary(found);
          else if (currentPatient) hydrateHeaderSummary(currentPatient);
        }).catch(function () {
          if (currentPatient) hydrateHeaderSummary(currentPatient);
        });
    }

    window.flagA = 'all';
    window.GetTimelineView = function () { loadTimelineView(activeFilter); };
    window.GetBillingDetail = refreshAccordionsAndBilling;

    var pdActivePanelReload = null;
    var pdLastR2Message = '';
    var pdDelegatedContainers = new WeakSet();

    function highlightNewestBillCard(root) {
      if (!root) return;
      var card = root.querySelector('[data-bill-card]');
      if (!card) return;
      card.classList.add('ui-bill-card-highlight');
      if (typeof card.scrollIntoView === 'function') card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      setTimeout(function () { card.classList.remove('ui-bill-card-highlight'); }, 3500);
    }

    function wireBillingDelegationOn(containerEl, getReloadFn) {
      if (!containerEl || pdDelegatedContainers.has(containerEl)) return;
      pdDelegatedContainers.add(containerEl);

      function setPanelValidationErr(errText) {
        var fb = containerEl.querySelector('.ui-clinical-feedback');
        if (fb) {
          fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
          fb.textContent = errText;
        } else if (window.uiNotify) {
          window.uiNotify(errText, 'error');
        }
      }

      function postBillMutation(endpoint, payload, fallbackMsg) {
        return fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(payload)
        }).then(function (r) {
          if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
        }).then(function (res) {
          if (!res.ok || (res.data && res.data.ok === false)) {
            var err = new Error((res.data && res.data.error) || (res.status >= 500 ? ('Server error (HTTP ' + res.status + '). Please try again.') : 'Could not update billing.'));
            err.status = res.status || 400;
            throw err;
          }
          var msg = (res.data && res.data.message) || fallbackMsg;
          if (res.data && res.data.pending !== undefined && res.data.pending !== null) {
            var pendHdr = document.getElementById('pdHeaderPending');
            if (pendHdr) pendHdr.textContent = formatINR(Number(res.data.pending) || 0);
          }
          if (window.dentagramSync) window.dentagramSync.notify('billing');
          loadTimelineView(activeFilter);
          refreshAccordionsAndBilling();
          var reloadFn = typeof getReloadFn === 'function' ? getReloadFn() : null;
          if (typeof reloadFn === 'function') {
            return reloadFn(msg).then(function (okReload) {
              if (!okReload && window.uiNotify) window.uiNotify(msg, 'success');
            });
          } else if (window.uiNotify) {
            window.uiNotify(msg, 'success');
          }
        }).catch(function (err) {
          var msg = window.uiFormatFriendlyError
            ? window.uiFormatFriendlyError(err, 'Billing update failed.')
            : ((err && err.message) || 'Billing update failed.');
          setPanelValidationErr(msg);
        });
      }

      containerEl.addEventListener('click', function (e) {
        var editPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-edit-pay') : null;
        if (editPayBtn) {
          var card = editPayBtn.closest('[data-bill-card]');
          var edHost = card && card.querySelector('.js-bill-inline-editor');
          if (!edHost) return;
          var payId = editPayBtn.getAttribute('data-payment-id') || '';
          var curAmt = editPayBtn.getAttribute('data-amount') || '0';
          var curMode = editPayBtn.getAttribute('data-mode') || 'UPI / GPay';
          var curDate = editPayBtn.getAttribute('data-date') || '';
          var modes = ['UPI / GPay', 'Cash', 'Card', 'Bank Transfer'];
          var modeOpts = modes.map(function (m) {
            return '<option value="' + esc(m) + '"' + (m === curMode ? ' selected' : '') + '>' + esc(m) + '</option>';
          }).join('');
          edHost.style.display = 'block';
          edHost.innerHTML =
            '<div class="p-2 rounded border ui-bg-subtle">' +
              '<div class="small font-weight-bold mb-2">Edit Payment</div>' +
              '<div class="form-row">' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Amount (' + esc(getCurSymbol()) + ')</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-amt" value="' + esc(curAmt) + '"></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Mode</label><select class="form-control form-control-sm js-ep-mode">' + modeOpts + '</select></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Date</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-date" placeholder="DD/MM/YYYY" value="' + esc(curDate) + '"></div>' +
              '</div>' +
              '<div class="d-flex justify-content-end mt-1 ui-gap-1-5">' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button>' +
                '<button type="button" class="btn btn-xs btn-primary js-ep-save">Save Payment</button>' +
              '</div>' +
            '</div>';
          edHost.querySelector('.js-ed-cancel').addEventListener('click', function () { edHost.style.display = 'none'; edHost.innerHTML = ''; });
          edHost.querySelector('.js-ep-save').addEventListener('click', function (ev2) {
            var sb = ev2.currentTarget;
            var nextAmt = Number(edHost.querySelector('.js-ep-amt').value);
            if (!Number.isFinite(nextAmt) || nextAmt <= 0) {
              return setPanelValidationErr('Payment amount must be greater than zero.');
            }
            sb.disabled = true;
            postBillMutation('/patient/editpayment', {
              paymentId: payId,
              amount: nextAmt,
              mode: edHost.querySelector('.js-ep-mode').value,
              date: edHost.querySelector('.js-ep-date').value.trim()
            }, 'Payment updated.').finally(function () { sb.disabled = false; });
          });
          return;
        }

        var editBillBtn = e.target && e.target.closest ? e.target.closest('.js-bill-edit') : null;
        if (editBillBtn) {
          var bCard = editBillBtn.closest('[data-bill-card]');
          var bHost = bCard && bCard.querySelector('.js-bill-inline-editor');
          if (!bHost) return;
          var billId = editBillBtn.getAttribute('data-bill-id') || '';
          var curTitle = editBillBtn.getAttribute('data-bill-title') || '';
          var curBillAmt = editBillBtn.getAttribute('data-bill-amount') || '0';
          var curNotes = editBillBtn.getAttribute('data-bill-notes') || '';
          bHost.style.display = 'block';
          bHost.innerHTML =
            '<div class="p-2 rounded border ui-bg-subtle">' +
              '<div class="small font-weight-bold mb-2">Edit Invoice</div>' +
              '<div class="form-row">' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Description</label><input type="text" class="form-control form-control-sm js-eb-title" value="' + esc(curTitle) + '"></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Total (' + esc(getCurSymbol()) + ')</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-eb-amt" value="' + esc(curBillAmt) + '"></div>' +
                '<div class="col-12 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-eb-notes" value="' + esc(curNotes) + '"></div>' +
              '</div>' +
              '<div class="d-flex justify-content-end mt-1 ui-gap-1-5">' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button>' +
                '<button type="button" class="btn btn-xs btn-primary js-eb-save">Save Invoice</button>' +
              '</div>' +
            '</div>';
          bHost.querySelector('.js-ed-cancel').addEventListener('click', function () { bHost.style.display = 'none'; bHost.innerHTML = ''; });
          bHost.querySelector('.js-eb-save').addEventListener('click', function (ev2) {
            var sb = ev2.currentTarget;
            var nextAmt = Number(bHost.querySelector('.js-eb-amt').value);
            var nextTitle = bHost.querySelector('.js-eb-title').value.trim();
            if (!nextTitle || !Number.isFinite(nextAmt) || nextAmt <= 0) {
              return setPanelValidationErr('Enter a valid description and positive total amount.');
            }
            sb.disabled = true;
            postBillMutation('/patient/editbill', {
              billId: billId,
              title: nextTitle,
              amount: nextAmt,
              notes: bHost.querySelector('.js-eb-notes').value.trim()
            }, 'Invoice updated.').finally(function () { sb.disabled = false; });
          });
          return;
        }

        var voidBtn = e.target && e.target.closest ? e.target.closest('.js-bill-void') : null;
        if (voidBtn) {
          var vCard = voidBtn.closest('[data-bill-card]');
          var vHost = vCard && vCard.querySelector('.js-bill-inline-editor');
          if (!vHost) return;
          var vBillId = voidBtn.getAttribute('data-bill-id') || '';
          vHost.style.display = 'block';
          vHost.innerHTML =
            '<div class="p-2 rounded border border-warning ui-bg-saffron">' +
              '<div class="small font-weight-bold mb-1">Void Invoice (Preserves Audit Trail)</div>' +
              '<div class="d-flex flex-wrap align-items-center ui-gap-1-5">' +
                '<input type="text" class="form-control form-control-sm flex-fill js-vb-reason" placeholder="Reason for voiding (e.g. Duplicate charge / Revised plan)" value="Revised treatment plan">' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button>' +
                '<button type="button" class="btn btn-xs btn-danger js-vb-confirm">Confirm Void</button>' +
              '</div>' +
            '</div>';
          vHost.querySelector('.js-ed-cancel').addEventListener('click', function () { vHost.style.display = 'none'; vHost.innerHTML = ''; });
          vHost.querySelector('.js-vb-confirm').addEventListener('click', function (ev2) {
            var sb = ev2.currentTarget;
            sb.disabled = true;
            postBillMutation('/patient/voidbill', {
              billId: vBillId,
              reason: vHost.querySelector('.js-vb-reason').value.trim() || 'Voided by clinic'
            }, 'Invoice voided (audit preserved).').finally(function () { sb.disabled = false; });
          });
          return;
        }

        var delBtn = e.target && e.target.closest ? e.target.closest('.js-bill-delete') : null;
        if (delBtn) {
          var dBillId = delBtn.getAttribute('data-bill-id');
          var bTitle = delBtn.getAttribute('data-bill-title') || 'this invoice';
          var runDel = function () {
            delBtn.disabled = true;
            postBillMutation('/patient/deletebill', { billId: dBillId }, 'Invoice deleted.').finally(function () { delBtn.disabled = false; });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({ title: 'Delete Invoice', message: 'Permanently delete "' + bTitle + '" and its payments?', confirmLabel: 'Delete Invoice', danger: true }).then(function (ok) { if (ok) runDel(); });
          } else { runDel(); }
          return;
        }

        var rxDelBtn = e.target && e.target.closest ? e.target.closest('.js-rx-delete') : null;
        if (rxDelBtn) {
          var rxId = rxDelBtn.getAttribute('data-rx-id') || '';
          var rxMed = rxDelBtn.getAttribute('data-rx-medicine') || 'this prescription';
          var runRxDel = function () {
            rxDelBtn.disabled = true;
            fetch('/patient/deleteprescription', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({ id: rxId, patientId: resolvePatientId() })
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            }).then(function (res) {
              if (!res.ok || (res.data && res.data.ok === false)) {
                throw new Error((res.data && res.data.error) || 'Could not delete prescription.');
              }
              var msg = (res.data && res.data.message) || 'Prescription deleted.';
              if (window.dentagramSync) window.dentagramSync.notify('clinical');
              loadTimelineView(activeFilter);
              refreshAccordionsAndBilling();
              var rfn = typeof getReloadFn === 'function' ? getReloadFn() : null;
              if (typeof rfn === 'function') rfn(msg);
            }).catch(function (err) {
              setPanelValidationErr((err && err.message) || 'Could not delete prescription.');
              if (document.contains(rxDelBtn)) rxDelBtn.disabled = false;
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({ title: 'Delete Prescription', message: 'Remove "' + rxMed + '" from this patient\'s prescriptions?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) runRxDel(); });
          } else { runRxDel(); }
          return;
        }

        var rxEditBtn = e.target && e.target.closest ? e.target.closest('.js-rx-edit') : null;
        if (rxEditBtn) {
          var eRxId = rxEditBtn.getAttribute('data-rx-id') || '';
          var eMed = rxEditBtn.getAttribute('data-rx-medicine') || '';
          var eDose = rxEditBtn.getAttribute('data-rx-dosage') || '';
          var eDur = rxEditBtn.getAttribute('data-rx-duration') || '';
          var eInst = rxEditBtn.getAttribute('data-rx-instruction') || '';
          var oldEd = containerEl.querySelector('#pdRxInlineEditor');
          if (oldEd) oldEd.remove();
          var edDiv = document.createElement('div');
          edDiv.id = 'pdRxInlineEditor';
          edDiv.className = 'p-2 rounded border mt-2 mb-2 ui-bg-subtle';
          edDiv.innerHTML =
            '<div class="small font-weight-bold mb-2">Edit Prescription</div>' +
            '<div class="form-row">' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Medicine *</label><input type="text" class="form-control form-control-sm js-erx-med" value="' + esc(eMed) + '" required></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Dosage</label><input type="text" class="form-control form-control-sm tabular-nums js-erx-dose" value="' + esc(eDose) + '"></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Duration</label><input type="text" class="form-control form-control-sm js-erx-dur" value="' + esc(eDur) + '"></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Instruction</label><input type="text" class="form-control form-control-sm js-erx-inst" value="' + esc(eInst) + '"></div>' +
            '</div>' +
            '<div class="d-flex justify-content-end mt-1 ui-gap-1-5">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-erx-cancel">Cancel</button>' +
              '<button type="button" class="btn btn-xs btn-primary js-erx-save">Save Changes</button>' +
            '</div>';
          var tblWrap = containerEl.querySelector('.table-responsive');
          if (tblWrap && tblWrap.parentNode) tblWrap.parentNode.insertBefore(edDiv, tblWrap);
          else containerEl.appendChild(edDiv);
          edDiv.querySelector('.js-erx-cancel').addEventListener('click', function () { edDiv.remove(); });
          edDiv.querySelector('.js-erx-save').addEventListener('click', function (ev2) {
            var sb = ev2.currentTarget;
            var nextMed = edDiv.querySelector('.js-erx-med').value.trim();
            if (!nextMed) return setPanelValidationErr('Medicine name is required.');
            sb.disabled = true;
            fetch('/patient/editprescription', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({
                id: eRxId,
                patientId: resolvePatientId(),
                medicine: nextMed,
                dosage: edDiv.querySelector('.js-erx-dose').value.trim(),
                duration: edDiv.querySelector('.js-erx-dur').value.trim(),
                instruction: edDiv.querySelector('.js-erx-inst').value.trim()
              })
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
            }).then(function (res) {
              if (!res.ok || (res.data && res.data.ok === false)) {
                throw new Error((res.data && res.data.error) || 'Could not update prescription.');
              }
              var msg = (res.data && res.data.message) || 'Prescription updated.';
              if (window.dentagramSync) window.dentagramSync.notify('clinical');
              loadTimelineView(activeFilter);
              refreshAccordionsAndBilling();
              var rfn = typeof getReloadFn === 'function' ? getReloadFn() : null;
              if (typeof rfn === 'function') rfn(msg);
            }).catch(function (err) {
              setPanelValidationErr((err && err.message) || 'Could not update prescription.');
              sb.disabled = false;
            });
          });
          return;
        }

        var manageKitsBtn = e.target && e.target.closest ? e.target.closest('.js-rx-manage-kits') : null;
        if (manageKitsBtn) {
          var wsK = manageKitsBtn.closest('.ui-rx-workspace');
          var hostK = wsK && wsK.querySelector('.js-rx-kit-builder');
          if (!wsK || !hostK) return;
          if (!hostK.classList.contains('ui-d-none')) {
            hostK.classList.add('ui-d-none');
            return;
          }
          hostK.classList.remove('ui-d-none');
          hostK.innerHTML = '<div class="p-2 small text-muted">Loading your kits...</div>';
          fetch('/dental/rxkits?_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.json(); })
            .then(function (d) {
              if (!d || d.ok === false) throw new Error((d && d.error) || 'Could not load personal kits.');
              var listP = Array.isArray(d.kits) ? d.kits : (Array.isArray(d.items) ? d.items : []);
              var normP = Object.assign({}, d, { kits: listP, items: listP });
              syncPdKitDropdown(wsK, listP);
              renderPdKitBuilder(wsK, hostK, normP, null);
            })
            .catch(function (err) {
              hostK.innerHTML = '<div class="alert alert-danger py-2 px-3 small mb-0">' + esc((err && err.message) || 'Could not load personal kits.') + '</div>';
            });
          return;
        }
        var kitPanelP = e.target && e.target.closest ? e.target.closest('.js-rx-kit-builder') : null;
        if (kitPanelP) {
          var wsKp = kitPanelP.closest('.ui-rx-workspace');
          if (e.target.closest('.js-rk-close')) { kitPanelP.classList.add('ui-d-none'); return; }
          if (e.target.closest('.js-rk-add-row')) {
            var rWrap = kitPanelP.querySelector('.js-rk-rows');
            if (rWrap) {
              var tmpR = document.createElement('div');
              tmpR.innerHTML = buildPdKitMedRowHtml({});
              if (tmpR.firstElementChild) rWrap.appendChild(tmpR.firstElementChild);
            }
            return;
          }
          var rmBtnP = e.target.closest('.js-rk-rm-row');
          if (rmBtnP) {
            var rEl = rmBtnP.closest('.ui-rx-kit-med-row');
            var rHost = kitPanelP.querySelector('.js-rk-rows');
            if (rEl && rHost && rHost.querySelectorAll('.ui-rx-kit-med-row').length > 1) rEl.remove();
            else if (rEl) qsa('input', rEl).forEach(function (i) { i.value = ''; });
            return;
          }
          if (e.target.closest('.js-rk-reset')) {
            renderPdKitBuilder(wsKp, kitPanelP, kitPanelP._rxKitData || { items: [] }, null);
            return;
          }
          var edKitP = e.target.closest('.js-rk-edit-kit');
          if (edKitP) {
            var kidP = edKitP.getAttribute('data-kit-id');
            var curD = kitPanelP._rxKitData || { items: [] };
            var fnd = (curD.items || []).find(function (k) { return String(k.id) === String(kidP); });
            if (fnd) renderPdKitBuilder(wsKp, kitPanelP, curD, fnd);
            return;
          }
          var dlKitP = e.target.closest('.js-rk-del-kit');
          if (dlKitP) {
            var dKidP = dlKitP.getAttribute('data-kit-id');
            var dNameP = dlKitP.getAttribute('data-kit-name') || 'this kit';
            var runDelKP = function () {
              dlKitP.disabled = true;
              fetch('/dental/rxkits/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ id: dKidP })
              }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
                .then(function (wrap) {
                  if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not delete kit.');
                  var listDp = Array.isArray(wrap.data.kits) ? wrap.data.kits : (Array.isArray(wrap.data.items) ? wrap.data.items : []);
                  var nextD = Object.assign({}, kitPanelP._rxKitData || {}, { kits: listDp, items: listDp });
                  syncPdKitDropdown(wsKp, listDp);
                  renderPdKitBuilder(wsKp, kitPanelP, nextD, null);
                  if (window.uiNotify) window.uiNotify('Quick Apply Kit deleted.', 'success');
                })
                .catch(function (err) {
                  dlKitP.disabled = false;
                  setPanelValidationErr((err && err.message) || 'Could not delete kit.');
                });
            };
            if (typeof window.uiConfirm === 'function') {
              window.uiConfirm({ title: 'Delete Quick Apply Kit', message: 'Delete "' + dNameP + '" from your personal kits?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) runDelKP(); });
            } else { runDelKP(); }
            return;
          }
          var svKitP = e.target.closest('.js-rk-save');
          if (svKitP) {
            var kNameP = String((kitPanelP.querySelector('.js-rk-name') || {}).value || '').trim();
            var kIndP = String((kitPanelP.querySelector('.js-rk-ind') || {}).value || '').trim();
            var kIdP = String((kitPanelP.querySelector('.js-rk-id') || {}).value || '').trim();
            var medsP = qsa('.ui-rx-kit-med-row', kitPanelP).map(function (r) {
              return {
                medicine: String((r.querySelector('.js-rk-med') || {}).value || '').trim(),
                dosage: String((r.querySelector('.js-rk-dose') || {}).value || '').trim() || '1-0-1',
                duration: String((r.querySelector('.js-rk-dur') || {}).value || '').trim() || '5 Days',
                instruction: String((r.querySelector('.js-rk-inst') || {}).value || '').trim() || 'After Food'
              };
            }).filter(function (m) { return Boolean(m.medicine); });
            if (!kNameP) return setPanelValidationErr('Enter a Kit Name first.');
            if (!medsP.length) return setPanelValidationErr('Add at least one medicine to the kit.');
            svKitP.disabled = true;
            fetch('/dental/rxkits/save', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ id: kIdP || undefined, name: kNameP, indications: kIndP, medicines: medsP })
            }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
              .then(function (wrap) {
                if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not save kit.');
                var listSp = Array.isArray(wrap.data.kits) ? wrap.data.kits : (Array.isArray(wrap.data.items) ? wrap.data.items : []);
                var nextD = Object.assign({}, kitPanelP._rxKitData || {}, { kits: listSp, items: listSp });
                syncPdKitDropdown(wsKp, listSp);
                renderPdKitBuilder(wsKp, kitPanelP, nextD, null);
                if (window.uiNotify) window.uiNotify(kIdP ? 'Quick Apply Kit updated.' : 'Quick Apply Kit saved.', 'success');
              })
              .catch(function (err) {
                svKitP.disabled = false;
                setPanelValidationErr((err && err.message) || 'Could not save kit.');
              });
          }
        }
      });
    }

    function buildPdKitMedRowHtml(m) {
      return '<div class="form-row align-items-center mb-1 ui-rx-kit-med-row">' +
        '<div class="col-12 col-md-4 mb-1 mb-md-0"><input type="text" list="uiRxMaster" class="form-control form-control-sm js-rk-med" value="' + esc((m && m.medicine) || '') + '" placeholder="Medicine name *"></div>' +
        '<div class="col-4 col-md-2"><input type="text" class="form-control form-control-sm tabular-nums js-rk-dose" value="' + esc((m && m.dosage) || '1-0-1') + '" placeholder="1-0-1"></div>' +
        '<div class="col-4 col-md-2"><input type="text" class="form-control form-control-sm js-rk-dur" value="' + esc((m && m.duration) || '5 Days') + '" placeholder="5 Days"></div>' +
        '<div class="col-4 col-md-3"><input type="text" class="form-control form-control-sm js-rk-inst" value="' + esc((m && m.instruction) || 'After Food') + '" placeholder="After Food"></div>' +
        '<div class="col-12 col-md-1 text-right"><button type="button" class="btn btn-xs btn-outline-danger js-rk-rm-row" aria-label="Remove medicine">&times;</button></div>' +
      '</div>';
    }

    function syncPdKitDropdown(ws, items) {
      if (!ws) return;
      var sel = ws.querySelector('.js-rx-pkg-select');
      var applyBtn = ws.querySelector('.js-rx-apply-pkg');
      var list = Array.isArray(items) ? items : [];
      if (sel) {
        var prev = sel.value;
        sel.innerHTML = '<option value="">' + (list.length ? 'Select your quick-apply kit...' : 'No personal kits yet') + '</option>' +
          list.map(function (k) {
            var medNames = Array.isArray(k.medicines) ? k.medicines.map(function (m) { return m.medicine; }).filter(Boolean).join(', ') : String(k.items || '');
            return '<option value="' + esc(k.id) + '" data-medicines="' + esc(medNames) + '">' + esc(k.name) + (k.items ? (' \u2014 ' + esc(String(k.items).slice(0, 60))) : '') + '</option>';
          }).join('');
        if (prev && list.some(function (k) { return String(k.id) === String(prev); })) sel.value = prev;
      }
      if (applyBtn) applyBtn.disabled = list.length === 0;
    }

    function renderPdKitBuilder(ws, host, data, editingKit) {
      var items = (data && Array.isArray(data.kits)) ? data.kits : ((data && Array.isArray(data.items)) ? data.items : []);
      var docName = (data && data.doctorName) ? (' (' + data.doctorName + ')') : '';
      var editId = (editingKit && editingKit.id) || '';
      var editName = (editingKit && editingKit.name) || '';
      var editInd = (editingKit && editingKit.indications) || '';
      var editMeds = (editingKit && Array.isArray(editingKit.medicines) && editingKit.medicines.length)
        ? editingKit.medicines
        : [{ medicine: '', dosage: '1-0-1', duration: '5 Days', instruction: 'After Food' }];
      var listHtml = items.length
        ? ('<div class="mb-3">' + items.map(function (k) {
            return '<div class="d-flex flex-wrap align-items-center justify-content-between py-1 border-bottom ui-gap-1 ui-rx-kit-list-item">' +
              '<div class="small"><strong>' + esc(k.name) + '</strong>' + (k.items ? (' <span class="text-muted">\u2014 ' + esc(k.items) + '</span>') : '') + '</div>' +
              '<div class="d-inline-flex ui-gap-1">' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-edit-kit" data-kit-id="' + esc(k.id) + '">Edit</button>' +
                '<button type="button" class="btn btn-xs btn-outline-danger js-rk-del-kit" data-kit-id="' + esc(k.id) + '" data-kit-name="' + esc(k.name) + '">Delete</button>' +
              '</div>' +
            '</div>';
          }).join('') + '</div>')
        : '<div class="small text-muted mb-3">You have not created any personal Quick Apply Kits yet. Add medicines below to create your first kit.</div>';
      swapHtml(host,
        '<div class="p-3 rounded border ui-rx-kit-panel">' +
          '<div class="d-flex align-items-center justify-content-between mb-2">' +
            '<strong class="small"><i class="fas fa-boxes mr-1 text-info" aria-hidden="true"></i>My Quick Apply Kits' + esc(docName) + '</strong>' +
            '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-close">Close</button>' +
          '</div>' +
          listHtml +
          '<div class="small font-weight-bold mb-2">' + (editId ? 'Edit Kit' : 'Create New Personal Kit') + '</div>' +
          '<input type="hidden" class="js-rk-id" value="' + esc(editId) + '">' +
          '<div class="form-row mb-2">' +
            '<div class="col-12 col-md-6 mb-1 mb-md-0"><input type="text" class="form-control form-control-sm js-rk-name" value="' + esc(editName) + '" placeholder="Kit Name * (e.g., Post-Extraction Kit)" maxlength="140"></div>' +
            '<div class="col-12 col-md-6"><input type="text" class="form-control form-control-sm js-rk-ind" value="' + esc(editInd) + '" placeholder="Indications / Notes (optional)" maxlength="240"></div>' +
          '</div>' +
          '<div class="js-rk-rows mb-2">' + editMeds.map(buildPdKitMedRowHtml).join('') + '</div>' +
          '<div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-1">' +
            '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-add-row"><i class="fas fa-plus mr-1" aria-hidden="true"></i>Add Medicine</button>' +
            '<div class="d-inline-flex ui-gap-1">' +
              (editId ? '<button type="button" class="btn btn-xs btn-outline-secondary js-rk-reset">New Kit</button>' : '') +
              '<button type="button" class="btn btn-xs btn-primary js-rk-save">' + (editId ? 'Update Kit' : 'Save Kit') + '</button>' +
            '</div>' +
          '</div>' +
        '</div>'
      );
      host._rxKitData = data;
    }

    function ensurePdModalBillingDelegation() {
      var bodyEl = document.getElementById('pdActionModalBody');
      if (bodyEl) wireBillingDelegationOn(bodyEl, function () { return pdActivePanelReload; });
    }

    function openPanelAction(title, url, opener) {
      var pid = resolvePatientId();
      if (!pid) {
        if (window.uiNotify) window.uiNotify('Select a patient first.', 'error');
        return;
      }
      ensurePdModalBillingDelegation();
      var bodyEl = document.getElementById('pdActionModalBody');
      if (bodyEl) bodyEl.innerHTML = '<div class="p-3 text-muted small">Loading...</div>';
      openPdDrawer(title, opener);

      var fetchUrl = url + (url.indexOf('?') !== -1 ? '&' : '?') + 'patientID=' + encodeURIComponent(pid);
      function loadPanelBody(savedMessage) {
        return fetch(fetchUrl + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) {
              var e = new Error(r.status >= 500 ? ('Server error (HTTP ' + r.status + ').') : ('Unable to load clinical panel (HTTP ' + r.status + ').'));
              e.status = r.status;
              throw e;
            }
            return r.text();
          })
          .then(function (html) {
            if (!bodyEl) return false;
            swapHtml(bodyEl, html);
            if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
              window.dentagramFileUploader.initAll(bodyEl);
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
              if ((form.id === 'uiAddPrescriptionForm' || form.querySelector('input[name="medicine"]')) && !form.dataset.pdRxCheckBound) {
                form.dataset.pdRxCheckBound = '1';
                form.addEventListener('submit', function (ev) {
                  if (typeof window.uiCheckRxFormSubmit === 'function' && window.uiCheckRxFormSubmit(form, ev)) {
                    ev.preventDefault();
                    ev.stopImmediatePropagation();
                  }
                }, true);
              }
              form.addEventListener('ui:clinical-saved', function (ev) {
                if (form.getAttribute('data-r2-uploader-form') === '1' || (form.closest && form.closest('[data-r2-uploader-bound="1"]'))) {
                  pdLastR2Message = (ev && ev.detail && ev.detail.message) || '';
                  return;
                }
                loadTimelineView(activeFilter);
                refreshAccordionsAndBilling();
                var isBillForm = form.id && form.id.indexOf('uiAddBillForm_') === 0;
                loadPanelBody((ev && ev.detail && ev.detail.message) || 'Saved.').then(function () {
                  if (isBillForm) highlightNewestBillCard(bodyEl);
                });
              });
            }
            return true;
          }).catch(function (err) {
            if (bodyEl) {
              var msg = window.uiFormatFriendlyError
                ? window.uiFormatFriendlyError(err, 'Unable to load clinical panel.')
                : ((err && err.message) || 'Unable to load clinical panel.');
              bodyEl.innerHTML = '<div class="alert alert-danger m-0">' + esc(msg) + '</div>';
            }
            return false;
          });
      }
      pdActivePanelReload = loadPanelBody;
      loadPanelBody('');
    }

    function openFullEditPatientModal(opener) {
      var pid = resolvePatientId();
      if (!pid || !currentPatient) {
        openPanelAction('Medical History & Other Info', '/patient/editotherinformation', opener);
        return;
      }
      var p = currentPatient;
      var capturedVersion = p && p.version != null ? Number(p.version) : undefined;
      var activeAlertsList = [];
      var alertSeen = Object.create(null);
      function addEditAlert(val) {
        if (!val) return;
        if (Array.isArray(val)) { val.forEach(addEditAlert); return; }
        if (typeof val === 'object') { addEditAlert(val.name || val.label || ''); return; }
        String(val).split(/[,;\n]+/).forEach(function (tok) {
          var c = tok.trim();
          if (!c || /^(none|nil|n\/a|na|no known allergies)$/i.test(c)) return;
          var k = c.toLowerCase();
          if (alertSeen[k]) return;
          alertSeen[k] = true;
          activeAlertsList.push(c);
        });
      }
      addEditAlert(currentPatientConditions);
      addEditAlert(p.medicalConditions);
      addEditAlert(p.medicalAlerts);
      addEditAlert(p.allergies);
      addEditAlert(p.medicalHistory);
      var alertsSummaryHtml = activeAlertsList.length
        ? '<div class="alert alert-warning py-1 px-2 mb-2 small" role="status"><strong>Active Medical Alerts / Conditions:</strong> ' + esc(activeAlertsList.join(', ')) + '</div>'
        : '';
      var locs = (window.__DENTAGRAM_DOCTOR__ && Array.isArray(window.__DENTAGRAM_DOCTOR__.locations) && window.__DENTAGRAM_DOCTOR__.locations.length)
        ? window.__DENTAGRAM_DOCTOR__.locations
        : [{ id: 'loc-1', name: 'Main Clinic' }];
      var locOpts = locs.map(function (l) {
        var sel = String(p.locationId || '') === String(l.id) ? ' selected' : '';
        return '<option value="' + esc(l.id) + '"' + sel + '>' + esc(l.name) + '</option>';
      }).join('');
      var gEditRaw = String(p.gender || '').trim().toLowerCase();
      var gEditFemale = gEditRaw === '2' || gEditRaw === 'female' || gEditRaw === 'f';
      var gEditOther = gEditRaw === '3' || gEditRaw === 'other' || gEditRaw === 'o';
      var gEditMale = !gEditFemale && !gEditOther;
      openPdDrawer('Edit Patient Information', opener);
      var bodyEl = document.getElementById('pdActionModalBody');
      bodyEl.innerHTML =
        '<form id="pdFullEditForm">' +
          alertsSummaryHtml +
          '<div class="form-row">' +
            '<div class="col-md-4 mb-2"><label for="edFirst" class="small mb-1">First Name *</label><input id="edFirst" name="firstName" class="form-control form-control-sm" value="' + esc(p.firstName || '') + '" required maxlength="80"></div>' +
            '<div class="col-md-4 mb-2"><label for="edLast" class="small mb-1">Last Name</label><input id="edLast" name="lastName" class="form-control form-control-sm" value="' + esc(p.lastName || '') + '" maxlength="80"></div>' +
            '<div class="col-md-4 mb-2"><label for="edMobile" class="small mb-1">Mobile *</label><input id="edMobile" name="mobile" type="tel" class="form-control form-control-sm tabular-nums" value="' + esc(p.mobile || '') + '" required maxlength="20"></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="col-md-4 mb-2"><label for="edEmail" class="small mb-1">Email</label><input id="edEmail" name="email" type="email" class="form-control form-control-sm" value="' + esc(p.email || '') + '"></div>' +
            '<div class="col-md-4 mb-2"><label for="edLocation" class="small mb-1">Clinic Branch</label><select id="edLocation" name="locationId" class="form-control form-control-sm">' + locOpts + '</select></div>' +
            '<div class="col-md-4 mb-2"><label for="edGender" class="small mb-1">Gender</label><select id="edGender" name="gender" class="form-control form-control-sm"><option value="1"' + (gEditMale ? ' selected' : '') + '>Male</option><option value="2"' + (gEditFemale ? ' selected' : '') + '>Female</option><option value="3"' + (gEditOther ? ' selected' : '') + '>Other</option></select></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="col-md-4 mb-2"><label for="edDob" class="small mb-1">Date of Birth</label><input id="edDob" name="dob" class="form-control form-control-sm tabular-nums" value="' + esc(p.dob || '') + '" placeholder="DD/MM/YYYY" maxlength="20"></div>' +
            '<div class="col-md-4 mb-2"><label for="edAge" class="small mb-1">Age (yrs)</label><input id="edAge" name="age" type="number" min="0" max="120" class="form-control form-control-sm tabular-nums" value="' + esc(p.age !== undefined && p.age !== null ? String(p.age) : '') + '" placeholder="Auto from DOB"></div>' +
            '<div class="col-md-4 mb-2"><label for="edGuardian" class="small mb-1">Guardian / Emergency Contact</label><input id="edGuardian" name="emergencyContact" class="form-control form-control-sm" value="' + esc(p.emergencyContact || '') + '" placeholder="Guardian name / phone" maxlength="160"></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="col-md-12 mb-2"><label for="edAddress" class="small mb-1">Address</label><input id="edAddress" name="address" class="form-control form-control-sm" value="' + esc(p.address || '') + '" placeholder="Street, area, city" maxlength="200"></div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="col-md-4 mb-2"><label for="edAllergies" class="small mb-1">Allergies</label><input id="edAllergies" name="allergies" class="form-control form-control-sm" value="' + esc(p.allergies || '') + '" placeholder="None known"></div>' +
            '<div class="col-md-4 mb-2"><label for="edMedHist" class="small mb-1">Medical History</label><input id="edMedHist" name="medicalHistory" class="form-control form-control-sm" value="' + esc(p.medicalHistory || '') + '"></div>' +
            '<div class="col-md-4 mb-2"><label for="edBlood" class="small mb-1">Blood Group</label><input id="edBlood" name="bloodGroup" class="form-control form-control-sm" value="' + esc(p.bloodGroup || '') + '"></div>' +
          '</div>' +
          '<div id="pdFullEditErr" class="alert alert-danger d-none py-2 px-3 mt-1" role="alert"></div>' +
          '<div class="d-flex flex-wrap justify-content-between align-items-center mt-2 ui-gap-2">' +
            '<button type="button" id="pdEditModalDeleteBtn" data-ui-self-confirm="1" class="btn btn-sm btn-outline-danger"><i class="fas fa-trash-alt mr-1" aria-hidden="true"></i>Delete Patient</button>' +
            '<div class="d-inline-flex ui-gap-2">' +
              '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-modal-close="1">Cancel</button>' +
              '<button type="submit" class="btn btn-sm btn-primary">Save Patient Changes</button>' +
            '</div>' +
          '</div>' +
        '</form>';

      var delModalBtn = document.getElementById('pdEditModalDeleteBtn');
      if (delModalBtn) {
        delModalBtn.addEventListener('click', function () {
          var pNameM = (p && (p.fullName || ((p.firstName || '') + ' ' + (p.lastName || '')).trim())) || 'this patient';
          var runDelM = function () {
            delModalBtn.disabled = true;
            fetch('/patient/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({ patientId: pid })
            }).then(function (r) { return r.json(); }).then(function (res) {
              if (!res || !res.ok) throw new Error((res && res.error) || 'Could not delete patient');
              if (window.dentagramSync) window.dentagramSync.notify('patient');
              if (window.uiNotify) window.uiNotify('Patient deleted.', 'success');
              window.location.href = '/home/search';
            }).catch(function (err) {
              delModalBtn.disabled = false;
              var msg = window.uiFormatFriendlyError
                ? window.uiFormatFriendlyError(err, 'Could not delete patient.')
                : ((err && err.message) || 'Could not delete patient.');
              if (window.uiNotify) window.uiNotify(msg, 'error');
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Delete Patient Permanently',
              message: 'Permanently delete ' + pNameM + ' and all associated appointments, invoices, payments, and notes? This cannot be undone.',
              confirmLabel: 'Delete Permanently',
              danger: true
            }).then(function (ok) { if (ok) runDelM(); });
          } else {
            runDelM();
          }
        });
      }

      var form = document.getElementById('pdFullEditForm');
      if (form) form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var sb = form.querySelector('button[type="submit"]');
        if (sb && sb.disabled) return;
        var errBox = document.getElementById('pdFullEditErr');
        errBox.classList.add('d-none');
        var data = Object.fromEntries(new FormData(form).entries());
        if (!String(data.firstName || '').trim()) {
          errBox.textContent = 'First name is required.';
          errBox.classList.remove('d-none');
          return;
        }
        var rawDobEdit = String(data.dob || '').trim();
        var normDobEdit = rawDobEdit;
        if (rawDobEdit) {
          var monMap = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
          var mIso = rawDobEdit.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
          var mDmy = rawDobEdit.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
          var mMon = rawDobEdit.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})$/);
          var mMonFirst = rawDobEdit.match(/^([A-Za-z]{3,9})[\s\-]+(\d{1,2})[\s,\-]+(\d{4})$/);
          if (mIso) {
            normDobEdit = mIso[3].padStart(2, '0') + '/' + mIso[2].padStart(2, '0') + '/' + mIso[1];
          } else if (mDmy) {
            normDobEdit = mDmy[1].padStart(2, '0') + '/' + mDmy[2].padStart(2, '0') + '/' + mDmy[3];
          } else if (mMon && monMap[mMon[2].slice(0, 3).toLowerCase()]) {
            normDobEdit = mMon[1].padStart(2, '0') + '/' + monMap[mMon[2].slice(0, 3).toLowerCase()] + '/' + mMon[3];
          } else if (mMonFirst && monMap[mMonFirst[1].slice(0, 3).toLowerCase()]) {
            normDobEdit = mMonFirst[2].padStart(2, '0') + '/' + monMap[mMonFirst[1].slice(0, 3).toLowerCase()] + '/' + mMonFirst[3];
          } else {
            errBox.textContent = 'Enter Date of Birth as DD/MM/YYYY, YYYY-MM-DD, or 10 Dec 1990 (or leave blank).';
            errBox.classList.remove('d-none');
            return;
          }
        }
        if (sb) sb.disabled = true;
        fetch('/patient/editpersonalinformationpk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({
            pk: pid,
            expectedVersion: capturedVersion,
            firstName: data.firstName,
            lastName: data.lastName,
            mobile: data.mobile,
            email: data.email,
            locationId: data.locationId,
            gender: data.gender,
            dob: normDobEdit,
            age: String(data.age || '').trim(),
            emergencyContact: String(data.emergencyContact || '').trim(),
            address: String(data.address || '').trim(),
            allergies: data.allergies,
            medicalHistory: data.medicalHistory,
            bloodGroup: data.bloodGroup
          })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (body) {
            if (!r.ok) {
              var e = new Error((body && body.error) || 'Could not save patient changes.');
              e.status = r.status;
              e.conflict = Boolean(body && body.conflict);
              throw e;
            }
            return body;
          });
        }).then(function (res) {
          if (res && res.patient) hydrateHeaderSummary(res.patient);
          if (window.uiCloseModal) window.uiCloseModal('#pdActionModal');
          if (window.uiNotify) window.uiNotify('Patient profile saved.', 'success');
          if (window.dentagramSync) window.dentagramSync.notify('patient');
          refreshAccordionsAndBilling();
          loadTimelineView(activeFilter);
        }).catch(function (err) {
          if (err && err.status === 401) {
            errBox.innerHTML = 'Your session expired. <a href="/account/login" target="_blank" rel="noopener" class="alert-link">Sign in in a new tab</a> (your unsaved changes are still here), then click Save again.';
          } else if (err && (err.status === 409 || err.conflict)) {
            errBox.innerHTML = esc(err.message || 'This patient record was updated in another tab or window.') + ' <a href="' + esc(window.location.href) + '" class="alert-link font-weight-bold">Reload latest record</a>';
          } else {
            errBox.textContent = (err && err.status && err.message)
              ? err.message
              : (window.uiFormatFriendlyError ? window.uiFormatFriendlyError(err, 'Could not save patient changes.') : 'Could not save patient changes.');
          }
          errBox.classList.remove('d-none');
          if (sb) sb.disabled = false;
        });
      });
    }

    function initConsentSignaturePad(root, pid, reloadFn) {
      var form = root ? root.querySelector('#uiSaveConsentForm') : null;
      if (!form || form.dataset.sigPadBound === '1') return;
      form.dataset.sigPadBound = '1';

      var padSection = form.querySelector('#pdConsentPadSection');
      var savedWrap = form.querySelector('#pdConsentSavedWrap');
      var resignBtn = form.querySelector('#pdConsentResignBtn');
      var cancelResignBtn = form.querySelector('#pdConsentCancelResignBtn');
      var clearSavedBtn = form.querySelector('#pdConsentClearSavedBtn');
      var wrap = form.querySelector('#pdSigPadWrap');
      var canvas = form.querySelector('#pdSigCanvas');
      var placeholder = form.querySelector('#pdSigPlaceholder');
      var undoBtn = form.querySelector('#pdSigUndoBtn');
      var clearBtn = form.querySelector('#pdSigClearBtn');
      var saveBtn = form.querySelector('#pdConsentSaveBtn');
      var signerInp = form.querySelector('#pdConsentSignerName');
      var agreeChk = form.querySelector('#pdConsentAgree');
      var signerErr = form.querySelector('#pdConsentSignerErr');
      var agreeErr = form.querySelector('#pdConsentAgreeErr');
      var canvasErr = form.querySelector('#pdSigCanvasErr');
      var feedback = form.querySelector('#pdConsentFeedback');

      var history = [];
      var hasInk = false;
      var drawing = false;
      var activePointerId = null;
      var dpr = Math.min(2, window.devicePixelRatio || 1);
      var cssW = 0;
      var cssH = 180;
      var ctx = canvas ? canvas.getContext('2d') : null;

      function clearFieldError(inp, errEl) {
        if (inp) inp.removeAttribute('aria-invalid');
        if (errEl) { errEl.textContent = ''; errEl.classList.add('d-none'); }
      }
      function setFieldError(inp, errEl, msg) {
        if (inp) inp.setAttribute('aria-invalid', 'true');
        if (errEl) { errEl.textContent = msg; errEl.classList.remove('d-none'); }
      }
      function syncPadButtons() {
        if (undoBtn) undoBtn.disabled = history.length === 0;
        if (clearBtn) clearBtn.disabled = !hasInk;
        if (placeholder) placeholder.classList.toggle('is-hidden', hasInk);
      }
      function readInkColor() {
        var cs = window.getComputedStyle(document.documentElement);
        return String(cs.getPropertyValue('--ui-ink') || '').trim() || 'black';
      }
      function setupCanvasSize() {
        if (!canvas || !wrap || !ctx) return;
        var rectW = Math.round(wrap.getBoundingClientRect().width || wrap.clientWidth || 0);
        if (rectW <= 0) return;
        var nextW = Math.max(220, Math.min(640, rectW));
        if (cssW === nextW && canvas.width > 0) return;
        var prevSnapshot = hasInk ? canvas.toDataURL('image/png') : '';
        cssW = nextW;
        cssH = 180;
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.lineWidth = 2.4;
        ctx.strokeStyle = readInkColor();
        if (prevSnapshot) {
          var img = new window.Image();
          img.onload = function () { ctx.drawImage(img, 0, 0, cssW, cssH); };
          img.src = prevSnapshot;
        }
      }
      function getCanvasPoint(ev) {
        var rect = canvas.getBoundingClientRect();
        var sx = cssW / Math.max(1, rect.width);
        var sy = cssH / Math.max(1, rect.height);
        return {
          x: (ev.clientX - rect.left) * sx,
          y: (ev.clientY - rect.top) * sy
        };
      }
      function exportCompactPng() {
        if (!canvas || !hasInk) return '';
        var url = canvas.toDataURL('image/png');
        var b64 = url.slice(url.indexOf(',') + 1);
        var estBytes = Math.floor((b64.length * 3) / 4);
        if (estBytes <= 145 * 1024) return url;
        var scale = Math.min(1, 500 / Math.max(1, canvas.width));
        var off = document.createElement('canvas');
        off.width = Math.max(1, Math.round(canvas.width * scale));
        off.height = Math.max(1, Math.round(canvas.height * scale));
        var octx = off.getContext('2d');
        if (!octx) return url;
        octx.drawImage(canvas, 0, 0, off.width, off.height);
        return off.toDataURL('image/png');
      }

      if (canvas && ctx) {
        setupCanvasSize();
        canvas.addEventListener('pointerdown', function (ev) {
          if (ev.button !== 0 && ev.pointerType === 'mouse') return;
          ev.preventDefault();
          setupCanvasSize();
          clearFieldError(null, canvasErr);
          try {
            history.push(ctx.getImageData(0, 0, canvas.width, canvas.height));
            if (history.length > 15) history.shift();
          } catch (_e) { /* ignore */ }
          var pt = getCanvasPoint(ev);
          ctx.strokeStyle = readInkColor();
          ctx.lineWidth = 2.4;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(pt.x, pt.y);
          ctx.lineTo(pt.x + 0.1, pt.y + 0.1);
          ctx.stroke();
          hasInk = true;
          drawing = true;
          activePointerId = ev.pointerId;
          syncPadButtons();
          try { canvas.setPointerCapture(ev.pointerId); } catch (_e) { /* ignore */ }
        });
        canvas.addEventListener('pointermove', function (ev) {
          if (!drawing) return;
          if (activePointerId !== null && ev.pointerId !== activePointerId) return;
          ev.preventDefault();
          var pt = getCanvasPoint(ev);
          ctx.lineTo(pt.x, pt.y);
          ctx.stroke();
        });
        var endStroke = function () {
          if (!drawing) return;
          drawing = false;
          ctx.closePath();
          if (activePointerId !== null) {
            try { canvas.releasePointerCapture(activePointerId); } catch (_e) { /* ignore */ }
            activePointerId = null;
          }
        };
        canvas.addEventListener('pointerup', endStroke);
        canvas.addEventListener('pointercancel', endStroke);
      }

      if (undoBtn && canvas && ctx) {
        undoBtn.addEventListener('click', function () {
          if (!history.length) return;
          var prev = history.pop();
          ctx.putImageData(prev, 0, 0);
          hasInk = history.length > 0;
          syncPadButtons();
        });
      }
      if (clearBtn && canvas && ctx) {
        clearBtn.addEventListener('click', function () {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          ctx.restore();
          history = [];
          hasInk = false;
          syncPadButtons();
        });
      }
      if (signerInp) signerInp.addEventListener('input', function () { clearFieldError(signerInp, signerErr); });
      if (agreeChk) agreeChk.addEventListener('change', function () { clearFieldError(agreeChk, agreeErr); });

      if (resignBtn && padSection) {
        resignBtn.addEventListener('click', function () {
          padSection.classList.remove('d-none');
          if (savedWrap) savedWrap.classList.add('d-none');
          setupCanvasSize();
          if (signerInp) signerInp.focus();
        });
      }
      if (cancelResignBtn && padSection) {
        cancelResignBtn.addEventListener('click', function () {
          padSection.classList.add('d-none');
          if (savedWrap) savedWrap.classList.remove('d-none');
        });
      }
      if (clearSavedBtn) {
        clearSavedBtn.addEventListener('click', function () {
          var runClear = function () {
            clearSavedBtn.disabled = true;
            fetch('/patient/saveconsent', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({ patientId: pid, clearSignature: true })
            }).then(function (r) {
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            }).then(function (wrapRes) {
              if (!wrapRes.ok || !wrapRes.data || wrapRes.data.ok === false) {
                throw new Error((wrapRes.data && wrapRes.data.error) || 'Could not remove signature.');
              }
              refreshAccordionsAndBilling();
              if (window.uiNotify) window.uiNotify('Saved signature removed.', 'success');
              if (typeof reloadFn === 'function') reloadFn('Saved signature removed.');
            }).catch(function (err) {
              clearSavedBtn.disabled = false;
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not remove signature.', 'error');
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Remove Signed Signature',
              message: 'Remove the saved signature image from this patient consent record?',
              confirmLabel: 'Remove Signature',
              danger: true
            }).then(function (ok) { if (ok) runClear(); });
          } else {
            runClear();
          }
        });
      }

      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        clearFieldError(signerInp, signerErr);
        clearFieldError(agreeChk, agreeErr);
        clearFieldError(null, canvasErr);
        if (feedback) { feedback.className = 'ui-clinical-feedback'; feedback.textContent = ''; }

        var payload = {
          patientId: pid,
          treatmentConsent: Boolean(form.querySelector('input[name="treatmentConsent"]') && form.querySelector('input[name="treatmentConsent"]').checked),
          photoConsent: Boolean(form.querySelector('input[name="photoConsent"]') && form.querySelector('input[name="photoConsent"]').checked),
          smsConsent: Boolean(form.querySelector('input[name="smsConsent"]') && form.querySelector('input[name="smsConsent"]').checked),
          emailConsent: Boolean(form.querySelector('input[name="emailConsent"]') && form.querySelector('input[name="emailConsent"]').checked),
          notes: String((form.querySelector('#consentNotes') || {}).value || '').trim()
        };

        var padVisible = padSection && !padSection.classList.contains('d-none');
        if (padVisible && hasInk) {
          var sName = signerInp ? signerInp.value.trim() : '';
          var agreed = Boolean(agreeChk && agreeChk.checked);
          var invalid = false;
          if (!sName) {
            setFieldError(signerInp, signerErr, 'Enter the signer name before saving.');
            invalid = true;
          }
          if (!agreed) {
            setFieldError(agreeChk, agreeErr, 'Confirm that the signer has read and agrees to the consent terms.');
            invalid = true;
          }
          if (invalid) return;
          var pngUrl = exportCompactPng();
          var b64 = pngUrl.slice(pngUrl.indexOf(',') + 1);
          var estBytes = Math.floor((b64.length * 3) / 4);
          if (estBytes > 150 * 1024) {
            setFieldError(null, canvasErr, 'Signature image is too large (max 150 KB). Please clear and sign again.');
            return;
          }
          payload.signatureData = pngUrl;
          payload.signedName = sName;
          payload.agreed = true;
        }

        if (saveBtn) saveBtn.disabled = true;
        fetch('/patient/saveconsent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(payload)
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
        }).then(function (wrapRes) {
          if (!wrapRes.ok || !wrapRes.data || wrapRes.data.ok === false) {
            var errMsg = (wrapRes.data && wrapRes.data.error) || 'Could not save consent.';
            if (wrapRes.data && wrapRes.data.field === 'signedName') setFieldError(signerInp, signerErr, errMsg);
            else if (wrapRes.data && wrapRes.data.field === 'agreed') setFieldError(agreeChk, agreeErr, errMsg);
            else if (wrapRes.data && wrapRes.data.field === 'signature') setFieldError(null, canvasErr, errMsg);
            throw new Error(errMsg);
          }
          var okMsg = (wrapRes.data && wrapRes.data.message) || 'Consent saved.';
          if (window.dentagramSync) window.dentagramSync.notify('patient');
          if (window.uiNotify) window.uiNotify(okMsg, 'success');
          refreshAccordionsAndBilling();
          if (typeof reloadFn === 'function') reloadFn(okMsg);
        }).catch(function (err) {
          if (saveBtn) saveBtn.disabled = false;
          if (feedback) {
            feedback.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
            feedback.textContent = (err && err.message) || 'Could not save consent.';
          }
        });
      });

      if (window.ResizeObserver && wrap) {
        new window.ResizeObserver(function () {
          if (padSection && !padSection.classList.contains('d-none')) setupCanvasSize();
        }).observe(wrap);
      }
      syncPadButtons();
    }

    function openEstimateManager(opener) {
      var pid = resolvePatientId();
      if (!pid) return;
      switchPrimaryTab('billing');
      setTimeout(function () {
        var estEl = document.querySelector('[data-estimates-section]');
        if (estEl && estEl.scrollIntoView) estEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 150);
    }

    function loadInlineTabPanel(tabName, savedMessage, highlightBill) {
      var pid = resolvePatientId();
      var pane = document.getElementById('pdInlinePane');
      if (!pid || !pane) return Promise.resolve(false);
      wireBillingDelegationOn(pane, function () { return pdInlineReload; });

      function bindInlineForms(root, reloadFn, isBillingTab) {
        if (window.htmx) window.htmx.process(root);
        if (window.dentagramFileUploader && typeof window.dentagramFileUploader.initAll === 'function') {
          window.dentagramFileUploader.initAll(root);
        }
        var fInpP = root.querySelector('.ui-dropzone-input, input[type="file"]');
        if (fInpP && !fInpP.dataset.pdTitleFillBound) {
          fInpP.dataset.pdTitleFillBound = '1';
          fInpP.addEventListener('change', function () {
            var f = fInpP.files && fInpP.files[0];
            var tInp = root.querySelector('#fileTitle, input[name="title"]');
            if (f && tInp && !String(tInp.value || '').trim()) {
              tInp.value = String(f.name || '').replace(/\.[^.]+$/, '').slice(0, 120);
            }
          });
        }
        if (window.uiWireBillingPaymentModeSync) window.uiWireBillingPaymentModeSync(root);
        if (savedMessage) {
          var fb = root.querySelector('.ui-clinical-feedback');
          if (fb) {
            fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
            fb.textContent = savedMessage;
          }
        }
        qsa('form', root).forEach(function (form) {
          if (form.id === 'pdSaveEstimateForm') return;
          if ((form.id === 'uiAddPrescriptionForm' || form.querySelector('input[name="medicine"]')) && !form.dataset.pdRxCheckBound) {
            form.dataset.pdRxCheckBound = '1';
            form.addEventListener('submit', function (ev) {
              if (typeof window.uiCheckRxFormSubmit === 'function' && window.uiCheckRxFormSubmit(form, ev)) {
                ev.preventDefault();
                ev.stopImmediatePropagation();
              }
            }, true);
          }
          form.addEventListener('ui:clinical-saved', function (ev) {
            if (form.getAttribute('data-r2-uploader-form') === '1' || (form.closest && form.closest('[data-r2-uploader-bound="1"]'))) {
              pdLastR2Message = (ev && ev.detail && ev.detail.message) || '';
              return;
            }
            loadTimelineView(activeFilter);
            refreshAccordionsAndBilling();
            var isNewBill = Boolean(isBillingTab && form.id && form.id.indexOf('uiAddBillForm_') === 0);
            reloadFn((ev && ev.detail && ev.detail.message) || 'Saved.', isNewBill);
          });
        });
      }

      if (tabName === 'billing') {
        pdInlineReload = function (msg, hl) { return loadInlineTabPanel('billing', msg, hl); };
        pane.innerHTML = '<div id="pdInlineBillWrap"><div class="card p-3 text-muted small">Loading billing ledger...</div></div><div id="pdInlineEstimateWrap"></div>';
        return fetch('/patient/getaddbill?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            var billWrap = document.getElementById('pdInlineBillWrap');
            if (billWrap) {
              swapHtml(billWrap, html);
              bindInlineForms(billWrap, pdInlineReload, true);
              if (highlightBill) highlightNewestBillCard(billWrap);
            }
            var estWrap = document.getElementById('pdInlineEstimateWrap');
            if (estWrap) estWrap.innerHTML = '';
            return true;
          }).catch(function () {
            pane.innerHTML = '<div class="alert alert-danger">Unable to load Billing workspace.</div>';
            return false;
          });
      }

      if (tabName === 'rx') {
        pdInlineReload = function (msg) { return loadInlineTabPanel('rx', msg); };
        pane.innerHTML = '<div class="card p-3 text-muted small">Loading prescriptions...</div>';
        return fetch('/patient/getaddprescription?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            swapHtml(pane, '<div id="pdInlineRxWrap">' + html + '</div>');
            bindInlineForms(pane, pdInlineReload, false);
            return true;
          }).catch(function () {
            pane.innerHTML = '<div class="alert alert-danger">Unable to load Prescriptions workspace.</div>';
            return false;
          });
      }

      if (tabName === 'files') {
        pdInlineReload = function (msg) { return loadInlineTabPanel('files', msg); };
        pane.innerHTML = '<div class="card p-3"><div class="p-2 text-muted small">Loading radiographs &amp; files...</div></div>';
        return fetch('/patient/addpatientfile?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            swapHtml(pane, '<div class="card p-3" id="pdTimelineFilesCard"><h2 class="h6 mb-3 font-weight-bold">Radiographs, X-Rays &amp; Files</h2>' + html + '</div>');
            bindInlineForms(pane, pdInlineReload, false);
            refreshPatientFileCount(pid);
            return true;
          }).catch(function () {
            pane.innerHTML = '<div class="alert alert-danger">Unable to load Radiographs &amp; Files.</div>';
            return false;
          });
      }

      if (tabName === 'lab') {
        pdInlineReload = function (msg) { return loadInlineTabPanel('lab', msg); };
        pane.innerHTML = '<div class="card p-3"><div class="p-2 text-muted small">Loading lab orders...</div></div>';
        return fetch('/patient/addpatientlaborder?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            swapHtml(pane, '<div class="card p-3" id="pdInlineLabWrap"><h2 class="h6 mb-3 font-weight-bold">Lab Orders</h2>' + html + '</div>');
            bindInlineForms(pane, pdInlineReload, false);
            return true;
          }).catch(function () {
            pane.innerHTML = '<div class="alert alert-danger">Unable to load Lab Orders.</div>';
            return false;
          });
      }

      if (tabName === 'profile') {
        pdInlineReload = function (msg) { return loadInlineTabPanel('profile', msg); };
        var p = currentPatient || {};
        var isAct = p.active !== false;
        pane.innerHTML =
          '<div class="row">' +
            '<div class="col-lg-6 col-12 mb-3">' +
              '<div class="card p-3 h-100">' +
                '<div class="d-flex flex-wrap align-items-center justify-content-between mb-3 ui-pd-gap-sm">' +
                  '<h2 class="h6 m-0 font-weight-bold">Patient Profile &amp; Alerts</h2>' +
                  '<div class="d-flex flex-wrap ui-pd-gap-sm">' +
                    '<button type="button" class="btn btn-xs btn-outline-secondary js-pd-profile-alerts">Allergies / Alerts</button>' +
                    '<button type="button" class="btn btn-xs btn-primary js-pd-profile-edit">Edit Info</button>' +
                  '</div>' +
                '</div>' +
                '<dl class="row small mb-3">' +
                  '<dt class="col-5 text-muted">Full Name</dt><dd class="col-7">' + esc(p.fullName || '--') + '</dd>' +
                  '<dt class="col-5 text-muted">File #</dt><dd class="col-7 tabular-nums">' + esc(p.fileNumber || '--') + '</dd>' +
                  '<dt class="col-5 text-muted">Mobile</dt><dd class="col-7 tabular-nums"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="mobile" data-label="Mobile" data-value="' + esc(p.mobile || '') + '" title="Click to edit">' + esc(p.mobile || 'Add mobile') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                  '<dt class="col-5 text-muted">Email</dt><dd class="col-7"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="email" data-label="Email" data-value="' + esc(p.email || '') + '" title="Click to edit">' + esc(p.email || 'Add email') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                  '<dt class="col-5 text-muted">DOB / Age</dt><dd class="col-7 tabular-nums">' + esc([p.dob, p.age ? (p.age + ' yrs') : ''].filter(Boolean).join(' · ') || '--') + '</dd>' +
                  '<dt class="col-5 text-muted">Blood Group</dt><dd class="col-7"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="bloodGroup" data-label="Blood Group" data-value="' + esc(p.bloodGroup || '') + '" title="Click to edit">' + esc(p.bloodGroup || 'Add blood group') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                  '<dt class="col-5 text-muted">Address</dt><dd class="col-7"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="address" data-label="Address" data-value="' + esc(p.address || '') + '" title="Click to edit">' + esc(p.address || 'Add address') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                  '<dt class="col-5 text-muted">Allergies</dt><dd class="col-7"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="allergies" data-label="Allergies" data-value="' + esc(p.allergies || '') + '" title="Click to edit">' + esc(p.allergies || 'None recorded') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                  '<dt class="col-5 text-muted">Notes</dt><dd class="col-7"><button type="button" class="btn btn-link btn-sm p-0 text-left js-pd-inline-field" data-field="notes" data-label="Notes" data-value="' + esc(p.notes || '') + '" title="Click to edit">' + esc(p.notes || 'Add notes') + ' <i class="fas fa-pencil-alt fa-xs text-muted ml-1" aria-hidden="true"></i></button></dd>' +
                '</dl>' +
                '<div class="d-flex flex-wrap ui-pd-gap-sm pt-2 border-top">' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary" data-pd-quick="vitals"><i class="fas fa-heartbeat mr-1" aria-hidden="true"></i>Vitals</button>' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary" data-pd-quick="notes"><i class="far fa-sticky-note mr-1" aria-hidden="true"></i>Clinical Notes</button>' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary js-pd-open-reports"><i class="fas fa-file-medical-alt mr-1" aria-hidden="true"></i>Diagnostic Reports</button>' +
                  '<a id="ListItemPatientComm" href="/patient/patientcommunication?PatientID=' + encodeURIComponent(pid) + '" class="btn btn-xs btn-outline-secondary"><i class="fas fa-comments mr-1" aria-hidden="true"></i>Patient Communication</a>' +
                '</div>' +
                '<hr class="my-3">' +
                '<div class="d-flex flex-wrap ui-pd-gap-sm">' +
                  '<button type="button" id="btnDeactivatePatientAction" data-active="' + (isAct ? 'true' : 'false') + '" class="btn btn-xs ' + (isAct ? 'btn-outline-danger' : 'btn-outline-success') + '"><i class="fas fa-user-times mr-1" aria-hidden="true"></i><span id="pdDeactivateLabel">' + (isAct ? 'Deactivate Patient' : 'Reactivate Patient') + '</span></button>' +
                  '<button type="button" id="btnDeletePatientAction" data-ui-self-confirm="1" class="btn btn-xs btn-outline-danger"><i class="fas fa-trash-alt mr-1" aria-hidden="true"></i>Delete Patient</button>' +
                '</div>' +
              '</div>' +
            '</div>' +
            '<div class="col-lg-6 col-12 mb-3">' +
              '<div class="card p-3 h-100">' +
                '<h2 class="h6 mb-3 font-weight-bold">Patient Consents</h2>' +
                '<div id="pdInlineConsentsWrap"><div class="text-muted small">Loading consents...</div></div>' +
              '</div>' +
            '</div>' +
          '</div>';
        var edBtn = pane.querySelector('.js-pd-profile-edit');
        if (edBtn) edBtn.addEventListener('click', function (ev) { openFullEditPatientModal(ev.currentTarget); });
        var alBtn = pane.querySelector('.js-pd-profile-alerts');
        if (alBtn) alBtn.addEventListener('click', function (ev) { openMedicalAlertModal(ev.currentTarget); });
        var repBtn = pane.querySelector('.js-pd-open-reports');
        if (repBtn) repBtn.addEventListener('click', function (ev) { openPanelAction('Diagnostic Reports', '/patient/addpatientreport', ev.currentTarget); });
        qsa('.js-pd-inline-field', pane).forEach(function (fieldBtn) {
          fieldBtn.addEventListener('click', function () {
            var dd = fieldBtn.closest('dd');
            if (!dd || dd.querySelector('input')) return;
            var key = fieldBtn.getAttribute('data-field');
            var label = fieldBtn.getAttribute('data-label') || key;
            var curVal = fieldBtn.getAttribute('data-value') || '';
            var origHtml = dd.innerHTML;
            dd.innerHTML =
              '<div class="d-flex align-items-center ui-gap-1">' +
                '<input type="text" class="form-control form-control-sm js-pd-if-input" value="' + esc(curVal) + '" aria-label="Edit ' + esc(label) + '">' +
                '<button type="button" class="btn btn-xs btn-primary js-pd-if-save">Save</button>' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-pd-if-cancel">Cancel</button>' +
              '</div>';
            var inp = dd.querySelector('.js-pd-if-input');
            var saveB = dd.querySelector('.js-pd-if-save');
            var cancelB = dd.querySelector('.js-pd-if-cancel');
            if (inp && typeof inp.focus === 'function') inp.focus();
            var restore = function () { dd.innerHTML = origHtml; loadInlineTabPanel('profile', ''); };
            var doSave = function () {
              var nextVal = inp.value.trim();
              saveB.disabled = true;
              var payload = { pk: pid, expectedVersion: p.version != null ? Number(p.version) : undefined };
              payload[key] = nextVal;
              fetch('/patient/editpersonalinformationpk', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify(payload)
              })
                .then(function (r) {
                  return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
                })
                .then(function (wrap) {
                  if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                    throw new Error((wrap.data && wrap.data.error) || 'Could not save ' + label + '.');
                  }
                  if (wrap.data && wrap.data.patient) hydrateHeaderSummary(wrap.data.patient);
                  else if (currentPatient) { currentPatient[key] = nextVal; hydrateHeaderSummary(currentPatient); }
                  if (window.dentagramSync) window.dentagramSync.notify('patient');
                  if (window.uiNotify) window.uiNotify(label + ' updated.', 'success');
                  loadInlineTabPanel('profile', '');
                })
                .catch(function (err) {
                  saveB.disabled = false;
                  if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not save ' + label + '.', 'error');
                });
            };
            cancelB.addEventListener('click', restore);
            saveB.addEventListener('click', doSave);
            inp.addEventListener('keydown', function (ev2) {
              if (ev2.key === 'Enter') { ev2.preventDefault(); doSave(); }
              else if (ev2.key === 'Escape') { ev2.preventDefault(); restore(); }
            });
          });
        });
        return fetch('/patient/editconsentlist?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            var cWrap = document.getElementById('pdInlineConsentsWrap');
            if (cWrap) {
              swapHtml(cWrap, html);
              bindInlineForms(cWrap, pdInlineReload, false);
              initConsentSignaturePad(cWrap, pid, pdInlineReload);
            }
            return true;
          }).catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load consents.', 'error');
            return false;
          });
      }
      return Promise.resolve(false);
    }

    function switchPrimaryTab(tabName) {
      activePrimaryTab = tabName || 'timeline';
      var tabsWrap = document.getElementById('pdPrimaryTabs');
      if (tabsWrap) {
        qsa('[data-pd-tab]', tabsWrap).forEach(function (t) {
          var on = t.getAttribute('data-pd-tab') === activePrimaryTab;
          t.classList.toggle('active', on);
          t.classList.toggle('is-active', on);
          t.setAttribute('aria-selected', on ? 'true' : 'false');
        });
      }
      var tlSec = document.getElementById('pdTimelineSection');
      var inSec = document.getElementById('pdInlineSection');
      var isTl = activePrimaryTab === 'timeline';
      if (tlSec) tlSec.classList.toggle('d-none', !isTl);
      if (inSec) inSec.classList.toggle('d-none', isTl);
      if (!isTl) {
        loadInlineTabPanel(activePrimaryTab, '');
      }
    }
    window.pdSwitchPrimaryTab = switchPrimaryTab;

    function openMedicalAlertModal(opener) {
      var pid = resolvePatientId();
      if (!pid) return;
      openPdDrawer('Add Allergy / Medical Condition', opener);
      var bodyEl = document.getElementById('pdActionModalBody');
      var quickAllergies = ['Penicillin', 'Diabetes', 'Hypertension', 'Warfarin', 'Latex', 'NSAIDs', 'Pregnancy'];
      bodyEl.innerHTML =
        '<form id="pdAddAlertForm">' +
          '<div class="mb-2">' +
            '<div class="small text-muted mb-1">Quick pick:</div>' +
            '<div class="d-flex flex-wrap ui-gap-1-5">' +
              quickAllergies.map(function (lbl) {
                return '<button type="button" class="btn btn-xs btn-outline-secondary js-pd-allergy-chip" data-allergy="' + esc(lbl) + '">' + esc(lbl) + '</button>';
              }).join('') +
            '</div>' +
          '</div>' +
          '<div class="form-group mb-2"><label for="pdCondInput" class="small mb-1">Condition or Allergy</label><input id="pdCondInput" class="form-control form-control-sm" required placeholder="e.g., Penicillin Allergy, Diabetes, Hypertension"></div>' +
          '<div id="pdAddAlertErr" class="alert alert-danger d-none py-2 px-3 mt-1 mb-2" role="alert"></div>' +
          '<div class="d-flex justify-content-end"><button type="submit" class="btn btn-sm btn-primary">Save Medical Alert</button></div>' +
        '</form>';

      qsa('.js-pd-allergy-chip', bodyEl).forEach(function (chip) {
        chip.addEventListener('click', function () {
          var inp = document.getElementById('pdCondInput');
          if (!inp) return;
          var val = chip.getAttribute('data-allergy') || '';
          var parts = inp.value.split(',').map(function (s) { return s.trim(); }).filter(Boolean);
          if (parts.indexOf(val) === -1) parts.push(val);
          inp.value = parts.join(', ');
          chip.classList.add('btn-primary');
          chip.classList.remove('btn-outline-secondary');
          inp.focus();
        });
      });

      document.getElementById('pdAddAlertForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var sb = e.currentTarget.querySelector('button[type="submit"]');
        var errEl = document.getElementById('pdAddAlertErr');
        if (errEl) { errEl.classList.add('d-none'); errEl.textContent = ''; }
        if (sb && sb.disabled) return;
        var val = document.getElementById('pdCondInput').value.trim();
        if (!val) return;
        if (sb) sb.disabled = true;
        fetch('/patient/addpatientmedicalconditionspk', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ patientId: pid, medicalConditionList: val })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
        }).then(function (wrap) {
          if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
            var aErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not save medical alert.'));
            aErr.status = wrap.status || 400;
            throw aErr;
          }
          if (wrap.data && Array.isArray(wrap.data.conditions)) {
            currentPatientConditions = wrap.data.conditions;
          }
          if (currentPatient && wrap.data && Array.isArray(wrap.data.medicalAlerts)) {
            currentPatient.medicalAlerts = wrap.data.medicalAlerts;
          }
          if (window.uiCloseModal) window.uiCloseModal('#pdActionModal');
          if (window.uiNotify) window.uiNotify('Medical alert saved.', 'success');
          if (window.dentagramSync) window.dentagramSync.notify('patient');
          refreshAccordionsAndBilling();
        }).catch(function (err) {
          if (err && err.status === 401) {
            var draftMsg = 'Your session expired. <a href="/account/login" target="_blank" rel="noopener" class="alert-link">Sign in in a new tab</a> (your unsaved changes are still here), then click Save again.';
            if (errEl) { errEl.innerHTML = draftMsg; errEl.classList.remove('d-none'); }
            else if (window.uiNotify) window.uiNotify('Session expired. Sign in in a new tab to keep your draft.', 'error');
            if (sb) sb.disabled = false;
            return;
          }
          var msg = window.uiFormatFriendlyError
            ? window.uiFormatFriendlyError(err, 'Could not save medical alert.')
            : ((err && err.message) || 'Could not save medical alert.');
          if (errEl) { errEl.textContent = msg; errEl.classList.remove('d-none'); }
          else if (window.uiNotify) window.uiNotify(msg, 'error');
          if (sb) sb.disabled = false;
        });
      });
    }

    function initPatientChart() {
      var pid = resolvePatientId();
      if (!pid) {
        document.getElementById('pdWorkspaceWrap').classList.add('d-none');
        var emp = document.getElementById('pdEmptyState');
        emp.classList.remove('d-none');
        fetch('/api/patients?q=' + encodeURIComponent(pid), { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : { patients: [] }; })
          .then(function (res) {
            var pts = (res && res.patients) || [];
            if (!pts.length) {
              emp.innerHTML =
                '<div class="ui-empty-state" role="status">' +
                  '<p class="ui-empty-state-title">No patients registered yet</p>' +
                  '<p class="ui-empty-state-desc">Register a patient first or search the directory before opening a clinical chart.</p>' +
                  '<div class="ui-empty-state-actions">' +
                    '<button type="button" class="btn btn-sm btn-primary" data-ui-action="new-patient">Register a Patient</button>' +
                    '<a href="/home/search" class="btn btn-sm btn-outline-secondary">Open Search Directory</a>' +
                  '</div>' +
                '</div>';
            } else {
              var opts = pts.map(function (p) { return '<option value="' + esc(p.id) + '">' + esc(p.fullName) + ' (#' + esc(p.fileNumber) + ')</option>'; }).join('');
              emp.innerHTML =
                '<div class="ui-empty-state">' +
                  '<p class="ui-empty-state-title">Select a patient to view chart</p>' +
                  '<p class="ui-empty-state-desc">Choose a registered patient below to open their clinical timeline, billing, and odontogram.</p>' +
                  '<div class="ui-empty-state-actions">' +
                    '<select id="pdEmptyPicker" class="form-control form-control-sm" aria-label="Select patient">' + opts + '</select>' +
                    '<button type="button" id="pdEmptyGoBtn" class="btn btn-sm btn-primary">Open Patient Chart</button>' +
                  '</div>' +
                '</div>';
              document.getElementById('pdEmptyGoBtn').addEventListener('click', function () {
                var sel = document.getElementById('pdEmptyPicker');
                if (sel && sel.value) window.location.href = '/patient/detail?patientid=' + encodeURIComponent(sel.value);
              });
            }
          });
        return;
      }

      fetch('/api/patients?q=' + encodeURIComponent(pid), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.json() : { patients: [] }; })
        .then(function (res) {
          var found = ((res && res.patients) || []).find(function (p) { return String(p.id) === String(pid); });
          if (found) hydrateHeaderSummary(found);
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load patient record.', 'error');
        });

      if (!qs('#divid').children.length) loadTimelineView('all');
      refreshPatientFileCount(pid);
    }

    document.addEventListener('DOMContentLoaded', function () {
      if (!document.getElementById('pdWorkspaceWrap')) return;
      initPatientChart();

      var boardBtn = document.getElementById('BtnBoardView');
      var tableBtn = document.getElementById('BtnTableView');
      if (boardBtn && tableBtn) {
        boardBtn.addEventListener('click', function () {
          viewMode = 'board';
          boardBtn.className = 'btn btn-sm btn-primary active';
          tableBtn.className = 'btn btn-sm btn-outline-secondary';
          boardBtn.setAttribute('aria-pressed', 'true');
          tableBtn.setAttribute('aria-pressed', 'false');
          loadTimelineView(activeFilter);
        });
        tableBtn.addEventListener('click', function () {
          viewMode = 'table';
          tableBtn.className = 'btn btn-sm btn-primary active';
          boardBtn.className = 'btn btn-sm btn-outline-secondary';
          tableBtn.setAttribute('aria-pressed', 'true');
          boardBtn.setAttribute('aria-pressed', 'false');
          loadTimelineView(activeFilter);
        });
      }

      var tabBar = document.getElementById('pdTimelineTabs');
      if (tabBar) {
        tabBar.addEventListener('click', function (e) {
          var tab = e.target && e.target.closest ? e.target.closest('[data-pd-filter]') : null;
          if (!tab) return;
          activeFilter = tab.getAttribute('data-pd-filter') || 'all';
          window.flagA = activeFilter;
          qsa('[data-pd-filter]', tabBar).forEach(function (b) {
            var on = b === tab;
            b.classList.remove('btn-primary', 'btn-outline-secondary', 'active');
            b.classList.add(on ? 'btn-primary' : 'btn-outline-secondary');
            if (on) b.classList.add('active');
            b.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          if (viewMode === 'table') {
            loadTimelineView(activeFilter);
          } else if (activeFilter === 'sms' || loadedTimelineSource !== 'all') {
            loadTimelineView(activeFilter);
          } else {
            applyTimelineFilter();
          }
        });
      }

      document.addEventListener('click', function (e) {
        var resetBtn = e.target && e.target.closest ? e.target.closest('#pdResetTimelineFilterBtn') : null;
        if (resetBtn && tabBar) {
          var allTab = qs('[data-pd-filter="all"]', tabBar);
          if (allTab) allTab.click();
          return;
        }
        var consentBtn = e.target && e.target.closest ? e.target.closest('#pdBtnEditConsents') : null;
        if (consentBtn) {
          switchPrimaryTab('profile');
          return;
        }
        var openBillsBtn = e.target && e.target.closest ? e.target.closest('.js-pd-open-bills, #pdHeaderPendingBtn') : null;
        if (openBillsBtn) {
          switchPrimaryTab('billing');
          return;
        }
      });

      var primaryTabs = document.getElementById('pdPrimaryTabs');
      if (primaryTabs) {
        primaryTabs.addEventListener('click', function (e) {
          var tabBtn = e.target && e.target.closest ? e.target.closest('[data-pd-tab]') : null;
          if (!tabBtn) return;
          switchPrimaryTab(tabBtn.getAttribute('data-pd-tab') || 'timeline');
        });
      }

      document.addEventListener('click', function (e) {
        var btn = e.target && e.target.closest ? e.target.closest('[data-pd-quick]') : null;
        if (!btn) return;
        var act = btn.getAttribute('data-pd-quick');
        var pid = resolvePatientId();
        if (act === 'clinical-exam') openPanelAction('Clinical Examination', '/patient/getclinicalexamination', btn);
        else if (act === 'procedures') openPanelAction('Procedures', '/patient/getaddprocedure', btn);
        else if (act === 'vitals') openPanelAction('Patient Vitals', '/patient/addpatientvitals1', btn);
        else if (act === 'notes') openPanelAction('Clinical Notes', '/patient/getpatientnotes', btn);
        else if (act === 'schedule') {
          if (window.uiOpenQuickBook) window.uiOpenQuickBook({ patientId: pid, patientName: currentPatient ? currentPatient.fullName : '' });
        } else if (act === 'checkin') {
          fetch('/patient/addpatienttoqueue?patientID=' + encodeURIComponent(pid), { method: 'POST', credentials: 'same-origin' })
            .then(function (r) {
              if (!r.ok) throw new Error('Could not check in patient (HTTP ' + r.status + ').');
              return r.json();
            })
            .then(function (d) {
              if (window.uiRefreshDashboardKpis) window.uiRefreshDashboardKpis();
              loadTimelineView(activeFilter || 'all');
              if (window.uiNotify) window.uiNotify((d && d.message) || 'Patient added to waiting queue.', 'success');
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not check in patient.', 'error');
            });
        }
      });

      var btnAlert = document.getElementById('pdBtnMedicalAlert');
      if (btnAlert) btnAlert.addEventListener('click', function (e) { openMedicalAlertModal(e.currentTarget); });
      var btnProfile = document.getElementById('pdBtnEditProfile');
      if (btnProfile) btnProfile.addEventListener('click', function (e) { openFullEditPatientModal(e.currentTarget); });

      document.addEventListener('click', function (e) {
        var btnDeletePatient = e.target && e.target.closest ? e.target.closest('#btnDeletePatientAction') : null;
        if (btnDeletePatient) {
          var pid = resolvePatientId();
          if (!pid) return;
          var pName = currentPatient ? currentPatient.fullName : 'this patient';
          var runDelete = function () {
            btnDeletePatient.disabled = true;
            fetch('/patient/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({ patientId: pid })
            }).then(function (r) { return r.json(); }).then(function (res) {
              if (!res || !res.ok) throw new Error((res && res.error) || 'Could not delete patient');
              if (window.dentagramSync) window.dentagramSync.notify('patient');
              if (window.uiNotify) window.uiNotify('Patient deleted.', 'success');
              window.location.href = '/home/search';
            }).catch(function (err) {
              btnDeletePatient.disabled = false;
              var msg = window.uiFormatFriendlyError
                ? window.uiFormatFriendlyError(err, 'Could not delete patient.')
                : ((err && err.message) || 'Could not delete patient.');
              if (window.uiNotify) window.uiNotify(msg, 'error');
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Delete Patient Permanently',
              message: 'Permanently delete ' + pName + ' and all associated appointments, invoices, payments, and notes? This cannot be undone.',
              confirmLabel: 'Delete Permanently',
              danger: true
            }).then(function (ok) { if (ok) runDelete(); });
          } else {
            runDelete();
          }
          return;
        }

        var btnDeactivate = e.target && e.target.closest ? e.target.closest('#btnDeactivatePatientAction') : null;
        if (btnDeactivate) {
          var pidD = resolvePatientId();
          if (!pidD) return;
          var currentlyActive = btnDeactivate.getAttribute('data-active') !== 'false';
          var nextActive = !currentlyActive;
          var pNameD = currentPatient ? currentPatient.fullName : 'this patient';
          var runToggle = function () {
            fetch('/patient/updatepatientactive', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ patientId: pidD, active: nextActive })
            }).then(function (r) {
              if (!r.ok) throw new Error('Could not update patient status (HTTP ' + r.status + ').');
              if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
              return r.json();
            }).then(function (res) {
              var resolvedActive = (res && typeof res.active === 'boolean') ? res.active : nextActive;
              if (!currentPatient) currentPatient = { id: pidD, active: resolvedActive };
              else currentPatient.active = resolvedActive;
              var deactBtnNow = document.getElementById('btnDeactivatePatientAction');
              var deactLblNow = document.getElementById('pdDeactivateLabel');
              if (deactBtnNow && deactLblNow) {
                deactBtnNow.setAttribute('data-active', resolvedActive ? 'true' : 'false');
                deactLblNow.textContent = resolvedActive ? 'Deactivate Patient' : 'Reactivate Patient';
                deactBtnNow.classList.toggle('btn-outline-danger', resolvedActive);
                deactBtnNow.classList.toggle('btn-outline-success', !resolvedActive);
              }
              hydrateHeaderSummary(currentPatient);
              refreshAccordionsAndBilling();
              if (window.dentagramSync) window.dentagramSync.notify('patient');
              if (window.uiNotify) window.uiNotify(resolvedActive ? 'Patient reactivated.' : 'Patient deactivated.', 'success');
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update patient status.', 'error');
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: nextActive ? 'Reactivate Patient' : 'Deactivate Patient',
              message: (nextActive ? 'Restore ' : 'Deactivate ') + pNameD + '?',
              confirmLabel: nextActive ? 'Reactivate' : 'Deactivate',
              danger: !nextActive
            }).then(function (ok) { if (ok) runToggle(); });
          } else {
            runToggle();
          }
        }
      });

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        refreshAccordionsAndBilling();
        loadTimelineView(activeFilter);
        refreshPatientFileCount();
        if (activePrimaryTab !== 'timeline' && typeof pdInlineReload === 'function') {
          pdInlineReload('');
        }
      });

      document.addEventListener('dentagram:files-updated', function (ev) {
        var detail = (ev && ev.detail) || {};
        if (activePrimaryTab === 'files' && typeof pdInlineReload === 'function') {
          pdInlineReload(detail.message || pdLastR2Message || '');
          pdLastR2Message = '';
        } else {
          refreshPatientFileCount();
        }
        var pdModal = document.getElementById('pdActionModal');
        if (pdModal && (pdModal.classList.contains('is-open') || pdModal.getAttribute('data-ui-modal') === 'open')) {
          var uploaderInModal = pdModal.querySelector('[data-r2-uploader]');
          if (uploaderInModal && typeof pdActivePanelReload === 'function') {
            var reloadMsg = detail.message || pdLastR2Message || '';
            pdLastR2Message = '';
            pdActivePanelReload(reloadMsg);
          }
        }
      });

      document.addEventListener('click', function (e) {
        var hdr = e.target && e.target.closest ? e.target.closest('[data-toggle="collapse"]') : null;
        if (!hdr) return;
        var sel = hdr.getAttribute('data-target');
        var pane = sel ? qs(sel) : null;
        if (pane) {
          var open = pane.classList.toggle('show');
          hdr.setAttribute('aria-expanded', open ? 'true' : 'false');
        }
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape') {
          var pdModal = document.getElementById('pdActionModal');
          if (pdModal && (pdModal.classList.contains('is-open') || pdModal.getAttribute('data-ui-modal') === 'open')) {
            var allOpen = document.querySelectorAll('.ui-modal-backdrop.is-open, .ui-modal-backdrop[data-ui-modal="open"]');
            if (!allOpen.length || allOpen[allOpen.length - 1] === pdModal) {
              e.preventDefault();
              e.stopImmediatePropagation();
              if (window.uiCloseModal) window.uiCloseModal(pdModal);
              else {
                pdModal.classList.remove('is-open');
                pdModal.setAttribute('data-ui-modal', 'closed');
                pdModal.setAttribute('aria-hidden', 'true');
                pdModal.style.display = 'none';
              }
              return;
            }
          }
        }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        var hdr = e.target && e.target.closest ? e.target.closest('[data-toggle="collapse"]') : null;
        if (!hdr || hdr.tagName === 'BUTTON') return;
        e.preventDefault();
        hdr.click();
      }, true);
    });
  })();
