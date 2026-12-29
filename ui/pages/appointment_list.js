(function () {
    'use strict';

    var activeStatus = 'all';
    var activeDateMode = 'all';
    var activeCustomDateIso = '';
    var PAGE_SIZE = 25;
    var currentPage = 1;
    var lastFilteredRows = [];
    var activeTab = 'list';
    var waitlistFilterStatus = 'Waiting';
    var waitlistEntries = [];
    var waitlistSummary = { waiting: 0, notified: 0, booked: 0, cancelled: 0, total: 0 };
    var waitlistDialCode = '91';
    var waitlistPatientsCache = null;
    var checkedInByApptId = {};
    var apptMetaById = {};
    var patientAlertsById = {};

    function getClinicDialCode() {
      var m = document.querySelector('meta[name="clinic-dial-code"]');
      var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
      return v || waitlistDialCode || '91';
    }

    function buildWaUrl(mobile, message) {
      var digits = String(mobile || '').replace(/\D/g, '');
      if (digits.length < 7) return '';
      var dc = getClinicDialCode();
      var waPhone = digits.length === 10 ? (dc + digits) : digits;
      return 'https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(message || '');
    }

    function formatDisplayFromDDMMYYYY(raw) {
      var s = String(raw || '').trim();
      var m = s.match(/^(\d{2})\/(\d{2})\/(\d{4})$/);
      if (!m) return s;
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      var mi = parseInt(m[2], 10) - 1;
      if (mi < 0 || mi > 11) return s;
      return m[1] + ' ' + months[mi] + ' ' + m[3];
    }

    function formatWaitlistStatusBadge(status) {
      var st = String(status || 'Waiting').trim();
      var low = st.toLowerCase();
      if (low === 'booked') return '<span class="ui-status ui-status-done">Booked</span>';
      if (low === 'notified') return '<span class="ui-status ui-status-inchair">Notified</span>';
      if (low === 'cancelled') return '<span class="ui-status ui-status-cancelled">Cancelled</span>';
      return '<span class="ui-status ui-status-waiting">Waiting</span>';
    }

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

    function setActiveTab(tab, pushUrl) {
      activeTab = tab === 'waitlist' ? 'waitlist' : 'list';
      var isWaitlist = activeTab === 'waitlist';
      var apptSec = document.getElementById('alAppointmentsSection');
      var wlSec = document.getElementById('alWaitlistSection');
      var listLink = document.getElementById('alListTabLink');
      var wlLink = document.getElementById('alWaitlistTabLink');
      if (apptSec) apptSec.classList.toggle('d-none', isWaitlist);
      if (wlSec) wlSec.classList.toggle('d-none', !isWaitlist);
      if (listLink) {
        listLink.classList.toggle('is-active', !isWaitlist);
        if (!isWaitlist) listLink.setAttribute('aria-current', 'page');
        else listLink.removeAttribute('aria-current');
      }
      if (wlLink) {
        wlLink.classList.toggle('is-active', isWaitlist);
        if (isWaitlist) wlLink.setAttribute('aria-current', 'page');
        else wlLink.removeAttribute('aria-current');
      }
      if (pushUrl && window.history && typeof window.history.replaceState === 'function') {
        var nextUrl = isWaitlist ? '/home/appointmentlist?tab=waitlist' : '/home/appointmentlist';
        window.history.replaceState(null, '', nextUrl);
      }
      if (isWaitlist) loadWaitlist();
    }

    function updateWaitlistCounts() {
      var badge = document.getElementById('alWaitlistTabBadge');
      if (badge) {
        var w = Number(waitlistSummary.waiting || 0);
        badge.textContent = String(w);
        badge.classList.toggle('d-none', w <= 0);
      }
      ['waiting', 'notified', 'booked', 'total'].forEach(function (k) {
        var el = document.querySelector('[data-wl-count="' + k + '"]');
        if (el) el.textContent = String(waitlistSummary[k] || 0);
      });
    }

    function renderWaitlistTable() {
      var host = document.getElementById('wlTableHost');
      if (!host) return;
      var filtered = waitlistEntries.filter(function (e) {
        if (waitlistFilterStatus === 'all' || !waitlistFilterStatus) return true;
        return String(e.status || 'Waiting').toLowerCase() === waitlistFilterStatus.toLowerCase();
      });
      if (!filtered.length) {
        host.innerHTML =
          '<div class="ui-empty-state" role="status">' +
            '<p class="ui-empty-state-title">No waitlisted patients' + (waitlistFilterStatus && waitlistFilterStatus !== 'all' ? ' (' + escHtml(waitlistFilterStatus) + ')' : '') + '</p>' +
            '<p class="ui-empty-state-desc">Add patients who want an earlier slot when appointments cancel.</p>' +
            '<div class="ui-empty-state-actions"><button type="button" class="btn btn-sm btn-primary js-wl-open-add">+ Add to Waitlist</button></div>' +
          '</div>';
        return;
      }
      var clinic = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
      var rowsHtml = filtered.map(function (e) {
        var msg = 'Hello ' + (e.patientName || 'Patient') + ', an earlier appointment slot may be available at ' + clinic + (e.reason ? ' for ' + e.reason : '') + '. Please reply to confirm.';
        var waUrl = buildWaUrl(e.mobile, msg);
        var waBtn = waUrl
          ? '<a href="' + escAttr(waUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>WhatsApp</a>'
          : '';
        var bookBtn = e.status !== 'Booked'
          ? '<button type="button" class="btn btn-xs btn-outline-primary js-wl-book" data-wl-id="' + escAttr(e.id) + '" data-patientid="' + escAttr(e.patientId || '') + '" data-patientname="' + escAttr(e.patientName || '') + '">Book</button>'
          : '';
        var notifyBtn = e.status === 'Waiting'
          ? '<button type="button" class="btn btn-xs btn-outline-secondary js-wl-status" data-wl-id="' + escAttr(e.id) + '" data-wl-next="Notified">Notified</button>'
          : (e.status === 'Notified'
            ? '<button type="button" class="btn btn-xs btn-outline-success js-wl-status" data-wl-id="' + escAttr(e.id) + '" data-wl-next="Booked">Booked</button>'
            : '');
        var delBtn = '<button type="button" class="btn btn-xs btn-outline-danger js-wl-delete" data-wl-id="' + escAttr(e.id) + '" data-patient="' + escAttr(e.patientName || 'this patient') + '">Remove</button>';
        var docLabel = e.doctorName || 'Any doctor';
        var daysLabel = e.preferredDaysLabel || 'Any day';
        var winLabel = e.preferredWindowLabel || 'Any time';
        var patientHtml = e.patientId
          ? '<a class="ui-fw-600" href="/patient/detail?patientid=' + encodeURIComponent(e.patientId) + '">' + escHtml(e.patientName) + '</a>'
          : '<strong>' + escHtml(e.patientName) + '</strong>';
        return '<tr data-wl-row-id="' + escAttr(e.id) + '">' +
          '<td data-label="Patient">' + patientHtml + (e.mobile ? '<br><small class="text-muted tabular-nums">' + escHtml(e.mobile) + '</small>' : '') + '</td>' +
          '<td data-label="Preferred Doctor">' + escHtml(docLabel) + '</td>' +
          '<td data-label="Preferred Days">' + escHtml(daysLabel) + '</td>' +
          '<td data-label="Preferred Window">' + escHtml(winLabel) + '</td>' +
          '<td data-label="Reason">' + escHtml(e.reason || '—') + (e.notes ? '<div class="small text-muted">' + escHtml(e.notes) + '</div>' : '') + '</td>' +
          '<td data-label="Status">' + formatWaitlistStatusBadge(e.status) + '</td>' +
          '<td data-label="Actions" class="ui-card-actions"><div class="d-flex flex-wrap flex-lg-nowrap align-items-center ui-gap-1 ui-nowrap">' + waBtn + bookBtn + notifyBtn + delBtn + '</div></td>' +
        '</tr>';
      }).join('');
      host.innerHTML =
        '<div class="table-responsive" tabindex="0">' +
          '<table class="table table-hover mb-0 ui-responsive-cards" id="waitlistTable">' +
            '<thead><tr><th>Patient</th><th>Preferred Doctor</th><th>Preferred Days</th><th>Preferred Window</th><th>Reason</th><th>Status</th><th>Actions</th></tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table>' +
        '</div>';
    }

    function loadWaitlist() {
      var errEl = document.getElementById('wlErrorBanner');
      var errMsg = document.getElementById('wlErrorMsg');
      return fetch('/api/waitlist', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load waitlist (HTTP ' + r.status + ').');
          return r.json();
        })
        .then(function (d) {
          if (errEl) { errEl.classList.add('d-none'); errEl.classList.remove('d-flex'); }
          waitlistEntries = Array.isArray(d.entries) ? d.entries : [];
          waitlistSummary = d.summary || { waiting: 0, notified: 0, booked: 0, cancelled: 0, total: waitlistEntries.length };
          if (d.dialCode) waitlistDialCode = String(d.dialCode).replace(/\D/g, '') || '91';
          updateWaitlistCounts();
          if (activeTab === 'waitlist') renderWaitlistTable();
        })
        .catch(function (err) {
          if (errEl) {
            if (errMsg) errMsg.textContent = (err && err.message) || 'Could not load waitlist.';
            errEl.classList.remove('d-none');
            errEl.classList.add('d-flex');
          }
        });
    }

    function hydrateWaitlistDoctorOptions() {
      var sel = document.getElementById('wlDoctorSelect');
      if (!sel) return;
      var cur = sel.value || '';
      var srcSel = document.getElementById('apptDoctorFilter');
      var names = [];
      var seen = Object.create(null);
      function pushDoc(id, name) {
        var clean = String(name || '').trim();
        if (!clean || /^all\b/i.test(clean)) return;
        var k = clean.toLowerCase();
        if (seen[k]) return;
        seen[k] = true;
        names.push({ id: id || '', name: clean });
      }
      if (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) {
        pushDoc(window.__DENTAGRAM_DOCTOR__.userId || '', window.__DENTAGRAM_DOCTOR__.name);
      }
      if (srcSel) {
        Array.prototype.forEach.call(srcSel.options, function (o) {
          if (o.value && o.value !== 'all') pushDoc('', o.value);
        });
      }
      sel.innerHTML = '<option value="">Any doctor</option>' + names.map(function (d) {
        var val = d.id ? d.id : d.name;
        return '<option value="' + escAttr(val) + '" data-doc-name="' + escAttr(d.name) + '"' + (val === cur ? ' selected' : '') + '>' + escHtml(d.name) + '</option>';
      }).join('');
    }

    function loadWaitlistPatientSuggestions() {
      if (waitlistPatientsCache) return Promise.resolve(waitlistPatientsCache);
      return fetch('/api/patients', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .then(function (d) {
          var list = Array.isArray(d.patients) ? d.patients : (Array.isArray(d) ? d : []);
          waitlistPatientsCache = list;
          var dl = document.getElementById('wlPatientSuggestions');
          if (dl) {
            dl.innerHTML = list.slice(0, 150).map(function (p) {
              return '<option value="' + escAttr(p.fullName || '') + '" data-pid="' + escAttr(p.id || '') + '" data-mobile="' + escAttr(p.mobile || '') + '"></option>';
            }).join('');
          }
          return list;
        }).catch(function () { return []; });
    }

    function openWaitlistModal(opener) {
      hydrateWaitlistDoctorOptions();
      loadWaitlistPatientSuggestions();
      var form = document.getElementById('wlAddForm');
      if (form) form.reset();
      var pidEl = document.getElementById('wlPatientId');
      if (pidEl) pidEl.value = '';
      var errEl = document.getElementById('wlFormErr');
      if (errEl) { errEl.classList.add('d-none'); errEl.textContent = ''; }
      if (window.uiOpenModal) window.uiOpenModal('#waitlistAddModal', opener || null);
    }

    function showWaitlistMatchBanner(matches, slot, dialCode) {
      var banner = document.getElementById('alWaitlistMatchBanner');
      var subEl = document.getElementById('alWaitlistMatchSub');
      var listEl = document.getElementById('alWaitlistMatchList');
      if (!banner || !listEl) return;
      if (!Array.isArray(matches) || !matches.length) {
        banner.classList.add('d-none');
        return;
      }
      if (dialCode) waitlistDialCode = String(dialCode).replace(/\D/g, '') || waitlistDialCode;
      var slotDateDisplay = slot && slot.date ? formatDisplayFromDDMMYYYY(slot.date) : '';
      var slotTime = (slot && slot.time) || '';
      var slotDesc = [slotDateDisplay, slotTime, slot && slot.doctorName ? slot.doctorName : ''].filter(Boolean).join(' · ');
      if (subEl) subEl.textContent = slotDesc ? ('Freed slot: ' + slotDesc) : 'Matching patients from your waitlist';
      var clinic = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
      listEl.innerHTML = matches.slice(0, 3).map(function (m) {
        var waMsg = 'Hello ' + (m.patientName || 'Patient') + ', a slot just opened at ' + clinic + (slotDesc ? (' on ' + slotDesc) : '') + '. Would you like us to book it for you?';
        var waUrl = buildWaUrl(m.mobile, waMsg);
        var waBtn = waUrl
          ? '<a href="' + escAttr(waUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>WhatsApp</a>'
          : '';
        return '<div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-2 p-2 border rounded">' +
          '<div class="small">' +
            '<strong>' + escHtml(m.patientName || 'Patient') + '</strong>' +
            (m.mobile ? ' <span class="text-muted tabular-nums">&middot; ' + escHtml(m.mobile) + '</span>' : '') +
            '<div class="text-muted">' + escHtml([m.preferredWindowLabel || 'Any time', m.reason || ''].filter(Boolean).join(' · ')) + '</div>' +
          '</div>' +
          '<div class="d-flex align-items-center ui-gap-1">' +
            waBtn +
            '<button type="button" class="btn btn-xs btn-primary js-match-book" data-wl-id="' + escAttr(m.id || '') + '" data-patientid="' + escAttr(m.patientId || '') + '" data-patientname="' + escAttr(m.patientName || '') + '" data-date="' + escAttr((slot && slot.date) || '') + '" data-time="' + escAttr((slot && slot.time) || '') + '">Quick-Book</button>' +
          '</div>' +
        '</div>';
      }).join('');
      banner.classList.remove('d-none');
      if (window.uiNotify) {
        window.uiNotify('Appointment cancelled — ' + matches.length + ' waitlisted patient' + (matches.length === 1 ? '' : 's') + ' match this slot.', 'info');
      }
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
      var initTab = '';
      try { initTab = new URLSearchParams(window.location.search).get('tab') || ''; } catch (_e) { initTab = ''; }
      syncCheckinsMap().then(enhanceAppointmentRows);
      loadWaitlist();
      if (initTab === 'waitlist') setActiveTab('waitlist', false);

      var listTabLink = document.getElementById('alListTabLink');
      var wlTabLink = document.getElementById('alWaitlistTabLink');
      if (listTabLink) listTabLink.addEventListener('click', function (e) { e.preventDefault(); setActiveTab('list', true); });
      if (wlTabLink) wlTabLink.addEventListener('click', function (e) { e.preventDefault(); setActiveTab('waitlist', true); });

      var dismissMatchBtn = document.getElementById('alDismissMatchBannerBtn');
      if (dismissMatchBtn) dismissMatchBtn.addEventListener('click', function () {
        var b = document.getElementById('alWaitlistMatchBanner');
        if (b) b.classList.add('d-none');
      });

      var wlOpenAddBtn = document.getElementById('wlOpenAddBtn');
      if (wlOpenAddBtn) wlOpenAddBtn.addEventListener('click', function () { openWaitlistModal(wlOpenAddBtn); });

      var wlRetryBtn = document.getElementById('wlRetryBtn');
      if (wlRetryBtn) wlRetryBtn.addEventListener('click', loadWaitlist);

      var wlStatusWrap = document.getElementById('wlStatusFilters');
      if (wlStatusWrap) {
        wlStatusWrap.addEventListener('click', function (e) {
          var pill = e.target && e.target.closest ? e.target.closest('.wl-status-pill') : null;
          if (!pill) return;
          waitlistFilterStatus = pill.getAttribute('data-wl-status') || 'Waiting';
          qsa('.wl-status-pill', wlStatusWrap).forEach(function (b) {
            var on = b === pill;
            b.classList.toggle('ui-chip-teal', on);
            b.classList.toggle('active', on);
            b.classList.toggle('btn-outline-secondary', !on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          renderWaitlistTable();
        });
      }

      var wlNameInput = document.getElementById('wlPatientName');
      if (wlNameInput) {
        wlNameInput.addEventListener('change', function () {
          var val = (wlNameInput.value || '').trim().toLowerCase();
          var pidEl = document.getElementById('wlPatientId');
          var mobEl = document.getElementById('wlMobile');
          if (!val || !Array.isArray(waitlistPatientsCache)) return;
          var match = waitlistPatientsCache.find(function (p) { return String(p.fullName || '').trim().toLowerCase() === val; });
          if (match) {
            if (pidEl) pidEl.value = match.id || '';
            if (mobEl && !mobEl.value) mobEl.value = match.mobile || '';
          } else if (pidEl) {
            pidEl.value = '';
          }
        });
      }

      var wlForm = document.getElementById('wlAddForm');
      if (wlForm) {
        wlForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var errEl = document.getElementById('wlFormErr');
          var nameVal = ((document.getElementById('wlPatientName') || {}).value || '').trim();
          if (!nameVal) {
            if (errEl) { errEl.textContent = 'Patient name is required.'; errEl.classList.remove('d-none'); }
            return;
          }
          var docSel = document.getElementById('wlDoctorSelect');
          var docOpt = docSel && docSel.selectedIndex >= 0 ? docSel.options[docSel.selectedIndex] : null;
          var docVal = docSel ? (docSel.value || '') : '';
          var docName = docVal && docOpt ? (docOpt.getAttribute('data-doc-name') || '') : '';
          var checkedDays = qsa('input[name="wlDay"]:checked', wlForm).map(function (cb) { return cb.value; });
          var saveBtn = document.getElementById('wlSaveBtn');
          if (saveBtn) saveBtn.disabled = true;
          fetch('/waitlist/add', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              patientId: (document.getElementById('wlPatientId') || {}).value || '',
              patientName: nameVal,
              mobile: ((document.getElementById('wlMobile') || {}).value || '').trim(),
              doctorId: docVal,
              doctorName: docName,
              preferredWindow: (document.getElementById('wlWindowSelect') || {}).value || '',
              preferredDays: checkedDays,
              reason: ((document.getElementById('wlReason') || {}).value || '').trim(),
              notes: ((document.getElementById('wlNotes') || {}).value || '').trim()
            })
          })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (w) {
              if (!w.ok || (w.data && w.data.ok === false)) throw new Error((w.data && w.data.error) || 'Could not add patient to waitlist.');
              if (errEl) errEl.classList.add('d-none');
              if (window.uiCloseModal) window.uiCloseModal('#waitlistAddModal');
              if (window.uiNotify) window.uiNotify('Added to waitlist.', 'success');
              loadWaitlist();
            })
            .catch(function (err) {
              if (errEl) { errEl.textContent = (err && err.message) || 'Could not add to waitlist.'; errEl.classList.remove('d-none'); }
            })
            .finally(function () { if (saveBtn) saveBtn.disabled = false; });
        });
      }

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
            b.classList.toggle('ui-chip-teal', on);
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
            b.classList.toggle('ui-chip-teal', on);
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
          if (data && Array.isArray(data.waitlistMatches) && data.waitlistMatches.length > 0) {
            showWaitlistMatchBanner(data.waitlistMatches, data.slot || {}, data.dialCode);
          } else if (window.uiNotify) {
            window.uiNotify('Appointment cancelled.', 'success');
          }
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
        var openWlBtn = e.target && e.target.closest ? e.target.closest('.js-wl-open-add') : null;
        if (openWlBtn) { openWaitlistModal(openWlBtn); return; }

        var wlStatusBtn = e.target && e.target.closest ? e.target.closest('.js-wl-status') : null;
        if (wlStatusBtn) {
          var wId = wlStatusBtn.getAttribute('data-wl-id') || '';
          var wNext = wlStatusBtn.getAttribute('data-wl-next') || '';
          if (!wId || !wNext) return;
          setBtnBusy(wlStatusBtn, true);
          fetch('/waitlist/update', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ id: wId, status: wNext })
          }).then(function (r) {
            if (!r.ok) throw new Error('Could not update waitlist status.');
            if (window.uiNotify) window.uiNotify('Marked ' + wNext + '.', 'success');
            loadWaitlist();
          }).catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Error', 'error');
          }).finally(function () { if (document.contains(wlStatusBtn)) setBtnBusy(wlStatusBtn, false); });
          return;
        }

        var wlDelBtn = e.target && e.target.closest ? e.target.closest('.js-wl-delete') : null;
        if (wlDelBtn) {
          var delId = wlDelBtn.getAttribute('data-wl-id') || '';
          var delName = wlDelBtn.getAttribute('data-patient') || 'this patient';
          var runDel = function () {
            setBtnBusy(wlDelBtn, true);
            fetch('/waitlist/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ id: delId })
            }).then(function (r) {
              if (!r.ok) throw new Error('Could not remove waitlist entry.');
              if (window.uiNotify) window.uiNotify('Removed from waitlist.', 'success');
              loadWaitlist();
            }).catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Error', 'error');
            }).finally(function () { if (document.contains(wlDelBtn)) setBtnBusy(wlDelBtn, false); });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({ title: 'Remove Waitlist Entry', message: 'Remove ' + delName + ' from the waitlist?', confirmLabel: 'Remove', danger: true })
              .then(function (ok) { if (ok) runDel(); });
          } else runDel();
          return;
        }

        var wlBookBtn = e.target && e.target.closest ? e.target.closest('.js-wl-book, .js-match-book') : null;
        if (wlBookBtn) {
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({
              patientId: wlBookBtn.getAttribute('data-patientid') || '',
              patientName: wlBookBtn.getAttribute('data-patientname') || '',
              date: wlBookBtn.getAttribute('data-date') || '',
              time: wlBookBtn.getAttribute('data-time') || ''
            });
          }
          return;
        }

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
