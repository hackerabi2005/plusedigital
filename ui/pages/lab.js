(function () {
      var labOrders = [];
      var labPartners = [];
      var patients = [];
      var currentOrderFileSelection = new Set();
      var currentPatientFiles = [];
      var deepLinkHandled = false;
      var autoSelectNewLabInOrder = false;

      var partnerFilter = document.getElementById('labPartnerFilter');
      var statusFilter = document.getElementById('labStatusFilter');
      var searchInput = document.getElementById('labSearchInput');
      var addLabModal = document.getElementById('addLabModal');
      var addOrderModal = document.getElementById('addOrderModal');

      /* Orders / Lab Partners Tab Switching */
      var labTabsWrap = document.getElementById('labSectionTabs');
      var labOrdersCard = document.getElementById('labOrdersCard');
      var labPartnersCard = document.getElementById('labPartnersCard');
      var labComplianceCard = document.getElementById('labComplianceCard');
      var addLabHeaderBtn = document.getElementById('openAddLabBtn');
      var addOrderHeaderBtn = document.getElementById('openAddOrderBtn');
      var labMarginsByOrderId = {};
      function loadComplianceLogs() {
        var sw = document.getElementById('sterilLogsWrap');
        var bw = document.getElementById('bmwLogsWrap');
        if (!sw && !bw) return;
        fetch('/compliance/logs', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (d) {
            var stRows = Array.isArray(d.sterilizationLogs) ? d.sterilizationLogs : (Array.isArray(d.sterilization) ? d.sterilization : []);
            var bmRows = Array.isArray(d.biomedicalWasteLogs) ? d.biomedicalWasteLogs : (Array.isArray(d.wasteLogs) ? d.wasteLogs : (Array.isArray(d.waste) ? d.waste : []));
            if (sw) {
              sw.innerHTML = stRows.length
                ? '<table class="table table-sm table-bordered mb-0"><thead><tr><th>Date</th><th>Cycle</th><th>Temp/Time</th><th>BI</th><th>Action</th></tr></thead><tbody>' +
                  stRows.slice(0, 20).map(function (x) {
                    var ok = String(x.indicatorStatus || x.indicator_status || '').toLowerCase() === 'pass';
                    return '<tr><td class="tabular-nums">' + esc(x.logDate || x.log_date || '') + '</td><td>' + esc(x.cycleNo || x.cycle_no || '') + '</td><td class="tabular-nums">' + esc(x.tempC || x.temp_c || '') + '&deg;C / ' + esc(x.durationMin || x.duration_min || '') + 'm</td><td><span class="ui-status ' + (ok ? 'ui-status-confirmed' : 'ui-status-waiting') + '">' + esc(x.indicatorStatus || x.indicator_status || '') + '</span></td><td><button type="button" class="btn btn-xs btn-outline-danger js-st-del" data-id="' + esc(x.id) + '">Del</button></td></tr>';
                  }).join('') + '</tbody></table>'
                : '<div class="small text-muted py-2">No sterilization cycles logged yet.</div>';
            }
            if (bw) {
              bw.innerHTML = bmRows.length
                ? '<table class="table table-sm table-bordered mb-0"><thead><tr><th>Date</th><th>Y/R/W/B kg</th><th>Agency</th><th>Action</th></tr></thead><tbody>' +
                  bmRows.slice(0, 20).map(function (x) {
                    return '<tr><td class="tabular-nums">' + esc(x.logDate || x.log_date || '') + '</td><td class="tabular-nums">' + esc(x.yellowKg ?? x.yellow_kg ?? 0) + ' / ' + esc(x.redKg ?? x.red_kg ?? 0) + ' / ' + esc(x.whiteKg ?? x.white_kg ?? 0) + ' / ' + esc(x.blueKg ?? x.blue_kg ?? 0) + '</td><td>' + esc(x.agencyName || x.agency_name || '—') + '</td><td><button type="button" class="btn btn-xs btn-outline-danger js-bmw-del" data-id="' + esc(x.id) + '">Del</button></td></tr>';
                  }).join('') + '</tbody></table>'
                : '<div class="small text-muted py-2">No biomedical waste entries logged yet.</div>';
            }
          }).catch(function (err) {
            var msg = '<div class="small text-danger py-2">Could not load compliance logs (' + esc((err && err.message) || 'error') + ').</div>';
            if (sw) sw.innerHTML = msg;
            if (bw) bw.innerHTML = msg;
          });
      }
      function switchLabTab(tabKey) {
        var isPartners = tabKey === 'partners';
        var isComp = tabKey === 'compliance';
        if (labOrdersCard) labOrdersCard.classList.toggle('ui-d-none', isPartners || isComp);
        if (labOrdersCard) labOrdersCard.style.display = (isPartners || isComp) ? 'none' : 'block';
        if (labPartnersCard) { labPartnersCard.classList.toggle('ui-d-none', !isPartners); labPartnersCard.style.display = isPartners ? 'block' : 'none'; }
        if (labComplianceCard) { labComplianceCard.classList.toggle('ui-d-none', !isComp); labComplianceCard.style.display = isComp ? 'block' : 'none'; }
        if (addLabHeaderBtn) {
          addLabHeaderBtn.classList.toggle('btn-primary', isPartners);
          addLabHeaderBtn.classList.toggle('btn-outline-secondary', !isPartners);
          addLabHeaderBtn.style.display = isComp ? 'none' : '';
        }
        if (addOrderHeaderBtn) {
          addOrderHeaderBtn.classList.toggle('btn-primary', !isPartners && !isComp);
          addOrderHeaderBtn.classList.toggle('btn-outline-secondary', isPartners || isComp);
          addOrderHeaderBtn.style.display = (isPartners || isComp) ? 'none' : '';
        }
        if (labTabsWrap) {
          labTabsWrap.querySelectorAll('[data-lab-tab]').forEach(function (btn) {
            var active = btn.getAttribute('data-lab-tab') === (isComp ? 'compliance' : (isPartners ? 'partners' : 'orders'));
            btn.classList.toggle('btn-primary', active);
            btn.classList.toggle('active', active);
            btn.classList.toggle('btn-outline-secondary', !active);
            btn.setAttribute('aria-selected', active ? 'true' : 'false');
          });
        }
        if (isComp) loadComplianceLogs();
      }
      var sterilForm = document.getElementById('sterilLogForm');
      if (sterilForm) sterilForm.addEventListener('submit', function (e) {
        e.preventDefault();
        fetch('/compliance/sterilization/save', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            cycleNo: (document.getElementById('stCycleNo') || {}).value || '',
            tempC: Number((document.getElementById('stTempC') || {}).value || 121),
            durationMin: Number((document.getElementById('stDurMin') || {}).value || 20),
            indicatorStatus: (document.getElementById('stIndicator') || {}).value || 'Pass',
            operatorName: (document.getElementById('stOperator') || {}).value || ''
          })
        }).then(function (r) { if (r.ok) { sterilForm.reset(); loadComplianceLogs(); if (window.uiNotify) window.uiNotify('Sterilization cycle logged.', 'success'); } });
      });
      var bmwForm = document.getElementById('bmwLogForm');
      if (bmwForm) bmwForm.addEventListener('submit', function (e) {
        e.preventDefault();
        fetch('/compliance/waste/save', {
          method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            yellowKg: Number((document.getElementById('bmwYellow') || {}).value || 0),
            redKg: Number((document.getElementById('bmwRed') || {}).value || 0),
            whiteKg: Number((document.getElementById('bmwWhite') || {}).value || 0),
            blueKg: Number((document.getElementById('bmwBlue') || {}).value || 0),
            agencyName: (document.getElementById('bmwAgency') || {}).value || '',
            receiptNo: (document.getElementById('bmwReceipt') || {}).value || ''
          })
        }).then(function (r) { if (r.ok) { bmwForm.reset(); loadComplianceLogs(); if (window.uiNotify) window.uiNotify('Biomedical waste logged.', 'success'); } });
      });
      if (labComplianceCard) labComplianceCard.addEventListener('click', function (e) {
        var stDel = e.target && e.target.closest ? e.target.closest('.js-st-del') : null;
        if (stDel) fetch('/compliance/sterilization/delete', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: stDel.getAttribute('data-id') }) }).then(loadComplianceLogs);
        var bmDel = e.target && e.target.closest ? e.target.closest('.js-bmw-del') : null;
        if (bmDel) fetch('/compliance/waste/delete', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: bmDel.getAttribute('data-id') }) }).then(loadComplianceLogs);
      });
      if (labTabsWrap) {
        labTabsWrap.addEventListener('click', function (e) {
          var btn = e.target && e.target.closest ? e.target.closest('[data-lab-tab]') : null;
          if (btn) switchLabTab(btn.getAttribute('data-lab-tab'));
        });
      }

      function parseDDMMYYYYLocal(raw) {
        var s = String(raw || '').trim();
        var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (m) return new Date(parseInt(m[3], 10), parseInt(m[2], 10) - 1, parseInt(m[1], 10));
        var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (iso) return new Date(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
        return null;
      }
      var dueDateManuallyEdited = false;
      var activeWorkPreset = '';
      var LAB_STAGE_DEFS = [
        { key: 'ordered', label: 'Ordered', value: 'Ordered' },
        { key: 'try-in', label: 'Try-In', value: 'Try-In' },
        { key: 'ready', label: 'Ready', value: 'Ready' },
        { key: 'fitted', label: 'Fitted', value: 'Fitted' },
        { key: 'remake', label: 'Remake', value: 'Remake', isRemake: true }
      ];

      function normalizeLabStage(raw) {
        var s = String(raw || '').trim().toLowerCase();
        if (s === 'new' || s === 'pending' || s === 'ordered') return 'ordered';
        if (s === 'in progress' || s === 'try-in' || s === 'try in') return 'try-in';
        if (s === 'received' || s === 'ready') return 'ready';
        if (s === 'delivered' || s === 'fitted') return 'fitted';
        if (s === 'remake' || s === 'remake required' || s === 'remake_required') return 'remake';
        return s || 'ordered';
      }

      function addDaysDDMMYYYY(days) {
        var dt = new Date();
        dt.setDate(dt.getDate() + Math.max(0, days));
        var dd = String(dt.getDate()).padStart(2, '0');
        var mm = String(dt.getMonth() + 1).padStart(2, '0');
        return dd + '/' + mm + '/' + dt.getFullYear();
      }

      function getSelectedLabTurnaroundDays() {
        var lSel = document.getElementById('orderLabSelect');
        if (!lSel || lSel.selectedIndex < 0) return 0;
        var opt = lSel.options[lSel.selectedIndex];
        var lid = (opt && opt.getAttribute('data-lab-id')) || '';
        var partner = (lid && labPartners.find(function (l) { return String(l.id) === String(lid); }))
          || labPartners.find(function (l) { return String(l.name) === String(lSel.value); });
        var raw = partner ? (partner.avgTurnaround || partner.turnaroundDays || 0) : 0;
        var n = parseInt(raw, 10);
        return (Number.isFinite(n) && n > 0 && n <= 90) ? n : 0;
      }

      function applyTurnaroundSuggestion(presetLabel, presetDays, forceDue) {
        var editIdEl = document.getElementById('editOrderId');
        var isEditing = Boolean(editIdEl && editIdEl.value);
        var hintEl = document.getElementById('orderTurnaroundHint');
        var dueInp = document.getElementById('orderDueDateInput');
        var vendorDays = getSelectedLabTurnaroundDays();
        var days = vendorDays || presetDays || 7;
        var sourceText = vendorDays
          ? ('Lab turnaround: +' + vendorDays + 'd')
          : (presetLabel ? (presetLabel + ' typical: +' + days + 'd') : ('Typical: +' + days + 'd'));
        if (hintEl) hintEl.textContent = sourceText;
        if (!isEditing && dueInp && (forceDue || !dueDateManuallyEdited)) {
          dueInp.value = addDaysDDMMYYYY(days);
        }
      }

      function formatHistoryTimestamp(iso) {
        var s = String(iso || '').trim();
        if (!s) return '';
        var dt = new Date(s);
        if (Number.isNaN(dt.getTime())) return s;
        var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        var dd = String(dt.getDate()).padStart(2, '0');
        var hh = dt.getHours();
        var ampm = hh >= 12 ? 'PM' : 'AM';
        hh = hh % 12;
        if (hh === 0) hh = 12;
        var min = String(dt.getMinutes()).padStart(2, '0');
        return dd + ' ' + months[dt.getMonth()] + ' ' + dt.getFullYear() + ', ' + hh + ':' + min + ' ' + ampm;
      }

      function renderOrderHistory(history) {
        var detailsEl = document.getElementById('orderHistoryDetails');
        var countEl = document.getElementById('orderHistoryCount');
        var listEl = document.getElementById('orderHistoryList');
        if (!detailsEl || !listEl) return;
        var items = Array.isArray(history) ? history.filter(function (h) { return h && h.to; }) : [];
        if (countEl) countEl.textContent = String(items.length);
        detailsEl.classList.remove('ui-d-none');
        if (!items.length) {
          listEl.innerHTML = '<li class="small text-muted py-1">No stage changes recorded yet.</li>';
          return;
        }
        listEl.innerHTML = items.slice().reverse().map(function (h) {
          var fromLabel = h.from ? canonicalLabStage(h.from) : '';
          var toLabel = canonicalLabStage(h.to);
          var transition = fromLabel
            ? (esc(fromLabel) + ' &rarr; <strong>' + esc(toLabel) + '</strong>')
            : ('Created as <strong>' + esc(toLabel) + '</strong>');
          var badgeCls = normalizeLabStage(h.to) === 'remake' ? ' is-remake' : '';
          return '<li class="ui-lab-history-item' + badgeCls + '">' +
            '<span>' + transition + '</span>' +
            '<span class="small text-muted tabular-nums">' + esc(formatHistoryTimestamp(h.at)) + '</span>' +
          '</li>';
        }).join('');
      }

      function canonicalLabStage(raw) {
        var key = normalizeLabStage(raw);
        var match = LAB_STAGE_DEFS.find(function (d) { return d.key === key; });
        return match ? match.value : 'Ordered';
      }

      function isOrderOverdue(o) {
        if (!o || !o.dueDate) return false;
        var st = normalizeLabStage(o.status);
        if (st === 'ready' || st === 'fitted' || st === 'completed' || st === 'cancelled') return false;
        var dueDt = parseDDMMYYYYLocal(o.dueDate);
        if (!dueDt) return false;
        var now = new Date();
        var today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
        return dueDt < today;
      }

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function getDialCode() {
        var m = document.querySelector('meta[name="clinic-dial-code"]');
        var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
        return v || '91';
      }

      function getR2MetaEnabled() {
        var m = document.querySelector('meta[name="r2-enabled"]');
        if (m) return m.getAttribute('content') === 'true';
        return window.__R2_ENABLED__ === true;
      }

      function getSelectedOrderPatient() {
        var pSel = document.getElementById('orderPatientSelect');
        if (!pSel || !pSel.options.length || pSel.selectedIndex < 0) return null;
        var opt = pSel.options[pSel.selectedIndex];
        var pid = (opt && opt.getAttribute('data-patient-id')) || '';
        if (!pid && opt && opt.value) {
          var m = String(opt.value).match(/^([^\s]+)\s*-\s*/);
          if (m) pid = m[1];
        }
        if (!pid) return null;
        return patients.find(function (pt) { return String(pt.id) === String(pid); }) || { id: pid, fullName: opt.textContent || '' };
      }

      function updateSelectedPatientPill() {
        var pill = document.getElementById('orderPatientPill');
        if (!pill) return;
        var pt = getSelectedOrderPatient();
        if (!pt || !pt.id) {
          pill.textContent = 'No patient selected — search above or click + New Patient';
          return;
        }
        var parts = [pt.fullName || 'Patient'];
        if (pt.fileNumber) parts.push('#' + pt.fileNumber);
        var ph = pt.phone || pt.mobile || '';
        if (ph) parts.push(ph);
        pill.textContent = 'Selected: ' + parts.join(' · ');
      }

      function renderPatientPicker(selectedPid, fallbackPatient) {
        var pSel = document.getElementById('orderPatientSelect');
        var qEl = document.getElementById('orderPatientSearch');
        if (!pSel) return;
        var q = ((qEl && qEl.value) || '').trim().toLowerCase();
        var prevPid = selectedPid !== undefined ? String(selectedPid || '') : ((getSelectedOrderPatient() && String(getSelectedOrderPatient().id)) || '');

        var list = patients.filter(function (pt) {
          if (!q) return true;
          var hay = [pt.fullName, pt.fileNumber, pt.phone, pt.mobile].filter(Boolean).join(' ').toLowerCase();
          return hay.indexOf(q) >= 0;
        });

        if (!q && prevPid) {
          var already = list.some(function (pt) { return String(pt.id) === prevPid; });
          if (!already) {
            var fromAll = patients.find(function (pt) { return String(pt.id) === prevPid; }) || fallbackPatient;
            if (fromAll && fromAll.id) list = [fromAll].concat(list);
          }
        }

        if (!list.length) {
          pSel.innerHTML = patients.length
            ? '<option value="" selected>No patients matched "' + esc(qEl ? qEl.value : '') + '" \u2014 click + New Patient</option>'
            : '<option value="" selected>No patients registered yet \u2014 click + New Patient</option>';
          updateSelectedPatientPill();
          return;
        }

        var activePid = (prevPid && list.some(function (pt) { return String(pt.id) === prevPid; }))
          ? prevPid
          : String(list[0].id);

        pSel.innerHTML = list.map(function (pt) {
          var val = String(pt.id) + ' - ' + String(pt.fullName || '');
          var ph = pt.phone || pt.mobile || '';
          var lbl = String(pt.fullName || 'Patient') + (pt.fileNumber ? (' (#' + pt.fileNumber + ')') : '') + (ph ? (' · ' + ph) : '');
          var isSel = activePid && String(pt.id) === activePid;
          return '<option value="' + esc(val) + '" data-patient-id="' + esc(pt.id) + '"' + (isSel ? ' selected' : '') + '>' + esc(lbl) + '</option>';
        }).join('');

        var dlEl = document.getElementById('orderPatientDatalist');
        if (dlEl) {
          dlEl.innerHTML = patients.map(function (pt) {
            var ph = pt.phone || pt.mobile || '';
            var lbl = String(pt.fullName || 'Patient') + (pt.fileNumber ? (' (#' + pt.fileNumber + ')') : '') + (ph ? (' · ' + ph) : '');
            return '<option value="' + esc(lbl) + '" data-patient-id="' + esc(pt.id) + '"></option>';
          }).join('');
        }

        if (pSel.selectedIndex < 0 && pSel.options.length > 0) pSel.selectedIndex = 0;
        updateSelectedPatientPill();
      }

      function renderOrderFilesPicker(files, errMsg) {
        var listEl = document.getElementById('orderFilesPickerList');
        var badgeEl = document.getElementById('orderFilesCountBadge');
        if (!listEl) return;
        if (errMsg) {
          if (badgeEl) badgeEl.textContent = 'Unavailable';
          listEl.innerHTML = '<div class="small text-danger">' + esc(errMsg) + '</div>';
          return;
        }
        var items = Array.isArray(files) ? files : [];
        if (badgeEl) badgeEl.textContent = items.length + (items.length === 1 ? ' file' : ' files');
        if (!items.length) {
          listEl.innerHTML = '<div class="small text-muted py-1">No radiographs or files for this patient yet. Upload one below.</div>';
          return;
        }
        listEl.innerHTML = items.map(function (f) {
          var idStr = String(f.id);
          var checked = currentOrderFileSelection.has(idStr) ? ' checked' : '';
          var isLegacy = f.isLegacyRef !== undefined ? Boolean(f.isLegacyRef) : !f.r2Key;
          var mime = String(f.mimeType || '').toLowerCase();
          var isPdf = mime === 'application/pdf' || /\.pdf$/i.test(String(f.fileName || ''));
          var contentUrl = f.contentUrl || ('/api/files/' + encodeURIComponent(idStr) + '/content');
          var thumbUrl = f.thumbUrl || (f.hasThumb ? ('/api/files/' + encodeURIComponent(idStr) + '/thumb') : contentUrl);
          var downloadUrl = f.downloadUrl || ('/api/files/' + encodeURIComponent(idStr) + '/content?download=1');
          var cat = f.category || (f.kind === 'report' ? 'Report' : (isPdf ? 'Lab PDF' : 'Radiograph'));
          var toothTxt = f.tooth ? ('#' + f.tooth) : '';
          var thumbHtml = (!isLegacy && !isPdf && (mime.indexOf('image/') === 0 || /\.(png|jpe?g|webp)$/i.test(String(f.fileName || ''))))
            ? '<img src="' + esc(thumbUrl) + '" alt="' + esc(f.title || f.fileName || 'X-ray') + '" loading="lazy">'
            : '<i class="fas ' + (isPdf ? 'fa-file-pdf' : 'fa-file-medical') + '" aria-hidden="true"></i>';
          var previewBtn = !isLegacy
            ? '<button type="button" class="btn btn-xs btn-outline-secondary js-xray-open" data-file-id="' + esc(idStr) + '" data-content-url="' + esc(contentUrl) + '" data-thumb-url="' + esc(thumbUrl) + '" data-download-url="' + esc(downloadUrl) + '" data-title="' + esc(f.title || f.fileName || '') + '" data-category="' + esc(cat) + '" data-tooth="' + esc(f.tooth || '') + '" data-mime-type="' + esc(mime || (isPdf ? 'application/pdf' : 'image/png')) + '" data-file-name="' + esc(f.fileName || '') + '" aria-label="Preview ' + esc(f.title || f.fileName || 'file') + '">View</button>'
            : '';
          return '<div class="ui-lab-file-pick-item">' +
            '<label class="ui-lab-file-pick-label">' +
              '<input type="checkbox" name="allottedFileIds" value="' + esc(idStr) + '"' + checked + '>' +
              '<span class="ui-lab-file-pick-thumb">' + thumbHtml + '</span>' +
              '<span class="small ui-min-w-0 ui-flex-auto">' +
                '<strong class="d-block text-truncate">' + esc(f.title || f.fileName || 'Untitled') + '</strong>' +
                '<span class="text-muted">' + esc(cat) + (toothTxt ? ' · <span class="tabular-nums">' + esc(toothTxt) + '</span>' : '') + '</span>' +
              '</span>' +
            '</label>' +
            previewBtn +
          '</div>';
        }).join('');
      }

      function loadPatientFilesForOrder(pid, preselectIds) {
        if (Array.isArray(preselectIds)) {
          currentOrderFileSelection = new Set(preselectIds.map(String));
        }
        if (!pid) {
          currentPatientFiles = [];
          renderOrderFilesPicker([]);
          return Promise.resolve([]);
        }
        var badgeEl = document.getElementById('orderFilesCountBadge');
        if (badgeEl) badgeEl.textContent = 'Loading...';
        return fetch('/api/patients/' + encodeURIComponent(pid) + '/files?_ts=' + Date.now(), {
          credentials: 'same-origin',
          cache: 'no-store'
        })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load patient files (HTTP ' + r.status + ').');
            return r.json();
          })
          .then(function (d) {
            var r2Flag = Boolean(d && d.r2Enabled === true);
            if (d && typeof d.r2Enabled === 'boolean') window.__R2_ENABLED__ = r2Flag;
            syncR2UploadAvailability(r2Flag);
            currentPatientFiles = (d && Array.isArray(d.items)) ? d.items : [];
            renderOrderFilesPicker(currentPatientFiles);
            return currentPatientFiles;
          })
          .catch(function (err) {
            currentPatientFiles = [];
            renderOrderFilesPicker([], (err && err.message) || 'Could not load patient files.');
            return [];
          });
      }

      function renderPartners() {
        document.getElementById('labPartnerCountBadge').textContent = labPartners.length + (labPartners.length === 1 ? ' partner' : ' partners');
        var tbody = document.getElementById('labPartnersBody');
        tbody.innerHTML = labPartners.map(function (l) {
          return '<tr>' +
            '<td data-label="Lab Name"><strong>' + esc(l.name) + '</strong></td>' +
            '<td data-label="Contact Person">' + esc(l.contactPerson || '\u2014') + '</td>' +
            '<td data-label="Phone" class="tabular-nums">' + esc(l.phone || '\u2014') + '</td>' +
            '<td data-label="City">' + esc(l.city || '\u2014') + '</td>' +
            '<td data-label="Category">' + esc(l.category || 'Dental Lab') + '</td>' +
            '<td data-label="Action" class="ui-nowrap">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-partner-edit" data-partner-id="' + esc(l.id) + '">Edit</button>' +
              '<button type="button" class="btn btn-xs btn-outline-danger js-partner-delete" data-ui-self-confirm="1" data-partner-id="' + esc(l.id) + '" data-partner-name="' + esc(l.name) + '">Delete</button>' +
            '</td>' +
            '</tr>';
        }).join('') || '<tr><td colspan="6" data-label="Dental Labs" class="text-center py-3"><div class="text-muted mb-2">No dental labs added yet.</div><button type="button" class="btn btn-sm btn-primary js-empty-add-lab">+ Add Lab Partner</button></td></tr>';

        var prevFilterVal = partnerFilter.value;
        partnerFilter.innerHTML = '<option value="all">All Lab Partners</option>' +
          labPartners.map(function (l) { return '<option value="' + esc(l.name) + '">' + esc(l.name) + '</option>'; }).join('');
        if (prevFilterVal) partnerFilter.value = prevFilterVal;

        var orderLabSel = document.getElementById('orderLabSelect');
        var prevOrderLabVal = orderLabSel.value;
        orderLabSel.innerHTML = labPartners.length
          ? labPartners.map(function (l) { return '<option value="' + esc(l.name) + '" data-lab-id="' + esc(l.id) + '">' + esc(l.name) + '</option>'; }).join('')
          : '<option value="">Add a dental lab partner first</option>';
        if (prevOrderLabVal && Array.from(orderLabSel.options).some(function (o) { return o.value === prevOrderLabVal; })) {
          orderLabSel.value = prevOrderLabVal;
        }
      }

      function renderOrders() {
        var labQ = partnerFilter.value;
        var stQ = statusFilter.value;
        var q = (searchInput.value || '').trim();

        var overdueOnlyBtn = document.getElementById('labOverdueOnlyBtn');
        var overdueOnly = overdueOnlyBtn && overdueOnlyBtn.getAttribute('data-overdue-only') === '1';
        var overdueTotal = labOrders.filter(isOrderOverdue).length;
        if (overdueOnlyBtn) overdueOnlyBtn.textContent = 'Overdue (' + overdueTotal + ')';

        var clearFiltersBtn = document.getElementById('labClearFiltersBtn');
        if (clearFiltersBtn) {
          clearFiltersBtn.classList.toggle('d-none', !(labQ !== 'all' || stQ !== 'all' || Boolean(q) || overdueOnly));
        }

        var baseFiltered = labOrders.filter(function (o) {
          if (labQ !== 'all' && String(o.labName || '').toLowerCase() !== labQ.toLowerCase()) return false;
          if (stQ !== 'all' && normalizeLabStage(o.status) !== normalizeLabStage(stQ)) return false;
          if (overdueOnly && !isOrderOverdue(o)) return false;
          return true;
        });

        var filtered = baseFiltered;
        if (q) {
          if (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
            filtered = window.pulseWasm.filterRecords(baseFiltered, {
              query: q,
              getText: function (o) {
                return [o.patientName, o.labName, o.title, o.tooth, o.message, o.date, o.status].filter(Boolean).join(' ');
              }
            }).items;
          } else {
            var ql = q.toLowerCase();
            filtered = baseFiltered.filter(function (o) {
              return (o.patientName + ' ' + o.labName + ' ' + o.title + ' ' + (o.tooth || '') + ' ' + (o.message || '')).toLowerCase().indexOf(ql) >= 0;
            });
          }
        }

        document.getElementById('labOrderCountBadge').textContent = filtered.length + (filtered.length === 1 ? ' order' : ' orders');
        var emptyEl = document.getElementById('labOrdersEmpty');
        var emptyTitle = document.getElementById('labEmptyTitle');
        var emptyDesc = document.getElementById('labEmptyDesc');
        var resetBtn = document.getElementById('labResetFiltersBtn');
        var wrapEl = document.getElementById('divLabOrder');
        var tbody = document.getElementById('labOrdersBody');

        if (!filtered.length) {
          tbody.innerHTML = '';
          var noBaseOrders = labOrders.length === 0;
          if (emptyTitle) emptyTitle.textContent = noBaseOrders ? 'No lab orders recorded yet' : 'No lab orders match these filters';
          if (emptyDesc) emptyDesc.textContent = noBaseOrders ? 'Create a lab order to track crowns, bridges, and dentures with your dental lab partners.' : 'Reset the filter criteria or create a new lab order.';
          if (resetBtn) resetBtn.style.display = noBaseOrders ? 'none' : 'inline-flex';
          emptyEl.style.display = 'flex';
          wrapEl.style.display = 'none';
          return;
        }
        emptyEl.style.display = 'none';
        wrapEl.style.display = 'block';

        tbody.innerHTML = filtered.map(function (o) {
          var fmtCur = function (v) {
            return window.dentagramCurrency ? window.dentagramCurrency.formatMoney(v) : (window.uiFormatINR ? window.uiFormatINR(v) : (((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '₹') + v));
          };
          var costTxt = Number(o.cost || 0) > 0 ? ('Cost: ' + fmtCur(o.cost)) : '';
          var mRec = labMarginsByOrderId[String(o.id)];
          var marginTxt = (mRec && mRec.patientFee > 0) ? ('Margin: ' + fmtCur(mRec.margin) + ' (Fee ' + fmtCur(mRec.patientFee) + ' - Lab ' + fmtCur(mRec.labCost) + ')') : '';
          var remakeTxt = (o.remakeReason || o.remake_reason) ? ('Remake: ' + (o.remakeReason || o.remake_reason)) : '';
          var notesDisplay = [costTxt, marginTxt, remakeTxt, o.message || ''].filter(Boolean).join(' · ') || '\u2014';
          var dispDate = window.uiFormatDisplayDate ? window.uiFormatDisplayDate(o.date) : o.date;
          var dispDue = o.dueDate ? (window.uiFormatDisplayDate ? window.uiFormatDisplayDate(o.dueDate) : o.dueDate) : '\u2014';
          var overdueBadge = isOrderOverdue(o) ? ' <button type="button" class="badge badge-danger ml-1 border-0 js-lab-filter-overdue" title="Filter overdue orders">Overdue</button>' : '';
          var dueCell = '<span class="tabular-nums">' + esc(dispDue) + '</span>' + overdueBadge;
          var patientCell = o.patientId
            ? '<a href="/patient/detail?patientid=' + encodeURIComponent(o.patientId) + '" class="font-weight-bold">' + esc(o.patientName) + '</a>'
            : '<strong>' + esc(o.patientName) + '</strong>';
          var curStage = normalizeLabStage(o.status);
          var remakeTag = curStage === 'remake' ? ' <span class="ui-status ui-status-remake ml-1"><i class="fas fa-redo-alt" aria-hidden="true"></i>Remake</span>' : '';
          var workCell = '<span class="ui-lab-work-wrap">' + esc(o.title) + (o.tooth ? ' <span class="badge ui-badge ui-badge-teal tabular-nums">#' + esc(o.tooth) + '</span>' : '') + remakeTag + '</span>';
          var afList = Array.isArray(o.allottedFiles) ? o.allottedFiles : [];
          var xraysCell = afList.length
            ? '<div class="d-flex flex-wrap ui-gap-1" data-xray-gallery="1">' + afList.map(function (af) {
                var cat = af.category || 'X-Ray';
                var label = cat + (af.tooth ? (' #' + af.tooth) : '');
                var contentUrl = af.contentUrl || ('/api/files/' + encodeURIComponent(af.id) + '/content');
                var thumbUrl = af.thumbUrl || (af.hasThumb ? ('/api/files/' + encodeURIComponent(af.id) + '/thumb') : contentUrl);
                var downloadUrl = af.downloadUrl || ('/api/files/' + encodeURIComponent(af.id) + '/content?download=1');
                var mime = af.mimeType || '';
                return '<button type="button" class="ui-lab-file-chip js-xray-open" data-file-id="' + esc(af.id) + '" data-content-url="' + esc(contentUrl) + '" data-thumb-url="' + esc(thumbUrl) + '" data-download-url="' + esc(downloadUrl) + '" data-title="' + esc(af.title || af.fileName || label) + '" data-category="' + esc(cat) + '" data-tooth="' + esc(af.tooth || '') + '" data-mime-type="' + esc(mime) + '" data-file-name="' + esc(af.fileName || '') + '" title="' + esc(af.title || af.fileName || label) + '"><i class="fas ' + (mime === 'application/pdf' ? 'fa-file-pdf' : 'fa-x-ray') + '" aria-hidden="true"></i><span>' + esc(label) + '</span></button>';
              }).join('') + '</div>'
            : '<span class="text-muted small">\u2014</span>';

          var stepperHtml = '<div class="ui-status-stepper" role="group" aria-label="Lab order stage">' +
            LAB_STAGE_DEFS.map(function (stDef) {
              var on = curStage === stDef.key;
              var cls = stDef.isRemake
                ? ('btn btn-xs ui-lab-step-remake' + (on ? ' is-active' : ''))
                : ('btn btn-xs ' + (on ? 'btn-primary' : 'btn-outline-secondary'));
              var iconHtml = stDef.isRemake ? '<i class="fas fa-redo-alt mr-1" aria-hidden="true"></i>' : '';
              return '<button type="button" class="' + cls + ' js-order-step" data-order-id="' + esc(o.id) + '" data-step-status="' + esc(stDef.value) + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + iconHtml + esc(stDef.label) + '</button>';
            }).join('') + '</div>';
          var waReadyBtn = (curStage === 'ready')
            ? (function () {
                var lp = (patients || []).find(function (pp) { return String(pp.id) === String(o.patientId); });
                var pdigits = String((lp && (lp.phone || lp.mobile)) || '').replace(/\D/g, '');
                var dial = getDialCode();
                var pwa = pdigits.length === 10 ? (dial + pdigits) : pdigits;
                if (pdigits.length < 10) return '';
                var waMsg = 'Hi ' + (o.patientName || 'Patient') + ', your ' + (o.title || 'dental appliance') + ' is ready at our clinic. Please reply to schedule your fitting visit.';
                return '<a href="https://wa.me/' + encodeURIComponent(pwa) + '?text=' + encodeURIComponent(waMsg) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success mr-1" title="Notify patient on WhatsApp that lab work is ready"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>Notify</a>';
              })()
            : '';
          var labPartnerRec = (labPartners || []).find(function (lb) { return String(lb.name || '').toLowerCase() === String(o.labName || '').toLowerCase(); });
          var labDigits = String((labPartnerRec && labPartnerRec.phone) || '').replace(/\D/g, '');
          var labWa = labDigits.length === 10 ? (getDialCode() + labDigits) : labDigits;
          var waSlipBtn = labWa.length >= 10
            ? '<a href="https://wa.me/' + encodeURIComponent(labWa) + '?text=' + encodeURIComponent('Lab Slip — ' + (o.title || 'Work') + (o.material ? (' (' + o.material + ')') : '') + (o.tooth ? (' #' + o.tooth) : '') + (o.shade ? (' · Shade ' + o.shade) : '') + ' · Patient: ' + (o.patientName || '') + (o.dueDate ? (' · Due: ' + o.dueDate) : '') + (o.message ? (' · Notes: ' + o.message) : '')) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-secondary mr-1" title="Send WhatsApp lab slip to partner"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>Slip</a>'
            : '';
          return '<tr>' +
            '<td data-label="Date" class="tabular-nums ui-nowrap">' + esc(dispDate) + '</td>' +
            '<td data-label="Due Date" class="ui-nowrap">' + dueCell + '</td>' +
            '<td data-label="Patient">' + patientCell + '</td>' +
            '<td data-label="Lab Partner">' + esc(o.labName) + '</td>' +
            '<td data-label="Work / Prosthesis">' + workCell + (o.material ? ' <span class="badge badge-light border">' + esc(o.material) + '</span>' : '') + (o.shade ? ' <span class="badge badge-light border">Shade ' + esc(o.shade) + '</span>' : '') + '</td>' +
            '<td data-label="X-Rays">' + xraysCell + '</td>' +
            '<td data-label="Notes" class="small text-muted">' + esc(notesDisplay) + '</td>' +
            '<td data-label="Status">' + stepperHtml + '</td>' +
            '<td data-label="Action" class="ui-nowrap">' +
              waReadyBtn + waSlipBtn +
              '<button type="button" class="btn btn-xs btn-outline-primary mr-1 js-order-allot" data-order-id="' + esc(o.id) + '">Allot X-Rays</button>' +
              '<button type="button" class="btn btn-xs btn-outline-secondary mr-1 js-order-edit" data-order-id="' + esc(o.id) + '">Edit</button>' +
              '<button type="button" class="btn btn-xs btn-outline-danger js-order-delete" data-order-id="' + esc(o.id) + '" data-order-title="' + esc(o.title) + '">Delete</button>' +
            '</td>' +
            '</tr>';
        }).join('');
      }

      function applyDeepLinkIfPresent() {
        if (deepLinkHandled) return;
        deepLinkHandled = true;
        var params = new URLSearchParams(window.location.search);
        var pid = (params.get('patientId') || params.get('patientid') || params.get('PatientID') || '').trim();
        var fid = (params.get('fileId') || params.get('fileid') || '').trim();
        if (!pid) return;
        openOrderDialog(null, document.getElementById('openAddOrderBtn'), {
          patientId: pid,
          preselectFileIds: fid ? [fid] : []
        });
      }

      function hydrateData(force) {
        return fetch('/api/lab/orders?_ts=' + Date.now(), {
          credentials: 'same-origin',
          cache: 'no-store'
        })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (d) {
            if (!d || d.ok === false) throw new Error('Invalid /api/lab/orders payload');
            if (typeof d.r2Enabled === 'boolean') {
              window.__R2_ENABLED__ = d.r2Enabled;
              syncR2UploadAvailability(d.r2Enabled);
            }
            labOrders = Array.isArray(d.orders) ? d.orders : [];
            labPartners = Array.isArray(d.partners) ? d.partners : [];
            patients = (Array.isArray(d.patients) ? d.patients : []).filter(function (x) { return x && x.active !== false; });
          })
          .then(function () {
            return fetch('/lab/procedure-margin', { credentials: 'same-origin', cache: 'no-store' })
              .then(function (r) { return r.ok ? r.json() : null; })
              .then(function (md) {
                labMarginsByOrderId = {};
                if (md && Array.isArray(md.items)) {
                  md.items.forEach(function (it) { labMarginsByOrderId[String(it.orderId)] = it; });
                }
              })
              .catch(function () { labMarginsByOrderId = {}; });
          })
          .catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load lab orders.', 'error');
          })
          .then(function () {
            renderPatientPicker();
            renderPartners();
            renderOrders();
            applyDeepLinkIfPresent();
          });
      }

      function updateOrderStatus(id, status, controlGroup) {
        var found = labOrders.find(function (x) { return String(x.id) === String(id); });
        if (!found) return;
        var prevStatus = found.status || 'Ordered';
        if (normalizeLabStage(prevStatus) === normalizeLabStage(status) && prevStatus === status) return;
        var btns = controlGroup ? Array.from(controlGroup.querySelectorAll('button')) : [];
        btns.forEach(function (b) { b.disabled = true; });
        fetch('/lab/updatelaborderstatus', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ id: id, status: status })
        })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          })
          .then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              var sErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not update lab order status.'));
              sErr.status = wrap.status || 400;
              throw sErr;
            }
            if (wrap.data && wrap.data.order) {
              found.status = wrap.data.order.status || status;
              if (Array.isArray(wrap.data.order.history)) found.history = wrap.data.order.history;
            } else {
              found.status = status;
            }
            renderOrders();
            if (window.uiNotify) window.uiNotify('Lab order status updated to ' + found.status);
            if (window.dentagramSync) window.dentagramSync.notify('lab');
          })
          .catch(function (err) {
            found.status = prevStatus;
            btns.forEach(function (b) { b.disabled = false; });
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not update lab order status.')
              : ((err && err.message) || 'Could not update lab order status.');
            if (window.uiNotify) window.uiNotify(msg, 'error');
          });
      }

      function openModal(el, focusId, openerEl) {
        if (!el) return;
        el.classList.remove('ui-drawer');
        if (window.uiOpenModal) {
          window.uiOpenModal(el, openerEl);
        } else {
          el.setAttribute('data-ui-modal', 'open');
          el.classList.add('is-open');
          el.setAttribute('aria-hidden', 'false');
          el.style.display = 'flex';
        }
        var f = document.getElementById(focusId);
        if (f) setTimeout(function () { if (typeof f.focus === 'function') f.focus(); }, 30);
      }
      function closeModal(el) {
        if (!el) return;
        if (window.uiCloseModal) {
          window.uiCloseModal(el);
        } else {
          el.setAttribute('data-ui-modal', 'closed');
          el.classList.remove('is-open');
          el.setAttribute('aria-hidden', 'true');
          el.style.display = 'none';
        }
      }

      function openPartnerDialog(partnerToEdit, openerEl, fromOrderModal) {
        autoSelectNewLabInOrder = Boolean(fromOrderModal);
        document.getElementById('addLabError').style.display = 'none';
        document.getElementById('addLabForm').reset();
        var editPidEl = document.getElementById('editPartnerId');
        var hdrEl = document.getElementById('addLabTitle');
        var btnEl = document.getElementById('saveLabPartnerBtn');
        if (partnerToEdit) {
          editPidEl.value = partnerToEdit.id || '';
          hdrEl.textContent = 'Edit Dental Lab Partner';
          btnEl.textContent = 'Save Changes';
          document.getElementById('newLabName').value = partnerToEdit.name || '';
          document.getElementById('newLabContactPerson').value = partnerToEdit.contactPerson || '';
          document.getElementById('newLabPhone').value = partnerToEdit.phone || '';
          document.getElementById('newLabEmail').value = partnerToEdit.email || '';
          document.getElementById('newLabCity').value = partnerToEdit.city || '';
          var catEl = document.getElementById('newLabCategory');
          if (catEl) catEl.value = partnerToEdit.category || '';
        } else {
          editPidEl.value = '';
          hdrEl.textContent = 'Add Dental Lab Partner';
          btnEl.textContent = 'Save Lab Partner';
        }
        openModal(addLabModal, 'newLabName', openerEl);
      }

      document.getElementById('openAddLabBtn').addEventListener('click', function () {
        openPartnerDialog(null, this, false);
      });
      document.getElementById('orderQuickAddLabBtn').addEventListener('click', function () {
        openPartnerDialog(null, this, true);
      });
      document.getElementById('closeAddLabBtn').addEventListener('click', function () { closeModal(addLabModal); });
      document.getElementById('cancelAddLabBtn').addEventListener('click', function () { closeModal(addLabModal); });

      function updateOrderCostCurrencyLabel() {
        var el = document.getElementById('orderCostCurrencyLabel');
        if (!el) return;
        var code = (window.dentagramCurrency && typeof window.dentagramCurrency.getCode === 'function')
          ? window.dentagramCurrency.getCode()
          : ((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode) || 'INR');
        var sym = (window.dentagramCurrency && typeof window.dentagramCurrency.getSymbol === 'function')
          ? window.dentagramCurrency.getSymbol(code)
          : ((document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencySymbol) || '₹');
        el.textContent = (sym && code && sym !== code) ? (sym + ' ' + code) : (sym || code || 'INR');
      }

      function syncR2UploadAvailability(flag) {
        var r2On = flag === true;
        var note = document.getElementById('labR2DisabledNote');
        var fileInp = document.getElementById('labInlineUploadFileInput');
        var catSel = document.getElementById('labInlineUploadCategory');
        var toothInp = document.getElementById('labInlineUploadTooth');
        var uploadBtn = document.getElementById('labInlineUploadBtn');
        if (note) note.style.display = r2On ? 'none' : 'block';
        if (fileInp) fileInp.disabled = !r2On;
        if (catSel) catSel.disabled = !r2On;
        if (toothInp) toothInp.disabled = !r2On;
        if (uploadBtn) {
          uploadBtn.disabled = !r2On;
          uploadBtn.setAttribute('aria-disabled', r2On ? 'false' : 'true');
        }
      }
      syncR2UploadAvailability(getR2MetaEnabled());

      function openOrderDialog(orderToEdit, openerEl, opts) {
        opts = opts || {};
        updateOrderCostCurrencyLabel();
        syncR2UploadAvailability(getR2MetaEnabled());
        document.getElementById('addOrderError').style.display = 'none';
        document.getElementById('labInlineUploadStatus').textContent = '';
        var form = document.getElementById('addOrderForm');
        form.reset();
        var qEl = document.getElementById('orderPatientSearch');
        if (qEl) qEl.value = '';

        var editIdEl = document.getElementById('editOrderId');
        var titleHdr = document.getElementById('addOrderTitle');
        var submitBtn = document.getElementById('saveOrderSubmitBtn');
        var lSel = document.getElementById('orderLabSelect');
        var stSel = document.getElementById('orderStatusSelect');
        var costEl = document.getElementById('orderCostInput');
        var titleEl = document.getElementById('orderTitleInput');
        var toothEl = document.getElementById('orderToothInput');
        var dueEl = document.getElementById('orderDueDateInput');
        var notesEl = document.getElementById('orderNotesInput');
        var matEl = document.getElementById('orderMaterialSelect');
        var shadeEl = document.getElementById('orderShadeSelect');
        var remakeEl = document.getElementById('orderRemakeReasonInput');
        var remakeWrap = document.getElementById('orderRemakeReasonWrap');
        var procIdEl = document.getElementById('orderProcedureId');
        var syncRemakeWrap = function () {
          if (!remakeWrap || !stSel) return;
          remakeWrap.classList.toggle('ui-d-none', normalizeLabStage(stSel.value) !== 'remake');
        };
        if (stSel && !stSel.dataset.remakeBound) {
          stSel.dataset.remakeBound = '1';
          stSel.addEventListener('change', syncRemakeWrap);
        }

        var targetPid = '';
        var preselectIds = [];

        if (lSel) {
          Array.from(lSel.querySelectorAll('option[data-fallback-lab="1"]')).forEach(function (opt) { opt.remove(); });
        }
        dueDateManuallyEdited = false;
        activeWorkPreset = '';
        document.querySelectorAll('.js-lab-work-preset').forEach(function (chip) {
          chip.setAttribute('aria-pressed', 'false');
          chip.classList.remove('btn-primary');
          chip.classList.add('btn-outline-secondary');
        });
        var histDetails = document.getElementById('orderHistoryDetails');
        var hintEl = document.getElementById('orderTurnaroundHint');
        if (histDetails) {
          histDetails.open = false;
          histDetails.classList.add('ui-d-none');
        }
        if (hintEl) hintEl.textContent = '';

        if (orderToEdit) {
          editIdEl.value = orderToEdit.id || '';
          titleHdr.textContent = 'Edit Lab Order';
          submitBtn.textContent = 'Save Changes';
          targetPid = String(orderToEdit.patientId || '');
          renderPatientPicker(targetPid, targetPid ? { id: targetPid, fullName: orderToEdit.patientName || 'Patient' } : null);
          if (lSel && (orderToEdit.labId || orderToEdit.labName)) {
            var ordLabId = orderToEdit.labId ? String(orderToEdit.labId) : '';
            var ordLabName = String(orderToEdit.labName || '').trim();
            var ordLabNameLow = ordLabName.toLowerCase();
            var optsList = Array.from(lSel.options || []);
            var matchedOpt = (ordLabId && optsList.find(function (o) { return (o.getAttribute('data-lab-id') || '') === ordLabId; }))
              || (ordLabName && optsList.find(function (o) { return o.value === ordLabName; }))
              || (ordLabNameLow && optsList.find(function (o) { return o.value.toLowerCase() === ordLabNameLow; }));
            if (matchedOpt) {
              lSel.value = matchedOpt.value;
            } else {
              var fbOpt = document.createElement('option');
              fbOpt.setAttribute('data-fallback-lab', '1');
              if (ordLabId) fbOpt.setAttribute('data-lab-id', ordLabId);
              fbOpt.value = ordLabName || ordLabId;
              fbOpt.textContent = ordLabName ? (ordLabName + ' (archived)') : ('Lab #' + ordLabId);
              lSel.appendChild(fbOpt);
              lSel.value = fbOpt.value;
            }
          }
          if (stSel && orderToEdit.status) {
            stSel.value = canonicalLabStage(orderToEdit.status);
          }
          if (costEl) costEl.value = String(Number(orderToEdit.cost || 0));
          if (titleEl) titleEl.value = orderToEdit.title || '';
          if (toothEl) toothEl.value = orderToEdit.tooth || '';
          if (dueEl) dueEl.value = orderToEdit.dueDate || '';
          if (notesEl) notesEl.value = orderToEdit.message || '';
          if (matEl) matEl.value = orderToEdit.material || '';
          if (shadeEl) shadeEl.value = orderToEdit.shade || '';
          if (remakeEl) remakeEl.value = orderToEdit.remakeReason || orderToEdit.remake_reason || '';
          if (procIdEl) procIdEl.value = orderToEdit.procedureId || orderToEdit.procedure_id || '';
          syncRemakeWrap();
          renderOrderHistory(orderToEdit.history || []);
          preselectIds = Array.isArray(orderToEdit.allottedFiles) ? orderToEdit.allottedFiles.map(function (af) { return af.id; }) : [];
        } else {
          editIdEl.value = '';
          titleHdr.textContent = 'Add Lab Order';
          submitBtn.textContent = 'Create Lab Order';
          if (costEl) costEl.value = '';
          if (stSel) stSel.value = 'Ordered';
          if (matEl) matEl.value = '';
          if (shadeEl) shadeEl.value = '';
          if (remakeEl) remakeEl.value = '';
          if (procIdEl) procIdEl.value = '';
          syncRemakeWrap();
          applyTurnaroundSuggestion('', 7, true);
          targetPid = opts.patientId ? String(opts.patientId) : '';
          preselectIds = Array.isArray(opts.preselectFileIds) ? opts.preselectFileIds : [];
          renderPatientPicker(targetPid || undefined);
          var resolvedPt = getSelectedOrderPatient();
          if (resolvedPt && resolvedPt.id) targetPid = String(resolvedPt.id);
        }

        openModal(addOrderModal, opts.focusFiles ? 'labInlineUploadFileInput' : 'orderTitleInput', openerEl);
        syncLabShadeChips();
        loadPatientFilesForOrder(targetPid, preselectIds).then(function () {
          if (opts.focusFiles) {
            var sec = document.getElementById('orderFilesSection');
            if (sec && typeof sec.scrollIntoView === 'function') sec.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
          }
        });
      }

        var orderPatientSearchEl = document.getElementById('orderPatientSearch');
      if (orderPatientSearchEl) {
        var syncPatientFromSearchInput = function () {
          var prevPt = getSelectedOrderPatient();
          var prevId = prevPt ? String(prevPt.id) : '';
          var rawVal = String(orderPatientSearchEl.value || '').trim();
          var matchedId = '';
          if (rawVal) {
            var dlMatch = Array.prototype.find.call(
              (document.getElementById('orderPatientDatalist') || { options: [] }).options,
              function (o) { return o.value === rawVal; }
            );
            if (dlMatch) matchedId = dlMatch.getAttribute('data-patient-id') || '';
          }
          renderPatientPicker(matchedId || prevId || undefined);
          var nextPt = getSelectedOrderPatient();
          var nextId = nextPt ? String(nextPt.id) : '';
          if (nextId !== prevId) {
            currentOrderFileSelection = new Set();
            loadPatientFilesForOrder(nextId, []);
          }
        };
        orderPatientSearchEl.addEventListener('input', syncPatientFromSearchInput);
        orderPatientSearchEl.addEventListener('change', syncPatientFromSearchInput);
      }

      var orderPatientSelectEl = document.getElementById('orderPatientSelect');
      if (orderPatientSelectEl) {
        orderPatientSelectEl.addEventListener('change', function () {
          updateSelectedPatientPill();
          var pt = getSelectedOrderPatient();
          currentOrderFileSelection = new Set();
          loadPatientFilesForOrder(pt ? pt.id : '', []);
        });
      }

      document.getElementById('orderFilesPickerList').addEventListener('change', function (e) {
        var cb = e.target.closest('input[name="allottedFileIds"]');
        if (!cb) return;
        if (cb.checked) currentOrderFileSelection.add(String(cb.value));
        else currentOrderFileSelection.delete(String(cb.value));
      });

      function generateCanvasThumb(file) {
        return new Promise(function (resolve) {
          if (!file || !/^image\/(png|jpeg|webp)$/i.test(file.type || '')) return resolve(null);
          try {
            var img = new Image();
            var url = URL.createObjectURL(file);
            img.onload = function () {
              try {
                var maxW = 320;
                var scale = img.width > maxW ? (maxW / img.width) : 1;
                var w = Math.max(1, Math.round(img.width * scale));
                var h = Math.max(1, Math.round(img.height * scale));
                var canvas = document.createElement('canvas');
                canvas.width = w;
                canvas.height = h;
                var ctx = canvas.getContext('2d');
                if (!ctx) { URL.revokeObjectURL(url); return resolve(null); }
                ctx.drawImage(img, 0, 0, w, h);
                canvas.toBlob(function (blob) {
                  URL.revokeObjectURL(url);
                  resolve(blob || null);
                }, 'image/webp', 0.8);
              } catch (_e) {
                URL.revokeObjectURL(url);
                resolve(null);
              }
            };
            img.onerror = function () { URL.revokeObjectURL(url); resolve(null); };
            img.src = url;
          } catch (_err) {
            resolve(null);
          }
        });
      }

      function uploadAndAllotFile(file, btn) {
        if (!getR2MetaEnabled() && window.__R2_ENABLED__ !== true) {
          if (window.uiNotify) window.uiNotify('File uploads are disabled (cloud storage not configured).', 'error');
          return;
        }
        var pt = getSelectedOrderPatient();
        var statusEl = document.getElementById('labInlineUploadStatus');
        var fileInp = document.getElementById('labInlineUploadFileInput');
        if (!pt || !pt.id) {
          statusEl.textContent = 'Select or create a patient first.';
          statusEl.className = 'small text-danger';
          return;
        }
        if (!file) {
          statusEl.textContent = 'Choose a PNG, JPEG, WebP, or PDF file first.';
          statusEl.className = 'small text-danger';
          return;
        }
        var allowed = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
        if (allowed.indexOf(String(file.type || '').toLowerCase()) === -1) {
          statusEl.textContent = 'Unsupported file type. Only PNG, JPEG, WebP, or PDF allowed.';
          statusEl.className = 'small text-danger';
          return;
        }
        if (file.size > 20 * 1024 * 1024) {
          statusEl.textContent = 'File exceeds 20 MB limit.';
          statusEl.className = 'small text-danger';
          return;
        }

        var cat = document.getElementById('labInlineUploadCategory').value || 'OPG';
        var tooth = (document.getElementById('labInlineUploadTooth').value || document.getElementById('orderToothInput').value || '').trim();
        var title = (cat + (tooth ? (' #' + tooth) : '') + ' — ' + (file.name || 'Radiograph')).slice(0, 120);

        if (btn) btn.disabled = true;
        statusEl.textContent = 'Uploading...';
        statusEl.className = 'small text-muted';

        generateCanvasThumb(file).then(function (thumbBlob) {
          var fd = new FormData();
          fd.append('file', file);
          if (thumbBlob) fd.append('thumb', thumbBlob, 'thumb.webp');
          fd.append('category', cat);
          fd.append('tooth', tooth);
          fd.append('title', title);
          fd.append('kind', 'file');
          return fetch('/api/patients/' + encodeURIComponent(pt.id) + '/files', {
            method: 'POST',
            credentials: 'same-origin',
            body: fd
          });
        })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || (d && d.ok === false)) throw new Error((d && d.error) || 'Upload failed.');
              return d;
            });
          })
          .then(function (d) {
            if (fileInp) fileInp.value = '';
            if (d && d.file && d.file.id) currentOrderFileSelection.add(String(d.file.id));
            statusEl.textContent = 'Uploaded & allotted to this lab order.';
            statusEl.className = 'small text-success';
            if (Array.isArray(d && d.items)) {
              currentPatientFiles = d.items;
              renderOrderFilesPicker(currentPatientFiles);
            } else {
              loadPatientFilesForOrder(pt.id);
            }
          })
          .catch(function (err) {
            if (err && err.status === 401) {
              statusEl.innerHTML = 'Session expired. <a href="/account/login" target="_blank" rel="noopener" class="alert-link">Sign in in a new tab</a> (your order draft is preserved), then retry.';
              statusEl.className = 'small text-danger';
              return;
            }
            statusEl.textContent = (err && err.message) || 'Upload failed.';
            statusEl.className = 'small text-danger';
          })
          .finally(function () {
            if (btn) btn.disabled = false;
          });
      }

      document.getElementById('labInlineUploadBtn').addEventListener('click', function () {
        var btn = this;
        if (btn.disabled || window.__R2_ENABLED__ === false) return;
        var fileInp = document.getElementById('labInlineUploadFileInput');
        uploadAndAllotFile(fileInp && fileInp.files && fileInp.files[0], btn);
      });

      var orderFilesSec = document.getElementById('orderFilesSection');
      if (orderFilesSec) {
        orderFilesSec.addEventListener('dragover', function (e) {
          if (!getR2MetaEnabled() && window.__R2_ENABLED__ !== true) return;
          e.preventDefault();
          orderFilesSec.classList.add('is-drop-target');
        });
        orderFilesSec.addEventListener('dragleave', function () {
          orderFilesSec.classList.remove('is-drop-target');
        });
        orderFilesSec.addEventListener('drop', function (e) {
          orderFilesSec.classList.remove('is-drop-target');
          if (!getR2MetaEnabled() && window.__R2_ENABLED__ !== true) return;
          e.preventDefault();
          var file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
          if (file) uploadAndAllotFile(file, document.getElementById('labInlineUploadBtn'));
        });
      }

      /* Unified Add Patient Modal hook for Lab */
      document.getElementById('labQuickAddPatientBtn').addEventListener('click', function () {
        if (typeof window.openUnifiedAddPatientModal === 'function') {
          window.openUnifiedAddPatientModal({
            mode: 'lab',
            opener: this,
            onSuccess: function (newPt) {
              if (!newPt || !newPt.id) return;
              if (!patients.some(function (x) { return String(x.id) === String(newPt.id); })) {
                patients.unshift(newPt);
              }
              var qEl = document.getElementById('orderPatientSearch');
              if (qEl) qEl.value = '';
              renderPatientPicker(newPt.id, newPt);
              currentOrderFileSelection = new Set();
              loadPatientFilesForOrder(newPt.id, []);
            }
          });
        } else {
          window.location.href = '/home/search';
        }
      });

      document.querySelectorAll('.js-lab-work-preset').forEach(function (chip) {
        chip.addEventListener('click', function () {
          var work = chip.getAttribute('data-work') || '';
          var days = parseInt(chip.getAttribute('data-days'), 10) || 7;
          var titleInp = document.getElementById('orderTitleInput');
          var toothInp = document.getElementById('orderToothInput');
          var tooth = toothInp ? toothInp.value.trim() : '';
          var nextTitle = tooth ? (work + ' (#' + tooth + ')') : work;
          if (titleInp) {
            titleInp.value = nextTitle;
            titleInp.focus();
          }
          activeWorkPreset = work;
          document.querySelectorAll('.js-lab-work-preset').forEach(function (c) {
            var on = c === chip;
            c.setAttribute('aria-pressed', on ? 'true' : 'false');
            c.classList.toggle('btn-primary', on);
            c.classList.toggle('btn-outline-secondary', !on);
          });
          applyTurnaroundSuggestion(work, days, false);
        });
      });

      var orderLabSelEl = document.getElementById('orderLabSelect');
      if (orderLabSelEl) {
        orderLabSelEl.addEventListener('change', function () {
          var pressed = document.querySelector('.js-lab-work-preset[aria-pressed="true"]');
          var pWork = pressed ? (pressed.getAttribute('data-work') || '') : '';
          var pDays = pressed ? (parseInt(pressed.getAttribute('data-days'), 10) || 7) : 7;
          applyTurnaroundSuggestion(pWork, pDays, false);
        });
      }

      var orderDueDateInp = document.getElementById('orderDueDateInput');
      if (orderDueDateInp) {
        orderDueDateInp.addEventListener('input', function () {
          dueDateManuallyEdited = true;
        });
      }

      function syncLabShadeChips() {
        var notesEl = document.getElementById('orderNotesInput');
        var val = notesEl ? String(notesEl.value || '') : '';
        var m = val.match(/\bshade\s*[:\-]?\s*(A1|A2|A3|B1|BL2)\b/i);
        var activeShade = m ? m[1].toUpperCase() : '';
        document.querySelectorAll('.js-lab-shade-chip').forEach(function (chip) {
          var s = String(chip.getAttribute('data-shade') || '').toUpperCase();
          var on = Boolean(activeShade && s === activeShade);
          chip.setAttribute('aria-pressed', on ? 'true' : 'false');
          chip.classList.toggle('btn-primary', on);
          chip.classList.toggle('btn-outline-secondary', !on);
        });
      }

      document.querySelectorAll('.js-lab-shade-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          var shade = String(chip.getAttribute('data-shade') || '').trim().toUpperCase();
          var notesEl = document.getElementById('orderNotesInput');
          if (!notesEl || !shade) return;
          var cur = String(notesEl.value || '').trim();
          var shadeRe = /\bshade\s*[:\-]?\s*[A-Za-z0-9]+\b/i;
          var curMatch = cur.match(/\bshade\s*[:\-]?\s*(A1|A2|A3|B1|BL2)\b/i);
          var curShade = curMatch ? curMatch[1].toUpperCase() : '';
          if (curShade === shade) {
            notesEl.value = cur
              .replace(/\s*(?:,|;|·|\|)?\s*\bshade\s*[:\-]?\s*[A-Za-z0-9]+\b\s*(?:,|;|·|\|)?\s*/gi, function (all, offset, full) {
                return (offset > 0 && offset + all.length < full.length) ? ', ' : '';
              })
              .replace(/^[\s,;·|]+|[\s,;·|]+$/g, '');
          } else if (shadeRe.test(cur)) {
            notesEl.value = cur.replace(shadeRe, 'Shade: ' + shade);
          } else if (cur) {
            var sep = /[,;·|\n]\s*$/.test(cur) ? ' ' : ', ';
            notesEl.value = cur + sep + 'Shade: ' + shade;
          } else {
            notesEl.value = 'Shade: ' + shade;
          }
          syncLabShadeChips();
          notesEl.focus();
        });
      });

      var orderNotesInp = document.getElementById('orderNotesInput');
      if (orderNotesInp) {
        orderNotesInp.addEventListener('input', syncLabShadeChips);
      }

      document.querySelectorAll('.js-lab-due-chip').forEach(function (chip) {
        chip.addEventListener('click', function () {
          var days = parseInt(chip.getAttribute('data-days'), 10) || 7;
          var dueInp = document.getElementById('orderDueDateInput');
          if (dueInp) dueInp.value = addDaysDDMMYYYY(days);
          dueDateManuallyEdited = true;
        });
      });

      document.getElementById('labOrdersBody').addEventListener('click', function (e) {
        var overdueBadgeBtn = e.target.closest('.js-lab-filter-overdue');
        if (overdueBadgeBtn) {
          var ovBtn = document.getElementById('labOverdueOnlyBtn');
          if (ovBtn && ovBtn.getAttribute('data-overdue-only') !== '1') ovBtn.click();
          return;
        }
        var stepBtn = e.target.closest('.js-order-step');
        if (stepBtn && !stepBtn.disabled) {
          var stepId = stepBtn.getAttribute('data-order-id');
          var stepStatus = stepBtn.getAttribute('data-step-status');
          if (stepId && stepStatus) {
            updateOrderStatus(stepId, stepStatus, stepBtn.closest('.ui-status-stepper'));
          }
          return;
        }
        var recvBtn = e.target.closest('.js-order-mark-received');
        if (recvBtn && !recvBtn.disabled) {
          var recvId = recvBtn.getAttribute('data-order-id');
          if (recvId) updateOrderStatus(recvId, 'Ready', recvBtn.closest('tr'));
          return;
        }
        var allotBtn = e.target.closest('.js-order-allot');
        if (allotBtn) {
          var allotId = allotBtn.getAttribute('data-order-id');
          var allotOrder = labOrders.find(function (x) { return String(x.id) === String(allotId); });
          if (allotOrder) openOrderDialog(allotOrder, allotBtn, { focusFiles: true });
          return;
        }
        var editBtn = e.target.closest('.js-order-edit');
        if (editBtn) {
          var editId = editBtn.getAttribute('data-order-id');
          var targetOrder = labOrders.find(function (x) { return String(x.id) === String(editId); });
          if (targetOrder) openOrderDialog(targetOrder, editBtn);
          return;
        }
        var delBtn = e.target.closest('.js-order-delete');
        if (!delBtn) return;
        var id = delBtn.getAttribute('data-order-id');
        var title = delBtn.getAttribute('data-order-title') || 'this lab order';
        var runDel = function () {
          delBtn.disabled = true;
          fetch('/lab/deletelaborder', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ id: id })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              var dErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not delete lab order.'));
              dErr.status = wrap.status || 400;
              throw dErr;
            }
            labOrders = labOrders.filter(function (x) { return String(x.id) !== String(id); });
            renderOrders();
            if (window.uiNotify) window.uiNotify('Lab order deleted.', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('lab');
          }).catch(function (err) {
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not delete lab order.')
              : ((err && err.message) || 'Could not delete lab order.');
            if (window.uiNotify) window.uiNotify(msg, 'error');
          }).finally(function () { delBtn.disabled = false; });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({ title: 'Delete Lab Order', message: 'Remove lab order "' + title + '"?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) runDel(); });
        } else { runDel(); }
      });

      document.getElementById('labPartnersBody').addEventListener('click', function (e) {
        var emptyAddBtn = e.target.closest('.js-empty-add-lab');
        if (emptyAddBtn) {
          openPartnerDialog(null, emptyAddBtn, false);
          return;
        }
        var editBtn = e.target.closest('.js-partner-edit');
        if (editBtn) {
          var epId = editBtn.getAttribute('data-partner-id');
          var targetPartner = labPartners.find(function (x) { return String(x.id) === String(epId); });
          if (targetPartner) openPartnerDialog(targetPartner, editBtn, false);
          return;
        }
        var delBtn = e.target.closest('.js-partner-delete');
        if (!delBtn || delBtn.disabled) return;
        var pid = delBtn.getAttribute('data-partner-id');
        var pname = delBtn.getAttribute('data-partner-name') || 'this lab partner';
        if (!pid) return;
        var runDel = function () {
          delBtn.disabled = true;
          fetch('/lab/deletepartner', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: pid, partnerId: pid })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              var pErr = new Error((wrap.data && wrap.data.error) || (wrap.status >= 500 ? ('Server error (HTTP ' + wrap.status + '). Please try again.') : 'Could not delete lab partner.'));
              pErr.status = wrap.status || 400;
              throw pErr;
            }
            labPartners = labPartners.filter(function (x) { return String(x.id) !== String(pid); });
            renderPartners();
            if (window.uiNotify) window.uiNotify('Lab partner deleted.', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('lab');
          }).catch(function (err) {
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not delete lab partner.')
              : ((err && err.message) || 'Could not delete lab partner.');
            if (window.uiNotify) window.uiNotify(msg, 'error');
          }).finally(function () {
            if (document.contains(delBtn)) delBtn.disabled = false;
          });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({ title: 'Delete Lab Partner', message: 'Remove lab partner "' + pname + '"?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) runDel(); });
        } else { runDel(); }
      });

      document.getElementById('openAddOrderBtn').addEventListener('click', function () {
        openOrderDialog(null, this);
      });
      document.getElementById('labEmptyAddOrderBtn').addEventListener('click', function () {
        openOrderDialog(null, this);
      });
      document.getElementById('closeAddOrderBtn').addEventListener('click', function () { closeModal(addOrderModal); });
      document.getElementById('cancelAddOrderBtn').addEventListener('click', function () { closeModal(addOrderModal); });

      document.getElementById('addLabForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var sb = e.currentTarget.querySelector('button[type="submit"]');
        if (sb && sb.disabled) return;
        var editPid = (document.getElementById('editPartnerId') || {}).value || '';
        var name = document.getElementById('newLabName').value.trim();
        var phoneEl = document.getElementById('newLabPhone');
        var phoneRaw = (phoneEl ? phoneEl.value : '').trim();
        var phoneDigits = phoneRaw.replace(/\D/g, '');
        var errBox = document.getElementById('addLabError');
        errBox.style.display = 'none';
        if (!name) {
          errBox.textContent = 'Please enter a dental lab name.';
          errBox.style.display = 'block';
          return;
        }
        if (phoneRaw && phoneDigits.length < 10) {
          var phoneMsg = 'Please enter a valid phone number with at least 10 digits (or leave it blank).';
          errBox.textContent = phoneMsg;
          errBox.style.display = 'block';
          if (window.uiNotify) window.uiNotify(phoneMsg, 'error');
          if (phoneEl && typeof phoneEl.focus === 'function') phoneEl.focus();
          return;
        }
        if (sb) sb.disabled = true;

        var savePartner = function () {
          var endpoint = editPid ? '/lab/updatepartner' : '/lab/addlab';
          return fetch(endpoint, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({
              id: editPid || undefined,
              LabName: name,
              ContactPerson: document.getElementById('newLabContactPerson').value.trim(),
              LabContact: document.getElementById('newLabPhone').value.trim(),
              LabEmail: document.getElementById('newLabEmail').value.trim(),
              City: document.getElementById('newLabCity').value.trim(),
              Category: (document.getElementById('newLabCategory') ? document.getElementById('newLabCategory').value.trim() : '')
            })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || (d && d.ok === false)) {
                var lErr = new Error((d && d.error) || (r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : 'Could not save dental lab partner.'));
                lErr.status = r.status || 400;
                throw lErr;
              }
              return d;
            });
          }).then(function () {
            document.getElementById('addLabForm').reset();
            if (document.getElementById('editPartnerId')) document.getElementById('editPartnerId').value = '';
            closeModal(addLabModal);
            if (window.dentagramSync) window.dentagramSync.notify('lab');
            return hydrateData(true).then(function () {
              if (autoSelectNewLabInOrder) {
                var orderLabSel = document.getElementById('orderLabSelect');
                if (orderLabSel) orderLabSel.value = name;
                autoSelectNewLabInOrder = false;
              }
              if (window.uiNotify) window.uiNotify(editPid ? 'Dental lab partner updated.' : 'Dental lab partner saved.', 'success');
            });
          });
        };

        if (editPid) {
          savePartner()
            .catch(function (err) {
              var msg = window.uiFormatFriendlyError ? window.uiFormatFriendlyError(err, 'Could not update dental lab partner.') : ((err && err.message) || 'Could not update dental lab partner.');
              errBox.textContent = msg;
              errBox.style.display = 'block';
            })
            .finally(function () { if (sb) sb.disabled = false; });
          return;
        }

        fetch('/lab/checkduplicatelab?LabName=' + encodeURIComponent(name), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) {
              var cErr = new Error(r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : ('Could not verify lab partner name (HTTP ' + r.status + ').'));
              cErr.status = r.status;
              throw cErr;
            }
            return r.json();
          })
          .then(function (dup) {
            if (dup && typeof dup === 'string') {
              errBox.textContent = 'A lab partner named "' + dup + '" already exists.';
              errBox.style.display = 'block';
              return;
            }
            return savePartner();
          }).catch(function (err) {
            var msg = window.uiFormatFriendlyError
              ? window.uiFormatFriendlyError(err, 'Could not save dental lab partner.')
              : ((err && err.message) || 'Could not save dental lab partner.');
            errBox.textContent = msg;
            errBox.style.display = 'block';
          }).finally(function () { if (sb) sb.disabled = false; });
      });

      document.getElementById('addOrderForm').addEventListener('submit', function (e) {
        e.preventDefault();
        var sb = e.currentTarget.querySelector('button[type="submit"]');
        if (sb && sb.disabled) return;
        var editId = (document.getElementById('editOrderId') || {}).value || '';
        var patientVal = document.getElementById('orderPatientSelect').value;
        var selectedPt = getSelectedOrderPatient();
        var labVal = document.getElementById('orderLabSelect').value;
        var title = document.getElementById('orderTitleInput').value.trim();
        var tooth = (document.getElementById('orderToothInput') || {}).value.trim();
        var costVal = Number((document.getElementById('orderCostInput') || {}).value || 0);
        var errBox = document.getElementById('addOrderError');
        errBox.style.display = 'none';
        if (!patientVal || !(selectedPt && selectedPt.id)) {
          errBox.textContent = 'Please select or add an active patient first before creating a lab order.';
          errBox.style.display = 'block';
          return;
        }
        if (!labVal) {
          errBox.textContent = 'Please add a dental lab partner first.';
          errBox.style.display = 'block';
          return;
        }
        if (!title) {
          errBox.textContent = 'Please enter the prosthesis or work title.';
          errBox.style.display = 'block';
          return;
        }
        var checkedFileIds = Array.from(document.querySelectorAll('#orderFilesPickerList input[name="allottedFileIds"]:checked')).map(function (cb) {
          return cb.value;
        });
        if (sb) sb.disabled = true;
        var lSelSubmit = document.getElementById('orderLabSelect');
        var selectedLabOpt = lSelSubmit && lSelSubmit.selectedIndex >= 0 ? lSelSubmit.options[lSelSubmit.selectedIndex] : null;
        var selectedLabId = selectedLabOpt ? (selectedLabOpt.getAttribute('data-lab-id') || '') : '';
        var matchedPartner = (selectedLabId && labPartners.find(function (l) { return String(l.id || '') === String(selectedLabId); }))
          || labPartners.find(function (l) { return String(l.name || '') === String(labVal); });
        var endpoint = editId ? '/lab/updatelaborder' : '/lab/addlaborder';
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({
            id: editId || undefined,
            patientId: String(selectedPt.id),
            PatientName: patientVal,
            LabID: matchedPartner ? String(matchedPartner.id || '') : (selectedLabId || undefined),
            LabName: labVal,
            OrderStatus: document.getElementById('orderStatusSelect').value,
            cost: Number.isFinite(costVal) && costVal >= 0 ? costVal : 0,
            tooth: tooth,
            dueDate: (document.getElementById('orderDueDateInput') ? document.getElementById('orderDueDateInput').value.trim() : ''),
            material: (document.getElementById('orderMaterialSelect') ? document.getElementById('orderMaterialSelect').value : ''),
            shade: (document.getElementById('orderShadeSelect') ? document.getElementById('orderShadeSelect').value : ''),
            remakeReason: (document.getElementById('orderRemakeReasonInput') ? document.getElementById('orderRemakeReasonInput').value.trim() : ''),
            procedureId: (document.getElementById('orderProcedureId') ? document.getElementById('orderProcedureId').value.trim() : ''),
            Title: title,
            Message: document.getElementById('orderNotesInput').value.trim(),
            fileIds: checkedFileIds
          })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) {
            if (!r.ok || (d && d.ok === false)) {
              var oErr = new Error((d && d.error) || (r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : 'Could not save lab order.'));
              oErr.status = r.status || 400;
              throw oErr;
            }
            return d;
          });
        }).then(function () {
          document.getElementById('addOrderForm').reset();
          if (document.getElementById('editOrderId')) document.getElementById('editOrderId').value = '';
          currentOrderFileSelection = new Set();
          closeModal(addOrderModal);
          if (window.dentagramSync) window.dentagramSync.notify('lab');
          hydrateData(true);
          if (window.uiNotify) window.uiNotify(editId ? 'Lab order updated.' : 'Lab order saved.', 'success');
        }).catch(function (err) {
          var msg = window.uiFormatFriendlyError
            ? window.uiFormatFriendlyError(err, 'Could not save lab order.')
            : ((err && err.message) || 'Could not save lab order.');
          errBox.textContent = msg;
          errBox.style.display = 'block';
        }).finally(function () { if (sb) sb.disabled = false; });
      });

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        updateOrderCostCurrencyLabel();
        hydrateData(true);
      });

      partnerFilter.addEventListener('change', renderOrders);
      var overdueToggleEl = document.getElementById('labOverdueOnlyBtn');
      if (overdueToggleEl) {
        overdueToggleEl.addEventListener('click', function () {
          var nextOn = overdueToggleEl.getAttribute('data-overdue-only') !== '1';
          overdueToggleEl.setAttribute('data-overdue-only', nextOn ? '1' : '0');
          overdueToggleEl.setAttribute('aria-pressed', nextOn ? 'true' : 'false');
          overdueToggleEl.classList.toggle('btn-danger', nextOn);
          overdueToggleEl.classList.toggle('btn-outline-danger', !nextOn);
          renderOrders();
        });
      }
      statusFilter.addEventListener('change', renderOrders);
      searchInput.addEventListener('input', renderOrders);
      function resetLabFilters() {
        partnerFilter.value = 'all';
        statusFilter.value = 'all';
        searchInput.value = '';
        if (overdueToggleEl) {
          overdueToggleEl.setAttribute('data-overdue-only', '0');
          overdueToggleEl.setAttribute('aria-pressed', 'false');
          overdueToggleEl.classList.remove('btn-danger');
          overdueToggleEl.classList.add('btn-outline-danger');
        }
        renderOrders();
      }
      document.getElementById('labResetFiltersBtn').addEventListener('click', resetLabFilters);
      var labClearFiltersEl = document.getElementById('labClearFiltersBtn');
      if (labClearFiltersEl) labClearFiltersEl.addEventListener('click', resetLabFilters);

      updateOrderCostCurrencyLabel();
      document.addEventListener('keydown', function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        try {
          var pref = window.localStorage.getItem('dentagram_single_key_shortcuts');
          if (pref === 'false' || pref === '0') return;
        } catch (err) { console.warn('Shortcut pref read failed:', err); }
        var t = ev.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (document.querySelector('.ui-drawer.is-open, .ui-modal-backdrop.is-open')) return;
        var k = String(ev.key || '').toLowerCase();
        var rows = Array.from(document.querySelectorAll('#labOrdersBody tr')).filter(function (r) { return r.querySelector('.js-order-edit'); });
        var activeIdx = rows.findIndex(function (r) { return r.classList.contains('table-active'); });
        if (k === 'j' || k === 'k') {
          if (!rows.length) return;
          ev.preventDefault();
          var nextIdx = k === 'j' ? Math.min(rows.length - 1, activeIdx + 1) : Math.max(0, activeIdx <= 0 ? 0 : activeIdx - 1);
          rows.forEach(function (r, idx) { r.classList.toggle('table-active', idx === nextIdx); });
          rows[nextIdx].scrollIntoView({ block: 'nearest' });
        } else if ((k === 'o' || ev.key === 'Enter') && activeIdx >= 0) {
          var editBtn = rows[activeIdx].querySelector('.js-order-edit');
          if (editBtn) { ev.preventDefault(); editBtn.click(); }
        } else if (k === 'n') {
          var addBtn = document.getElementById('openAddOrderBtn');
          if (addBtn) { ev.preventDefault(); addBtn.click(); }
        }
      });
      if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', function () { updateOrderCostCurrencyLabel(); hydrateData(true); });
      else hydrateData(true);
    })();
