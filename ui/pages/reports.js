(function () {

      // Reports controller
      var activeModule = 'patient';
      var patientSection = document.getElementById('patientReportSection');
      var otherSection = document.getElementById('otherModuleReportSection');
      var form = document.getElementById('patientReportFilterForm');
      var tbody = document.getElementById('patientReportBody');
      var countEl = document.getElementById('reportResultCount');
      var loadingEl = document.getElementById('reportLoadingState');
      var errorEl = document.getElementById('reportErrorState');
      var errorMsgEl = document.getElementById('reportErrorMsg');
      var retryBtn = document.getElementById('retryReportBtn');
      var emptyEl = document.getElementById('reportEmptyState');
      var emptyTitleEl = document.getElementById('reportEmptyTitle');
      var emptyDescEl = document.getElementById('reportEmptyDesc');
      var tableWrap = document.getElementById('reportTableWrapper');
      var keywordInput = document.getElementById('reportKeyword');
      var basePatientRows = [];
      var recordsTotalCount = 0;

      function esc(s) {
        return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
          return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c];
        });
      }

      function swapHtml(el, html) {
        if (!el) return;
        if (typeof window.uiSwapHtml === 'function') window.uiSwapHtml(el, html);
        else {
          el.innerHTML = html;
          if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
        }
      }

      function parseMoney(v) {
        if (typeof window.parseMoneyInputUi === 'function') return window.parseMoneyInputUi(v);
        var s = String(v == null ? '' : v).trim();
        if (!s) return NaN;
        s = s.replace(/[₹$€£¥﷼,\s]/g, '').replace(/^(?:rs\.?|inr|usd|eur|gbp|aed|sar|cad|aud|sgd)/i, '');
        if (!s) return NaN;
        var n = Number(s);
        return Number.isFinite(n) ? n : NaN;
      }

      function formatShortMoney(n) {
        if (typeof window.uiFormatMoney === 'function') return window.uiFormatMoney(n);
        var num = Number(n || 0);
        var code = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode) || 'INR';
        var sym = (typeof window.uiCurrencySymbol === 'function') ? window.uiCurrencySymbol(code) : '₹';
        try {
          return sym + new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(num);
        } catch (_e) {
          return sym + String(Math.round(num * 100) / 100);
        }
      }

      function setFieldInvalid(el, errId) {
        if (!el) return;
        el.setAttribute('aria-invalid', 'true');
        if (errId) el.setAttribute('aria-describedby', errId);
      }

      function clearFieldInvalid(el) {
        if (!el) return;
        el.removeAttribute('aria-invalid');
        el.removeAttribute('aria-describedby');
      }

      function renderPatientRows() {
        var q = (keywordInput.value || '').trim().replace(/#(?=\d)/g, '');
        var rows = basePatientRows;
        if (q) {
          if (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function') {
            rows = window.pulseWasm.filterRecords(basePatientRows, {
              query: q,
              getText: function (p) {
                return [p.FileNumber, p.FileNumber ? ('#' + p.FileNumber) : '', p.FirstName, p.LastName, p.Mobile, p.FileLocation, p.Gender, p.Email].filter(Boolean).join(' ');
              }
            }).items;
          } else {
            var ql = q.toLowerCase();
            rows = basePatientRows.filter(function (p) {
              return [p.FileNumber, p.FileNumber ? ('#' + p.FileNumber) : '', p.FirstName, p.LastName, p.Mobile, p.FileLocation].join(' ').toLowerCase().indexOf(ql) >= 0;
            });
          }
        }

        countEl.textContent = rows.length + (rows.length === 1 ? ' patient' : ' patients');
        if (!rows.length) {
          tbody.innerHTML = '';
          tableWrap.style.display = 'none';
          var storeEmpty = recordsTotalCount === 0;
          if (emptyTitleEl) emptyTitleEl.textContent = storeEmpty ? 'No patients registered yet' : 'No patients match these filters';
          if (emptyDescEl) emptyDescEl.textContent = storeEmpty ? 'Register your first patient on the Dashboard to start generating clinical reports.' : 'Try broadening your gender, location, status, keyword, or date range criteria.';
          emptyEl.style.display = 'flex';
          return;
        }
        emptyEl.style.display = 'none';
        tbody.innerHTML = rows.map(function (p) {
          var full = (p.FirstName + ' ' + (p.LastName || '')).trim();
          var statusHtml = p.Active
            ? '<span class="ui-status ui-status-confirmed">Active</span>'
            : '<span class="ui-status ui-status-cancelled">Deactivated</span>';
          return '<tr>' +
            '<td data-label="File #" class="tabular-nums">' + esc(p.FileNumber) + '</td>' +
            '<td data-label="Patient Name"><a href="/patient/detail?patientid=' + encodeURIComponent(p.PatientID) + '" class="d-inline-flex align-items-center ui-fw-600 ui-mh-28">' + esc(full) + '</a></td>' +
            '<td data-label="Gender">' + esc(p.Gender) + '</td>' +
            '<td data-label="Location">' + esc(p.FileLocation) + '</td>' +
            '<td data-label="Mobile" class="tabular-nums">' + esc(p.Mobile) + '</td>' +
            '<td data-label="Added Date" class="tabular-nums">' + esc(p.CreatedDate) + '</td>' +
            '<td data-label="Status">' + statusHtml + '</td>' +
            '</tr>';
        }).join('');
        tableWrap.style.display = 'block';
      }

      function parseReportDate(raw) {
        var s = String(raw || '').trim();
        if (!s) return null;
        var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
        if (iso) {
          var y = parseInt(iso[1], 10), mo = parseInt(iso[2], 10) - 1, d = parseInt(iso[3], 10);
          var dt = new Date(y, mo, d);
          return (dt.getFullYear() === y && dt.getMonth() === mo && dt.getDate() === d) ? dt : null;
        }
        var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
        if (dmy) {
          var y2 = parseInt(dmy[3], 10), mo2 = parseInt(dmy[2], 10) - 1, d2 = parseInt(dmy[1], 10);
          var dt2 = new Date(y2, mo2, d2);
          return (dt2.getFullYear() === y2 && dt2.getMonth() === mo2 && dt2.getDate() === d2) ? dt2 : null;
        }
        var monMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
        var monM = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})$/);
        if (monM && monMap[monM[2].slice(0, 3).toLowerCase()] !== undefined) {
          var y3 = parseInt(monM[3], 10), mo3 = monMap[monM[2].slice(0, 3).toLowerCase()], d3 = parseInt(monM[1], 10);
          var dt3 = new Date(y3, mo3, d3);
          return (dt3.getFullYear() === y3 && dt3.getMonth() === mo3 && dt3.getDate() === d3) ? dt3 : null;
        }
        return null;
      }

      function showPatientReportError(msg, hideRetry) {
        loadingEl.style.display = 'none';
        emptyEl.style.display = 'none';
        tableWrap.style.display = 'none';
        if (errorMsgEl) errorMsgEl.textContent = msg || 'Could not load report results.';
        else errorEl.textContent = msg || 'Could not load report results.';
        if (retryBtn) retryBtn.style.display = hideRetry ? 'none' : '';
        errorEl.style.display = 'block';
      }

      function loadPatientReport() {
        var fromRaw = document.getElementById('reportFromDate').value.trim();
        var toRaw = document.getElementById('reportToDate').value.trim();
        if (fromRaw && toRaw) {
          var df = parseReportDate(fromRaw);
          var dt = parseReportDate(toRaw);
          if (df && dt && df > dt) {
            showPatientReportError('Invalid date range: From Date must be on or before To Date.', true);
            return;
          }
        }
        loadingEl.style.display = 'block';
        errorEl.style.display = 'none';
        emptyEl.style.display = 'none';
        tableWrap.style.display = 'none';

        var qs = new URLSearchParams({
          Gender: document.getElementById('reportGender').value,
          fileLocation: document.getElementById('reportLocation').value,
          patient: document.getElementById('reportStatus').value,
          DateOfBirthStart: fromRaw,
          DateOfBirthEnd: toRaw,
          search: '',
          length: '500'
        });

        fetch('/report/patientreportresult?' + qs.toString(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.text().then(function (txt) {
              var data = null;
              try { data = JSON.parse(txt); } catch (e) { data = null; }
              if (!r.ok) {
                var srvMsg = (data && (data.error || data.message)) || '';
                if (!srvMsg && txt && txt.trim() && txt.trim().length < 240 && txt.trim().charAt(0) !== '<') srvMsg = txt.trim();
                throw new Error(srvMsg || 'Could not load report results.');
              }
              return data || {};
            });
          })
          .then(function (payload) {
            loadingEl.style.display = 'none';
            recordsTotalCount = Number(payload.recordsTotal || 0);
            basePatientRows = Array.isArray(payload.data) ? payload.data : [];
            renderPatientRows();
          })
          .catch(function (err) {
            showPatientReportError((err && err.message) || 'Could not load report results.');
          });
      }

      function resetFilters() {
        form.reset();
        document.getElementById('reportStatus').value = '1';
        syncExportCsvLink();
        loadPatientReport();
      }

      var moduleRoutes = {
        appointment: '/report/appointmentreport',
        billing: '/report/billingreport',
        lab: '/report/labreport',
        consultation: '/report/consultationreport',
        expense: '/report/expensereport',
        inventory: '/report/inventory',
        followups: '/report/followupsreport'
      };
      var csvModuleMeta = {
        patient: { mod: 'patients', file: 'patients-report.csv' },
        appointment: { mod: 'appointments', file: 'appointments-report.csv' },
        billing: { mod: 'billing', file: 'billing-report.csv' },
        lab: { mod: 'lab', file: 'lab-orders-report.csv' },
        consultation: { mod: 'consultation', file: 'consultation-report.csv' },
        expense: { mod: 'expense', file: 'expense-report.csv' },
        inventory: { mod: 'inventory', file: 'inventory-report.csv' },
        followups: { mod: 'followups', file: 'followups-report.csv' },
        audit: { mod: 'audit', file: 'clinic-audit-log.csv' }
      };
      var exportCsvLink = document.getElementById('reportExportCsvLink');
      var exportCaCsvLink = document.getElementById('reportExportCaCsvLink');
      var auditState = { action: 'all', entityType: 'all', q: '', offset: 0, limit: 50, total: 0, actions: [], entityTypes: [] };

      function getCssToken(name, fallback) {
        try {
          var v = window.getComputedStyle(document.documentElement).getPropertyValue(name);
          return (v && v.trim()) ? v.trim() : fallback;
        } catch (_e) {
          return fallback;
        }
      }

      function formatIstTodayDmy() {
        var iso = getClinicTodayISO();
        var p = iso.split('-');
        return p.length === 3 ? (p[2] + '/' + p[1] + '/' + p[0]) : iso;
      }

      function loadOwnerInsights() {
        swapHtml(otherSection, '<div class="card p-4 text-center text-muted" role="status">Loading owner insights&hellip;</div>');
        fetch('/api/owner-insights', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not load owner insights.');
              return d;
            });
          })
          .then(function (d) {
            var revRows = Array.isArray(d.monthlyRevenue) ? d.monthlyRevenue : [];
            var maxRev = Math.max(1, revRows.reduce(function (m, x) { return Math.max(m, Number(x.collected || 0)); }, 0));
            var barColor = getCssToken('--ui-teal', 'rgb(11, 100, 102)');
            var gridColor = getCssToken('--ui-line', 'rgb(227, 234, 233)');
            var inkColor = getCssToken('--ui-ink-secondary', 'rgb(62, 80, 77)');
            var w = 640, h = 210, pl = 56, pr = 16, pt = 18, pb = 34;
            var pw = w - pl - pr, ph = h - pt - pb;
            var step = revRows.length ? (pw / revRows.length) : pw;
            var barW = Math.min(54, Math.max(20, step * 0.56));
            var svgParts = ['<svg class="ui-svg-chart w-100" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="210" role="img" aria-label="6-month revenue bar chart">'];
            [0, 0.5, 1].forEach(function (frac) {
              var gy = pt + ph - frac * ph;
              svgParts.push('<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + gy.toFixed(1) + '" stroke="' + esc(gridColor) + '" stroke-width="1"/>');
              svgParts.push('<text x="' + (pl - 6) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="' + esc(inkColor) + '" font-size="11">' + esc(formatShortMoney(Math.round(maxRev * frac))) + '</text>');
            });
            revRows.forEach(function (m, idx) {
              var val = Math.max(0, Number(m.collected || 0));
              var bh = Math.max(0, (val / maxRev) * ph);
              var bx = pl + idx * step + (step - barW) / 2;
              var by = pt + ph - bh;
              svgParts.push('<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="3" fill="' + esc(barColor) + '"><title>' + esc(m.label + ': ' + formatShortMoney(val)) + '</title></rect>');
              svgParts.push('<text x="' + (bx + barW / 2).toFixed(1) + '" y="' + (h - 12) + '" text-anchor="middle" fill="' + esc(inkColor) + '" font-size="11">' + esc(m.label) + '</text>');
            });
            svgParts.push('</svg>');

            var topProcs = Array.isArray(d.topProcedures) ? d.topProcedures : [];
            var procRows = topProcs.length
              ? topProcs.map(function (p) {
                  return '<tr><td data-label="Procedure"><strong>' + esc(p.name) + '</strong></td><td class="text-right tabular-nums" data-label="Count">' + esc(p.count) + '</td><td class="text-right tabular-nums font-weight-bold" data-label="Revenue">' + esc(formatShortMoney(p.revenue || 0)) + '</td></tr>';
                }).join('')
              : '<tr><td colspan="3" class="text-center text-muted py-2">No procedures recorded yet.</td></tr>';

            var evList = Array.isArray(d.uiEvents) ? d.uiEvents : [];
            var evRows = evList.length
              ? evList.map(function (ev) {
                  return '<tr><td data-label="Event">' + esc(formatAuditLabel(ev.eventName)) + '</td><td class="text-right tabular-nums" data-label="Count">' + esc(ev.count) + '</td></tr>';
                }).join('')
              : '<tr><td colspan="2" class="text-center text-muted py-2">No usage events tracked yet.</td></tr>';

            var alertCount = Number(d.ownerAlertCount || 0);
            var alertBadge = alertCount > 0
              ? ' <span class="ui-badge ui-badge-warning ui-text-xs tabular-nums">' + alertCount + ' alert' + (alertCount === 1 ? '' : 's') + '</span>'
              : ' <span class="ui-badge ui-badge-neutral ui-text-xs">All clear</span>';

            var html = '<div class="card p-3" id="ownerInsightsCard">' +
              '<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">' +
                '<div><h2 class="h5 m-0 ui-fw-700">Owner Insights' + alertBadge + '</h2><p class="small text-muted m-0">6-month collections, overdue dues, acceptance &amp; recall conversion, and clinic activity.</p></div>' +
                '<button type="button" class="btn btn-sm btn-outline-secondary ui-print-hide" data-ui-action="print-page">Print</button>' +
              '</div>' +
              '<div class="row mb-3 tabular-nums">' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">Pending &gt;30d</div><div class="h6 m-0 ui-fw-700 ui-billing-balance-due">' + esc(formatShortMoney(d.pendingOver30 || 0)) + '</div><div class="small text-muted">' + esc(d.pendingOver30Count || 0) + ' bills</div></div></div>' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">No-Show Rate</div><div class="h6 m-0 ui-fw-700">' + esc(d.noShowRate || 0) + '%</div><div class="small text-muted">' + esc(d.noShowCount || 0) + ' / ' + esc(d.totalAppointments || 0) + ' appts</div></div></div>' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">Case Acceptance</div><div class="h6 m-0 ui-fw-700">' + esc(d.caseAcceptanceRate || 0) + '%</div><div class="small text-muted">' + esc(d.acceptedEstimates || 0) + ' / ' + esc(d.totalEstimates || 0) + ' plans</div></div></div>' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">Recall Conversion</div><div class="h6 m-0 ui-fw-700">' + esc(d.recallConversionRate || 0) + '%</div><div class="small text-muted">' + esc(d.recallConverted || 0) + ' / ' + esc(d.recallTotal || 0) + ' due</div></div></div>' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">After-Hours Overrides</div><div class="h6 m-0 ui-fw-700">' + esc(d.afterHoursOverrides || 0) + '</div><div class="small text-muted">bookings</div></div></div>' +
                '<div class="col-6 col-md-4 col-lg-2 mb-2"><div class="ui-billing-metric-tile h-100"><div class="small text-muted">Owner Alerts</div><div class="h6 m-0 ui-fw-700">' + esc(alertCount) + '</div><div class="small text-muted">7-day review</div></div></div>' +
              '</div>' +
              '<div class="mb-3"><h3 class="h6 ui-fw-700 mb-2">6-Month Collections</h3>' + svgParts.join('') + '</div>' +
              '<div class="row">' +
                '<div class="col-12 col-lg-7 mb-3"><h3 class="h6 ui-fw-700 mb-2">Top 5 Procedures</h3><div class="table-responsive"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Procedure</th><th class="text-right">Count</th><th class="text-right">Revenue</th></tr></thead><tbody>' + procRows + '</tbody></table></div></div>' +
                '<div class="col-12 col-lg-5 mb-3"><h3 class="h6 ui-fw-700 mb-2">Staff Activity Events</h3><div class="table-responsive"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Action</th><th class="text-right">Count</th></tr></thead><tbody>' + evRows + '</tbody></table></div></div>' +
              '</div>' +
            '</div>';
            swapHtml(otherSection, html);
          })
          .catch(function (err) {
            swapHtml(otherSection, '<div class="ui-error-banner" role="alert">' + esc((err && err.message) || 'Could not load owner insights.') + '</div>');
          });
      }

      var eodActiveDate = '';
      var EOD_DENOMS = [500, 200, 100, 50, 20, 10, 5, 2, 1];
      function loadEodDrawer(dateStr) {
        var targetDate = String(dateStr || eodActiveDate || formatIstTodayDmy()).trim();
        eodActiveDate = targetDate;
        swapHtml(otherSection, '<div class="card p-4 text-center text-muted" role="status">Loading EOD cash drawer&hellip;</div>');
        fetch('/billing/eod?date=' + encodeURIComponent(targetDate), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not load cash drawer.');
              return d;
            });
          })
          .then(function (d) {
            var ex = d.existingClosing || null;
            var savedDenoms = (ex && ex.denominations) || {};
            var openingVal = Number(d.openingCash || 0);
            var expectedVal = Number(d.expectedCash || 0);
            var denomRows = EOD_DENOMS.map(function (den) {
              var qty = Number(savedDenoms[String(den)] || 0);
              return '<div class="ui-eod-denom-row">' +
                '<label for="eodDenom_' + den + '" class="small font-weight-bold mb-0 tabular-nums">&#8377;' + den + ' &times;</label>' +
                '<input id="eodDenom_' + den + '" type="number" min="0" step="1" class="form-control form-control-sm tabular-nums js-eod-denom" data-denom="' + den + '" value="' + (qty > 0 ? qty : '') + '" placeholder="0">' +
                '<span class="small text-muted tabular-nums text-right js-eod-denom-sub" data-denom="' + den + '">' + esc(formatShortMoney(den * qty)) + '</span>' +
              '</div>';
            }).join('');
            var recentRows = Array.isArray(d.recentClosings) && d.recentClosings.length
              ? d.recentClosings.map(function (c) {
                  var v = Number(c.variance || 0);
                  var vCls = v === 0 ? 'ui-status-confirmed' : (v > 0 ? 'ui-status-waiting' : 'ui-status-cancelled');
                  return '<tr><td class="tabular-nums" data-label="Date">' + esc(c.closingDate) + '</td><td class="text-right tabular-nums" data-label="Expected">' + esc(formatShortMoney(c.expectedCash || 0)) + '</td><td class="text-right tabular-nums" data-label="Counted">' + esc(formatShortMoney(c.countedCash || 0)) + '</td><td class="text-right tabular-nums" data-label="Variance"><span class="ui-status ' + vCls + '">' + esc(formatShortMoney(v)) + '</span></td><td data-label="By">' + esc(c.closedBy || '—') + '</td></tr>';
                }).join('')
              : '<tr><td colspan="5" class="text-center text-muted py-2">No previous drawer closings yet.</td></tr>';
            var html = '<div class="card p-3 ui-eod-sheet" id="eodDrawerCard">' +
              '<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">' +
                '<div><h2 class="h5 m-0 ui-fw-700">EOD Cash Drawer Reconciliation</h2><p class="small text-muted m-0">Date: <strong class="tabular-nums">' + esc(d.closingDate || targetDate) + '</strong>' + (ex ? ' &middot; <span class="ui-status ui-status-confirmed">Closed</span>' : ' &middot; <span class="ui-status ui-status-waiting">Open</span>') + '</p></div>' +
                '<div class="d-flex flex-wrap align-items-center ui-gap-2 ui-print-hide">' +
                  '<input id="eodDateInput" type="text" class="form-control form-control-sm tabular-nums ui-w-120" value="' + esc(d.closingDate || targetDate) + '" aria-label="Closing date DD/MM/YYYY" placeholder="DD/MM/YYYY">' +
                  '<button type="button" id="eodLoadDateBtn" class="btn btn-sm btn-outline-primary">Load</button>' +
                  '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-action="print-page">Print</button>' +
                '</div>' +
              '</div>' +
              '<div class="ui-eod-kpis mb-3">' +
                '<div class="ui-eod-kpi"><span class="ui-eod-kpi-label">Opening Cash</span><strong class="ui-eod-kpi-val tabular-nums">' + esc(formatShortMoney(openingVal)) + '</strong></div>' +
                '<div class="ui-eod-kpi"><span class="ui-eod-kpi-label">Cash In</span><strong class="ui-eod-kpi-val tabular-nums">' + esc(formatShortMoney(d.cashIn || 0)) + '</strong></div>' +
                '<div class="ui-eod-kpi"><span class="ui-eod-kpi-label">UPI / Card / Bank</span><strong class="ui-eod-kpi-val tabular-nums">' + esc(formatShortMoney((Number(d.upiIn || 0) + Number(d.cardIn || 0) + Number(d.bankIn || 0)))) + '</strong></div>' +
                '<div class="ui-eod-kpi"><span class="ui-eod-kpi-label">Cash Expenses</span><strong class="ui-eod-kpi-val tabular-nums">' + esc(formatShortMoney(d.cashExpenses || 0)) + '</strong></div>' +
                '<div class="ui-eod-kpi"><span class="ui-eod-kpi-label">Expected Cash</span><strong id="eodExpectedVal" class="ui-eod-kpi-val tabular-nums" data-expected="' + esc(String(expectedVal)) + '">' + esc(formatShortMoney(expectedVal)) + '</strong></div>' +
              '</div>' +
              '<form id="eodCloseForm" novalidate>' +
                '<div class="form-row align-items-end mb-2">' +
                  '<div class="col-6 col-md-3 mb-2"><label for="eodOpeningCash" class="small font-weight-bold mb-1">Opening Float</label><input id="eodOpeningCash" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="' + esc(String(openingVal)) + '" data-cash-in="' + esc(String(Number(d.cashIn || 0))) + '" data-cash-exp="' + esc(String(Number(d.cashExpenses || 0))) + '"></div>' +
                  '<div class="col-6 col-md-3 mb-2"><label for="eodCountedCash" class="small font-weight-bold mb-1">Counted Cash</label><input id="eodCountedCash" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="' + esc(String(ex ? ex.countedCash : '')) + '" placeholder="Auto from notes"></div>' +
                  '<div class="col-6 col-md-3 mb-2"><div class="small font-weight-bold mb-1">Variance</div><div id="eodVarianceBox" class="ui-eod-variance is-balanced tabular-nums">' + esc(formatShortMoney(ex ? ex.variance : 0)) + '</div></div>' +
                  '<div class="col-6 col-md-3 mb-2"><button type="submit" id="eodCloseDayBtn" class="btn btn-sm btn-primary btn-block ui-print-hide">Close Day</button></div>' +
                '</div>' +
                '<div class="ui-eod-denom-grid mb-3">' + denomRows + '</div>' +
                '<div class="form-group mb-2"><label for="eodNotes" class="small font-weight-bold mb-1">Remarks</label><input id="eodNotes" type="text" class="form-control form-control-sm" maxlength="300" value="' + esc((ex && ex.notes) || '') + '" placeholder="Cash handover or variance notes"></div>' +
                '<div id="eodFeedback" class="small mb-2 ui-d-none" role="status"></div>' +
              '</form>' +
              '<div class="ui-eod-signoff mt-3 mb-3">' +
                '<div><div class="border-top pt-1 small text-muted">Prepared By (Reception)</div></div>' +
                '<div><div class="border-top pt-1 small text-muted">Verified By (Clinic Owner / Doctor)</div></div>' +
              '</div>' +
              '<h3 class="h6 ui-fw-700 mb-2">Recent Closings</h3>' +
              '<div class="table-responsive"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Date</th><th class="text-right">Expected</th><th class="text-right">Counted</th><th class="text-right">Variance</th><th>Closed By</th></tr></thead><tbody>' + recentRows + '</tbody></table></div>' +
            '</div>';
            swapHtml(otherSection, html);

            var openInp = document.getElementById('eodOpeningCash');
            var countInp = document.getElementById('eodCountedCash');
            var expEl = document.getElementById('eodExpectedVal');
            var varEl = document.getElementById('eodVarianceBox');
            function recalcEod(fromDenoms) {
              var openV = Number((openInp && openInp.value) || 0) || 0;
              var cashInV = Number(openInp && openInp.getAttribute('data-cash-in')) || 0;
              var cashExpV = Number(openInp && openInp.getAttribute('data-cash-exp')) || 0;
              var expV = Math.round((openV + cashInV - cashExpV) * 100) / 100;
              if (expEl) { expEl.textContent = formatShortMoney(expV); expEl.setAttribute('data-expected', String(expV)); }
              if (fromDenoms) {
                var sum = 0;
                otherSection.querySelectorAll('.js-eod-denom').forEach(function (inp) {
                  var den = Number(inp.getAttribute('data-denom') || 0);
                  var q = Math.max(0, Math.floor(Number(inp.value || 0) || 0));
                  sum += den * q;
                  var sub = otherSection.querySelector('.js-eod-denom-sub[data-denom="' + den + '"]');
                  if (sub) sub.textContent = formatShortMoney(den * q);
                });
                if (countInp) countInp.value = String(sum);
              }
              var countedV = Number((countInp && countInp.value) || 0) || 0;
              var diff = Math.round((countedV - expV) * 100) / 100;
              if (varEl) {
                varEl.textContent = (diff > 0 ? '+' : '') + formatShortMoney(diff) + (diff === 0 ? ' (Balanced)' : (diff > 0 ? ' (Over)' : ' (Short)'));
                varEl.className = 'ui-eod-variance tabular-nums ' + (diff === 0 ? 'is-balanced' : (diff > 0 ? 'is-over' : 'is-short'));
              }
            }
            otherSection.querySelectorAll('.js-eod-denom').forEach(function (inp) {
              inp.addEventListener('input', function () { recalcEod(true); });
            });
            if (openInp) openInp.addEventListener('input', function () { recalcEod(false); });
            if (countInp) countInp.addEventListener('input', function () { recalcEod(false); });
            var loadBtn = document.getElementById('eodLoadDateBtn');
            var dtInp = document.getElementById('eodDateInput');
            if (loadBtn && dtInp) loadBtn.addEventListener('click', function () { loadEodDrawer(dtInp.value.trim()); });
            var eodForm = document.getElementById('eodCloseForm');
            if (eodForm) eodForm.addEventListener('submit', function (ev) {
              ev.preventDefault();
              var fb = document.getElementById('eodFeedback');
              var btn = document.getElementById('eodCloseDayBtn');
              var denoms = {};
              otherSection.querySelectorAll('.js-eod-denom').forEach(function (inp) {
                var q = Math.max(0, Math.floor(Number(inp.value || 0) || 0));
                if (q > 0) denoms[String(inp.getAttribute('data-denom'))] = q;
              });
              if (btn) btn.disabled = true;
              fetch('/billing/eod/close', {
                method: 'POST',
                credentials: 'same-origin',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({
                  closingDate: d.closingDate || targetDate,
                  openingCash: Number((openInp && openInp.value) || 0) || 0,
                  countedCash: Number((countInp && countInp.value) || 0) || 0,
                  denominations: denoms,
                  notes: (document.getElementById('eodNotes') || {}).value || ''
                })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (res) {
                  if (!r.ok || res.ok === false) throw new Error((res && res.error) || 'Could not close cash drawer.');
                  return res;
                });
              }).then(function () {
                if (window.uiNotify) window.uiNotify('Cash drawer closed.', 'success');
                loadEodDrawer(d.closingDate || targetDate);
              }).catch(function (err) {
                if (fb) {
                  fb.className = 'small mb-2 text-danger';
                  fb.setAttribute('role', 'alert');
                  fb.textContent = (err && err.message) || 'Could not close cash drawer.';
                  fb.classList.remove('ui-d-none');
                }
                if (btn) btn.disabled = false;
              });
            });
          })
          .catch(function (err) {
            swapHtml(otherSection, '<div class="ui-error-banner" role="alert">' + esc((err && err.message) || 'Could not load cash drawer.') + '</div>');
          });
      }

      function loadPayoutsReport() {
        var qp = [];
        if (modFromEl && modFromEl.value.trim()) qp.push('from=' + encodeURIComponent(modFromEl.value.trim()));
        if (modToEl && modToEl.value.trim()) qp.push('to=' + encodeURIComponent(modToEl.value.trim()));
        swapHtml(otherSection, '<div class="card p-4 text-center text-muted" role="status">Loading associate payouts&hellip;</div>');
        fetch('/billing/payouts' + (qp.length ? ('?' + qp.join('&')) : ''), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not load payouts.');
              return d;
            });
          })
          .then(function (d) {
            var rows = Array.isArray(d.rows) ? d.rows : [];
            var tableRows = rows.length
              ? rows.map(function (r) {
                  return '<tr>' +
                    '<td data-label="Doctor"><strong>' + esc(r.doctorName || r.doctorId) + '</strong></td>' +
                    '<td class="text-right tabular-nums" data-label="Procedures">' + esc(r.procedureCount || 0) + '</td>' +
                    '<td class="text-right tabular-nums" data-label="Gross Fee">' + esc(formatShortMoney(r.grossFee || 0)) + '</td>' +
                    '<td class="text-right tabular-nums" data-label="Lab Deduction">' + esc(formatShortMoney(r.labCost || 0)) + '</td>' +
                    '<td class="text-right tabular-nums" data-label="Net Base">' + esc(formatShortMoney(r.netBase || 0)) + '</td>' +
                    '<td class="text-right tabular-nums" data-label="Share %">' + esc(r.commissionPct || 0) + '%</td>' +
                    '<td class="text-right tabular-nums font-weight-bold" data-label="Payout">' + esc(formatShortMoney(r.payoutAmount || 0)) + '</td>' +
                  '</tr>';
                }).join('')
              : '<tr><td colspan="7" class="text-center text-muted py-3">No procedure commission rows for this period.</td></tr>';
            var html = '<div class="card p-3" id="associatePayoutsCard">' +
              '<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">' +
                '<div><h2 class="h5 m-0 ui-fw-700">Associate &amp; Specialist Payouts</h2><p class="small text-muted m-0">Commission calculated after linked lab cost deduction.</p></div>' +
                '<button type="button" class="btn btn-sm btn-outline-secondary ui-print-hide" data-ui-action="print-page">Print</button>' +
              '</div>' +
              '<div class="ui-payout-summary mb-3">' +
                '<div class="ui-payout-cell"><span class="small text-muted">Gross Fees</span><strong class="tabular-nums">' + esc(formatShortMoney(d.totalGross || 0)) + '</strong></div>' +
                '<div class="ui-payout-cell"><span class="small text-muted">Lab Deductions</span><strong class="tabular-nums">' + esc(formatShortMoney(d.totalLabCost || 0)) + '</strong></div>' +
                '<div class="ui-payout-cell"><span class="small text-muted">Net Commission Base</span><strong class="tabular-nums">' + esc(formatShortMoney(d.totalNetBase || 0)) + '</strong></div>' +
                '<div class="ui-payout-cell"><span class="small text-muted">Total Payout Due</span><strong class="tabular-nums ui-text-teal">' + esc(formatShortMoney(d.totalPayout || 0)) + '</strong></div>' +
              '</div>' +
              '<div class="table-responsive"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Doctor</th><th class="text-right">Procedures</th><th class="text-right">Gross Fee</th><th class="text-right">Lab Cost</th><th class="text-right">Net Base</th><th class="text-right">Rate %</th><th class="text-right">Payout</th></tr></thead><tbody>' + tableRows + '</tbody></table></div>' +
            '</div>';
            swapHtml(otherSection, html);
          })
          .catch(function (err) {
            swapHtml(otherSection, '<div class="ui-error-banner" role="alert">' + esc((err && err.message) || 'Could not load payouts.') + '</div>');
          });
      }

      function formatAuditLabel(s) {
        return String(s || '').replace(/_/g, ' ').replace(/\b\w/g, function (c) { return c.toUpperCase(); });
      }

      function auditActionTone(a) {
        var up = String(a || '').toUpperCase();
        if (/DELETE|CLEAR|RESET/.test(up)) return 'ui-status-cancelled';
        if (/IMPORT|EXPORT|PASSWORD/.test(up)) return 'ui-status-waiting';
        return 'ui-status-confirmed';
      }

      function formatAuditTimestamp(iso) {
        if (!iso) return '—';
        try {
          return new Intl.DateTimeFormat('en-GB', {
            timeZone: 'Asia/Kolkata',
            day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: true
          }).format(new Date(iso)).replace(/\b(am|pm)\b/gi, function (m) { return m.toUpperCase(); }) + ' IST';
        } catch (e) {
          return String(iso).replace('T', ' ').slice(0, 19);
        }
      }

      function renderAuditDiffHtml(diff) {
        if (!diff || typeof diff !== 'object') return '<span class="small text-muted">No extra details</span>';
        var entries = Object.entries(diff);
        if (!entries.length) return '<span class="small text-muted">No extra details</span>';
        var lis = entries.map(function (pair) {
          var lbl = String(pair[0]).replace(/([a-z])([A-Z])/g, '$1 $2').replace(/_/g, ' ').replace(/^./, function (c) { return c.toUpperCase(); });
          var rawVal = pair[1];
          var valStr = (rawVal && typeof rawVal === 'object')
            ? (('from' in rawVal || 'to' in rawVal)
                ? (String(rawVal.from == null ? '—' : rawVal.from) + ' → ' + String(rawVal.to == null ? '—' : rawVal.to))
                : Object.entries(rawVal).map(function (kv) { return kv[0] + ': ' + (kv[1] == null ? '—' : String(kv[1])); }).join(', '))
            : String(rawVal == null ? '—' : rawVal);
          return '<li><strong>' + esc(lbl) + ':</strong> <span class="ui-tabular-nums">' + esc(valStr) + '</span></li>';
        }).join('');
        return '<details class="ui-disclosure mt-1"><summary class="ui-disclosure-summary small ui-text-teal">View details (' + entries.length + ')</summary><ul class="small text-muted mb-0 pl-3 mt-1">' + lis + '</ul></details>';
      }

      function buildAuditQueryString(includePaging) {
        var qp = [];
        if (auditState.action && auditState.action !== 'all') qp.push('action=' + encodeURIComponent(auditState.action));
        if (auditState.entityType && auditState.entityType !== 'all') qp.push('entityType=' + encodeURIComponent(auditState.entityType));
        if (auditState.q) qp.push('q=' + encodeURIComponent(auditState.q));
        if (modFromEl && modFromEl.value.trim()) qp.push('fromDate=' + encodeURIComponent(modFromEl.value.trim()));
        if (modToEl && modToEl.value.trim()) qp.push('toDate=' + encodeURIComponent(modToEl.value.trim()));
        if (includePaging) {
          qp.push('limit=' + encodeURIComponent(String(auditState.limit)));
          qp.push('offset=' + encodeURIComponent(String(auditState.offset)));
        }
        return qp.join('&');
      }

      function renderAuditShell(payload) {
        var items = Array.isArray(payload.items) ? payload.items : [];
        var actions = (Array.isArray(payload.actions) && payload.actions.length) ? payload.actions : (auditState.offset > 0 ? auditState.actions : []);
        var entities = (Array.isArray(payload.entityTypes) && payload.entityTypes.length) ? payload.entityTypes : (auditState.offset > 0 ? auditState.entityTypes : []);
        if (actions.length || auditState.offset === 0) auditState.actions = actions;
        if (entities.length || auditState.offset === 0) auditState.entityTypes = entities;
        auditState.total = Number(payload.total || 0);
        var rowsHtml = items.length
          ? items.map(function (it) {
              return '<tr>' +
                '<td class="ui-tabular-nums ui-nowrap" data-label="Time">' + esc(formatAuditTimestamp(it.createdAt)) + '</td>' +
                '<td data-label="Actor">' + esc(it.actorName || 'System') + '</td>' +
                '<td data-label="Action"><span class="ui-status ' + auditActionTone(it.action) + '">' + esc(formatAuditLabel(it.action)) + '</span></td>' +
                '<td data-label="Record"><strong>' + esc(formatAuditLabel(it.entityType)) + '</strong>' + (it.entityLabel ? ('<div class="small text-muted">' + esc(it.entityLabel) + '</div>') : '') + '</td>' +
                '<td data-label="Changes">' + renderAuditDiffHtml(it.diff) + '</td>' +
              '</tr>';
            }).join('')
          : '<tr><td colspan="5" data-label="Audit Log" class="text-center text-muted py-3">No matching audit events found. Sensitive clinic actions such as backups, imports, and deletions appear here automatically.</td></tr>';
        var actionOpts = '<option value="all">All Actions</option>' + actions.map(function (a) {
          return '<option value="' + esc(a) + '"' + (auditState.action === a ? ' selected' : '') + '>' + esc(formatAuditLabel(a)) + '</option>';
        }).join('');
        var entityOpts = '<option value="all">All Records</option>' + entities.map(function (et) {
          return '<option value="' + esc(et) + '"' + (auditState.entityType === et ? ' selected' : '') + '>' + esc(formatAuditLabel(et)) + '</option>';
        }).join('');
        var startNum = auditState.total ? (auditState.offset + 1) : 0;
        var endNum = Math.min(auditState.total, auditState.offset + items.length);
        var showPager = auditState.total > auditState.limit;
        var html = '<div class="card p-3" id="auditLogCard">' +
          '<div class="d-flex flex-wrap justify-content-between align-items-center mb-3 ui-gap-2">' +
            '<div>' +
              '<h2 class="h5 m-0">Clinic Audit Log <span id="auditTotalBadge" class="badge ui-badge ui-badge-teal ml-1 ui-tabular-nums">' + auditState.total + '</span></h2>' +
              '<p class="small text-muted m-0">Append-only record of sensitive actions. Passwords, tokens, and secrets are always masked.</p>' +
            '</div>' +
            '<div class="d-inline-flex ui-gap-1-5">' +
              '<button type="button" class="btn btn-sm btn-outline-secondary ui-print-hide" data-ui-action="print-page">Print</button>' +
            '</div>' +
          '</div>' +
          '<form id="auditFilterForm" class="form-row align-items-end mb-3 ui-print-hide">' +
            '<div class="col-6 col-md-3 mb-2"><label for="auditActionFilter" class="small text-muted mb-1">Action</label><select id="auditActionFilter" class="form-control form-control-sm">' + actionOpts + '</select></div>' +
            '<div class="col-6 col-md-3 mb-2"><label for="auditEntityFilter" class="small text-muted mb-1">Record Type</label><select id="auditEntityFilter" class="form-control form-control-sm">' + entityOpts + '</select></div>' +
            '<div class="col-12 col-md-6 mb-2"><label for="auditSearchInput" class="small text-muted mb-1">Search</label><div class="d-flex ui-gap-1-5"><input id="auditSearchInput" type="search" class="form-control form-control-sm" value="' + esc(auditState.q) + '" placeholder="Actor, record name, or action"><button type="submit" id="auditApplyBtn" class="btn btn-sm btn-primary text-nowrap">Filter</button><button type="button" id="auditResetBtn" class="btn btn-sm btn-outline-secondary text-nowrap">Reset</button></div></div>' +
          '</form>' +
          '<div class="table-responsive" tabindex="0" aria-label="Clinic audit log table"><table class="table table-sm table-bordered mb-0 ui-responsive-cards"><thead><tr><th>Time (IST)</th><th>Actor</th><th>Action</th><th>Record</th><th>Details</th></tr></thead><tbody id="auditLogBody">' + rowsHtml + '</tbody></table></div>' +
          '<div id="auditPagerWrap" class="d-flex flex-wrap justify-content-between align-items-center mt-3 ui-gap-2' + (showPager ? '' : ' ui-d-none') + '">' +
            '<span id="auditPagerInfo" class="small text-muted ui-tabular-nums">Showing ' + startNum + '–' + endNum + ' of ' + auditState.total + '</span>' +
            '<div class="d-inline-flex ui-gap-1-5">' +
              '<button type="button" id="auditPrevBtn" class="btn btn-sm btn-outline-secondary"' + (auditState.offset <= 0 ? ' disabled' : '') + '>Previous</button>' +
              '<button type="button" id="auditNextBtn" class="btn btn-sm btn-outline-secondary"' + (endNum >= auditState.total ? ' disabled' : '') + '>Next</button>' +
            '</div>' +
          '</div>' +
        '</div>';
        swapHtml(otherSection, html);
        if (exportCsvLink) {
          var auditExportQs = buildAuditQueryString(false);
          exportCsvLink.href = '/api/audit-logs/export.csv' + (auditExportQs ? ('?' + auditExportQs) : '');
          exportCsvLink.setAttribute('download', 'clinic-audit-log.csv');
        }
        var af = document.getElementById('auditFilterForm');
        var actSel = document.getElementById('auditActionFilter');
        var entSel = document.getElementById('auditEntityFilter');
        var srchEl = document.getElementById('auditSearchInput');
        var rstBtn = document.getElementById('auditResetBtn');
        var prevBtn = document.getElementById('auditPrevBtn');
        var nextBtn = document.getElementById('auditNextBtn');
        if (actSel) actSel.addEventListener('change', function () { auditState.action = this.value; auditState.offset = 0; loadAuditLogs(); });
        if (entSel) entSel.addEventListener('change', function () { auditState.entityType = this.value; auditState.offset = 0; loadAuditLogs(); });
        if (af) af.addEventListener('submit', function (ev) {
          ev.preventDefault();
          auditState.q = srchEl ? srchEl.value.trim() : '';
          auditState.offset = 0;
          loadAuditLogs();
        });
        if (rstBtn) rstBtn.addEventListener('click', function () {
          auditState.action = 'all';
          auditState.entityType = 'all';
          auditState.q = '';
          auditState.offset = 0;
          if (modFromEl) modFromEl.value = '';
          if (modToEl) modToEl.value = '';
          loadAuditLogs();
        });
        if (prevBtn) prevBtn.addEventListener('click', function () {
          auditState.offset = Math.max(0, auditState.offset - auditState.limit);
          loadAuditLogs();
        });
        if (nextBtn) nextBtn.addEventListener('click', function () {
          auditState.offset = auditState.offset + auditState.limit;
          loadAuditLogs();
        });
      }

      function loadAuditLogs() {
        var qs = buildAuditQueryString(true);
        swapHtml(otherSection, '<div class="card p-4 text-center text-muted" role="status">Loading clinic audit log&hellip;</div>');
        fetch('/api/audit-logs' + (qs ? ('?' + qs) : ''), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) {
              if (!r.ok || d.ok === false) throw new Error((d && d.error) || 'Could not load audit log.');
              return d;
            });
          })
          .then(function (payload) { renderAuditShell(payload); })
          .catch(function (err) {
            swapHtml(otherSection, '<div class="ui-error-banner" role="alert">' + esc((err && err.message) || 'Could not load audit log.') + '</div>');
          });
      }

      function syncExportCsvLink() {
        if (exportCaCsvLink) {
          var caQp = ['type=ca'];
          if (modFromEl && modFromEl.value.trim()) caQp.push('fromDate=' + encodeURIComponent(modFromEl.value.trim()));
          if (modToEl && modToEl.value.trim()) caQp.push('toDate=' + encodeURIComponent(modToEl.value.trim()));
          exportCaCsvLink.href = '/report/export.csv?' + caQp.join('&');
        }
        if (!exportCsvLink) return;
        var mod = activeModule || 'patient';
        if (mod === 'insights' || mod === 'eod' || mod === 'payouts') {
          var fQp = ['type=ca'];
          if (modFromEl && modFromEl.value.trim()) fQp.push('fromDate=' + encodeURIComponent(modFromEl.value.trim()));
          if (modToEl && modToEl.value.trim()) fQp.push('toDate=' + encodeURIComponent(modToEl.value.trim()));
          exportCsvLink.href = '/report/export.csv?' + fQp.join('&');
          exportCsvLink.setAttribute('download', 'ca-gst-summary.csv');
          return;
        }
        if (mod === 'audit') {
          var aQs = buildAuditQueryString(false);
          exportCsvLink.href = '/api/audit-logs/export.csv' + (aQs ? ('?' + aQs) : '');
          exportCsvLink.setAttribute('download', 'clinic-audit-log.csv');
          return;
        }
        var meta = csvModuleMeta[mod] || csvModuleMeta.patient;
        var qp = ['module=' + encodeURIComponent(meta.mod)];
        if (mod === 'patient') {
          var pf = document.getElementById('reportFromDate');
          var pt = document.getElementById('reportToDate');
          var pg = document.getElementById('reportGender');
          var ps = document.getElementById('reportStatus');
          var pl = document.getElementById('reportLocation');
          var pk = document.getElementById('reportKeyword');
          if (pf && pf.value.trim()) qp.push('fromDate=' + encodeURIComponent(pf.value.trim()));
          if (pt && pt.value.trim()) qp.push('toDate=' + encodeURIComponent(pt.value.trim()));
          if (pg && pg.value && pg.value !== '0') qp.push('Gender=' + encodeURIComponent(pg.value));
          if (ps && ps.value) qp.push('patient=' + encodeURIComponent(ps.value));
          if (pl && pl.value && pl.value !== 'N/A') qp.push('fileLocation=' + encodeURIComponent(pl.value));
          if (pk && pk.value.trim()) qp.push('search=' + encodeURIComponent(pk.value.trim()));
        } else {
          var supportsBranch = (mod === 'appointment' || mod === 'billing' || mod === 'followups');
          var supportsDateRange = (mod === 'appointment' || mod === 'billing' || mod === 'lab' || mod === 'expense' || mod === 'followups');
          var locVal = (supportsBranch && branchSel && branchSel.value) ? branchSel.value : 'all';
          if (locVal && locVal !== 'all') qp.push('locationId=' + encodeURIComponent(locVal));
          if (supportsDateRange && modFromEl && modFromEl.value.trim()) qp.push('fromDate=' + encodeURIComponent(modFromEl.value.trim()));
          if (supportsDateRange && modToEl && modToEl.value.trim()) qp.push('toDate=' + encodeURIComponent(modToEl.value.trim()));
          if (mod === 'billing') {
            var pBtn = document.getElementById('billingPendingOnlyBtn');
            if (pBtn && pBtn.getAttribute('data-pending-only') === '1') qp.push('pendingOnly=1');
          }
        }
        exportCsvLink.href = '/report/export.csv?' + qp.join('&');
        exportCsvLink.setAttribute('download', meta.file);
      }

      var branchWrap = document.getElementById('reportModuleBranchWrap');
      var branchSel = document.getElementById('reportModuleBranch');
      var modTabsWrap = document.getElementById('reportModuleTabs');
      var modDateBar = document.getElementById('otherModuleDateBar');
      var modDateDetails = document.getElementById('otherModuleDateDetails');
      var modDateSummary = document.getElementById('otherModuleDateSummary');
      var modFromEl = document.getElementById('modFromDate');
      var modToEl = document.getElementById('modToDate');
      var modDateErr = document.getElementById('modDateErr');
      var reportSubtitleEl = document.getElementById('reportPageSubtitle');
      var presetsBarEl = document.getElementById('reportPresetsBar');
      var overdueLabPresetEl = document.getElementById('reportPresetOverdueLab');

      function shortenDM(raw) {
        var dt = parseReportDate(raw);
        if (!dt) return String(raw || '').trim();
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return pad(dt.getDate()) + '/' + pad(dt.getMonth() + 1);
      }

      function updateDateRangeSummary() {
        if (!modDateSummary) return;
        var fv = modFromEl ? modFromEl.value.trim() : '';
        var tv = modToEl ? modToEl.value.trim() : '';
        var label = 'All Dates';
        if (fv && tv) {
          var tIso = getClinicTodayISO();
          var tp = tIso.split('-').map(function (n) { return parseInt(n, 10); });
          var todayDmy = formatDDMMYYYY(new Date(tp[0], tp[1] - 1, tp[2]));
          if (fv === tv) label = (fv === todayDmy) ? 'Today' : shortenDM(fv);
          else label = shortenDM(fv) + '–' + shortenDM(tv);
        } else if (fv) {
          label = 'From ' + shortenDM(fv);
        } else if (tv) {
          label = 'Until ' + shortenDM(tv);
        }
        modDateSummary.textContent = 'Date range · ' + label;
      }

      function syncReportChrome(mod) {
        var pageHeading = document.getElementById('reportsPageHeading');
        var titles = {
          billing: 'Billing & Ledger',
          audit: 'Clinic Audit Log',
          insights: 'Owner Insights',
          eod: 'EOD Cash Drawer',
          payouts: 'Associate Payouts'
        };
        if (pageHeading) pageHeading.textContent = titles[mod] || 'Clinic Reports';
        document.title = (titles[mod] || 'Reports') + ' — Dentagram';
        if (reportSubtitleEl) {
          reportSubtitleEl.textContent = mod === 'billing'
            ? 'Invoices, collections, and pending dues.'
            : (mod === 'insights'
                ? '6-month clinic performance, conversion & owner review alerts.'
                : (mod === 'eod'
                    ? 'Count denominations, reconcile expected cash, and close the day.'
                    : (mod === 'payouts'
                        ? 'Doctor commission totals net of linked lab deductions.'
                        : 'Filter clinic records and export reports to CSV.')));
        }
        if (presetsBarEl) presetsBarEl.setAttribute('data-active-module', mod);
        if (overdueLabPresetEl) overdueLabPresetEl.classList.toggle('is-demphasized', mod === 'billing');
        syncModuleTabs(mod);
        updateDateRangeSummary();
      }

      function syncUrlState(mod) {
        if (!window.history || typeof window.history.replaceState !== 'function') return;
        var params = new URLSearchParams(window.location.search);
        var activeMod = mod || activeModule || 'patient';
        var supportsBranch = (activeMod === 'appointment' || activeMod === 'billing' || activeMod === 'followups');
        var supportsDateRange = (activeMod === 'appointment' || activeMod === 'billing' || activeMod === 'lab' || activeMod === 'expense' || activeMod === 'followups' || activeMod === 'audit');
        if (activeMod === 'patient') {
          params.delete('module');
          params.delete('locationId');
          params.delete('fromDate');
          params.delete('toDate');
          params.delete('pendingOnly');
        } else {
          params.set('module', activeMod);
          var locVal = (supportsBranch && branchSel && branchSel.value) ? branchSel.value : 'all';
          if (supportsBranch && locVal && locVal !== 'all') params.set('locationId', locVal);
          else params.delete('locationId');
          var fv = (supportsDateRange && modFromEl && modFromEl.value) ? modFromEl.value.trim() : '';
          var tv = (supportsDateRange && modToEl && modToEl.value) ? modToEl.value.trim() : '';
          if (fv) params.set('fromDate', fv);
          else params.delete('fromDate');
          if (tv) params.set('toDate', tv);
          else params.delete('toDate');
          if (activeMod === 'billing') {
            var pBtn = document.getElementById('billingPendingOnlyBtn');
            if (pBtn && pBtn.getAttribute('data-pending-only') === '1') params.set('pendingOnly', '1');
            else params.delete('pendingOnly');
          } else {
            params.delete('pendingOnly');
          }
        }
        var nextQs = params.toString();
        var curUrl = window.location.pathname + window.location.search + (window.location.hash || '');
        var nextUrl = window.location.pathname + (nextQs ? ('?' + nextQs) : '') + (window.location.hash || '');
        if (nextUrl !== curUrl) {
          try { window.history.replaceState(null, '', nextUrl); } catch (_e) {}
        }
      }

      function applyBillingLedgerFilters() {
        var table = document.getElementById('billingLedgerTable');
        if (!table) return;
        var tb = table.querySelector('tbody');
        if (!tb) return;
        var searchInp = document.getElementById('billingLedgerSearch');
        var pendingBtn = document.getElementById('billingPendingOnlyBtn');
        var q = searchInp ? String(searchInp.value || '').trim().toLowerCase() : '';
        var pendingOnly = !!(pendingBtn && pendingBtn.getAttribute('data-pending-only') === '1');
        var rows = Array.prototype.slice.call(tb.querySelectorAll('tr.js-billing-ledger-row'));
        var existingEmpty = document.getElementById('billingLedgerSearchEmptyRow');
        if (!rows.length) {
          if (existingEmpty) existingEmpty.remove();
          return;
        }
        var visible = 0;
        rows.forEach(function (tr) {
          var bal = parseMoney(tr.getAttribute('data-balance'));
          var isVoided = tr.getAttribute('data-voided') === '1';
          var matchesPending = !pendingOnly || (!isVoided && Number.isFinite(bal) && bal > 0);
          var haystack = (tr.getAttribute('data-search') || tr.textContent || '').toLowerCase();
          var matchesQuery = !q || haystack.indexOf(q) >= 0;
          var show = matchesPending && matchesQuery;
          tr.classList.toggle('ui-d-none', !show);
          if (show) visible++;
        });
        if (visible === 0) {
          var colSpan = table.querySelectorAll('thead th').length || 9;
          var emptyMsg = q ? 'No invoices match your search.' : 'No pending invoices found for the selected filters.';
          var emptyDesc = q
            ? 'Try a different patient name, invoice number, description, or mode.'
            : 'Switch back to all invoices or widen your date range.';
          var btnLabel = q ? 'Clear search' : 'Show all invoices';
          var emptyHtml = '<td colspan="' + colSpan + '" data-label="Billing">' +
            '<div class="ui-empty-state py-3">' +
              '<p class="ui-empty-state-title mb-1">' + esc(emptyMsg) + '</p>' +
              '<p class="ui-empty-state-desc mb-2">' + esc(emptyDesc) + '</p>' +
              '<div class="ui-empty-state-actions">' +
                '<button type="button" class="btn btn-sm btn-outline-secondary js-billing-clear-search">' + esc(btnLabel) + '</button>' +
              '</div>' +
            '</div></td>';
          if (!existingEmpty) {
            existingEmpty = document.createElement('tr');
            existingEmpty.id = 'billingLedgerSearchEmptyRow';
            tb.appendChild(existingEmpty);
          }
          swapHtml(existingEmpty, emptyHtml);
        } else if (existingEmpty) {
          existingEmpty.remove();
        }
      }

      function setPendingOnlyState(nextOn) {
        var pendingToggle = document.getElementById('billingPendingOnlyBtn');
        if (!pendingToggle) return;
        pendingToggle.setAttribute('data-pending-only', nextOn ? '1' : '0');
        pendingToggle.setAttribute('aria-pressed', nextOn ? 'true' : 'false');
        pendingToggle.classList.toggle('btn-warning', nextOn);
        pendingToggle.classList.toggle('btn-outline-secondary', !nextOn);
        applyBillingLedgerFilters();
        syncExportCsvLink();
        syncUrlState('billing');
      }

      function initBillingLedgerUi() {
        otherSection.querySelectorAll('.table-responsive').forEach(function (el) {
          el.setAttribute('tabindex', '0');
          if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Report results table');
        });
        if (window._pendingBillingFilterFromUrl) {
          window._pendingBillingFilterFromUrl = false;
          setPendingOnlyState(true);
        } else {
          applyBillingLedgerFilters();
          syncExportCsvLink();
          syncUrlState('billing');
        }
      }

      function syncModuleTabs(mod) {
        if (!modTabsWrap) return;
        var tabs = Array.prototype.slice.call(modTabsWrap.querySelectorAll('[role="tab"][data-report-module]'));
        tabs.forEach(function (tab) {
          var active = tab.getAttribute('data-report-module') === mod;
          tab.classList.toggle('btn-primary', active);
          tab.classList.toggle('active', active);
          tab.classList.toggle('btn-outline-secondary', !active);
          tab.setAttribute('aria-selected', active ? 'true' : 'false');
          tab.setAttribute('tabindex', active ? '0' : '-1');
          if (active && typeof tab.scrollIntoView === 'function') {
            try { tab.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' }); } catch (e) { tab.scrollIntoView(false); }
          }
        });
      }

      function getClinicTodayISO() {
        try {
          return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        } catch (e) {
          return new Date().toISOString().slice(0, 10);
        }
      }

      function formatDDMMYYYY(d) {
        var pad = function (n) { return String(n).padStart(2, '0'); };
        return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear();
      }

      function applyDatePreset(preset) {
        var todayIso = getClinicTodayISO();
        var parts = todayIso.split('-').map(function (n) { return parseInt(n, 10); });
        var base = new Date(parts[0], parts[1] - 1, parts[2]);
        if (preset === 'today') {
          modFromEl.value = formatDDMMYYYY(base);
          modToEl.value = formatDDMMYYYY(base);
        } else if (preset === 'week') {
          var start = new Date(base);
          start.setDate(base.getDate() - base.getDay());
          var end = new Date(start);
          end.setDate(start.getDate() + 6);
          modFromEl.value = formatDDMMYYYY(start);
          modToEl.value = formatDDMMYYYY(end);
        } else if (preset === 'month') {
          var mStart = new Date(base.getFullYear(), base.getMonth(), 1);
          var mEnd = new Date(base.getFullYear(), base.getMonth() + 1, 0);
          modFromEl.value = formatDDMMYYYY(mStart);
          modToEl.value = formatDDMMYYYY(mEnd);
        }
        switchModule();
      }

      function switchModule(nextMod) {
        if (nextMod) activeModule = nextMod;
        var mod = activeModule || 'patient';
        syncReportChrome(mod);
        var supportsBranch = (mod === 'appointment' || mod === 'billing' || mod === 'followups');
        var supportsDateRange = (mod === 'appointment' || mod === 'billing' || mod === 'lab' || mod === 'expense' || mod === 'followups' || mod === 'audit' || mod === 'payouts');
        var branchOptCount = branchSel
          ? Array.prototype.filter.call(branchSel.options, function (o) { return o.value && o.value !== 'all' && o.value !== 'N/A'; }).length
          : 0;
        var docLocCount = (window.__DENTAGRAM_DOCTOR__ && Array.isArray(window.__DENTAGRAM_DOCTOR__.locations))
          ? window.__DENTAGRAM_DOCTOR__.locations.length
          : branchOptCount;
        var showBranch = supportsBranch && Math.max(branchOptCount, docLocCount) > 1;
        if (branchWrap) {
          branchWrap.classList.toggle('d-none', !showBranch);
          branchWrap.classList.toggle('d-flex', showBranch);
        }
        if (modDateBar) {
          modDateBar.classList.toggle('ui-d-none', !supportsDateRange);
        }
        if (modDateErr) { modDateErr.classList.add('d-none'); modDateErr.textContent = ''; }
        syncExportCsvLink();
        syncUrlState(mod);
        if (mod === 'patient') {
          otherSection.classList.add('ui-d-none');
          patientSection.classList.remove('ui-d-none');
          loadPatientReport();
          return;
        }
        patientSection.classList.add('ui-d-none');
        otherSection.classList.remove('ui-d-none');
        var fromVal = (supportsDateRange && modFromEl && modFromEl.value) ? modFromEl.value.trim() : '';
        var toVal = (supportsDateRange && modToEl && modToEl.value) ? modToEl.value.trim() : '';
        if (fromVal && toVal) {
          var dfMod = parseReportDate(fromVal);
          var dtMod = parseReportDate(toVal);
          if (dfMod && dtMod && dfMod > dtMod) {
            if (modDateErr) {
              modDateErr.textContent = 'From Date must be on or before To Date.';
              modDateErr.classList.remove('d-none');
            }
            return;
          }
        }
        if (mod === 'billing') {
          if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf();
        }
        if (mod === 'audit') {
          auditState.offset = 0;
          loadAuditLogs();
          return;
        }
        if (mod === 'insights') {
          loadOwnerInsights();
          return;
        }
        if (mod === 'eod') {
          loadEodDrawer(modFromEl && modFromEl.value.trim() ? modFromEl.value.trim() : '');
          return;
        }
        if (mod === 'payouts') {
          loadPayoutsReport();
          return;
        }
        swapHtml(otherSection, '<div class="card p-4 text-center text-muted" role="status">Loading module report&hellip;</div>');
        var baseUrl = moduleRoutes[mod] || '/report/appointmentreport';
        var locVal = (supportsBranch && branchSel && branchSel.value) ? branchSel.value : 'all';
        var qp = [];
        if (locVal && locVal !== 'all') qp.push('locationId=' + encodeURIComponent(locVal));
        if (fromVal) qp.push('fromDate=' + encodeURIComponent(fromVal));
        if (toVal) qp.push('toDate=' + encodeURIComponent(toVal));
        var url = baseUrl + (qp.length ? ('?' + qp.join('&')) : '');
        fetch(url, { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            return r.text().then(function (txt) {
              if (!r.ok) {
                var srvMsg = '';
                try {
                  var j = JSON.parse(txt);
                  srvMsg = (j && (j.error || j.message)) || '';
                } catch (e) {
                  if (txt && txt.trim()) {
                    var stripped = txt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
                    if (stripped && stripped.length < 240) srvMsg = stripped;
                  }
                }
                var err = new Error(srvMsg || ('Failed to load ' + mod + ' report.'));
                err.status = r.status;
                throw err;
              }
              return txt;
            });
          })
          .then(function (html) {
            swapHtml(otherSection, html);
            if (mod === 'billing') {
              if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf();
              initBillingLedgerUi();
              return;
            }
            if (mod === 'lab' && window._pendingLabOverdueFromUrl) {
              window._pendingLabOverdueFromUrl = false;
              otherSection.querySelectorAll('tbody tr').forEach(function (tr) {
                var txt = (tr.textContent || '').toLowerCase();
                if (!/overdue/.test(txt)) tr.classList.add('ui-d-none');
              });
            }
            otherSection.querySelectorAll('.table-responsive').forEach(function (el) {
              el.setAttribute('tabindex', '0');
              if (!el.getAttribute('aria-label')) el.setAttribute('aria-label', 'Report results table');
            });
          })
          .catch(function (err) {
            var msg = (err && err.message) || ('Failed to load ' + mod + ' report.');
            if (err && err.status === 400 && modDateErr) {
              modDateErr.textContent = msg;
              modDateErr.classList.remove('d-none');
              swapHtml(otherSection, '');
            } else {
              swapHtml(otherSection, '<div class="ui-error-banner" role="alert">' + esc(msg) + '</div>');
            }
          });
      }

      form.addEventListener('submit', function (e) {
        e.preventDefault();
        syncExportCsvLink();
        loadPatientReport();
      });
      keywordInput.addEventListener('input', function () { renderPatientRows(); syncExportCsvLink(); });
      ['reportGender', 'reportLocation', 'reportStatus'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('change', function () { syncExportCsvLink(); loadPatientReport(); });
      });
      ['reportFromDate', 'reportToDate'].forEach(function (id) {
        var el = document.getElementById(id);
        if (el) el.addEventListener('change', syncExportCsvLink);
      });
      document.querySelectorAll('.js-pt-preset').forEach(function (b) {
        b.addEventListener('click', function () {
          var preset = b.getAttribute('data-preset');
          var base = new Date();
          var fromInp = document.getElementById('reportFromDate');
          var toInp = document.getElementById('reportToDate');
          if (!fromInp || !toInp) return;
          if (preset === 'today') {
            fromInp.value = formatDDMMYYYY(base);
            toInp.value = formatDDMMYYYY(base);
          } else if (preset === 'week') {
            var start = new Date(base);
            start.setDate(base.getDate() - base.getDay());
            var end = new Date(start);
            end.setDate(start.getDate() + 6);
            fromInp.value = formatDDMMYYYY(start);
            toInp.value = formatDDMMYYYY(end);
          } else if (preset === 'month') {
            var mStart = new Date(base.getFullYear(), base.getMonth(), 1);
            var mEnd = new Date(base.getFullYear(), base.getMonth() + 1, 0);
            fromInp.value = formatDDMMYYYY(mStart);
            toInp.value = formatDDMMYYYY(mEnd);
          }
          syncExportCsvLink();
          loadPatientReport();
        });
      });
      document.getElementById('resetReportFiltersBtn').addEventListener('click', resetFilters);
      document.getElementById('emptyResetFiltersBtn').addEventListener('click', resetFilters);
      document.getElementById('retryReportBtn').addEventListener('click', loadPatientReport);
      if (modTabsWrap) {
        modTabsWrap.addEventListener('click', function (e) {
          var tab = e.target && e.target.closest ? e.target.closest('[role="tab"][data-report-module]') : null;
          if (!tab) return;
          var nextMod = tab.getAttribute('data-report-module');
          if (!nextMod) return;
          switchModule(nextMod);
        });
        modTabsWrap.addEventListener('keydown', function (e) {
          var tabs = Array.prototype.slice.call(modTabsWrap.querySelectorAll('[role="tab"][data-report-module]'));
          if (!tabs.length) return;
          var cur = e.target && e.target.closest ? e.target.closest('[role="tab"][data-report-module]') : null;
          var idx = cur ? tabs.indexOf(cur) : -1;
          if (idx < 0) return;
          var nextIdx = -1;
          if (e.key === 'ArrowRight' || e.key === 'ArrowDown') nextIdx = (idx + 1) % tabs.length;
          else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') nextIdx = (idx - 1 + tabs.length) % tabs.length;
          else if (e.key === 'Home') nextIdx = 0;
          else if (e.key === 'End') nextIdx = tabs.length - 1;
          if (nextIdx >= 0) {
            e.preventDefault();
            var targetTab = tabs[nextIdx];
            targetTab.focus();
            switchModule(targetTab.getAttribute('data-report-module') || 'patient');
          }
        });
      }
      if (branchSel) branchSel.addEventListener('change', function () { switchModule(); });
      var applyBtn = document.getElementById('modDateApplyBtn');
      if (applyBtn) applyBtn.addEventListener('click', function () { switchModule(); });
      var clearBtn = document.getElementById('modDateClearBtn');
      if (clearBtn) clearBtn.addEventListener('click', function () {
        if (modFromEl) modFromEl.value = '';
        if (modToEl) modToEl.value = '';
        switchModule();
      });
      document.querySelectorAll('.js-mod-preset').forEach(function (b) {
        b.addEventListener('click', function () { applyDatePreset(b.getAttribute('data-preset')); });
      });

      function exportVisibleReportTableCsv() {
        var host = activeModule === 'patient' ? patientSection : otherSection;
        var table = host && host.querySelector('table');
        if (!table) {
          if (window.uiNotify) window.uiNotify('No report table available to export.', 'error');
          return;
        }
        var lines = [];
        table.querySelectorAll('tr').forEach(function (tr) {
          if (tr.style.display === 'none' || tr.classList.contains('ui-d-none') || tr.id === 'billingLedgerSearchEmptyRow') return;
          var cells = Array.prototype.slice.call(tr.querySelectorAll('th, td'));
          if (!cells.length) return;
          var row = cells.map(function (c) {
            var v = String(c.textContent || '').replace(/\s+/g, ' ').trim();
            if (/^[=+\-@\t\r]/.test(v)) v = "'" + v;
            return '"' + v.replace(/"/g, '""') + '"';
          });
          lines.push(row.join(','));
        });
        if (!lines.length) {
          if (window.uiNotify) window.uiNotify('No visible rows to export.', 'error');
          return;
        }
        var blob = new Blob([lines.join('\r\n')], { type: 'text/csv;charset=utf-8' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        a.href = url;
        a.download = (activeModule || 'report') + '-export.csv';
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        if (window.uiNotify) window.uiNotify('CSV exported.', 'success');
      }

      document.addEventListener('click', function (e) {
        var presetBtn = e.target && e.target.closest ? e.target.closest('[data-report-preset], #reportPresetTodayCash, #reportPresetPendingDues, #reportPresetOverdueLab') : null;
        if (presetBtn) {
          var pKey = presetBtn.getAttribute('data-report-preset') || (presetBtn.id === 'reportPresetTodayCash' ? 'today-cash' : (presetBtn.id === 'reportPresetPendingDues' ? 'pending-dues' : (presetBtn.id === 'reportPresetOverdueLab' ? 'overdue-lab' : '')));
          if (pKey === 'today-cash') {
            var tIso = getClinicTodayISO();
            var tp = tIso.split('-').map(function (n) { return parseInt(n, 10); });
            var todayDmy = formatDDMMYYYY(new Date(tp[0], tp[1] - 1, tp[2]));
            if (modFromEl) modFromEl.value = todayDmy;
            if (modToEl) modToEl.value = todayDmy;
            window._pendingBillingFilterFromUrl = false;
            switchModule('billing');
          } else if (pKey === 'pending-dues') {
            if (modFromEl) modFromEl.value = '';
            if (modToEl) modToEl.value = '';
            window._pendingBillingFilterFromUrl = true;
            switchModule('billing');
          } else if (pKey === 'overdue-lab') {
            if (modFromEl) modFromEl.value = '';
            if (modToEl) modToEl.value = '';
            window._pendingLabOverdueFromUrl = true;
            switchModule('lab');
          }
          return;
        }
        var csvBtn = e.target && e.target.closest ? e.target.closest('[data-report-inline-csv]') : null;
        if (csvBtn) {
          e.preventDefault();
          exportVisibleReportTableCsv();
        }
      });

      /* Billing & Ledger Actionable Cashbook Handlers */
      var invModal = document.getElementById('billingNewInvoiceModal');
      var payModal = document.getElementById('billingRecordPaymentModal');
      var previewModal = document.getElementById('billingInvoicePreviewModal');
      var previewPrintBtn = document.getElementById('billingInvoicePreviewPrintBtn');
      var invForm = document.getElementById('billingNewInvoiceForm');
      var payForm = document.getElementById('billingRecordPaymentForm');
      var invPatientsCache = [];
      var modalOpeners = {};

      function cleanupPrintModalActive() {
        document.body.classList.remove('ui-print-modal-active');
        window.removeEventListener('afterprint', cleanupPrintModalActive);
      }

      function openCashbookModal(el, focusId, opener) {
        if (!el) return;
        var prevOpener = opener || (document.activeElement && document.activeElement !== document.body ? document.activeElement : null);
        if (el.id) modalOpeners[el.id] = prevOpener;
        el.classList.remove('ui-d-none');
        if (window.uiOpenModal) window.uiOpenModal(el, prevOpener);
        else {
          el.setAttribute('data-ui-modal', 'open');
          el.classList.add('is-open');
          el.setAttribute('aria-hidden', 'false');
        }
        var f = focusId && document.getElementById(focusId);
        if (f) setTimeout(function () { if (typeof f.focus === 'function') f.focus(); }, 45);
      }

      function closeCashbookModal(el) {
        if (!el) return;
        if (el === previewModal) cleanupPrintModalActive();
        if (window.uiCloseModal) {
          window.uiCloseModal(el, { openerEl: (el.id && modalOpeners[el.id]) || undefined });
        } else {
          el.setAttribute('data-ui-modal', 'closed');
          el.classList.remove('is-open');
          el.setAttribute('aria-hidden', 'true');
          el.classList.add('ui-d-none');
          var ret = el.id && modalOpeners[el.id];
          if (ret && document.contains(ret) && typeof ret.focus === 'function') {
            try { ret.focus(); } catch (_e) {}
          }
        }
      }

      [invModal, payModal, previewModal].forEach(function (m) {
        if (!m) return;
        m.addEventListener('ui:modal-close', function () {
          m.classList.add('ui-d-none');
          if (m === previewModal) cleanupPrintModalActive();
        });
        m.addEventListener('click', function (ev) {
          if (window.uiCloseModal) return;
          if (ev.target === m || (ev.target && ev.target.closest && ev.target.closest('[data-ui-modal-close]'))) {
            ev.preventDefault();
            closeCashbookModal(m);
          }
        });
      });

      document.addEventListener('keydown', function (ev) {
        if (ev.key !== 'Escape') return;
        var openEl = [previewModal, payModal, invModal].find(function (m) {
          return m && m.getAttribute('data-ui-modal') === 'open';
        });
        if (!openEl) return;
        ev.preventDefault();
        closeCashbookModal(openEl);
      });

      if (previewPrintBtn) {
        previewPrintBtn.addEventListener('click', function () {
          document.body.classList.add('ui-print-modal-active');
          window.addEventListener('afterprint', cleanupPrintModalActive);
          window.print();
          setTimeout(cleanupPrintModalActive, 1200);
        });
      }

      function renderInvPatientOptions(filterQ) {
        var sel = document.getElementById('billingInvPatientId');
        if (!sel) return;
        var q = String(filterQ || '').trim().toLowerCase();
        var list = invPatientsCache.filter(function (p) {
          if (!q) return true;
          return [p.fullName, p.mobile, p.fileNumber].filter(Boolean).join(' ').toLowerCase().indexOf(q) >= 0;
        });
        if (!list.length) {
          swapHtml(sel, '<option value="">No active patients found</option>');
          return;
        }
        swapHtml(sel, list.map(function (p) {
          var lbl = (p.fullName || 'Patient') + (p.mobile ? (' · ' + p.mobile) : '') + (p.fileNumber ? (' (#' + p.fileNumber + ')') : '');
          return '<option value="' + esc(p.id) + '">' + esc(lbl) + '</option>';
        }).join(''));
      }

      function loadBillingPatients() {
        var errEl = document.getElementById('billingInvErr');
        return fetch('/api/patients?active=true&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not load patients (' + r.status + ').');
            return r.json();
          })
          .then(function (d) {
            invPatientsCache = Array.isArray(d) ? d : (Array.isArray(d && d.patients) ? d.patients : []);
            renderInvPatientOptions('');
          })
          .catch(function (err) {
            invPatientsCache = [];
            var sel = document.getElementById('billingInvPatientId');
            if (sel) swapHtml(sel, '<option value="">Could not load patients</option>');
            if (errEl) {
              errEl.textContent = (err && err.message) || 'Could not load patient list. Please close and retry.';
              errEl.classList.remove('ui-d-none');
            }
          });
      }

      function truncateText(str, maxLen) {
        var s = String(str || '').trim();
        if (s.length <= maxLen) return s;
        return s.slice(0, maxLen - 1).trim() + '…';
      }

      function populatePendingBillsSelect(preselectBillId) {
        var sel = document.getElementById('billingPayBillId');
        if (!sel) return;
        var sourceSpans = Array.prototype.slice.call(otherSection.querySelectorAll('#billingAllPendingList > span[data-bill-id]'));
        var entries = sourceSpans.length
          ? sourceSpans.map(function (sp) {
              return {
                billId: sp.getAttribute('data-bill-id') || '',
                patientName: sp.getAttribute('data-patient-name') || 'Patient',
                title: sp.getAttribute('data-desc') || sp.getAttribute('data-bill-title') || 'Invoice',
                balance: sp.getAttribute('data-balance') || '0'
              };
            })
          : Array.prototype.slice.call(otherSection.querySelectorAll('.js-billing-quick-pay')).map(function (b) {
              return {
                billId: b.getAttribute('data-bill-id') || '',
                patientName: b.getAttribute('data-patient-name') || 'Patient',
                title: b.getAttribute('data-bill-title') || b.getAttribute('data-desc') || 'Invoice',
                balance: b.getAttribute('data-balance') || '0'
              };
            });
        if (!entries.length) {
          swapHtml(sel, '<option value="">No pending invoices with balance due</option>');
          var emptyAmtEl = document.getElementById('billingPayAmount');
          if (emptyAmtEl) emptyAmtEl.value = '';
          return;
        }
        swapHtml(sel, entries.map(function (item) {
          var balNum = parseMoney(item.balance);
          var safeBal = Number.isFinite(balNum) && balNum >= 0 ? balNum : 0;
          var shortTitle = truncateText(item.title, 34);
          var label = 'Due ' + formatShortMoney(safeBal) + ' · ' + item.patientName + ' — ' + shortTitle;
          var isSel = preselectBillId && String(preselectBillId) === String(item.billId);
          return '<option value="' + esc(item.billId) + '" data-balance="' + esc(String(safeBal)) + '"' + (isSel ? ' selected' : '') + '>' + esc(label) + '</option>';
        }).join(''));
        var opt = sel.options[sel.selectedIndex];
        var amtEl = document.getElementById('billingPayAmount');
        if (amtEl && opt) {
          amtEl.value = opt.getAttribute('data-balance') || '';
          clearFieldInvalid(amtEl);
        }
      }

      var invSearchEl = document.getElementById('billingInvPatientSearch');
      if (invSearchEl) invSearchEl.addEventListener('input', function () { renderInvPatientOptions(this.value); });

      var invPaidEl = document.getElementById('billingInvPaid');
      var invModeEl = document.getElementById('billingInvMode');
      if (invPaidEl && invModeEl) {
        invPaidEl.addEventListener('input', function () {
          var v = parseMoney(this.value);
          var hasPaid = Number.isFinite(v) && v > 0;
          invModeEl.disabled = !hasPaid;
          if (!hasPaid) invModeEl.value = 'Pending';
          else if (invModeEl.value === 'Pending') invModeEl.value = 'UPI / GPay';
          clearFieldInvalid(invPaidEl);
        });
      }

      var invTotalEl = document.getElementById('billingInvTotal');
      if (invTotalEl) invTotalEl.addEventListener('input', function () { clearFieldInvalid(invTotalEl); });
      var invDescEl = document.getElementById('billingInvDesc');
      if (invDescEl) invDescEl.addEventListener('input', function () { clearFieldInvalid(invDescEl); });
      var payAmtInputEl = document.getElementById('billingPayAmount');
      if (payAmtInputEl) payAmtInputEl.addEventListener('input', function () { clearFieldInvalid(payAmtInputEl); });

      var payBillSel = document.getElementById('billingPayBillId');
      if (payBillSel) {
        payBillSel.addEventListener('change', function () {
          var opt = this.options[this.selectedIndex];
          var amtEl = document.getElementById('billingPayAmount');
          if (amtEl && opt) {
            amtEl.value = opt.getAttribute('data-balance') || '';
            clearFieldInvalid(amtEl);
          }
        });
      }

      otherSection.addEventListener('input', function (e) {
        if (e.target && e.target.id === 'billingLedgerSearch') {
          applyBillingLedgerFilters();
        }
      });

      otherSection.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && e.target && e.target.id === 'billingLedgerSearch') {
          if (e.target.value) {
            e.preventDefault();
            e.target.value = '';
            applyBillingLedgerFilters();
          }
        }
      });

      otherSection.addEventListener('click', function (e) {
        var summaryPendingBtn = e.target.closest('#billingSummaryPendingBtn');
        if (summaryPendingBtn) {
          var pBtn = document.getElementById('billingPendingOnlyBtn');
          if (pBtn) pBtn.click();
          return;
        }
        var clearSearchBtn = e.target.closest('.js-billing-clear-search');
        if (clearSearchBtn) {
          var srch = document.getElementById('billingLedgerSearch');
          var hadQ = !!(srch && srch.value);
          if (srch) srch.value = '';
          if (!hadQ) {
            var pToggle = document.getElementById('billingPendingOnlyBtn');
            if (pToggle && pToggle.getAttribute('data-pending-only') === '1') {
              setPendingOnlyState(false);
              if (pToggle) pToggle.focus();
              return;
            }
          }
          applyBillingLedgerFilters();
          if (srch) srch.focus();
          return;
        }
        var newInvBtn = e.target.closest('#billingNewInvoiceBtn');
        if (newInvBtn) {
          if (invForm) invForm.reset();
          var errEl = document.getElementById('billingInvErr');
          if (errEl) { errEl.classList.add('ui-d-none'); errEl.textContent = ''; }
          [invDescEl, invTotalEl, invPaidEl].forEach(clearFieldInvalid);
          if (invModeEl) { invModeEl.disabled = true; invModeEl.value = 'Pending'; }
          openCashbookModal(invModal, 'billingInvPatientSearch', newInvBtn);
          loadBillingPatients();
          return;
        }
        var recPayBtn = e.target.closest('#billingRecordPaymentBtn');
        var rowPayBtn = e.target.closest('.js-billing-quick-pay');
        if (rowPayBtn && rowPayBtn.getAttribute('data-inline') !== 'open') {
          var tr = rowPayBtn.closest('tr');
          if (tr && !(tr.nextElementSibling && tr.nextElementSibling.classList.contains('js-inline-pay-row'))) {
            var bid = rowPayBtn.getAttribute('data-bill-id') || '';
            var bal = rowPayBtn.getAttribute('data-balance') || '';
            var maxBal = parseMoney(bal);
            var pName = rowPayBtn.getAttribute('data-patient-name') || 'Patient';
            var colSpan = tr.children.length || 9;
            var errId = 'inlinePayErr_' + String(bid || 'row').replace(/[^a-zA-Z0-9_-]/g, '');
            var inlineTr = document.createElement('tr');
            inlineTr.className = 'js-inline-pay-row ui-bg-subtle';
            swapHtml(inlineTr, '<td colspan="' + colSpan + '" class="p-2">' +
              '<form class="d-flex flex-wrap align-items-center js-inline-pay-form ui-gap-2" data-bill-id="' + esc(bid) + '" novalidate>' +
                '<span class="small font-weight-bold">Collect from ' + esc(pName) + ':</span>' +
                '<input type="text" inputmode="decimal" autocomplete="off" name="amount" aria-label="Payment amount" class="form-control form-control-sm tabular-nums ui-w-120" value="' + esc(bal) + '" required>' +
                '<select name="mode" aria-label="Payment mode" class="form-control form-control-sm ui-w-auto"><option value="UPI / GPay">UPI / GPay</option><option value="Cash">Cash</option><option value="Card">Card</option><option value="Bank Transfer">Bank Transfer</option></select>' +
                '<button type="submit" class="btn btn-xs btn-primary">Record Payment</button>' +
                '<button type="button" class="btn btn-xs btn-outline-secondary js-inline-pay-cancel">Cancel</button>' +
                '<span id="' + esc(errId) + '" class="small ui-alert ui-alert-error py-1 px-2 mb-0 js-inline-pay-err ui-d-none" role="alert"></span>' +
              '</form></td>');
            tr.parentNode.insertBefore(inlineTr, tr.nextSibling);
            var amtInp = inlineTr.querySelector('input[name="amount"]');
            var eMsg = inlineTr.querySelector('.js-inline-pay-err');
            if (amtInp) {
              amtInp.focus();
              amtInp.addEventListener('input', function () {
                clearFieldInvalid(amtInp);
                if (eMsg) { eMsg.classList.add('ui-d-none'); eMsg.textContent = ''; }
              });
            }
            var cancelBtn = inlineTr.querySelector('.js-inline-pay-cancel');
            if (cancelBtn) cancelBtn.addEventListener('click', function () {
              inlineTr.remove();
              if (rowPayBtn && document.contains(rowPayBtn)) rowPayBtn.focus();
            });
            var iForm = inlineTr.querySelector('.js-inline-pay-form');
            if (iForm) iForm.addEventListener('submit', function (ev) {
              ev.preventDefault();
              var sb = iForm.querySelector('button[type="submit"]');
              if (eMsg) { eMsg.classList.add('ui-d-none'); eMsg.textContent = ''; }
              clearFieldInvalid(amtInp);
              var amtVal = parseMoney(iForm.amount.value);
              var modeVal = iForm.mode.value || 'Cash';
              if (!Number.isFinite(amtVal) || amtVal <= 0) {
                setFieldInvalid(amtInp, errId);
                if (eMsg) {
                  eMsg.textContent = 'Enter a valid amount greater than zero.';
                  eMsg.classList.remove('ui-d-none');
                }
                if (amtInp) amtInp.focus();
                return;
              }
              if (Number.isFinite(maxBal) && maxBal > 0 && amtVal > maxBal + 0.005) {
                setFieldInvalid(amtInp, errId);
                if (eMsg) {
                  eMsg.textContent = 'Amount cannot exceed the remaining balance of ' + formatShortMoney(maxBal) + '.';
                  eMsg.classList.remove('ui-d-none');
                }
                if (amtInp) amtInp.focus();
                return;
              }
              if (sb) sb.disabled = true;
              fetch('/patient/addpayment', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ billId: bid, amount: amtVal, mode: modeVal })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) {
                  if (!r.ok || d.ok === false) {
                    var err = new Error(d.error || 'Could not record payment.');
                    err.status = r.status;
                    throw err;
                  }
                  return d;
                });
              }).then(function () {
                if (window.uiNotify) window.uiNotify('Payment recorded.', 'success');
                if (window.dentagramSync) window.dentagramSync.notify('billing');
                switchModule('billing');
              }).catch(function (err) {
                if (eMsg) {
                  if (err && err.status === 401) swapHtml(eMsg, 'Session expired. <a href="/account/login" target="_blank" rel="noopener">Sign in</a> (draft kept), then retry.');
                  else eMsg.textContent = (err && err.message) || 'Could not record payment.';
                  eMsg.classList.remove('ui-d-none');
                }
                if (sb) sb.disabled = false;
              });
            });
            return;
          }
        }
        if (recPayBtn) {
          if (payForm) payForm.reset();
          var pErrEl = document.getElementById('billingPayErr');
          if (pErrEl) { pErrEl.classList.add('ui-d-none'); pErrEl.textContent = ''; }
          clearFieldInvalid(payAmtInputEl);
          populatePendingBillsSelect('');
          openCashbookModal(payModal, 'billingPayBillId', recPayBtn);
          return;
        }
        var pendingToggle = e.target.closest('#billingPendingOnlyBtn');
        if (pendingToggle) {
          setPendingOnlyState(pendingToggle.getAttribute('data-pending-only') !== '1');
        }
      });

      if (invForm) {
        invForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var sb = document.getElementById('billingInvSubmitBtn');
          var errEl = document.getElementById('billingInvErr');
          if (errEl) { errEl.classList.add('ui-d-none'); errEl.textContent = ''; }
          [invDescEl, invTotalEl, invPaidEl].forEach(clearFieldInvalid);
          var pidEl = document.getElementById('billingInvPatientId');
          var pid = (pidEl || {}).value || '';
          var desc = (invDescEl || {}).value ? invDescEl.value.trim() : '';
          var tot = parseMoney((invTotalEl || {}).value);
          var paidRaw = ((invPaidEl || {}).value || '').trim();
          var paid = paidRaw === '' ? 0 : parseMoney(paidRaw);
          if (!pid) {
            if (errEl) { errEl.textContent = 'Please select a patient.'; errEl.classList.remove('ui-d-none'); }
            if (pidEl) pidEl.focus();
            return;
          }
          if (!desc) {
            setFieldInvalid(invDescEl, 'billingInvErr');
            if (errEl) { errEl.textContent = 'Please enter an invoice description.'; errEl.classList.remove('ui-d-none'); }
            if (invDescEl) invDescEl.focus();
            return;
          }
          if (!Number.isFinite(tot) || tot <= 0) {
            setFieldInvalid(invTotalEl, 'billingInvErr');
            if (errEl) { errEl.textContent = 'Total amount must be greater than zero.'; errEl.classList.remove('ui-d-none'); }
            if (invTotalEl) invTotalEl.focus();
            return;
          }
          if (!Number.isFinite(paid) || paid < 0 || paid > tot) {
            setFieldInvalid(invPaidEl, 'billingInvErr');
            if (errEl) { errEl.textContent = 'Paid amount must be between 0 and the invoice total.'; errEl.classList.remove('ui-d-none'); }
            if (invPaidEl) invPaidEl.focus();
            return;
          }
          if (sb) sb.disabled = true;
          fetch('/patient/getaddbill', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({
              patientId: pid,
              description: desc,
              total: tot,
              paid: paid,
              mode: paid > 0 ? (invModeEl ? invModeEl.value : 'UPI / GPay') : 'Pending'
            })
          })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || 'Could not create invoice.'); return d; }); })
            .then(function () {
              closeCashbookModal(invModal);
              if (window.uiNotify) window.uiNotify('Invoice created.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('billing');
              switchModule('billing');
            })
            .catch(function (err) {
              if (errEl) { errEl.textContent = (err && err.message) || 'Could not create invoice.'; errEl.classList.remove('ui-d-none'); }
            })
            .finally(function () { if (sb) sb.disabled = false; });
        });
      }

      if (payForm) {
        payForm.addEventListener('submit', function (e) {
          e.preventDefault();
          var sb = document.getElementById('billingPaySubmitBtn');
          var errEl = document.getElementById('billingPayErr');
          if (errEl) { errEl.classList.add('ui-d-none'); errEl.textContent = ''; }
          clearFieldInvalid(payAmtInputEl);
          var billSel = document.getElementById('billingPayBillId');
          var billId = (billSel || {}).value || '';
          var selectedOpt = billSel && billSel.options ? billSel.options[billSel.selectedIndex] : null;
          var maxBal = selectedOpt ? parseMoney(selectedOpt.getAttribute('data-balance')) : NaN;
          var amount = parseMoney((payAmtInputEl || {}).value);
          var mode = (document.getElementById('billingPayMode') || {}).value || 'UPI / GPay';
          var notes = ((document.getElementById('billingPayNotes') || {}).value || '').trim();
          if (!billId) {
            if (errEl) { errEl.textContent = 'Select a pending invoice.'; errEl.classList.remove('ui-d-none'); }
            if (billSel) billSel.focus();
            return;
          }
          if (!Number.isFinite(amount) || amount <= 0) {
            setFieldInvalid(payAmtInputEl, 'billingPayErr');
            if (errEl) { errEl.textContent = 'Payment amount must be greater than zero.'; errEl.classList.remove('ui-d-none'); }
            if (payAmtInputEl) payAmtInputEl.focus();
            return;
          }
          if (Number.isFinite(maxBal) && maxBal > 0 && amount > maxBal + 0.005) {
            setFieldInvalid(payAmtInputEl, 'billingPayErr');
            if (errEl) { errEl.textContent = 'Amount cannot exceed the remaining balance of ' + formatShortMoney(maxBal) + '.'; errEl.classList.remove('ui-d-none'); }
            if (payAmtInputEl) payAmtInputEl.focus();
            return;
          }
          if (sb) sb.disabled = true;
          fetch('/patient/addpayment', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ billId: billId, amount: amount, mode: mode, notes: notes })
          })
            .then(function (r) { return r.json().catch(function () { return {}; }).then(function (d) { if (!r.ok || d.ok === false) throw new Error(d.error || 'Could not record payment.'); return d; }); })
            .then(function () {
              closeCashbookModal(payModal);
              if (window.uiNotify) window.uiNotify('Payment recorded.', 'success');
              if (window.dentagramSync) window.dentagramSync.notify('billing');
              switchModule('billing');
            })
            .catch(function (err) {
              if (errEl) { errEl.textContent = (err && err.message) || 'Could not record payment.'; errEl.classList.remove('ui-d-none'); }
            })
            .finally(function () { if (sb) sb.disabled = false; });
        });
      }

      document.addEventListener('dentagram:refresh', function (ev) {
        if (ev && ev.detail && ev.detail.source === 'poll') return;
        switchModule();
      });

      var initSearchParams = new URLSearchParams(window.location.search);
      var urlModRaw = (initSearchParams.get('module') || '').trim().toLowerCase();
      var urlLoc = (initSearchParams.get('locationId') || '').trim();
      var urlFrom = (initSearchParams.get('fromDate') || '').trim();
      var urlTo = (initSearchParams.get('toDate') || '').trim();
      if (initSearchParams.get('pendingOnly') === '1' || initSearchParams.get('pendingOnly') === 'true') {
        window._pendingBillingFilterFromUrl = true;
      }
      if (urlLoc && branchSel) {
        var hasLocOpt = Array.prototype.some.call(branchSel.options, function (o) { return o.value === urlLoc; });
        if (hasLocOpt) branchSel.value = urlLoc;
      }
      if (urlFrom && modFromEl) modFromEl.value = urlFrom;
      if (urlTo && modToEl) modToEl.value = urlTo;

      var isMobileInit = (window.matchMedia && window.matchMedia('(max-width: 768px)').matches) || (window.innerWidth <= 768);
      if (modDateDetails && isMobileInit) {
        modDateDetails.removeAttribute('open');
      }
      updateDateRangeSummary();

      var urlModAlias = {
        patient: 'patient', patients: 'patient',
        appointment: 'appointment', appointments: 'appointment',
        billing: 'billing', financial: 'billing', payment: 'billing',
        lab: 'lab', labs: 'lab',
        consultation: 'consultation', procedures: 'consultation',
        expense: 'expense', expenses: 'expense',
        inventory: 'inventory', stock: 'inventory',
        followup: 'followups', followups: 'followups',
        audit: 'audit', auditlog: 'audit', 'audit-log': 'audit',
        insights: 'insights', 'owner-insights': 'insights', owner: 'insights',
        eod: 'eod', 'cash-drawer': 'eod', cashdrawer: 'eod',
        payouts: 'payouts', payout: 'payouts', commissions: 'payouts'
      };
      activeModule = urlModAlias[urlModRaw] || 'patient';

      var ssrBillingCard = (activeModule === 'billing' && otherSection)
        ? otherSection.querySelector('#billingLedgerCard[data-ssr-billing="1"]')
        : null;
      var ssrMatches = false;
      if (ssrBillingCard) {
        var ssrLoc = String(ssrBillingCard.getAttribute('data-location-id') || 'all');
        var ssrFrom = String(ssrBillingCard.getAttribute('data-from-date') || '');
        var ssrTo = String(ssrBillingCard.getAttribute('data-to-date') || '');
        var reqLoc = urlLoc || 'all';
        ssrMatches = (ssrLoc === reqLoc && ssrFrom === urlFrom && ssrTo === urlTo);
      }
      if (ssrMatches) {
        syncReportChrome('billing');
        if (branchWrap) {
          var initBranchOptCount = branchSel
            ? Array.prototype.filter.call(branchSel.options, function (o) { return o.value && o.value !== 'all' && o.value !== 'N/A'; }).length
            : 0;
          var initDocLocCount = (window.__DENTAGRAM_DOCTOR__ && Array.isArray(window.__DENTAGRAM_DOCTOR__.locations))
            ? window.__DENTAGRAM_DOCTOR__.locations.length
            : initBranchOptCount;
          var initShowBranch = Math.max(initBranchOptCount, initDocLocCount) > 1;
          branchWrap.classList.toggle('d-none', !initShowBranch);
          branchWrap.classList.toggle('d-flex', initShowBranch);
        }
        if (modDateBar) modDateBar.classList.remove('ui-d-none');
        if (modDateErr) { modDateErr.classList.add('d-none'); modDateErr.textContent = ''; }
        patientSection.classList.add('ui-d-none');
        otherSection.classList.remove('ui-d-none');
        if (window._pendingBillingFilterFromUrl && ssrBillingCard.getAttribute('data-pending-only') === '1') {
          window._pendingBillingFilterFromUrl = false;
        }
        if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf();
        initBillingLedgerUi();
      } else {
        switchModule(activeModule);
      }
    })();
