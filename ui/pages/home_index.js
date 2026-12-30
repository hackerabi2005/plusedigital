(function () {
    'use strict';

    var dayOffset = 0;
    var branchReqSeq = 0;
    var timingsReqSeq = 0;
    var timingsAbortCtrl = null;
    var activeTimingsXhr = null;
    var zingResizeTimer = null;
    var userSelectedSlotPeriod = null;

    function swapHtml(el, html) {
      if (!el) return;
      if (typeof window.uiSwapHtml === 'function') {
        window.uiSwapHtml(el, html);
      } else {
        el.innerHTML = html;
        if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
      }
    }

    function getDialCode() {
      var m = document.querySelector('meta[name="clinic-dial-code"]');
      var v = m && m.getAttribute('content') ? String(m.getAttribute('content')).replace(/\D/g, '') : '';
      return v || '91';
    }

    function isSingleKeyEnabled() {
      try {
        var raw = window.localStorage.getItem('dentagram_single_key_shortcuts');
        return raw !== 'false' && raw !== '0';
      } catch (e) {
        console.warn('Shortcut preference read failed:', e);
        return true;
      }
    }

    function getCurrentIstPeriod() {
      if (typeof window.uiGetCurrentIstPeriod === 'function') return window.uiGetCurrentIstPeriod();
      var hr = new Date().getHours();
      try {
        var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).formatToParts(new Date());
        var hPart = parts.find(function (p) { return p.type === 'hour'; });
        if (hPart) hr = parseInt(hPart.value, 10) % 24;
      } catch (e) {
        console.warn('IST hour format fallback:', e);
      }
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
            hydrateSummaryCards();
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
        var e = new Error(fallbackErr || 'Server returned an unexpected response. Please try again.');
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
      var dc = getDialCode();
      if (d.length === 10 + dc.length && d.indexOf(dc) === 0) d = d.slice(dc.length);
      else if (d.length === 11 && d.indexOf('0') === 0) d = d.slice(1);
      else if (d.length > 10 && d.indexOf(dc) === 0) d = d.slice(dc.length);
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
      parts.push('<span role="listitem"><i class="ui-bar-legend-dot--consult"></i>Consultations</span>');
      parts.push('<span role="listitem"><i class="ui-bar-legend-dot--appt"></i>Appointments</span>');
      parts.push('<span role="listitem"><i class="ui-bar-legend-dot--patient"></i>New Patients</span>');
      parts.push('</div>');
      parts.push('<svg class="ui-svg-chart" viewBox="0 0 ' + w + ' ' + h + '" width="100%" height="300" role="img" aria-label="15-day clinic activity bar chart">');
      for (var yTick = 0; yTick <= topY; yTick += stepY) {
        var gy = pt + ph - (yTick / topY) * ph;
        parts.push('<line x1="' + pl + '" y1="' + gy.toFixed(1) + '" x2="' + (w - pr) + '" y2="' + gy.toFixed(1) + '" stroke="#E3EAE9" stroke-width="1"/>');
        parts.push('<text x="' + (pl - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#475B58" font-size="12">' + yTick + '</text>');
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
          parts.push('<text x="' + (pl + i * groupW + groupW / 2).toFixed(1) + '" y="' + (h - 16) + '" text-anchor="middle" fill="#475B58" font-size="12">' + escSvg(labels[i]) + '</text>');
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
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh dashboard counts.', 'error');
        });
    }

    function getIstNowInfo() {
      var now = new Date();
      try {
        var parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Asia/Kolkata',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23'
        }).formatToParts(now);
        var map = {};
        parts.forEach(function (p) { if (p.type !== 'literal') map[p.type] = p.value; });
        var hh = Number(map.hour || 0);
        if (hh === 24) hh = 0;
        var mm = Number(map.minute || 0);
        return {
          dateDDMMYYYY: String(map.day || '01').padStart(2, '0') + '/' + String(map.month || '01').padStart(2, '0') + '/' + String(map.year || now.getFullYear()),
          nowMins: hh * 60 + mm
        };
      } catch (_e) {
        return {
          dateDDMMYYYY: toDDMMYYYY(now),
          nowMins: now.getHours() * 60 + now.getMinutes()
        };
      }
    }

    function parseTimeToMins(raw) {
      var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
      var m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
      if (m12) {
        var h = parseInt(m12[1], 10);
        var min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
        if (m12[3] === 'PM' && h < 12) h += 12;
        if (m12[3] === 'AM' && h === 12) h = 0;
        return h * 60 + min;
      }
      var m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
      if (m24) return parseInt(m24[1], 10) * 60 + parseInt(m24[2], 10);
      return null;
    }

    function getWaitMeta(mins) {
      if (mins === null || !Number.isFinite(mins)) return null;
      if (mins >= 35) return { cls: 'ui-badge-error', icon: 'fas fa-exclamation-triangle', label: mins + 'm wait' };
      if (mins >= 20) return { cls: 'ui-badge-warning', icon: 'far fa-clock', label: mins + 'm wait' };
      return { cls: 'ui-badge-neutral', icon: 'far fa-clock', label: mins === 0 ? 'Just in' : (mins + 'm') };
    }

    function syncLiveWaitBadges() {
      var info = getIstNowInfo();
      var cards = qsa('#todayCheckin .ui-checkin-card');
      var waits = [];
      cards.forEach(function (card) {
        var rawTime = card.getAttribute('data-checkin-time') || '';
        var rawDate = card.getAttribute('data-checkin-date') || '';
        if (rawDate && rawDate !== info.dateDDMMYYYY) return;
        var chkMins = parseTimeToMins(rawTime);
        if (chkMins === null) return;
        var diff = info.nowMins - chkMins;
        if (diff < 0 || diff > 720) return;
        waits.push(diff);
        var meta = getWaitMeta(diff);
        var pill = card.querySelector('.ui-wait-pill');
        if (!pill && meta) {
          var timeEl = card.querySelector('.ui-checkin-time');
          if (timeEl && timeEl.parentNode) {
            pill = document.createElement('span');
            pill.className = 'ui-badge ' + meta.cls + ' ui-text-xs ui-wait-pill tabular-nums';
            pill.setAttribute('title', 'Elapsed wait time');
            timeEl.parentNode.insertBefore(pill, timeEl);
          }
        }
        if (pill && meta) {
          pill.className = 'ui-badge ' + meta.cls + ' ui-text-xs ui-wait-pill tabular-nums';
          pill.setAttribute('data-wait-mins', String(diff));
          pill.innerHTML = '<i class="' + meta.icon + '" aria-hidden="true"></i> ' + escSvg(meta.label);
        }
      });

      var avg = waits.length ? Math.round(waits.reduce(function (a, b) { return a + b; }, 0) / waits.length) : null;
      var avgMeta = avg !== null ? getWaitMeta(avg) : null;
      var headerAvg = document.getElementById('todayQueueAvgWait');
      var listAvg = document.getElementById('uiAvgWaitPill');
      var listBar = document.getElementById('uiCheckinWaitBar');
      var listHost = qs('#todayCheckin .ui-checkin-list');
      if (listHost) listHost.setAttribute('data-avg-wait-mins', avg !== null ? String(avg) : '');
      if (avgMeta) {
        if (headerAvg) {
          headerAvg.className = 'ui-badge ' + avgMeta.cls + ' ui-text-xs tabular-nums';
          headerAvg.innerHTML = '<i class="' + avgMeta.icon + '" aria-hidden="true"></i> Avg wait ' + escSvg(String(avg)) + 'm';
        }
        if (listAvg) {
          listAvg.className = 'ui-badge ' + avgMeta.cls + ' ui-text-xs tabular-nums';
          listAvg.setAttribute('data-avg-wait-mins', String(avg));
          listAvg.innerHTML = '<i class="' + avgMeta.icon + '" aria-hidden="true"></i> Avg wait ' + escSvg(String(avg)) + 'm';
        }
        if (listBar) listBar.classList.remove('d-none');
      } else {
        if (headerAvg) headerAvg.classList.add('d-none');
        if (listBar) listBar.classList.add('d-none');
      }
    }

    function syncTodayQueueBreakdown() {
      var summaryEl = document.getElementById('todayQueueSummary');
      if (!summaryEl) return;
      var schNode = qs('#todayAppointment [data-queue-done]');
      if (!schNode) return;
      var done = Number(schNode.getAttribute('data-queue-done') || 0) || 0;
      var waiting = Number(schNode.getAttribute('data-queue-waiting') || 0) || 0;
      var upcoming = Number(schNode.getAttribute('data-queue-upcoming') || 0) || 0;
      summaryEl.textContent = done + ' done \u00B7 ' + waiting + ' waiting \u00B7 ' + upcoming + ' upcoming';
    }

    var waitTickInterval = null;
    function ensureWaitTickTimer() {
      if (waitTickInterval) return;
      waitTickInterval = setInterval(syncLiveWaitBadges, 60000);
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
            swapHtml(host, html);
            var schNode = host.querySelector('[data-schedule-count]');
            if (schNode) {
              var sCnt = schNode.getAttribute('data-schedule-count');
              if (sCnt !== null) qsa('.todaysSchedule').forEach(function (el) { el.textContent = String(sCnt); });
            }
            syncTodayQueueBreakdown();
            if (window.uiOfflineSchedule && typeof window.uiOfflineSchedule.syncFromDom === 'function') window.uiOfflineSchedule.syncFromDom();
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
            swapHtml(host, html);
            var chkNode = host.querySelector('[data-checkin-count]');
            if (chkNode) {
              var cCnt = chkNode.getAttribute('data-checkin-count');
              if (cCnt !== null) qsa('.todayCheckInCount').forEach(function (el) { el.textContent = String(cCnt); });
            }
            syncLiveWaitBadges();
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
            swapHtml(host, res.html);
            var tbl = host.querySelector('#recentActivityTable');
            var exact = (tbl && tbl.getAttribute('data-active-count')) || res.hdr;
            var cntEl = document.getElementById('recentActivityCount');
            if (cntEl) cntEl.textContent = exact != null ? String(exact) : String(host.querySelectorAll('tr.dashboardPatientDetail').length);
          }
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load recent patients.', 'error');
        });
    }

    function GetAppointmentTimings(dateStr) {
      var seq = branchReqSeq;
      timingsReqSeq += 1;
      var myTimingsSeq = timingsReqSeq;
      if (timingsAbortCtrl) {
        try { timingsAbortCtrl.abort(); } catch (e) { console.warn('Abort fetch:', e); }
      }
      if (activeTimingsXhr) {
        try { activeTimingsXhr.abort(); } catch (e) { console.warn('Abort XHR:', e); }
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
            swapHtml(host, html);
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
      loadDayStrip(dayOffset);
      hydrateWeeklyChart(Boolean(forceStore));
      hydrateSummaryCards();
    }

    function loadDayStrip(nextOffset) {
      dayOffset = nextOffset;
      fetch('/home/getappointmentdays?start=' + encodeURIComponent(String(dayOffset)), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          var strip = qs('#appointmentDayScroll .DayScrollContainer');
          if (strip && html) {
            swapHtml(strip, html);
            var firstDay = qs('.DayScrollItem', strip);
            if (firstDay) GetAppointmentTimings(firstDay.getAttribute('data-appointmentdate') || '');
          }
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load calendar days.', 'error');
        });
    }

    function formatShortDate(d) {
      var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
      return months[d.getMonth()] + ' ' + String(d.getDate()).padStart(2, '0');
    }

    function toDDMMYYYY(d) {
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }

    function hydrateWeeklyChart() {
      var seq = branchReqSeq;
      var emptyBox = document.getElementById('chartDiv3Empty');
      var chartEl = document.getElementById('chartDiv3');
      if (!chartEl) return;

      var selLoc = getSelectedBranchId();
      fetch('/api/dashboard/activity?locationId=' + encodeURIComponent(selLoc), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : {}; })
        .catch(function () { return {}; })
        .then(function (activity) {
        if (seq !== branchReqSeq) return;
        activity = activity || {};
        var today = new Date();
        try {
          var istStr = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          var parts = istStr.split('-');
          if (parts.length === 3) today = new Date(parseInt(parts[0], 10), parseInt(parts[1], 10) - 1, parseInt(parts[2], 10));
        } catch (e) {
          console.warn('IST today format fallback:', e);
        }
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
        .catch(function (err) {
          console.warn('Next file number load skipped:', err);
        });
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
                  swapHtml(target, html);
                  syncTodayQueueBreakdown();
                  syncLiveWaitBadges();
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

      var walkInBtn = document.getElementById('homeWalkInBtn');
      if (walkInBtn) {
        walkInBtn.addEventListener('click', function (e) {
          var opener = e.currentTarget;
          if (typeof window.openUnifiedAddPatientModal === 'function') {
            window.openUnifiedAddPatientModal({
              mode: 'walkin',
              opener: opener,
              onSuccess: function (newPt) {
                var pid = newPt && (newPt.id || newPt.patientId);
                if (!pid) {
                  refreshDashboardSchedule();
                  GetRecentActivity();
                  return;
                }
                fetch('/home/patientcheckin?patientID=' + encodeURIComponent(pid), {
                  method: 'POST',
                  credentials: 'same-origin',
                  cache: 'no-store'
                }).finally(function () {
                  if (window.uiNotify) window.uiNotify('Walk-in patient registered & checked into queue.', 'success');
                  refreshDashboardSchedule();
                  GetRecentActivity();
                  refreshDashboardCounts();
                  var chkTab = document.getElementById('tabTodayCheckin');
                  if (chkTab && !chkTab.classList.contains('active')) chkTab.click();
                });
              }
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
        } else if (tgt && (tgt.id === 'todayAppointment' || tgt.id === 'todayCheckin')) {
          syncTodayQueueBreakdown();
          syncLiveWaitBadges();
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
        hydrateSummaryCards();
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
                var chkTab = document.getElementById('tabTodayCheckin');
                if (chkTab && !chkTab.classList.contains('active')) chkTab.click();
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
            return;
          }
          var delPatBtn = e.target && e.target.closest ? e.target.closest('.dashboardDeletePatient') : null;
          if (delPatBtn) {
            e.preventDefault();
            var delPid = delPatBtn.getAttribute('data-id') || '';
            var delName = delPatBtn.getAttribute('data-name') || 'this patient';
            if (!delPid) return;
            var runDelPat = function () {
              delPatBtn.disabled = true;
              fetch('/patient/delete', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                cache: 'no-store',
                body: JSON.stringify({ patientId: delPid })
              })
                .then(function (r) {
                  if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
                  return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
                })
                .then(function (res) {
                  if (!res.ok || (res.data && res.data.ok === false)) {
                    throw new Error((res.data && res.data.error) || 'Could not delete patient.');
                  }
                  if (window.uiNotify) window.uiNotify('Patient "' + delName + '" deleted.', 'success');
                  if (window.dentagramSync) window.dentagramSync.notify('patients');
                  GetRecentActivity();
                  refreshDashboardSchedule();
                  GetAppointmentTimings();
                  hydrateWeeklyChart(true);
                  hydrateSummaryCards();
                })
                .catch(function (err) {
                  delPatBtn.disabled = false;
                  if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not delete patient.', 'error');
                });
            };
            if (typeof window.uiConfirm === 'function') {
              window.uiConfirm({
                title: 'Delete Patient',
                message: 'Permanently delete ' + delName + ' and all associated appointments, invoices, and notes?',
                confirmLabel: 'Delete',
                danger: true
              }).then(function (ok) { if (ok) runDelPat(); });
            } else {
              runDelPat();
            }
          }
        });
      }

      var branchSel = document.getElementById('dashboardBranchFilter');
      var branchStoreKey = 'dentagram.branch:' + ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || 'default');
      if (branchSel) {
        branchSel.addEventListener('change', function () {
          try { window.sessionStorage.setItem(branchStoreKey, String(branchSel.value || 'all')); } catch (e) { console.warn('sessionStorage save failed:', e); }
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
          try { timingsAbortCtrl.abort(); } catch (e) { console.warn('Abort fetch:', e); }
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
          try { hasHdr = Boolean(xhr && typeof xhr.getResponseHeader === 'function' && xhr.getResponseHeader('X-Dentagram-Kpis')); } catch (e) { console.warn('KPI header read failed:', e); }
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
    }

    window.refreshDashboardCounts = refreshDashboardCounts;
    window.refreshDashboardSchedule = refreshDashboardSchedule;
    window.GetAppointmentTimings = GetAppointmentTimings;
    window.GetRecentActivity = GetRecentActivity;
    window.previousDate = function () { loadDayStrip(dayOffset - 7); };
    window.nextDate = function () { loadDayStrip(dayOffset + 7); };

    function hydrateSummaryCards() {
      var loc = getSelectedBranchId();
      fetch('/api/dashboard/summary?locationId=' + encodeURIComponent(loc), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('HTTP ' + r.status);
          return r.json();
        })
        .then(function (sum) {
          if (!sum) return;
          renderGettingStartedCard(sum.onboarding);
          renderTriageStrip(sum);
          renderRecallCard(sum.recalls || [], sum.dialCode || getDialCode(), sum.recallCount);
        })
        .catch(function (err) {
          console.warn('Dashboard summary load failed:', err);
        });
    }

    function renderGettingStartedCard(ob) {
      if (!ob) return;
      var dismissed = false;
      try { dismissed = window.localStorage.getItem('dentagram_hide_getting_started') === '1'; } catch (e) { console.warn('Storage read failed:', e); }
      var existing = document.querySelector('.ui-getting-started');
      if (ob.allDone || dismissed) {
        if (existing) existing.classList.add('d-none');
        return;
      }
      var steps = [
        { key: 'timings', done: Boolean(ob.timingsConfigured), label: 'Set clinic timings', href: '/home/settings?tab=timings', btn: 'Configure' },
        { key: 'patient', done: Boolean(ob.hasPatients), label: 'Add first patient', action: 'new-patient', btn: 'Add Patient' },
        { key: 'appointment', done: Boolean(ob.hasAppointments), label: 'Book first visit', action: 'quick-book', btn: 'Book Slot' },
        { key: 'consultation', done: Boolean(ob.hasConsultations), label: 'Complete first consult', href: '/home/search', btn: 'Open Patients' },
        { key: 'invoice', done: Boolean(ob.hasInvoices), label: 'Create first invoice', href: '/report/reports?module=billing', btn: 'Billing' }
      ];
      var card = existing;
      if (!card) {
        var anchor = document.getElementById('dailyCount');
        var hostRow = anchor && anchor.closest ? anchor.closest('.row') : null;
        if (!hostRow || !hostRow.parentNode) return;
        card = document.createElement('section');
        card.id = 'homeGettingStartedCard';
        card.className = 'card ui-getting-started p-3 mb-3';
        card.setAttribute('aria-label', 'Getting started checklist');
        hostRow.parentNode.insertBefore(card, hostRow);
      }
      card.classList.remove('d-none');
      card.innerHTML =
        '<div class="d-flex flex-wrap align-items-center justify-content-between mb-2">' +
          '<div><strong id="gsHeading">Getting started</strong> <span class="badge badge-light border ml-1 tabular-nums">' + escSvg(ob.completedCount || 0) + '/' + escSvg(ob.totalSteps || 5) + ' done</span></div>' +
          '<button type="button" id="gsDismissBtn" class="btn btn-xs btn-outline-secondary js-gs-dismiss" aria-label="Dismiss getting started checklist">Dismiss</button>' +
        '</div>' +
        '<ul class="ui-getting-started-list">' +
          steps.map(function (st) {
            var ctrl = st.done
              ? '<span class="badge badge-success">&#10003; Done</span>'
              : (st.action
                  ? '<button type="button" class="btn btn-xs btn-outline-primary" data-ui-action="' + escSvg(st.action) + '">' + escSvg(st.btn) + '</button>'
                  : '<a href="' + escSvg(st.href) + '" class="btn btn-xs btn-outline-primary">' + escSvg(st.btn) + '</a>');
            return '<li class="ui-getting-started-item' + (st.done ? ' is-done' : '') + '" data-gs-step="' + escSvg(st.key) + '">' +
              '<span class="ui-getting-started-label">' + escSvg(st.label) + '</span>' + ctrl +
            '</li>';
          }).join('') +
        '</ul>';
    }

    function renderTriageStrip(sum) {
      var overdueLab = Math.max(0, Number((sum && sum.overdueLabCount) || 0));
      var expired = Math.max(0, Number((sum && sum.expiredCount) || 0));
      var expiringSoon = Math.max(0, Number((sum && sum.expiringSoonCount) || 0));
      var lowStock = Math.max(0, Number((sum && sum.lowStockCount) || 0));
      var dueRecalls = Math.max(0, Number(sum && sum.recallCount != null ? sum.recallCount : 0));
      var chips = [];
      if (overdueLab > 0) {
        chips.push('<a href="/lab/laboratory" class="ui-badge ui-badge-error tabular-nums text-decoration-none"><i class="fas fa-flask mr-1" aria-hidden="true"></i>Overdue Lab (' + escSvg(overdueLab) + ')</a>');
      }
      if (expired > 0) {
        chips.push('<a href="/inventory/index" class="ui-badge ui-badge-error tabular-nums text-decoration-none"><i class="fas fa-exclamation-triangle mr-1" aria-hidden="true"></i>Expired Stock (' + escSvg(expired) + ')</a>');
      }
      if (expiringSoon > 0) {
        chips.push('<a href="/inventory/index" class="ui-badge ui-badge-warning tabular-nums text-decoration-none"><i class="far fa-clock mr-1" aria-hidden="true"></i>Expiring Soon (' + escSvg(expiringSoon) + ')</a>');
      }
      if (lowStock > 0) {
        chips.push('<a href="/inventory/index" class="ui-badge ui-badge-warning tabular-nums text-decoration-none"><i class="fas fa-boxes mr-1" aria-hidden="true"></i>Low Stock (' + escSvg(lowStock) + ')</a>');
      }
      if (dueRecalls > 0) {
        chips.push('<a href="/report/reports?module=followups" class="ui-badge ui-badge-info tabular-nums text-decoration-none"><i class="fas fa-calendar-check mr-1" aria-hidden="true"></i>Due Recalls (' + escSvg(dueRecalls) + ')</a>');
      }
      var strip = document.getElementById('homeTriageStrip');
      if (!chips.length) {
        if (strip) {
          strip.classList.add('d-none');
          strip.innerHTML = '';
        }
        return;
      }
      if (!strip) {
        var chartAnchor = document.getElementById('dailyCount');
        var chartRow = chartAnchor && chartAnchor.closest ? chartAnchor.closest('.row') : null;
        var hostParent = (chartRow && chartRow.parentNode) || null;
        strip = document.createElement('section');
        strip.id = 'homeTriageStrip';
        strip.className = 'card mb-3 px-3 py-2';
        strip.setAttribute('aria-label', 'Clinic triage alerts');
        if (hostParent && chartRow) {
          hostParent.insertBefore(strip, chartRow);
        } else {
          var anchor = document.getElementById('dentagramDashboardKpis') || document.getElementById('divalertApptNotification');
          if (!anchor || !anchor.parentNode) return;
          anchor.parentNode.insertBefore(strip, anchor.nextSibling);
        }
      }
      strip.classList.remove('d-none');
      strip.innerHTML =
        '<div class="d-flex flex-wrap align-items-center ui-gap-2">' +
          '<span class="small text-muted font-weight-semibold mr-1">Needs attention</span>' +
          chips.join('') +
        '</div>';
    }

    function renderRecallCard(recalls, dialCode, totalCount) {
      var list = Array.isArray(recalls) ? recalls : [];
      var recallTotal = (typeof totalCount === 'number' && isFinite(totalCount) && totalCount >= 0) ? totalCount : list.length;
      var card = document.querySelector('.ui-recall-card');
      if (!card) {
        if (!list.length && !recallTotal) return;
        var recentPanel = document.getElementById('recentActivityPanel');
        if (!recentPanel || !recentPanel.parentNode) return;
        card = document.createElement('div');
        card.className = 'card mt-3 ui-recall-card';
        recentPanel.parentNode.appendChild(card);
      }
      var countEl = document.getElementById('homeRecallCount');
      var listHost = document.getElementById('homeRecallList');
      if (countEl) countEl.textContent = String(recallTotal);
      if (!list.length) {
        if (listHost) {
          listHost.innerHTML = '<div class="small text-muted">No overdue or upcoming recalls right now.</div>';
          return;
        }
        card.innerHTML =
          '<div class="card-header py-2 px-3 d-flex align-items-center justify-content-between"><div class="cardHeadingText mb-0">Patients due for recall</div><span id="homeRecallCount" class="badge badge-light border tabular-nums">' + escSvg(recallTotal) + '</span></div>' +
          '<div id="homeRecallList" class="p-3 small text-muted">No overdue or upcoming recalls right now.</div>';
        return;
      }
      var dc = String(dialCode || '').replace(/\D/g, '') || getDialCode();
      var clinic = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
      var rowsHtml = list.slice(0, 5).map(function (r) {
        var mob = String(r.mobile || '').replace(/\D/g, '');
        var waPhone = mob.length === 10 ? (dc + mob) : mob;
        var msg = 'Hello ' + (r.patientName || 'Patient') + ', friendly reminder for your dental follow-up at ' + clinic + (r.followupDisplay ? (' (' + r.followupDisplay + ')') : '') + '.';
        var waAction = waPhone.length >= 7
          ? '<a href="https://wa.me/' + encodeURIComponent(waPhone) + '?text=' + encodeURIComponent(msg) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success" data-ui-event="recall_wa"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>Recall</a>'
          : '<button type="button" class="btn btn-xs btn-outline-secondary" disabled title="No phone number">No #</button>';
        return '<li class="list-group-item py-2 px-3 d-flex align-items-center justify-content-between ui-gap-2">' +
          '<div class="small text-truncate"><a href="/patient/detail?patientid=' + encodeURIComponent(r.patientId) + '"><strong>' + escSvg(r.patientName || 'Patient') + '</strong></a><div class="text-muted tabular-nums">' + escSvg(r.followupDisplay || r.followupDate || '') + '</div></div>' +
          waAction +
        '</li>';
      }).join('');
      if (listHost) {
        listHost.innerHTML = '<ul class="list-group list-group-flush">' + rowsHtml + '</ul>';
        return;
      }
      card.innerHTML =
        '<div class="card-header py-2 px-3 d-flex align-items-center justify-content-between">' +
          '<div class="cardHeadingText mb-0">Patients due for recall</div>' +
          '<a href="/patientconnect/index" class="small">View all</a>' +
        '</div>' +
        '<ul class="list-group list-group-flush">' + rowsHtml + '</ul>';
    }

    function wireQueueKeyboardNav() {
      var focusedIdx = -1;
      function getQueueRows() {
        var activePane = qs('#myTabContent .tab-pane.active') || document.getElementById('recentActivity');
        if (!activePane) return [];
        var rows = qsa('tr, .ui-queue-row, li.list-group-item', activePane).filter(function (el) {
          return el.offsetParent !== null && el.querySelector('a, button');
        });
        return rows;
      }
      function focusRowAt(idx) {
        var rows = getQueueRows();
        if (!rows.length) return;
        rows.forEach(function (r) { r.classList.remove('is-kbd-focused'); });
        if (idx < 0) idx = 0;
        if (idx >= rows.length) idx = rows.length - 1;
        focusedIdx = idx;
        var row = rows[focusedIdx];
        row.classList.add('is-kbd-focused');
        row.setAttribute('tabindex', '-1');
        if (typeof row.focus === 'function') row.focus();
        if (typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
      }
      document.addEventListener('keydown', function (e) {
        if (!isSingleKeyEnabled()) return;
        if (e.ctrlKey || e.altKey || e.metaKey) return;
        var tgt = e.target;
        if (tgt && (/^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName) || tgt.isContentEditable)) return;
        if (document.querySelector('.ui-modal-backdrop.is-open, .ui-modal-backdrop[data-ui-modal="open"], #uiCmdPalette.is-open')) return;
        if (e.key === 'j') {
          e.preventDefault();
          focusRowAt(focusedIdx + 1);
        } else if (e.key === 'k') {
          e.preventDefault();
          focusRowAt(focusedIdx <= 0 ? 0 : focusedIdx - 1);
        } else if (e.key === 'Enter' && focusedIdx >= 0) {
          var rowsE = getQueueRows();
          var rE = rowsE[focusedIdx];
          if (!rE) return;
          var primaryLink = rE.querySelector('a[href*="/dental/consultation"], a[href*="/patient/detail"], .btn-primary');
          if (primaryLink && e.target === rE) {
            e.preventDefault();
            primaryLink.click();
          }
        } else if (e.key === 'c' && focusedIdx >= 0) {
          var rowsC = getQueueRows();
          var rC = rowsC[focusedIdx];
          if (!rC) return;
          var chk = rC.querySelector('.dashboardCheckin, .ui-slot-pill[data-next-status], .al-btn-checkin, button[hx-post*="checkin"], button[hx-post*="appointmentstatus"]');
          if (chk) {
            e.preventDefault();
            chk.click();
          }
        }
      });
    }

    document.addEventListener('click', function (e) {
      var dismissBtn = e.target && e.target.closest ? e.target.closest('#gsDismissBtn, .js-gs-dismiss') : null;
      if (dismissBtn) {
        try { window.localStorage.setItem('dentagram_hide_getting_started', '1'); } catch (err) { console.warn('Storage save failed:', err); }
        var card = dismissBtn.closest('.ui-getting-started');
        if (card) card.classList.add('d-none');
        return;
      }
      var pill = e.target && e.target.closest ? e.target.closest('.ui-slot-pill[data-next-status], .ui-status-stepper [data-next-status]') : null;
      if (pill && !pill.getAttribute('hx-post')) {
        var apptId = pill.getAttribute('data-appointmentid') || pill.getAttribute('data-id') || '';
        var nextSt = pill.getAttribute('data-next-status') || '';
        if (!apptId || !nextSt) return;
        pill.disabled = true;
        fetch('/home/appointmentstatus', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ id: apptId, status: nextSt })
        })
          .then(function (r) {
            if (!r.ok) throw new Error('Could not update status (HTTP ' + r.status + ').');
            if (window.uiApplyKpisFromResponse) window.uiApplyKpisFromResponse(r);
            return r.json().catch(function () { return {}; });
          })
          .then(function () {
            if (window.uiNotify) window.uiNotify('Marked ' + nextSt + '.', 'success');
            refreshDashboardSchedule();
            GetAppointmentTimings();
          })
          .catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update status.', 'error');
          })
          .finally(function () { pill.disabled = false; });
      }
    });

    document.addEventListener('DOMContentLoaded', function () {
      wireScheduleTabs();
      wireEvents();
      wireQueueKeyboardNav();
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
      } catch (e) {
        console.warn('sessionStorage read failed:', e);
      }
      if (!restoredBranch) {
        if (!document.getElementById('dentagramDashboardKpis')) refreshDashboardCounts();
        hydrateWeeklyChart();
      }
      hydrateSummaryCards();
      applyPreferredSlotPeriod();
      syncTodayQueueBreakdown();
      syncLiveWaitBadges();
      ensureWaitTickTimer();
      if (window.location.hash === '#quickAdd') {
        setTimeout(function () { openQuickAddModal(); }, 80);
      }
    });
  })();
