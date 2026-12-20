(function () {
    'use strict';

    var dayOffset = 0;
    var branchReqSeq = 0;
    var timingsReqSeq = 0;
    var timingsAbortCtrl = null;
    var activeTimingsXhr = null;
    var zingResizeTimer = null;
    var userSelectedSlotPeriod = null;

    function getCurrentIstPeriod() {
      if (typeof window.uiGetCurrentIstPeriod === 'function') return window.uiGetCurrentIstPeriod();
      var hr = new Date().getHours();
      try {
        var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).formatToParts(new Date());
        var hPart = parts.find(function (p) { return p.type === 'hour'; });
        if (hPart) hr = parseInt(hPart.value, 10) % 24;
      } catch (e) {}
      if (hr < 12) return 'morning';
      if (hr < 17) return 'afternoon';
      return 'evening';
    }

    function applyPreferredSlotPeriod(host) {
      var targetHost = host || document.getElementById('AppointmentTimingsdiv');
      if (!targetHost || typeof window.uiFilterSlotPeriod !== 'function') return;
      var desired = userSelectedSlotPeriod;
      if (!desired) {
        var istPeriod = getCurrentIstPeriod();
        var istSec = qs('.ui-slot-section[data-slot-period="' + istPeriod + '"]', targetHost);
        if (istSec && Number(istSec.getAttribute('data-open') || 0) > 0) {
          desired = istPeriod;
        } else {
          var order = ['morning', 'afternoon', 'evening'];
          for (var i = 0; i < order.length; i++) {
            var sec = qs('.ui-slot-section[data-slot-period="' + order[i] + '"]', targetHost);
            if (sec && Number(sec.getAttribute('data-open') || 0) > 0) {
              desired = order[i];
              break;
            }
          }
          if (!desired) desired = 'all';
        }
      }
      var btn = qs('.ui-slot-filter[data-period="' + desired + '"]', targetHost);
      if (btn) window.uiFilterSlotPeriod(btn, desired);
    }

    function openQuickAddModal(opener) {
      if (typeof window.openUnifiedAddPatientModal === 'function') {
        window.openUnifiedAddPatientModal({
          mode: 'dashboard',
          opener: opener,
          onSuccess: function () {
            GetRecentActivity();
            refreshDashboardCounts();
            hydrateWeeklyChart(true);
          }
        });
        return;
      }
    }

    function parseJsonResponse(r, fallbackErr) {
      var ct = (r && r.headers && r.headers.get('content-type')) || '';
      if (!/application\/json/i.test(ct)) {
        return r.text().catch(function () { return ''; }).then(function () {
          var e = new Error(fallbackErr || 'Server returned an unexpected response. Please try again.');
          e.status = r ? r.status : 0;
          throw e;
        });
      }
      return r.json().catch(function () {
        var e = new Error(fallbackErr || 'Server returned an invalid JSON response. Please try again.');
        e.status = r ? r.status : 0;
        throw e;
      });
    }

    function resizeActivityChart() {
      // Inline SVG uses viewBox scaling, so resize only triggers on orientation/breakpoint label density if needed.
      if (lastChartData) renderSvgWeeklyChart(document.getElementById('chartDiv3'), lastChartData);
    }

    function scheduleActivityChartResize(delayMs) {
      clearTimeout(zingResizeTimer);
      zingResizeTimer = setTimeout(resizeActivityChart, typeof delayMs === 'number' ? delayMs : 220);
    }

    function qs(sel, root) { return (root || document).querySelector(sel); }
    function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

    function normalizePhoneDigits(raw) {
      var d = String(raw || '').replace(/\D/g, '');
      if (d.length === 12 && d.indexOf('91') === 0) d = d.slice(2);
      else if (d.length === 11 && d.indexOf('0') === 0) d = d.slice(1);
      else if (d.length > 10 && d.indexOf('91') === 0) d = d.slice(2);
      return d;
    }

    function parseDDMMYYYY(raw) {
      var m = String(raw || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (!m) return null;
      var day = parseInt(m[1], 10);
      var mon = parseInt(m[2], 10);
      var yr = parseInt(m[3], 10);
      if (mon < 1 || mon > 12 || day < 1 || day > 31 || yr < 1900 || yr > 2100) return null;
      var dt = new Date(yr, mon - 1, day);
      if (dt.getFullYear() !== yr || dt.getMonth() !== mon - 1 || dt.getDate() !== day) return null;
      return {
        date: dt,
        formatted: String(day).padStart(2, '0') + '/' + String(mon).padStart(2, '0') + '/' + yr
      };
    }

    function getSelectedAppointmentDate() {
      var active = qs('.selectedDayScrollItem');
      return (active && active.getAttribute('data-appointmentdate')) || '';
    }

    function fixZingChartRuler() {}

    var lastChartData = null;
    function escSvg(s) {
      return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }
    function renderSvgWeeklyChart(chartEl, data) {
      if (!chartEl || !data) return;
      var labels = data.labels, consults = data.consults, appts = data.appts, pats = data.pats;
      var maxVal = Math.max(5, Math.max.apply(null, consults.concat(appts, pats)) + 1);
      var stepY = Math.max(1, Math.ceil(maxVal / 5));
      var topY = stepY * 5;
      var w = 780, h = 300, pl = 40, pr = 16, pt = 14, pb = 42;
      var pw = w - pl - pr, ph = h - pt - pb;
      var groupW = pw / labels.length;
      var barW = Math.max(4, Math.min(11, (groupW - 8) / 3));
      var xStep = window.innerWidth < 640 ? 3 : (window.innerWidth < 992 ? 2 : 1);
      var parts = [];
      parts.push('<div class="ui-svg-chart-legend" role="list" aria-label="Chart legend">');
      parts.push('<span role="listitem"><i style="background:#0B6466;"></i>Consultations</span>');
      parts.push('<span role="listitem"><i style="background:#3E504D;"></i>Appointments</span>');
      parts.push('<span role="listitem"><i style="background:#D98A1A;"></i>New Patients</span>');
      parts.push('</div>');
      parts.push('<svg class="ui-svg-chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="300" role="img" aria-label="15-day clinic activity bar chart">');
      for (var yTick = 0; yTick <= topY; yTick += stepY) {
        var gy = pt + ph - (yTick / topY) * ph;
        parts.push('<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + gy.toFixed(1) + '" stroke="#E3EAE9" stroke-width="1"/>');
        parts.push('<text x="' + (pl - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#475B58" font-size="11">' + yTick + '</text>');
      }
      parts.push('<line x1="' + pl + '" y1="' + (pt + ph) + '" x2="' + (w - pr) + '" y2="' + (pt + ph) + '" stroke="#CBD7D5" stroke-width="1"/>');
      var series = [
        { vals: consults, color: '#0B6466', name: 'Consultations' },
        { vals: appts, color: '#3E504D', name: 'Appointments' },
        { vals: pats, color: '#D98A1A', name: 'New Patients' }
      ];
      for (var i = 0; i < labels.length; i++) {
        var gx = pl + i * groupW + (groupW - barW * 3 - 4) / 2;
        for (var s = 0; s < series.length; s++) {
          var v = series[s].vals[i] || 0;
          var bh = Math.max(0, (v / topY) * ph);
          var bx = gx + s * (barW + 2);
          var by = pt + ph - bh;
          parts.push('<rect x="' + bx.toFixed(1) + '" y="' + by.toFixed(1) + '" width="' + barW.toFixed(1) + '" height="' + bh.toFixed(1) + '" rx="2" fill="' + series[s].color + '"><title>' + escSvg(labels[i] + ' — ' + series[s].name + ': ' + v) + '</title></rect>');
        }
        if (i % xStep === 0 || i === labels.length - 1) {
          parts.push('<text x="' + (pl + i * groupW + groupW / 2).toFixed(1) + '" y="' + (h - 16) + '" text-anchor="middle" fill="#475B58" font-size="10.5">' + escSvg(labels[i]) + '</text>');
        }
      }
      parts.push('</svg>');
      chartEl.innerHTML = parts.join('');
    }

    function getSelectedBranchId() {
      var sel = document.getElementById('dashboardBranchFilter');
      return (sel && sel.value) ? String(sel.value) : 'all';
    }

    function branchQuerySuffix(hasExistingQuery) {
      var loc = getSelectedBranchId();
      if (!loc || loc === 'all') return '';
      return (hasExistingQuery ? '&' : '?') + 'locationId=' + encodeURIComponent(loc);
    }

    function refreshDashboardCounts() {
      var seq = branchReqSeq;
      var loc = getSelectedBranchId();
      if (window.uiRefreshDashboardKpis) {
        return window.uiRefreshDashboardKpis(loc);
      }
      return fetch('/api/dashboard/kpis?locationId=' + encodeURIComponent(loc), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (seq !== branchReqSeq || !d || !d.kpis) return;
          qsa('.todaysSchedule').forEach(function (el) { el.textContent = String(d.kpis.todayAppointments || 0); });
          qsa('.todayCheckInCount').forEach(function (el) { el.textContent = String(d.kpis.checkinsCount || 0); });
          var recEl = document.getElementById('recentActivityCount');
          if (recEl) recEl.textContent = String(d.kpis.activePatients || 0);
        }).catch(function () {});
    }

    function refreshDashboardSchedule() {
      var seq = branchReqSeq;
      var qsLoc = branchQuerySuffix(false);
      fetch('/home/todayappointments' + qsLoc, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then(function (html) {
          if (seq !== branchReqSeq) return;
          var host = document.getElementById('todayAppointment');
          if (host && html) {
            host.innerHTML = html;
            if (window.htmx) window.htmx.process(host);
            var schNode = host.querySelector('[data-schedule-count]');
            if (schNode) {
              var sCnt = schNode.getAttribute('data-schedule-count');
              if (sCnt !== null) qsa('.todaysSchedule').forEach(function (el) { el.textContent = String(sCnt); });
            }
          }
        }).catch(function () {
          if (seq !== branchReqSeq) return;
          if (window.uiShowError) window.uiShowError('Could not load Scheduled Appointments. Please try again.', refreshDashboardSchedule);
        });

      fetch('/home/todaycheckins' + qsLoc, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.text();
        })
        .then(function (html) {
          if (seq !== branchReqSeq) return;
          var host = document.getElementById('todayCheckin');
          if (host && html) {
            host.innerHTML = html;
            if (window.htmx) window.htmx.process(host);
            var chkNode = host.querySelector('[data-checkin-count]');
            if (chkNode) {
              var cCnt = chkNode.getAttribute('data-checkin-count');
              if (cCnt !== null) qsa('.todayCheckInCount').forEach(function (el) { el.textContent = String(cCnt); });
            }
          }
        }).catch(function () {
          if (seq !== branchReqSeq) return;
          if (window.uiShowError) window.uiShowError('Could not load Check Ins. Please try again.', refreshDashboardSchedule);
        });
    }

    function GetRecentActivity() {
      var seq = branchReqSeq;
      fetch('/home/getrecentactivity' + branchQuerySuffix(false), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          var hdr = r.headers.get('X-Active-Patients-Count');
          return r.ok ? r.text().then(function (html) { return { html: html, hdr: hdr }; }) : null;
        })
        .then(function (res) {
          if (seq !== branchReqSeq) return;
          var host = document.getElementById('recentActivity');
          if (host && res && res.html) {
            host.innerHTML = res.html;
            if (window.htmx) window.htmx.process(host);
            var tbl = host.querySelector('#recentActivityTable');
            var exact = (tbl && tbl.getAttribute('data-active-count')) || res.hdr;
            var cntEl = document.getElementById('recentActivityCount');
            if (cntEl) cntEl.textContent = exact != null ? String(exact) : String(host.querySelectorAll('tr.dashboardPatientDetail').length);
          }
        }).catch(function () {});
    }

    function GetAppointmentTimings(dateStr) {
      var seq = branchReqSeq;
      timingsReqSeq += 1;
      var myTimingsSeq = timingsReqSeq;
      if (timingsAbortCtrl) {
        try { timingsAbortCtrl.abort(); } catch (e) {}
      }
      if (activeTimingsXhr) {
        try { activeTimingsXhr.abort(); } catch (e) {}
        activeTimingsXhr = null;
      }
      timingsAbortCtrl = (typeof AbortController === 'function') ? new AbortController() : null;
      var dt = dateStr || getSelectedAppointmentDate();
      var fetchOpts = { credentials: 'same-origin', cache: 'no-store' };
      if (timingsAbortCtrl) fetchOpts.signal = timingsAbortCtrl.signal;
      fetch('/home/getappointmenttimings?date=' + encodeURIComponent(dt) + branchQuerySuffix(true), fetchOpts)
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (seq !== branchReqSeq || myTimingsSeq !== timingsReqSeq) return;
          var host = document.getElementById('AppointmentTimingsdiv');
          if (host && html) {
            host.innerHTML = html;
            if (window.htmx) window.htmx.process(host);
            applyPreferredSlotPeriod(host);
            syncBookNextSlotPreview(host);
          }
        }).catch(function (err) {
          if (err && err.name === 'AbortError') return;
        });
    }

    function refreshAllDashboardWidgets(forceStore) {
      branchReqSeq += 1;
      refreshDashboardCounts();
      refreshDashboardSchedule();
      GetRecentActivity();
      GetAppointmentTimings();
      hydrateWeeklyChart(Boolean(forceStore));
    }

    function loadDayStrip(nextOffset) {
      dayOffset = nextOffset;
      fetch('/home/getappointmentdays?start=' + encodeURIComponent(String(dayOffset)), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          var strip = qs('#appointmentDayScroll .DayScrollContainer');
          if (strip && html) {
            strip.innerHTML = html;
            if (window.htmx) window.htmx.process(strip);
            var firstDay = qs('.DayScrollItem', strip);
            if (firstDay) GetAppointmentTimings(firstDay.getAttribute('data-appointmentdate') || '');
          }
        }).catch(function () {});
    }

    function formatShortDate(d) {
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months[d.getMonth()] + ' ' + String(d.getDate()).padStart(2, '0');
    }

    function toDDMMYYYY(d) {
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }

    var weeklyTplPromise = null;
    function hydrateWeeklyChart() {
      var seq = branchReqSeq;
      var emptyBox = document.getElementById('chartDiv3Empty');
      var chartEl = document.getElementById('chartDiv3');
      if (!chartEl) return;

      var selLoc = getSelectedBranchId();
      if (!weeklyTplPromise) {
        weeklyTplPromise = fetch('/report/homeweekly2', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.json() : {}; })
          .catch(function () { return {}; });
      }
      Promise.all([
        weeklyTplPromise,
        fetch('/api/dashboard/activity?locationId=' + encodeURIComponent(selLoc), { credentials: 'same-origin', cache: 'no-store' }).then(function (r) { return r.ok ? r.json() : {}; }).catch(function () { return {}; })
      ]).then(function (pair) {
        if (seq !== branchReqSeq) return;
        var tpl = pair[0] || {};
        var activity = pair[1] || {};
        var today = new Date();
        try {
          var istStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          var parts = istStr.split('-');
          if (parts.length === 3) today = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        } catch (e) {}
        today.setHours(0, 0, 0, 0);
        var labels = [];
        var dayIndex = {};
        for (var i = 14; i >= 0; i--) {
          var d = new Date(today);
          d.setDate(today.getDate() - i);
          dayIndex[toDDMMYYYY(d)] = labels.length;
          labels.push(formatShortDate(d));
        }
        var consults = new Array(15).fill(0);
        var appts = new Array(15).fill(0);
        var pats = new Array(15).fill(0);

        (activity.consultations || []).forEach(function (c) {
          var idx = dayIndex[String(c.date || '').trim()];
          if (idx !== undefined) consults[idx] += 1;
        });
        (activity.appointments || []).forEach(function (a) {
          var idx = dayIndex[String(a.date || '').trim()];
          if (idx !== undefined) appts[idx] += 1;
        });
        (activity.patients || []).forEach(function (p) {
          var idx = dayIndex[String(p.addedDate || '').trim()];
          if (idx !== undefined) pats[idx] += 1;
        });

        var hasActivity = consults.concat(appts, pats).some(function (v) { return v > 0; });
        if (!hasActivity && !(activity.patients || []).length && !(activity.appointments || []).length && !(activity.consultations || []).length) {
          if (emptyBox) emptyBox.classList.remove('d-none');
          chartEl.classList.add('d-none');
          return;
        }
        if (emptyBox) emptyBox.classList.add('d-none');
        chartEl.classList.remove('d-none');

        lastChartData = { labels: labels, consults: consults, appts: appts, pats: pats };
        renderSvgWeeklyChart(chartEl, lastChartData);
      });
    }

    function applyNextFileNumberValue(val) {
      var str = String(val || '').replace(/"/g, '').trim();
      var fnInput = document.getElementById('fileNumber2');
      var prevEl = document.getElementById('prevfilenumber');
      if (fnInput && str && !fnInput.value.trim()) fnInput.placeholder = str;
      if (prevEl && str) {
        var num = parseInt(str, 10);
        prevEl.textContent = (!isNaN(num) && num > 1) ? ('Next file #: ' + str) : 'Auto-assigned on save';
      }
    }

    function loadNextFileNumber() {
      fetch('/home/getnextfilenumber', { credentials: 'same-origin' })
        .then(function (r) {
          var ct = (r && r.headers && r.headers.get('content-type')) || '';
          return (r.ok && /application\/json/i.test(ct)) ? r.json() : '';
        })
        .then(applyNextFileNumberValue)
        .catch(function () {});
    }

    function syncBookNextSlotPreview(host) {
      var btn = document.getElementById('homeBookNextSlotBtn');
      if (!btn) return;
      var targetHost = host || document.getElementById('AppointmentTimingsdiv');
      var wrap = targetHost ? qs('.ui-slots-wrap', targetHost) : null;
      var nextSlot = wrap ? (wrap.getAttribute('data-next-open-slot') || '') : '';
      if (!nextSlot && targetHost) {
        var firstEl = qs('.AppointmentTime.NoAppointment:not([data-past="true"]):not([data-blocked="true"])', targetHost);
        if (firstEl) nextSlot = firstEl.getAttribute('data-time') || '';
      }
      btn.setAttribute('data-next-open-slot', nextSlot);
      btn.textContent = nextSlot ? ('Book Next \u00B7 ' + nextSlot) : 'Book Next Slot';
    }

    function wireScheduleTabs() {
      var tabs = qsa('#tabs [role="tab"]');
      var panes = qsa('#myTabContent [role="tabpanel"]');
      tabs.forEach(function (tab) {
        tab.addEventListener('click', function (e) {
          e.preventDefault();
          var targetSel = tab.getAttribute('href');
          var url = tab.getAttribute('data-url');
          tabs.forEach(function (t) {
            var on = t === tab;
            t.classList.toggle('active', on);
            t.setAttribute('aria-selected', on ? 'true' : 'false');
          });
          panes.forEach(function (p) {
            var show = ('#' + p.id) === targetSel;
            p.classList.toggle('active', show);
            p.classList.toggle('show', show);
            p.classList.toggle('d-none', !show);
          });
          if (url && targetSel) {
            var paneLabel = url.indexOf('checkin') !== -1 ? 'Check Ins' : 'Appointments';
            fetch(url + branchQuerySuffix(url.indexOf('?') !== -1), { credentials: 'same-origin', cache: 'no-store' })
              .then(function (r) {
                if (!r.ok) throw new Error('HTTP ' + r.status);
                return r.text();
              })
              .then(function (html) {
                var target = qs(targetSel);
                if (target && html) {
                  target.innerHTML = html;
                  if (window.htmx) window.htmx.process(target);
                }
                if (window.uiClearError) window.uiClearError();
                if (window.uiSyncDashboardScheduleBadges) window.uiSyncDashboardScheduleBadges();
              }).catch(function () {
                var errMsg = 'Could not load ' + paneLabel + '. Please try again.';
                if (window.uiShowError) window.uiShowError(errMsg, function () { tab.click(); });
                var target = qs(targetSel);
                if (target) {
                  target.innerHTML = '<div class="p-3"><div class="alert alert-danger m-0 small d-flex align-items-center justify-content-between" role="alert"><span>' + errMsg + '</span><button type="button" class="btn btn-sm btn-outline-danger ml-2 js-pane-retry">Retry</button></div></div>';
                  var retryBtn = target.querySelector('.js-pane-retry');
                  if (retryBtn) retryBtn.addEventListener('click', function () { tab.click(); });
                }
              });
          }
        });
      });
    }

    function wireEvents() {
      var prevBtn = document.getElementById('dayPrevBtn');
      var nextBtn = document.getElementById('dayNextBtn');
      if (prevBtn) prevBtn.addEventListener('click', function () { loadDayStrip(dayOffset - 7); });
      if (nextBtn) nextBtn.addEventListener('click', function () { loadDayStrip(dayOffset + 7); });

      var bookNextBtn = document.getElementById('homeBookNextSlotBtn');
      if (bookNextBtn) {
        bookNextBtn.addEventListener('click', function () {
          var wrap = qs('#AppointmentTimingsdiv .ui-slots-wrap');
          var nextSlot = (bookNextBtn.getAttribute('data-next-open-slot') || (wrap && wrap.getAttribute('data-next-open-slot')) || '');
          var nextEl = nextSlot
            ? qs('#AppointmentTimingsdiv .AppointmentTime.NoAppointment[data-time="' + nextSlot.replace(/"/g, '') + '"]')
            : qs('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([data-blocked="true"])');
          if (!nextSlot && nextEl) nextSlot = nextEl.getAttribute('data-time') || '';
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({
              date: getSelectedAppointmentDate(),
              time: nextSlot || undefined,
              autoNext: nextSlot ? undefined : '1',
              anchorEl: nextEl || bookNextBtn
            });
          }
        });
      }

      var emptyAdd = document.getElementById('emptyChartAddBtn');
      if (emptyAdd) {
        emptyAdd.addEventListener('click', function (e) {
          openQuickAddModal(e.currentTarget);
        });
      }
      var homeNewBtn = document.getElementById('homeNewPatientBtn');
      if (homeNewBtn) {
        homeNewBtn.addEventListener('click', function (e) {
          openQuickAddModal(e.currentTarget);
        });
      }
      var recentNewBtn = document.getElementById('recentAddPatientBtn');
      if (recentNewBtn) {
        recentNewBtn.addEventListener('click', function (e) {
          openQuickAddModal(e.currentTarget);
        });
      }
      var timingsHostEl = document.getElementById('AppointmentTimingsdiv');
      if (timingsHostEl) {
        timingsHostEl.addEventListener('click', function (e) {
          var pBtn = e.target && e.target.closest ? e.target.closest('.ui-slot-filter[data-period]') : null;
          if (pBtn) {
            userSelectedSlotPeriod = pBtn.getAttribute('data-period') || 'all';
          }
        });
      }
      document.body.addEventListener('htmx:afterSwap', function (evt) {
        var tgt = evt && evt.detail && evt.detail.target;
        if (tgt && tgt.id === 'AppointmentTimingsdiv') {
          applyPreferredSlotPeriod(tgt);
          syncBookNextSlotPreview(tgt);
        }
      });
      var emptyBook = document.getElementById('emptyChartBookBtn');
      if (emptyBook) {
        emptyBook.addEventListener('click', function () {
          if (window.uiOpenQuickBook) window.uiOpenQuickBook({ date: getSelectedAppointmentDate() });
        });
      }

      var docBtn = document.getElementById('doctorsToggleBtn');
      var docDiv = document.getElementById('DoctorNameDiv');
      if (docBtn && docDiv) {
        docBtn.addEventListener('click', function () {
          var open = docDiv.classList.toggle('d-none') === false;
          docBtn.setAttribute('aria-expanded', open ? 'true' : 'false');
        });
      }

      document.addEventListener('dentagram:patient-added', function (ev) {
        GetRecentActivity();
        if (!ev || !ev.detail || !ev.detail.kpisFresh) refreshDashboardCounts();
        hydrateWeeklyChart(true);
      });

      var recentHost = document.getElementById('recentActivity');
      if (recentHost) {
        recentHost.addEventListener('click', function (e) {
          var checkinBtn = e.target && e.target.closest ? e.target.closest('.dashboardCheckin') : null;
          if (checkinBtn) {
            e.preventDefault();
            var pid = checkinBtn.getAttribute('data-id');
            if (!pid) return;
            fetch('/home/patientcheckin?patientID=' + encodeURIComponent(pid), {
              method: 'POST',
              credentials: 'same-origin',
              cache: 'no-store'
            })
              .then(function (r) {
                return r.text().then(function (txt) { return { ok: r.ok, resp: txt, resObj: r }; });
              })
              .then(function (wrap) {
                if (!wrap.ok) {
                  var chkErr = new Error(String(wrap.resp || '').trim() || (wrap.resObj && wrap.resObj.status >= 500 ? ('Server error (HTTP ' + wrap.resObj.status + '). Please try again.') : 'Could not check in patient.'));
                  chkErr.status = (wrap.resObj && wrap.resObj.status) || 400;
                  throw chkErr;
                }
                if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(wrap.resObj);
                refreshDashboardSchedule();
                if (window.uiNotify) {
                  window.uiNotify(String(wrap.resp).trim() === 'False' ? 'Patient is already checked in.' : 'Patient checked in.', 'success');
                }
              }).catch(function (err) {
                var msg = window.uiFormatFriendlyError
                  ? window.uiFormatFriendlyError(err, 'Could not check in patient.')
                  : ((err && err.message) || 'Could not check in patient.');
                if (window.uiNotify) window.uiNotify(msg, 'error');
              });
            return;
          }
          var apptBtn = e.target && e.target.closest ? e.target.closest('.dashboardAppointment') : null;
          if (apptBtn) {
            e.preventDefault();
            if (window.uiOpenQuickBook) {
              window.uiOpenQuickBook({
                patientId: apptBtn.getAttribute('data-id') || '',
                patientName: apptBtn.getAttribute('data-url') || '',
                date: getSelectedAppointmentDate()
              });
            }
          }
        });
      }

      var branchSel = document.getElementById('dashboardBranchFilter');
      var branchStoreKey = 'dentagram.branch:' + ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || 'default');
      if (branchSel) {
        branchSel.addEventListener('change', function () {
          try { window.sessionStorage.setItem(branchStoreKey, String(branchSel.value || 'all')); } catch (e) {}
          refreshAllDashboardWidgets(false);
        });
      }

      document.body.addEventListener('htmx:configRequest', function (evt) {
        var loc = getSelectedBranchId();
        if (loc && loc !== 'all' && evt.detail && evt.detail.parameters) {
          evt.detail.parameters.locationId = loc;
        }
      });

      document.body.addEventListener('htmx:beforeRequest', function (evt) {
        var det = evt.detail || {};
        var reqPath = (det.pathInfo && det.pathInfo.requestPath) || '';
        var tgt = det.target;
        var isTimings = /getappointmenttimings/i.test(reqPath) || (tgt && tgt.id === 'AppointmentTimingsdiv');
        if (!isTimings) return;
        if (timingsAbortCtrl) {
          try { timingsAbortCtrl.abort(); } catch (e) {}
          timingsAbortCtrl = null;
        }
        timingsReqSeq += 1;
        if (det.xhr) {
          det.xhr.__timingsSeq = timingsReqSeq;
          activeTimingsXhr = det.xhr;
        }
      });

      document.body.addEventListener('htmx:beforeSwap', function (evt) {
        var det = evt.detail || {};
        if (det.target && det.target.id === 'AppointmentTimingsdiv' && det.xhr && det.xhr.__timingsSeq && det.xhr.__timingsSeq !== timingsReqSeq) {
          det.shouldSwap = false;
        }
      });

      var dayStrip = document.getElementById('appointmentDayScroll');
      if (dayStrip) {
        dayStrip.addEventListener('htmx:configRequest', function (evt) {
          var loc = getSelectedBranchId();
          if (loc && loc !== 'all' && evt.detail && evt.detail.parameters) {
            evt.detail.parameters.locationId = loc;
          }
        });
      }

      document.addEventListener('dentagram:refresh', function (ev) {
        var src = ev && ev.detail && ev.detail.source;
        if (src === 'poll') {
          refreshDashboardCounts();
          return;
        }
        refreshAllDashboardWidgets(true);
      });

      document.addEventListener('dentagram:data-changed', function (ev) {
        if (ev && ev.detail && ev.detail.kpisFresh) return;
        if (!window.uiRefreshDashboardKpis) refreshDashboardCounts();
      });

      document.body.addEventListener('htmx:afterRequest', function (evt) {
        var path = (evt.detail && evt.detail.pathInfo && evt.detail.pathInfo.requestPath) || '';
        if (/patientcheckin|patientcheckout|todaycheckins|saveevent|deleteevent/i.test(path)) {
          var xhr = evt.detail && evt.detail.xhr;
          var hasHdr = false;
          try { hasHdr = Boolean(xhr && typeof xhr.getResponseHeader === 'function' && xhr.getResponseHeader('X-Dentagram-Kpis')); } catch (e) {}
          setTimeout(function () {
            if (!hasHdr) refreshDashboardCounts();
            hydrateWeeklyChart(true);
          }, 120);
        }
      });

      var sidebarToggle = document.getElementById('uiSidebarToggleBtn');
      if (sidebarToggle) {
        sidebarToggle.addEventListener('click', function () { scheduleActivityChartResize(240); });
      }
      var mainWrap = document.getElementById('main-content');
      if (mainWrap) {
        mainWrap.addEventListener('transitionend', function (ev) {
          if (!ev || /width|margin|padding|transform/i.test(String(ev.propertyName || ''))) {
            scheduleActivityChartResize(60);
          }
        });
      }
      var chartCard = document.getElementById('dailyCount');
      if (window.ResizeObserver && chartCard) {
        var lastChartWidth = chartCard.clientWidth;
        new window.ResizeObserver(function () {
          var nextW = chartCard.clientWidth;
          if (nextW && Math.abs(nextW - lastChartWidth) > 4) {
            lastChartWidth = nextW;
            scheduleActivityChartResize(120);
          }
        }).observe(chartCard);
      }

      if (window.MutationObserver && document.body) {
        new MutationObserver(fixZingChartRuler).observe(document.body, { childList: true });
      }
    }

    window.refreshDashboardCounts = refreshDashboardCounts;
    window.refreshDashboardSchedule = refreshDashboardSchedule;
    window.GetAppointmentTimings = GetAppointmentTimings;
    window.GetRecentActivity = GetRecentActivity;
    window.previousDate = function () { loadDayStrip(dayOffset - 7); };
    window.nextDate = function () { loadDayStrip(dayOffset + 7); };

    document.addEventListener('DOMContentLoaded', function () {
      wireScheduleTabs();
      wireEvents();
      syncBookNextSlotPreview();
      var restoredBranch = false;
      var branchSel = document.getElementById('dashboardBranchFilter');
      var branchStoreKey = 'dentagram.branch:' + ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || 'default');
      try {
        var savedBranch = window.sessionStorage.getItem(branchStoreKey);
        if (branchSel && savedBranch && savedBranch !== 'all' && Array.from(branchSel.options).some(function (o) { return o.value === savedBranch; })) {
          branchSel.value = savedBranch;
          restoredBranch = true;
          refreshAllDashboardWidgets(false);
        }
      } catch (e) {}
      if (!restoredBranch) {
        refreshDashboardCounts();
        hydrateWeeklyChart();
      }
      applyPreferredSlotPeriod();
      if (window.location.hash === '#quickAdd') {
        setTimeout(function () { openQuickAddModal(); }, 80);
      }
    });
  })();
