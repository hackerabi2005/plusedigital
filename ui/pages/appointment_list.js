(function () {
    'use strict';

    var activeStatus = 'all';
    var activeDateMode = 'all';
    var activeCustomDateIso = '';
    var PAGE_SIZE = 25;
    var currentPage = 1;
    var lastFilteredRows = [];
    var checkedInByApptId = {};
    var apptMetaById = {};
    var patientAlertsById = {};

    function safeCsvCell(v) {
      var s = String(v == null ? '' : v);
      if (/^[\s]*[=+\-@\t\r]/.test(s)) s = "'" + s;
      return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
    }

    function exportFilteredCsv() {
      var rows = lastFilteredRows || [];
      if (!rows.length) {
        if (window.uiNotify) window.uiNotify('No appointments match the current filter to export.', 'info');
        return;
      }
      var headers = ['Date', 'Time', 'Duration (min)', 'Patient', 'Mobile', 'Doctor', 'Location', 'Treatment', 'Status', 'Cancel Reason'];
      var lines = [headers.map(safeCsvCell).join(',')];
      rows.forEach(function (tr) {
        var apptId = tr.getAttribute('data-appointmentid') || '';
        var meta = apptMetaById[String(apptId)] || {};
        var cells = tr.querySelectorAll('td');
        var nameLink = cells[1] ? cells[1].querySelector('a') : null;
        var mobEl = cells[1] ? cells[1].querySelector('small') : null;
        var stBadge = cells[5] ? cells[5].querySelector('.ui-status') : null;
        var dtText = cells[0] ? (cells[0].querySelector('strong') ? cells[0].querySelector('strong').textContent : cells[0].textContent) : '';
        var timeSpan = cells[0] ? cells[0].querySelector('span') : null;
        var dateVal = (dtText || meta.date || '').trim();
        var timeVal = (meta.time || (timeSpan ? timeSpan.textContent : '')).trim();
        var durVal = String(meta.duration || tr.getAttribute('data-duration') || '15');
        var patientVal = (nameLink ? nameLink.textContent : (meta.title || '')).trim();
        var mobileVal = (mobEl ? mobEl.textContent : (meta.mobile || '')).trim();
        var doctorVal = cells[2] ? cells[2].textContent.trim() : (meta.doctorName || '');
        var locVal = cells[3] ? cells[3].textContent.trim() : (meta.locationName || '');
        var txVal = cells[4] ? cells[4].textContent.trim() : (meta.treatment || '');
        var statusVal = (stBadge ? stBadge.textContent : (meta.status || '')).trim();
        var reasonVal = (meta.cancelReason || tr.getAttribute('data-cancel-reason') || '').trim();
        lines.push([dateVal, timeVal, durVal, patientVal, mobileVal, doctorVal, locVal, txVal, statusVal, reasonVal].map(safeCsvCell).join(','));
      });
      var csv = '\uFEFF' + lines.join('\r\n');
      var blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'appointments-' + getIstIsoOffset(0) + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      if (window.uiNotify) window.uiNotify('Exported ' + rows.length + ' appointment' + (rows.length === 1 ? '' : 's') + ' to CSV.', 'success');
    }

    function getIstIsoOffset(daysOffset) {
      var now = new Date(Date.now() + (daysOffset || 0) * 86400000);
      try {
        return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
      } catch (e) {
        return now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      }
    }

    function normalizeRowDateToIso(raw) {
      var s = String(raw || '').trim();
      if (!s) return '';
      var iso = s.match(/(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return iso[1] + '-' + iso[2] + '-' + iso[3];
      var dmy = s.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
      if (dmy) return dmy[3] + '-' + String(dmy[2]).padStart(2, '0') + '-' + String(dmy[1]).padStart(2, '0');
      var monMap = { jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06', jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12' };
      var dMonY = s.match(/(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})/);
      if (dMonY && monMap[dMonY[2].slice(0, 3).toLowerCase()]) {
        return dMonY[3] + '-' + monMap[dMonY[2].slice(0, 3).toLowerCase()] + '-' + String(dMonY[1]).padStart(2, '0');
      }
      return '';
    }

    function mapStatusBucket(raw) {
      var s = String(raw || '').trim().toLowerCase();
      if (s === 'completed' || s === 'cancelled' || s === 'canceled' || s === 'no-show' || s === 'no show') return 'closed';
      if (s === 'in chair' || s === 'in progress' || s === 'consulting') return 'in chair';
      if (s === 'waiting' || s === 'checked in') return 'waiting';
      return 'scheduled';
    }

    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
    function escAttr(s) { return String(s || '').replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
    function escHtml(s) { return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }

    function swapHtml(el, html) {
      if (!el) return;
      if (typeof window.uiSwapHtml === 'function') {
        window.uiSwapHtml(el, html);
      } else {
        el.innerHTML = html;
        if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
      }
    }

    function collectPatientAlerts(rawLists) {
      var seen = Object.create(null);
      var out = [];
      function push(val) {
        var clean = String(val || '').trim();
        if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
        var k = clean.toLowerCase();
        if (seen[k]) return;
        seen[k] = true;
        out.push(clean);
      }
      function addAny(src) {
        if (!src) return;
        if (Array.isArray(src)) {
          src.forEach(function (x) {
            if (x && typeof x === 'object') push(x.name || x.label || x.title || '');
            else push(x);
          });
          return;
        }
        var s = String(src).trim();
        if (!s) return;
        if (s.charAt(0) === '[') {
          try {
            var parsed = JSON.parse(s);
            if (Array.isArray(parsed)) { addAny(parsed); return; }
          } catch (e) {
            console.warn('Invalid JSON alert list:', e);
          }
        }
        s.split(/[,;\n]+/).forEach(push);
      }
      (rawLists || []).forEach(addAny);
      return out;
    }

    function syncCheckinsMap() {
      return fetch('/api/appointments', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load appointment metadata (HTTP ' + r.status + ').');
          return r.json();
        })
        .then(function (src) {
          src = src || {};
          checkedInByApptId = {};
          apptMetaById = {};
          patientAlertsById = {};
          var condsMap = src.patientConditions || {};
          (src.patients || []).forEach(function (p) {
            if (!p || !p.id) return;
            var pid = String(p.id);
            var conds = condsMap[pid] || [];
            var alerts = collectPatientAlerts([conds, p.allergies, p.medicalAlerts, p.medicalHistory, p.medicalConditions]);
            var isCrit = conds.some(function (c) { return /high|critical|severe/i.test(String(c.alertLevel || '')); })
              || alerts.some(function (a) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl|hbv|hiv|hepatitis|diabet|hypertens|pregnan/i.test(String(a)); });
            if (alerts.length) patientAlertsById[pid] = { alerts: alerts, isCrit: isCrit };
          });
          (src.appointments || []).forEach(function (a) {
            if (a && a.id) apptMetaById[String(a.id)] = a;
            if (a && a.patientId && Array.isArray(a.medicalAlerts) && a.medicalAlerts.length) {
              var pidA = String(a.patientId);
              var prev = patientAlertsById[pidA] || { alerts: [], isCrit: false };
              var merged = collectPatientAlerts([prev.alerts, a.medicalAlerts]);
              var crit = prev.isCrit || merged.some(function (x) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl|hbv|hiv|hepatitis|diabet|hypertens|pregnan/i.test(String(x)); });
              if (merged.length) patientAlertsById[pidA] = { alerts: merged, isCrit: crit };
            }
          });
          (src.checkins || []).forEach(function (c) {
            if (c.appointmentId) checkedInByApptId[String(c.appointmentId)] = String(c.checkInId || '');
          });
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load appointment details.', 'error');
        });
    }

    function enhanceAppointmentRows() {
      var table = document.getElementById('AppointmentListTable');
      if (!table) return;
      var tbody = table.querySelector('tbody');
      if (!tbody) return;

      var rows = qsa('tr[data-appointmentid]', tbody);
      if (!rows.length) {
        var host = document.getElementById('AppointmentList');
        if (host && !host.querySelector('.ui-empty-state')) {
          host.innerHTML =
            '<div class="ui-empty-state" role="status">' +
              '<p class="ui-empty-state-title">No appointments scheduled yet</p>' +
              '<p class="ui-empty-state-desc">Use <strong>+ Book Appointment</strong> above to schedule a visit, or register a new patient first.</p>' +
              '<div class="ui-empty-state-actions">' +
                '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-action="new-patient">+ New Patient</button>' +
              '</div>' +
            '</div>';
        }
        updateStatusCounts([]);
        return;
      }

      rows.forEach(function (tr) {
        var apptId = tr.getAttribute('data-appointmentid') || '';
        var pid = tr.getAttribute('data-patientid') || '';
        var meta = apptMetaById[String(apptId)] || {};
        var nameLink = tr.querySelector('td:nth-child(2) a');
        var patientName = nameLink ? nameLink.textContent.trim() : 'Patient';
        var cells = tr.querySelectorAll('td');
        if (!cells.length) return;
        var labels = ['Date & Time', 'Patient', 'Doctor', 'Location', 'Treatment', 'Status', 'Actions'];
        cells.forEach(function (td, i) {
          if (!td.getAttribute('data-label') && labels[i]) td.setAttribute('data-label', labels[i]);
        });
        var patientTd = cells[1];
        if (patientTd) {
          var cellInner = (patientTd.children.length === 1 && patientTd.firstElementChild && patientTd.firstElementChild.tagName === 'DIV')
            ? patientTd.firstElementChild
            : null;
          if (!cellInner) {
            cellInner = document.createElement('div');
            cellInner.className = 'ui-al-patient-cell';
            while (patientTd.firstChild) cellInner.appendChild(patientTd.firstChild);
            patientTd.appendChild(cellInner);
          }
          var attrAlerts = tr.getAttribute('data-medical-alerts') || '';
          var storeInfo = patientAlertsById[String(pid)] || null;
          var combinedAlerts = collectPatientAlerts([attrAlerts, meta.medicalAlerts, storeInfo && storeInfo.alerts]);
          if (combinedAlerts.length) {
            var isCrit = (storeInfo && storeInfo.isCrit)
              || combinedAlerts.some(function (a) { return /penicillin|warfarin|anticoagulant|bleeding|anaphyl|hbv|hiv|hepatitis|diabet|hypertens|pregnan/i.test(String(a)); });
            var existingBadge = cellInner.querySelector('.ui-al-alert-badge');
            var badgeText = combinedAlerts.join(', ');
            if (existingBadge) {
              existingBadge.className = (isCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high') + ' ui-al-alert-badge';
              existingBadge.setAttribute('title', 'Medical / Allergy Alert: ' + badgeText);
              existingBadge.innerHTML = '<i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ' + escHtml(badgeText);
            } else {
              var wrap = document.createElement('div');
              wrap.className = 'mt-1';
              wrap.innerHTML = '<span class="' + (isCrit ? 'ui-alert-pill-critical' : 'ui-alert-pill-high') + ' ui-al-alert-badge ui-wrap-normal ui-leading-snug ui-text-left" title="Medical / Allergy Alert: ' + escAttr(badgeText) + '"><i class="fas fa-exclamation-triangle" aria-hidden="true"></i> ' + escHtml(badgeText) + '</span>';
              cellInner.appendChild(wrap);
            }
          }
        }
        var statusTd = cells[5];
        var rawStatusTxt = statusTd ? (statusTd.textContent || '').trim().toLowerCase() : '';
        var checkinId = checkedInByApptId[String(apptId)] || '';
        var isFinalStatus = rawStatusTxt === 'completed' || rawStatusTxt === 'cancelled' || rawStatusTxt === 'no-show';
        var isCheckedIn = !isFinalStatus && (Boolean(checkinId) || rawStatusTxt === 'checked in');
        if (statusTd && isCheckedIn) {
          statusTd.innerHTML = '<span class="ui-status ui-status-inchair">Checked In</span>';
          rawStatusTxt = 'checked in';
        }
        var actionTd = cells[cells.length - 1];
        actionTd.setAttribute('data-label', 'Actions');
        actionTd.classList.add('ui-card-actions');
        actionTd.innerHTML =
          '<div class="ui-al-actions">' +
            (isFinalStatus
              ? '<a href="/patient/detail?patientid=' + encodeURIComponent(pid) + '" class="btn btn-xs btn-outline-secondary">Profile</a>'
              : ((isCheckedIn
                  ? '<button type="button" class="btn btn-xs btn-outline-success al-btn-status" data-appointmentid="' + escAttr(apptId) + '" data-next-status="Completed" title="Mark visit completed">Complete</button>' +
                    '<button type="button" class="btn btn-xs btn-outline-danger ui-cancel-btn-compact al-btn-cancel" data-ui-self-confirm="1" data-appointmentid="' + escAttr(apptId) + '" data-patient="' + escAttr(patientName) + '">Cancel</button>'
                  : '<button type="button" class="btn btn-xs btn-outline-primary al-btn-checkin" data-appointmentid="' + escAttr(apptId) + '" data-patientid="' + escAttr(pid) + '">Check In</button>' +
                    '<a href="/dental/consultation?patientid=' + encodeURIComponent(pid) + '" class="btn btn-xs btn-primary">Consult</a>' +
                    '<button type="button" class="btn btn-xs btn-outline-success d-none d-lg-inline-flex al-btn-status" data-appointmentid="' + escAttr(apptId) + '" data-next-status="Completed" title="Mark visit completed">Complete</button>') +
                '<div class="ui-row-more">' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary ui-row-more-btn" data-ui-row-more-toggle="1" aria-haspopup="menu" aria-expanded="false" aria-label="More actions for ' + escAttr(patientName) + '">&#8943;</button>' +
                  '<div class="ui-row-more-menu" role="menu">' +
                    (isCheckedIn ? '<a role="menuitem" class="btn btn-xs" href="/dental/consultation?patientid=' + encodeURIComponent(pid) + '"><i class="fas fa-stethoscope mr-2 text-primary" aria-hidden="true"></i>Consult</a>' : '') +
                    '<button type="button" role="menuitem" class="btn btn-xs al-btn-reschedule" data-appointmentid="' + escAttr(apptId) + '" data-patientid="' + escAttr(pid) + '" data-date="' + escAttr(meta.date || '') + '" data-time="' + escAttr(meta.time || '') + '"><i class="far fa-clock mr-2 text-muted" aria-hidden="true"></i>Reschedule</button>' +
                    (!isCheckedIn ? '<button type="button" role="menuitem" class="btn btn-xs al-btn-status" data-appointmentid="' + escAttr(apptId) + '" data-next-status="Completed"><i class="fas fa-check mr-2 text-success" aria-hidden="true"></i>Mark Completed</button>' : '') +
                    '<button type="button" role="menuitem" class="btn btn-xs al-btn-status" data-appointmentid="' + escAttr(apptId) + '" data-next-status="No-Show"><i class="fas fa-user-times mr-2 text-warning" aria-hidden="true"></i>No-Show</button>' +
                    (!isCheckedIn ? '<button type="button" role="menuitem" class="btn btn-xs text-danger al-btn-cancel" data-ui-self-confirm="1" data-appointmentid="' + escAttr(apptId) + '" data-patient="' + escAttr(patientName) + '"><i class="fas fa-times mr-2" aria-hidden="true"></i>Cancel</button>' : '') +
                  '</div>' +
                '</div>')) +
          '</div>';
      });

      hydrateDoctorFilter(rows);
      applyAppointmentFilters();
    }

    function hydrateDoctorFilter(rows) {
      var docSel = document.getElementById('apptDoctorFilter');
      if (!docSel) return;
      var prev = docSel.value || 'all';
      var seen = Object.create(null);
      var names = [];
      function addDoc(n) {
        var clean = String(n || '').trim();
        if (!clean || clean === '—' || clean === '-') return;
        var k = clean.toLowerCase();
        if (seen[k]) return;
        seen[k] = true;
        names.push(clean);
      }
      if (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) addDoc(window.__DENTAGRAM_DOCTOR__.name);
      (rows || []).forEach(function (tr) {
        var td = tr.querySelector('td:nth-child(3)');
        if (td) addDoc(td.textContent);
      });
      docSel.innerHTML = '<option value="all">All Doctors</option>' + names.map(function (n) {
        return '<option value="' + escAttr(n) + '">' + escHtml(n) + '</option>';
      }).join('');
      if (prev && Array.prototype.some.call(docSel.options, function (o) { return o.value === prev; })) {
        docSel.value = prev;
      }
    }

    function updateStatusCounts(baseRows) {
      var counts = { all: 0, scheduled: 0, waiting: 0, 'in chair': 0, closed: 0 };
      (baseRows || []).forEach(function (tr) {
        counts.all += 1;
        var stEl = tr.querySelector('.ui-status');
        var b = mapStatusBucket(stEl ? stEl.textContent : '');
        if (counts[b] !== undefined) counts[b] += 1;
      });
      Object.keys(counts).forEach(function (k) {
        var el = document.querySelector('[data-status-count="' + k + '"]');
        if (el) el.textContent = String(counts[k]);
      });
    }

    function applyAppointmentFilters() {
      var table = document.getElementById('AppointmentListTable');
      if (!table) return;
      var tbody = table.querySelector('tbody');
      if (!tbody) return;

      var searchEl = document.getElementById('apptQuickSearch');
      var query = (searchEl && searchEl.value || '').trim();
      var docSel = document.getElementById('apptDoctorFilter');
      var docVal = (docSel && docSel.value || 'all').toLowerCase();
      var targetIso = '';
      if (activeDateMode === 'yesterday') targetIso = getIstIsoOffset(-1);
      else if (activeDateMode === 'today') targetIso = getIstIsoOffset(0);
      else if (activeDateMode === 'tomorrow') targetIso = getIstIsoOffset(1);
      else if (activeDateMode === 'custom' && activeCustomDateIso) targetIso = activeCustomDateIso;

      var clearBtn = document.getElementById('apptClearFiltersBtn');
      if (clearBtn) {
        var hasFilters = Boolean(query || (docVal && docVal !== 'all') || activeDateMode !== 'all' || activeStatus !== 'all');
        clearBtn.classList.toggle('d-none', !hasFilters);
      }

      var rows = qsa('tr[data-appointmentid]', tbody);
      if (!rows.length) { updateStatusCounts([]); return; }

      var oldEmpty = document.getElementById('apptFilterEmptyRow');
      if (oldEmpty) oldEmpty.remove();

      var matchedRows = rows;
      if (query && window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
        var res = window.pulseWasm.filterRecords(rows, {
          query: query,
          getText: function (tr) { return tr.textContent || ''; }
        });
        matchedRows = res ? res.items : rows;
      } else if (query) {
        var ql = query.toLowerCase();
        matchedRows = rows.filter(function (tr) { return (tr.textContent || '').toLowerCase().indexOf(ql) !== -1; });
      }

      var baseRows = matchedRows.filter(function (tr) {
        if (docVal && docVal !== 'all') {
          var docTd = tr.querySelector('td:nth-child(3)');
          var rowDoc = (docTd ? docTd.textContent : '').trim().toLowerCase();
          if (rowDoc !== docVal) return false;
        }
        if (targetIso) {
          var apptId = tr.getAttribute('data-appointmentid') || '';
          var meta = apptMetaById[String(apptId)] || {};
          var dtTd = tr.querySelector('td:nth-child(1)');
          var rowIso = normalizeRowDateToIso(meta.date || (dtTd ? dtTd.textContent : ''));
          if (rowIso && rowIso !== targetIso) return false;
        }
        return true;
      });

      updateStatusCounts(baseRows);

      var baseSet = new Set(baseRows);
      var filteredRows = [];
      rows.forEach(function (tr) {
        var statusEl = tr.querySelector('.ui-status');
        var bucket = mapStatusBucket(statusEl ? statusEl.textContent : '');
        var statusMatch = activeStatus === 'all' || bucket === activeStatus;
        var matches = baseSet.has(tr) && statusMatch;
        if (matches) filteredRows.push(tr);
      });
      lastFilteredRows = filteredRows;
      var totalMatched = filteredRows.length;
      var totalPages = Math.max(1, Math.ceil(totalMatched / PAGE_SIZE));
      if (currentPage > totalPages) currentPage = totalPages;
      if (currentPage < 1) currentPage = 1;
      var startIdx = (currentPage - 1) * PAGE_SIZE;
      var endIdx = startIdx + PAGE_SIZE;
      var pageSet = new Set(filteredRows.slice(startIdx, endIdx));
      rows.forEach(function (tr) {
        tr.classList.toggle('d-none', !pageSet.has(tr));
      });
      var listHeading = document.querySelector('#AppointmentList h2');
      if (listHeading) listHeading.textContent = 'Appointments (' + totalMatched + ')';
      renderPagination(totalMatched, startIdx, endIdx, totalPages);

      if (totalMatched === 0) {
        var trEmpty = document.createElement('tr');
        trEmpty.id = 'apptFilterEmptyRow';
        trEmpty.innerHTML =
          '<td colspan="7" data-label="Notice" class="p-3">' +
            '<div class="ui-empty-state">' +
              '<p class="ui-empty-state-title">No matching appointments</p>' +
              '<p class="ui-empty-state-desc">Try clearing the search query, date, doctor, or status filter.</p>' +
              '<div class="ui-empty-state-actions"><button type="button" id="resetApptFilters" class="btn btn-sm btn-outline-secondary">Reset Filters</button></div>' +
            '</div>' +
          '</td>';
        tbody.appendChild(trEmpty);
      }
    }

    function renderPagination(total, startIdx, endIdx, totalPages) {
      var host = document.getElementById('apptPagination');
      if (!host) return;
      if (total <= PAGE_SIZE) {
        host.classList.add('d-none');
        host.innerHTML = '';
        return;
      }
      var fromNum = total ? startIdx + 1 : 0;
      var toNum = Math.min(total, endIdx);
      host.classList.remove('d-none');
      host.innerHTML =
        '<div class="small text-muted tabular-nums">Showing ' + fromNum + '&ndash;' + toNum + ' of ' + total + '</div>' +
        '<div class="d-flex align-items-center ui-gap-2">' +
          '<button type="button" class="btn btn-sm btn-outline-secondary" id="apptPrevPageBtn"' + (currentPage <= 1 ? ' disabled' : '') + '>&larr; Previous</button>' +
          '<span class="small font-weight-semibold tabular-nums">Page ' + currentPage + ' of ' + totalPages + '</span>' +
          '<button type="button" class="btn btn-sm btn-outline-secondary" id="apptNextPageBtn"' + (currentPage >= totalPages ? ' disabled' : '') + '>Next &rarr;</button>' +
        '</div>';
    }

    function reloadAppointments() {
      syncCheckinsMap().then(function () {
        fetch('/home/appointmentlist?partial=true', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.text(); })
          .then(function (html) {
            var host = document.getElementById('AppointmentList');
            if (host) {
              swapHtml(host, html);
              enhanceAppointmentRows();
            }
          }).catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not reload appointments.', 'error');
          });
      });
    }

    document.addEventListener('DOMContentLoaded', function () {
      syncCheckinsMap().then(enhanceAppointmentRows);

      var bookBtn = document.getElementById('alBookBtn');
      if (bookBtn) {
        bookBtn.addEventListener('click', function () {
          if (window.uiOpenQuickBook) window.uiOpenQuickBook({});
        });
      }

      var exportBtn = document.getElementById('alExportCsvBtn');
      if (exportBtn) {
        exportBtn.addEventListener('click', exportFilteredCsv);
      }

      var searchEl = document.getElementById('apptQuickSearch');
      if (searchEl) searchEl.addEventListener('input', function () { currentPage = 1; applyAppointmentFilters(); });

      var docFilterEl = document.getElementById('apptDoctorFilter');
      if (docFilterEl) docFilterEl.addEventListener('change', function () { currentPage = 1; applyAppointmentFilters(); });

      var dateCtrlWrap = document.getElementById('apptDateControls');
      var dateInputEl = document.getElementById('apptDateFilter');
      function setDatePillState(mode) {
        activeDateMode = mode || 'all';
        if (dateCtrlWrap) {
          qsa('.appt-date-pill', dateCtrlWrap).forEach(function (b) {
            var on = b.getAttribute('data-date-mode') === activeDateMode;
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('active', on);
            b.classList.toggle('btn-outline-secondary', !on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
        }
      }
      if (dateCtrlWrap) {
        dateCtrlWrap.addEventListener('click', function (e) {
          var dp = e.target && e.target.closest ? e.target.closest('.appt-date-pill') : null;
          if (!dp) return;
          activeCustomDateIso = '';
          if (dateInputEl) dateInputEl.value = '';
          setDatePillState(dp.getAttribute('data-date-mode') || 'all');
          currentPage = 1;
          applyAppointmentFilters();
        });
      }
      if (dateInputEl) {
        dateInputEl.addEventListener('change', function () {
          activeCustomDateIso = (dateInputEl.value || '').trim();
          setDatePillState(activeCustomDateIso ? 'custom' : 'all');
          currentPage = 1;
          applyAppointmentFilters();
        });
      }

      var pillsWrap = document.getElementById('apptStatusFilters');
      if (pillsWrap) {
        pillsWrap.addEventListener('click', function (e) {
          var pill = e.target && e.target.closest ? e.target.closest('.appt-status-pill') : null;
          if (!pill) return;
          activeStatus = pill.getAttribute('data-status') || 'all';
          currentPage = 1;
          qsa('.appt-status-pill', pillsWrap).forEach(function (b) {
            var on = b === pill;
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('active', on);
            b.classList.toggle('btn-outline-secondary', !on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          applyAppointmentFilters();
        });
      }

      function setBtnBusy(btn, busy) {
        if (!btn) return;
        btn.disabled = busy;
        if (busy) btn.setAttribute('aria-busy', 'true');
        else btn.removeAttribute('aria-busy');
      }

      function submitCancelAppointment(apptId, cancelReason, triggerBtn) {
        if (!apptId) return Promise.resolve();
        setBtnBusy(triggerBtn, true);
        return fetch('/calendar/deleteevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ EventID: apptId, cancelReason: cancelReason || '' })
        }).then(function (r) {
          if (!r.ok) throw new Error('Could not cancel appointment.');
          if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
          var ct = (r.headers && r.headers.get('content-type')) || '';
          return /application\/json/i.test(ct) ? r.json().catch(function () { return {}; }) : r.text().then(function () { return {}; });
        }).then(function (data) {
          if (window.uiNotify) window.uiNotify('Appointment cancelled.', 'success');
          if (window.dentagramSync) window.dentagramSync.notify('appointments', { skipSelfKpiFetch: true });
          reloadAppointments();
          return data;
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not cancel appointment.', 'error');
        }).finally(function () {
          if (document.contains(triggerBtn)) setBtnBusy(triggerBtn, false);
        });
      }

      var cancelForm = document.getElementById('alCancelForm');
      if (cancelForm) {
        cancelForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var apptId = (document.getElementById('alCancelApptId') || {}).value || '';
          var reason = ((document.getElementById('alCancelReasonInput') || {}).value || '').trim();
          var confirmBtn = document.getElementById('alCancelConfirmBtn');
          submitCancelAppointment(apptId, reason, confirmBtn).then(function () {
            if (window.uiCloseModal) window.uiCloseModal('#alCancelModal');
          });
        });
      }

      document.addEventListener('click', function (e) {
        var chipBtn = e.target && e.target.closest ? e.target.closest('.js-cancel-reason-chip') : null;
        if (chipBtn) {
          var rInput = document.getElementById('alCancelReasonInput');
          if (rInput) {
            rInput.value = chipBtn.getAttribute('data-reason') || '';
            rInput.focus();
          }
          return;
        }

        var prevPageBtn = e.target && e.target.closest ? e.target.closest('#apptPrevPageBtn') : null;
        if (prevPageBtn && currentPage > 1) {
          currentPage -= 1;
          applyAppointmentFilters();
          var tblP = document.getElementById('AppointmentList');
          if (tblP && tblP.scrollIntoView) tblP.scrollIntoView({ block: 'start', behavior: 'smooth' });
          return;
        }

        var nextPageBtn = e.target && e.target.closest ? e.target.closest('#apptNextPageBtn') : null;
        if (nextPageBtn) {
          currentPage += 1;
          applyAppointmentFilters();
          var tblN = document.getElementById('AppointmentList');
          if (tblN && tblN.scrollIntoView) tblN.scrollIntoView({ block: 'start', behavior: 'smooth' });
          return;
        }

        var resetBtn = e.target && e.target.closest ? e.target.closest('#resetApptFilters, #apptClearFiltersBtn') : null;
        if (resetBtn) {
          if (searchEl) searchEl.value = '';
          if (docFilterEl) docFilterEl.value = 'all';
          if (dateInputEl) dateInputEl.value = '';
          activeCustomDateIso = '';
          currentPage = 1;
          setDatePillState('all');
          var allPill = qs('.appt-status-pill[data-status="all"]', pillsWrap);
          if (allPill) allPill.click();
          else { activeStatus = 'all'; applyAppointmentFilters(); }
          return;
        }

        var inBtn = e.target && e.target.closest ? e.target.closest('.al-btn-checkin') : null;
        if (inBtn) {
          if (inBtn.disabled) return;
          setBtnBusy(inBtn, true);
          var pid = inBtn.getAttribute('data-patientid') || '';
          var apptIdIn = inBtn.getAttribute('data-appointmentid') || '';
          fetch('/home/patientcheckin?patientID=' + encodeURIComponent(pid) + '&appointmentID=' + encodeURIComponent(apptIdIn), { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('Could not check in patient (HTTP ' + r.status + ').');
              if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
              return r.text();
            })
            .then(function (resp) {
              if (window.uiNotify) window.uiNotify(String(resp).trim() === 'False' ? 'Patient is already checked in.' : 'Patient checked in.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('appointments');
              reloadAppointments();
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not check in patient.', 'error');
            }).finally(function () {
              if (document.contains(inBtn)) setBtnBusy(inBtn, false);
            });
          return;
        }

        var outBtn = e.target && e.target.closest ? e.target.closest('.al-btn-checkout') : null;
        if (outBtn) {
          if (outBtn.disabled) return;
          setBtnBusy(outBtn, true);
          var cid = outBtn.getAttribute('data-checkinid') || '';
          var pidOut = outBtn.getAttribute('data-patientid') || '';
          var apptIdOut = outBtn.getAttribute('data-appointmentid') || '';
          fetch('/home/patientcheckout?patientCheckInID=' + encodeURIComponent(cid) + '&patientID=' + encodeURIComponent(pidOut) + '&appointmentID=' + encodeURIComponent(apptIdOut), { method: 'POST', credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) {
              if (!r.ok) throw new Error('Could not check out patient (HTTP ' + r.status + ').');
              if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
            })
            .then(function () {
              if (window.uiNotify) window.uiNotify('Patient checked out — visit completed.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('appointments');
              reloadAppointments();
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not check out patient.', 'error');
            }).finally(function () {
              if (document.contains(outBtn)) setBtnBusy(outBtn, false);
            });
          return;
        }

        var reschedBtn = e.target && e.target.closest ? e.target.closest('.al-btn-reschedule') : null;
        if (reschedBtn) {
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({
              eventId: reschedBtn.getAttribute('data-appointmentid') || '0',
              patientId: reschedBtn.getAttribute('data-patientid') || '',
              date: reschedBtn.getAttribute('data-date') || '',
              time: reschedBtn.getAttribute('data-time') || ''
            });
          }
          return;
        }

        var statusBtn = e.target && e.target.closest ? e.target.closest('.al-btn-status') : null;
        if (statusBtn) {
          if (statusBtn.disabled) return;
          setBtnBusy(statusBtn, true);
          var stApptId = statusBtn.getAttribute('data-appointmentid') || '';
          var nextSt = statusBtn.getAttribute('data-next-status') || '';
          fetch('/home/appointmentstatus', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: stApptId, status: nextSt })
          }).then(function (r) {
              if (!r.ok) throw new Error('Could not update appointment status (HTTP ' + r.status + ').');
              if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
              return r.json();
            })
            .then(function () {
              if (window.uiNotify) window.uiNotify('Appointment marked ' + nextSt + '.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('appointments');
              reloadAppointments();
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update appointment status.', 'error');
            }).finally(function () {
              if (document.contains(statusBtn)) setBtnBusy(statusBtn, false);
            });
          return;
        }

        var cancelBtn = e.target && e.target.closest ? e.target.closest('.al-btn-cancel') : null;
        if (cancelBtn) {
          var apptId = cancelBtn.getAttribute('data-appointmentid') || '';
          var pName = cancelBtn.getAttribute('data-patient') || 'this patient';
          var modalEl = document.getElementById('alCancelModal');
          if (modalEl && typeof window.uiOpenModal === 'function') {
            var idInput = document.getElementById('alCancelApptId');
            var labelEl = document.getElementById('alCancelPatientLabel');
            var reasonEl = document.getElementById('alCancelReasonInput');
            if (idInput) idInput.value = apptId;
            if (labelEl) labelEl.textContent = 'Cancel scheduled appointment for ' + pName + '?';
            if (reasonEl) reasonEl.value = '';
            window.uiOpenModal('#alCancelModal', cancelBtn);
          } else if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Cancel Appointment',
              message: 'Cancel scheduled appointment for ' + pName + '?',
              confirmLabel: 'Cancel Appointment',
              danger: true
            }).then(function (ok) { if (ok) submitCancelAppointment(apptId, '', cancelBtn); });
          } else {
            submitCancelAppointment(apptId, '', cancelBtn);
          }
        }
      });

      document.body.addEventListener('htmx:afterSwap', function (evt) {
        if (evt.detail && evt.detail.target && evt.detail.target.id === 'AppointmentList') {
          enhanceAppointmentRows();
        }
      });

      window.loadAppointments = reloadAppointments;
      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        reloadAppointments();
      });
      document.addEventListener('keydown', function (ev) {
        if (ev.ctrlKey || ev.metaKey || ev.altKey) return;
        try {
          var pref = window.localStorage.getItem('dentagram_single_key_shortcuts');
          if (pref === 'false' || pref === '0') return;
        } catch (err) { console.warn('Shortcut pref read failed:', err); }
        var t = ev.target;
        if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return;
        if (document.querySelector('.ui-drawer.is-open, .ui-modal-backdrop.is-open, #uiQuickBookPopover')) return;
        var k = String(ev.key || '').toLowerCase();
        var rows = Array.from(document.querySelectorAll('table tbody tr')).filter(function (r) { return r.offsetParent !== null; });
        var activeIdx = rows.findIndex(function (r) { return r.classList.contains('table-active'); });
        if (k === 'j' || k === 'k') {
          if (!rows.length) return;
          ev.preventDefault();
          var nextIdx = k === 'j' ? Math.min(rows.length - 1, activeIdx + 1) : Math.max(0, activeIdx <= 0 ? 0 : activeIdx - 1);
          rows.forEach(function (r, idx) { r.classList.toggle('table-active', idx === nextIdx); });
          rows[nextIdx].scrollIntoView({ block: 'nearest' });
        } else if (k === 'c' && activeIdx >= 0) {
          var ciBtn = rows[activeIdx].querySelector('button[hx-post*="patientcheckin"], .js-al-checkin, button');
          if (ciBtn && /check\s*in/i.test(ciBtn.textContent || '')) { ev.preventDefault(); ciBtn.click(); }
        }
      });
    });

    function qs(sel, root) { return (root || document).querySelector(sel); }
  })();
