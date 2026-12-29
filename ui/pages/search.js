(function () {
    'use strict';

    var allPatients = [];
    var filteredPatients = [];
    var viewMode = 'active';
    var pageSize = 10;
    var currentPage = 1;
    var isLoading = false;

    function esc(s) {
      return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    function initialBadge(p) {
      var ch = esc((p.avatar || (p.firstName || 'P')[0] || 'P').toUpperCase());
      return '<span class="ui-srch-avatar" aria-hidden="true">' + ch + '</span>';
    }

    function getDialCode() {
      var m = document.querySelector('meta[name="clinic-dial-code"]');
      var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
      return v || '91';
    }

    function normalizeKeyword(v) {
      var dc = getDialCode();
      var re = new RegExp('(?:^|\\s)\\+?' + dc + '[\\s\\-]*(?=\\d{6,})', 'g');
      return String(v || '').trim().replace(re, ' ').replace(/(\d)-(\d)/g, '$1$2').trim();
    }

    function hasActiveFilters() {
      var q = (document.getElementById('firstName').value || '').trim();
      var br = (document.getElementById('searchBranchFilter').value || 'all');
      return Boolean(q || (br && br !== 'all'));
    }

    function syncModeChrome() {
      var titleEl = document.getElementById('searchPanelTitle');
      if (titleEl) titleEl.textContent = viewMode === 'deactivated' ? 'Deactivated Patients' : (viewMode === 'all' ? 'All Patients' : 'Patients');
      var pills = document.querySelectorAll('#searchStatusPills [data-status-mode]');
      Array.prototype.forEach.call(pills, function (btn) {
        var on = btn.getAttribute('data-status-mode') === viewMode;
        btn.classList.toggle('btn-primary', on);
        btn.classList.toggle('active', on);
        btn.classList.toggle('btn-outline-secondary', !on);
        btn.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      var resetBtn = document.getElementById('btnResetSearch');
      if (resetBtn) resetBtn.classList.toggle('d-none', !hasActiveFilters());
    }

    function safeCsvCell(val) {
      var s = val === null || val === undefined ? '' : String(val);
      if (/^[\s]*[=+\-@\t\r]/.test(s)) {
        s = "'" + s;
      }
      return /[",\r\n]/.test(s) ? ('"' + s.replace(/"/g, '""') + '"') : s;
    }

    function formatGenderCsv(g) {
      var v = String(g || '').trim().toLowerCase();
      if (v === '2' || v === 'female' || v === 'f') return 'Female';
      if (v === '3' || v === 'other' || v === 'o') return 'Other';
      if (v === '1' || v === 'male' || v === 'm') return 'Male';
      return '';
    }

    function exportFilteredPatientsCsv() {
      if (!filteredPatients.length) {
        if (window.uiNotify) window.uiNotify('No matching patients to export.', 'info');
        return;
      }
      var headers = ['File #', 'First Name', 'Last Name', 'Full Name', 'Mobile', 'Email', 'Branch', 'Gender', 'Age', 'Status'];
      var lines = [headers.map(safeCsvCell).join(',')];
      for (var i = 0; i < filteredPatients.length; i++) {
        var p = filteredPatients[i] || {};
        var isDeact = p.active === false || viewMode === 'deactivated';
        lines.push([
          p.fileNumber || '',
          p.firstName || '',
          p.lastName || '',
          p.fullName || '',
          p.mobile || '',
          p.email || '',
          p.locationName || '',
          formatGenderCsv(p.gender),
          (p.age !== undefined && p.age !== null && String(p.age).trim() !== '') ? p.age : '',
          isDeact ? 'Deactivated' : 'Active'
        ].map(safeCsvCell).join(','));
      }
      var now = new Date();
      var stamp = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0') + '-' + String(now.getDate()).padStart(2, '0');
      var blob = new Blob(['\uFEFF' + lines.join('\r\n')], { type: 'text/csv;charset=utf-8;' });
      var url = URL.createObjectURL(blob);
      var a = document.createElement('a');
      a.href = url;
      a.download = 'patients-' + stamp + '.csv';
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
      if (window.uiNotify) {
        window.uiNotify('Exported ' + filteredPatients.length + ' patient' + (filteredPatients.length === 1 ? '' : 's') + ' to CSV.', 'success');
      }
    }

    function openAddModal(opener) {
      if (typeof window.openUnifiedAddPatientModal === 'function') {
        var qEl = document.getElementById('firstName');
        window.openUnifiedAddPatientModal({
          mode: 'directory',
          opener: opener,
          prefillQuery: qEl ? (qEl.value || '').trim() : '',
          onSuccess: function () {
            viewMode = 'active';
            loadLivePatients();
          }
        });
      }
    }

    function renderPage() {
      var total = filteredPatients.length;
      var badgeEl = document.getElementById('searchPatientBadge');
      var exportBtn = document.getElementById('btnExportPatientsCsv');
      var tbody = document.getElementById('searchTableBody');
      var info = document.getElementById('searchTable_info');
      var pag = document.getElementById('searchPagination');
      var sizeRow = document.getElementById('searchPageSizeRow');
      var footerBar = document.getElementById('searchFooterBar');
      if (badgeEl) badgeEl.textContent = String(total);
      if (exportBtn) exportBtn.disabled = isLoading || total === 0;
      if (!tbody) return;

      if (isLoading) {
        if (sizeRow) sizeRow.classList.add('d-none');
        if (footerBar) { footerBar.classList.add('d-none'); footerBar.classList.remove('d-flex'); }
        tbody.innerHTML = '<tr><td colspan="5" data-label="Patients" class="text-center text-muted py-4">Loading patients...</td></tr>';
        return;
      }

      if (total === 0) {
        if (sizeRow) sizeRow.classList.add('d-none');
        if (footerBar) { footerBar.classList.add('d-none'); footerBar.classList.remove('d-flex'); }
        var filtersOn = hasActiveFilters();
        var title, desc, actions;
        if (allPatients.length === 0 && viewMode === 'deactivated') {
          title = 'No deactivated patients';
          desc = 'All registered patients are currently active.';
          actions = '<button type="button" class="btn btn-sm btn-outline-secondary" id="emptyShowActiveBtn">Show Active Patients</button>';
        } else if (allPatients.length === 0) {
          title = 'No patients registered yet';
          desc = 'Add your first patient to start charting, scheduling, and billing.';
          actions = '<button type="button" class="btn btn-sm btn-primary" id="emptyAddPatientBtn">+ New Patient</button>';
        } else {
          title = viewMode === 'deactivated' ? 'No matching deactivated patients' : 'No matching patients found';
          desc = 'No records matched your search criteria. Clear filters or review all records.';
          actions =
            (filtersOn ? '<button type="button" class="btn btn-sm btn-outline-secondary" id="emptyClearFiltersBtn">Clear Filters</button>' : '') +
            (viewMode === 'active' ? '<button type="button" class="btn btn-sm btn-primary" id="emptyAddPatientBtn">+ New Patient</button>' : '');
        }
        tbody.innerHTML =
          '<tr><td colspan="5" data-label="Patients" class="p-3">' +
            '<div class="ui-empty-state" role="status">' +
              '<p class="ui-empty-state-title">' + esc(title) + '</p>' +
              '<p class="ui-empty-state-desc">' + esc(desc) + '</p>' +
              '<div class="ui-empty-state-actions">' + actions + '</div>' +
            '</div>' +
          '</td></tr>';
        if (pag) pag.innerHTML = '';
        return;
      }

      if (sizeRow) sizeRow.classList.remove('d-none');
      if (footerBar) { footerBar.classList.remove('d-none'); footerBar.classList.add('d-flex'); }

      var perPage = pageSize === -1 ? total : pageSize;
      var totalPages = Math.max(1, Math.ceil(total / perPage));
      if (currentPage > totalPages) currentPage = totalPages;
      var startIdx = (currentPage - 1) * perPage;
      var slice = filteredPatients.slice(startIdx, startIdx + perPage);

      tbody.innerHTML = slice.map(function (p) {
        var pidEnc = encodeURIComponent(p.id);
        var isDeact = p.active === false || viewMode === 'deactivated';
        var rowActions = isDeact
          ? '<a href="/patient/detail?patientid=' + pidEnc + '" class="btn btn-xs btn-outline-secondary">Profile</a>' +
            '<button type="button" class="btn btn-xs btn-primary search-reactivate-btn" data-patientid="' + esc(p.id) + '" data-patientname="' + esc(p.fullName) + '">Reactivate</button>' +
            '<button type="button" class="btn btn-xs btn-outline-danger search-delete-btn" data-ui-self-confirm="1" data-patientid="' + esc(p.id) + '" data-patientname="' + esc(p.fullName) + '" aria-label="Delete ' + esc(p.fullName) + '" title="Delete patient"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>'
          : '<a href="/dental/consultation?patientid=' + pidEnc + '" class="btn btn-xs btn-primary">Consult</a>' +
            '<button type="button" class="btn btn-xs btn-outline-secondary search-quick-book" data-patientid="' + esc(p.id) + '" data-patientname="' + esc(p.fullName) + '">Book</button>' +
            '<a href="/patient/detail?patientid=' + pidEnc + '&tab=billing" class="btn btn-xs btn-outline-secondary">Bill</a>' +
            '<button type="button" class="btn btn-xs btn-outline-danger search-delete-btn" data-ui-self-confirm="1" data-patientid="' + esc(p.id) + '" data-patientname="' + esc(p.fullName) + '" aria-label="Delete ' + esc(p.fullName) + '" title="Delete patient"><i class="fas fa-trash-alt" aria-hidden="true"></i></button>';
        var statusTag = viewMode === 'all' && p.active === false ? ' <span class="badge badge-light border ml-1 text-muted">Deactivated</span>' : '';
        return '<tr data-patientid="' + esc(p.id) + '">' +
          '<td data-label="Name"><div class="d-flex align-items-center">' + initialBadge(p) +
            '<a href="/patient/detail?patientid=' + pidEnc + '" class="AlPatientName ui-srch-name-link">' + esc(p.fullName) + statusTag + '</a></div></td>' +
          '<td data-label="File #" class="tabular-nums">' + esc(p.fileNumber || '\u2014') + '</td>' +
          '<td data-label="Mobile" class="Tabphonenumber tabular-nums">' + esc(p.mobile || '\u2014') + '</td>' +
          '<td data-label="Branch">' + esc(p.locationName || '\u2014') + '</td>' +
          '<td data-label="Actions" class="text-right ui-card-actions"><div class="ui-srch-row-actions">' + rowActions + '</div></td>' +
        '</tr>';
      }).join('');

      if (info) info.textContent = 'Showing ' + (startIdx + 1) + ' to ' + (startIdx + slice.length) + ' of ' + total + ' patients';

      if (pag) {
        var html = '<li class="page-item' + (currentPage <= 1 ? ' disabled' : '') + '"><a href="#" class="page-link" data-page="' + (currentPage - 1) + '">Previous</a></li>';
        for (var pNum = 1; pNum <= totalPages; pNum++) {
          html += '<li class="page-item' + (pNum === currentPage ? ' active' : '') + '"><a href="#" class="page-link" data-page="' + pNum + '">' + pNum + '</a></li>';
        }
        html += '<li class="page-item' + (currentPage >= totalPages ? ' disabled' : '') + '"><a href="#" class="page-link" data-page="' + (currentPage + 1) + '">Next</a></li>';
        if (window.uiSwapHtml) window.uiSwapHtml(pag, html);
        else { pag.innerHTML = html; if (window.htmx) window.htmx.process(pag); }
      }
    }

    function applyFilters() {
      syncModeChrome();
      var fn = normalizeKeyword(document.getElementById('firstName').value || '');
      var branchVal = (document.getElementById('searchBranchFilter').value || 'all');

      var subset = allPatients.filter(function (p) {
        if (branchVal && branchVal !== 'all') {
          var pLoc = String(p.locationId || '');
          var pLocName = String(p.locationName || '');
          if (pLoc !== branchVal && pLocName !== branchVal) return false;
        }
        return true;
      });

      if (fn) {
        if (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
          var res = window.pulseWasm.filterRecords(subset, {
            query: fn,
            getText: function (p) {
              return [p.fullName, p.firstName, p.lastName, p.mobile, p.fileNumber, p.fileNumber ? ('#' + p.fileNumber) : '', p.email].filter(Boolean).join(' ');
            }
          });
          filteredPatients = res ? res.items : subset;
        } else if (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function') {
          filteredPatients = window.pulseWasm.rankPatients(fn, subset, subset.length).map(function (r) { return r.item; });
        } else {
          var fl = fn.toLowerCase();
          filteredPatients = subset.filter(function (p) {
            return [p.fullName, p.mobile, p.fileNumber, p.fileNumber ? ('#' + p.fileNumber) : '', p.email].join(' ').toLowerCase().indexOf(fl) !== -1;
          });
        }
      } else {
        filteredPatients = subset;
      }

      currentPage = 1;
      renderPage();
    }

    function loadLivePatients() {
      isLoading = true;
      syncModeChrome();
      renderPage();
      var req = viewMode === 'all'
        ? Promise.all([
            fetch('/api/patients?active=true', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { patients: [] }; }),
            fetch('/api/patients?active=false', { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : { patients: [] }; })
          ]).then(function (pair) {
            return { patients: ((pair[0] && pair[0].patients) || []).concat((pair[1] && pair[1].patients) || []) };
          })
        : fetch('/api/patients?active=' + (viewMode === 'deactivated' ? 'false' : 'true'), { credentials: 'same-origin', cache: 'no-store' })
            .then(function (r) { return r.ok ? r.json() : { patients: [] }; });
      req
        .then(function (resp) {
          isLoading = false;
          allPatients = (resp && Array.isArray(resp.patients)) ? resp.patients : [];
          applyFilters();
        }).catch(function () {
          isLoading = false;
          var tbody = document.getElementById('searchTableBody');
          if (tbody) tbody.innerHTML = '<tr><td colspan="5" data-label="Error" class="p-3 text-danger">Unable to load patient directory.</td></tr>';
        });
    }

    function clearAllSearchFilters() {
      document.getElementById('firstName').value = '';
      document.getElementById('searchBranchFilter').value = 'all';
      if (window.location.search && window.history && window.history.replaceState) {
        window.history.replaceState(null, '', window.location.pathname);
      }
      applyFilters();
    }

    document.addEventListener('DOMContentLoaded', function () {
      var params = new URLSearchParams(window.location.search);
      var qParam = (params.get('q') || '').trim();
      if (qParam) document.getElementById('firstName').value = qParam;

      if (window.pulseWasm && window.pulseWasm.ready) {
        window.pulseWasm.ready.then(function () { if (allPatients.length) applyFilters(); });
      }
      loadLivePatients();

      document.getElementById('searchPatientForm').addEventListener('submit', function (e) {
        e.preventDefault();
        applyFilters();
      });

      var qInp = document.getElementById('firstName');
      if (qInp) {
        qInp.addEventListener('input', function () { requestAnimationFrame(applyFilters); });
        qInp.addEventListener('search', applyFilters);
        qInp.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' && filteredPatients.length > 0) {
            e.preventDefault();
            var topPt = filteredPatients[0];
            var pidEnc = encodeURIComponent(topPt.id);
            window.location.href = e.shiftKey
              ? ('/patient/detail?patientid=' + pidEnc)
              : ('/dental/consultation?patientid=' + pidEnc);
          }
        });
        if (window.innerWidth >= 992 && (!document.activeElement || document.activeElement === document.body) && !document.querySelector('.ui-modal-backdrop.is-open, [data-ui-modal="open"]')) {
          try { qInp.focus(); } catch (_e) {}
        }
      }
      document.getElementById('searchBranchFilter').addEventListener('change', applyFilters);
      document.getElementById('btnResetSearch').addEventListener('click', clearAllSearchFilters);

      document.getElementById('searchPageSize').addEventListener('change', function (e) {
        pageSize = parseInt(e.target.value, 10) || 10;
        currentPage = 1;
        renderPage();
      });

      document.getElementById('searchPagination').addEventListener('click', function (e) {
        var link = e.target && e.target.closest ? e.target.closest('a.page-link') : null;
        if (!link) return;
        e.preventDefault();
        var li = link.parentElement;
        if (li.classList.contains('disabled') || li.classList.contains('active')) return;
        var next = parseInt(link.getAttribute('data-page'), 10);
        if (!isNaN(next) && next >= 1) { currentPage = next; renderPage(); }
      });

      var exportBtn = document.getElementById('btnExportPatientsCsv');
      if (exportBtn) exportBtn.addEventListener('click', exportFilteredPatientsCsv);

      var addBtn = document.getElementById('btnOpenAddPatientModal');
      if (addBtn) addBtn.addEventListener('click', function (e) { openAddModal(e.currentTarget); });

      var pillsWrap = document.getElementById('searchStatusPills');
      if (pillsWrap) {
        pillsWrap.addEventListener('click', function (e) {
          var btn = e.target && e.target.closest ? e.target.closest('[data-status-mode]') : null;
          if (!btn) return;
          var nextMode = btn.getAttribute('data-status-mode') || 'active';
          if (nextMode === viewMode) return;
          viewMode = nextMode;
          currentPage = 1;
          loadLivePatients();
        });
      }

      document.addEventListener('dentagram:patient-added', function () {
        viewMode = 'active';
        loadLivePatients();
      });
      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        loadLivePatients();
      });
      document.addEventListener('dentagram:data-changed', function (ev) {
        var topic = ev && ev.detail && ev.detail.topic;
        if (!topic || topic === 'patient' || topic === 'patients' || topic === 'general') {
          loadLivePatients();
        }
      });

      document.addEventListener('click', function (e) {
        if (e.target && e.target.closest('#emptyClearFiltersBtn')) { clearAllSearchFilters(); return; }
        if (e.target && e.target.closest('#emptyShowActiveBtn')) { viewMode = 'active'; currentPage = 1; loadLivePatients(); return; }
        var emptyAdd = e.target && e.target.closest ? e.target.closest('#emptyAddPatientBtn') : null;
        if (emptyAdd) { openAddModal(emptyAdd); return; }
        var reactBtn = e.target && e.target.closest ? e.target.closest('.search-reactivate-btn') : null;
        if (reactBtn) {
          var rpid = reactBtn.getAttribute('data-patientid') || '';
          var rname = reactBtn.getAttribute('data-patientname') || 'Patient';
          if (!rpid) return;
          reactBtn.disabled = true;
          fetch('/patient/activate', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ patientId: rpid })
          }).then(function (r) {
            if (!r.ok) throw new Error('Could not reactivate');
            return r.json();
          }).then(function () {
            if (window.uiNotify) window.uiNotify(rname + ' reactivated.', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('patient');
            loadLivePatients();
          }).catch(function () {
            reactBtn.disabled = false;
            if (window.uiNotify) window.uiNotify('Could not reactivate patient.', 'error');
          });
          return;
        }
        var delBtn = e.target && e.target.closest ? e.target.closest('.search-delete-btn') : null;
        if (delBtn) {
          var dpid = delBtn.getAttribute('data-patientid') || '';
          var dname = delBtn.getAttribute('data-patientname') || 'this patient';
          if (!dpid) return;
          var runDelete = function () {
            delBtn.disabled = true;
            fetch('/patient/delete', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              cache: 'no-store',
              body: JSON.stringify({ patientId: dpid })
            }).then(function (r) {
              if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
              return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
            }).then(function (res) {
              if (!res.ok || (res.data && res.data.ok === false)) {
                throw new Error((res.data && res.data.error) || 'Could not delete patient.');
              }
              if (window.uiNotify) window.uiNotify('Patient "' + dname + '" deleted.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('patients');
              loadLivePatients();
            }).catch(function (err) {
              delBtn.disabled = false;
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not delete patient.', 'error');
            });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({
              title: 'Delete Patient',
              message: 'Permanently delete ' + dname + ' and all associated appointments, invoices, and notes?',
              confirmLabel: 'Delete',
              danger: true
            }).then(function (ok) { if (ok) runDelete(); });
          } else {
            runDelete();
          }
          return;
        }
        var qb = e.target && e.target.closest ? e.target.closest('.search-quick-book') : null;
        if (qb) {
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({
              patientId: qb.getAttribute('data-patientid') || '',
              patientName: qb.getAttribute('data-patientname') || ''
            });
          } else {
            window.location.href = '/calendar/index';
          }
        }
      });
    });
  })();
