/* ui/flows/40-quick-book.js — Quick-Book modal & anchored popover, slot calculations, time picker, day cards & booked slot popovers */

import { clearFieldError, coreState, escHtml, fetchPatientsList, formatDisplayDateShort, formatFriendlyError, getClinicDialCode, normalizePhoneDigits, parseDatePartsUi, parseFlexibleDate, parseJsonResponse, recordUiWarning, scorePatientWasm, setFieldError, showErrorBanner, showToast, uiBuildWaUrl, uiFetch, uiSwapHtml, uiTrack } from './00-core.js';
import { applyKpisFromResponse, getDashboardBranchId, notifyDataChanged, refreshDashboardKpis } from './10-sync.js';
import { openConfirmModal, showWaitlistMatchBanner } from './80-shell.js';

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
  Promise.all([
    window.fetch('/patient/getmedicalconditionlist?patientid=' + encodeURIComponent(patientId), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return []; }) : []; }).catch(function () { return []; }),
    fetchPatientsList().catch(function () { return []; })
  ])
    .then(function (pair) {
      var items = Array.isArray(pair[0]) ? pair[0] : [];
      var pts = Array.isArray(pair[1]) ? pair[1] : [];
      var p = pts.find(function (x) { return String(x.id) === String(patientId); });
      var names = items.map(function (c) {
        return typeof c === 'string' ? c : (c.name || c.conditionName || c.title || '');
      }).filter(Boolean);
      if (p) {
        [p.allergies, p.medicalHistory].forEach(function (field) {
          var s = String(field || '').trim();
          if (s && !/^none$/i.test(s)) {
            s.split(/[,;]+/).forEach(function (part) {
              var clean = part.trim();
              if (clean && !/^none$/i.test(clean) && names.indexOf(clean) === -1) names.push(clean);
            });
          }
        });
      }
      if (!names.length) {
        safetyEl.className = 'ui-alert ui-alert-success mb-3';
        safetyEl.textContent = 'Safety Summary: No recorded medical allergies or alerts.';
      } else {
        safetyEl.className = 'ui-alert ui-alert-error mb-3';
        safetyEl.textContent = 'Medical Alerts: ' + names.join(', ');
      }
    })
    .catch(function () {
      safetyEl.className = 'ui-alert ui-alert-info mb-3';
      safetyEl.textContent = 'Safety Summary: Unable to load medical alerts.';
    });
}


export function refreshActiveScheduleViews(bookedDate) {
  var loc = getDashboardBranchId();
  var locQs = loc && loc !== 'all' ? ('locationId=' + encodeURIComponent(loc)) : '';
  var todayEl = document.getElementById('todayAppointment');
  if (todayEl) {
    window.fetch('/home/todayappointments' + (locQs ? '?' + locQs : ''), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('Could not load today\'s appointments (HTTP ' + r.status + ').');
        return r.text();
      })
      .then(function (html) {
        if (html) {
          uiSwapHtml(todayEl, html);
          var countMatch = html.match(/Scheduled Appointments \((\d+)\)/);
          if (countMatch) {
            document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = countMatch[1]; });
          }
        }
      })
      .catch(function (err) {
        showErrorBanner(formatFriendlyError(err, 'Could not load today\'s appointments. Please try again.'), function () {
          refreshActiveScheduleViews(bookedDate);
        });
      });
  }
  var checkinEl = document.getElementById('todayCheckin');
  if (checkinEl) {
    window.fetch('/home/todaycheckins' + (locQs ? '?' + locQs : ''), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('Could not load today\'s check-ins (HTTP ' + r.status + ').');
        return r.text();
      })
      .then(function (html) {
        if (html) {
          uiSwapHtml(checkinEl, html);
        }
      })
      .catch(function (err) {
        showErrorBanner(formatFriendlyError(err, 'Could not load today\'s check-ins. Please try again.'), function () {
          refreshActiveScheduleViews(bookedDate);
        });
      });
  }
  var timingsEl = document.getElementById('AppointmentTimingsdiv');
  if (timingsEl) {
    var activeCard = document.querySelector('#appointmentDayScroll .selectedDayScrollItem, #appointmentDayScroll .DayScrollItem.active');
    var activeDate = (activeCard && activeCard.getAttribute('data-appointmentdate')) || bookedDate || '';
    var tParams = [];
    if (activeDate) tParams.push('date=' + encodeURIComponent(activeDate));
    if (locQs) tParams.push(locQs);
    uiFetch('/home/getappointmenttimings' + (tParams.length ? '?' + tParams.join('&') : ''), { cache: 'no-store', silent: true })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        if (html) {
          uiSwapHtml(timingsEl, html);
        }
      })
      .catch(function (err) { recordUiWarning('refreshTimings', err); });
  }
  var recentEl = document.getElementById('recentActivity');
  if (recentEl) {
    uiFetch('/home/getrecentactivity' + (locQs ? '?' + locQs : ''), { cache: 'no-store', silent: true })
      .then(function (r) {
        var hdrCount = r.headers.get('X-Active-Patients-Count');
        return r.text().then(function (html) { return { html: html, hdrCount: hdrCount }; });
      })
      .then(function (res) {
        if (res && res.html) {
          uiSwapHtml(recentEl, res.html);
          var tbl = recentEl.querySelector('#recentActivityTable');
          var exact = (tbl && tbl.getAttribute('data-active-count')) || res.hdrCount;
          var cntEl = document.getElementById('recentActivityCount');
          if (cntEl) {
            cntEl.textContent = exact != null ? String(exact) : String(recentEl.querySelectorAll('tr.dashboardPatientDetail').length);
          }
        }
      })
      .catch(function (err) { recordUiWarning('refreshRecentActivity', err); });
  }
  if (typeof window.GetTimelineView === 'function') {
    try { window.GetTimelineView(window.flagA || 1); } catch (e) { recordUiWarning('GetTimelineView', e); }
  }
  if (typeof window.GetBillingDetail === 'function') {
    try { window.GetBillingDetail(); } catch (e) { recordUiWarning('GetBillingDetail', e); }
  }
  if (window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0 && typeof window.loadAppointments === 'function') {
    try { window.loadAppointments(); } catch (e) { recordUiWarning('loadAppointments', e); }
  } else {
    var listContainer = document.getElementById('AppointmentListContainer') || document.getElementById('AppointmentList');
    if (listContainer && window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0) {
      uiFetch('/home/appointmentlist?partial=true', { cache: 'no-store', silent: true })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          if (html) {
            uiSwapHtml(listContainer, html);
          }
        })
        .catch(function (err) { recordUiWarning('refreshAppointmentList', err); });
    }
  }
  if ((Date.now() - coreState.lastKpiHeaderAppliedAt) >= 1000) refreshDashboardKpis(loc);
}

var DEFAULT_CLINIC_TIMINGS = [
  { id: 1, day: 'Monday to Saturday', slot1: '09:00 AM - 01:00 PM', slot2: '04:00 PM - 08:30 PM', slotDuration: '15 Mins', status: 'Open' },
  { id: 2, day: 'Sunday', slot1: '10:00 AM - 01:00 PM (Prior Appointment Only)', slot2: 'Closed', slotDuration: '30 Mins', status: 'Half Day' }
];

function parseTime12h(raw) {
  var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
  var m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
  if (m12) {
    var h = parseInt(m12[1], 10);
    var min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
    if (h < 1) h = 12;
    if (h > 12) h = ((h - 1) % 12) + 1;
    return {
      hour: h,
      minute: min,
      period: m12[3],
      label: String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') + ' ' + m12[3]
    };
  }
  var m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
  if (m24) {
    var h24 = parseInt(m24[1], 10);
    var min24 = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
    var per = h24 >= 12 ? 'PM' : 'AM';
    var h12 = h24 % 12 || 12;
    return {
      hour: h12,
      minute: min24,
      period: per,
      label: String(h12).padStart(2, '0') + ':' + String(min24).padStart(2, '0') + ' ' + per
    };
  }
  return { hour: 9, minute: 0, period: 'AM', label: '09:00 AM' };
}

export function formatTime12hClient(raw) {
  return parseTime12h(raw).label;
}

function parseTimeRangeMins(rangeStr) {
  var s = String(rangeStr || '').trim();
  if (!s || /^closed$/i.test(s)) return null;
  var m = s.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[\-\u2013\u2014to]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
  if (!m) return null;
  var a = parseTime12h(m[1]);
  var b = parseTime12h(m[2]);
  var aMin = ((a.hour % 12) + (a.period === 'PM' ? 12 : 0)) * 60 + a.minute;
  var bMin = ((b.hour % 12) + (b.period === 'PM' ? 12 : 0)) * 60 + b.minute;
  if (bMin <= aMin) return null;
  return { start: aMin, end: bMin };
}

export function buildClinicSlotsForDateClient(dateStr, timingsOverride) {
  var list = (Array.isArray(timingsOverride) && timingsOverride.length)
    ? timingsOverride
    : (Array.isArray(window.__CLINIC_TIMINGS__) && window.__CLINIC_TIMINGS__.length
      ? window.__CLINIC_TIMINGS__
      : DEFAULT_CLINIC_TIMINGS);
  var pDate = parseDatePartsUi(dateStr);
  var dow = 1;
  if (pDate) {
    var dt = new Date(pDate.y, pDate.m - 1, pDate.d);
    if (!isNaN(dt.getTime())) dow = dt.getDay();
  } else {
    dow = new Date().getDay();
  }
  var DOW_MAP = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
  function timingMatchesDow(dayLabel, targetDow) {
    var raw = String(dayLabel || '').trim().toLowerCase();
    if (!raw) return false;
    if (raw.indexOf('all') !== -1 || raw.indexOf('daily') !== -1 || raw.indexOf('every') !== -1) return true;
    var rangeM = raw.match(/(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\s*(?:-|–|—|to)\s*(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*/);
    if (rangeM) {
      var s = DOW_MAP[rangeM[1]];
      var e = DOW_MAP[rangeM[2]];
      if (s !== undefined && e !== undefined) {
        return s <= e ? (targetDow >= s && targetDow <= e) : (targetDow >= s || targetDow <= e);
      }
    }
    var toks = raw.match(/\b(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)\b/g);
    if (toks) {
      for (var ti = 0; ti < toks.length; ti++) {
        if (DOW_MAP[toks[ti]] === targetDow) return true;
      }
    }
    return false;
  }
  var matched = null;
  for (var i = 0; i < list.length; i++) {
    var row = list[i];
    if (!row) continue;
    if (timingMatchesDow(row.day, dow)) { matched = row; break; }
  }
  if (!matched) matched = list[0] || DEFAULT_CLINIC_TIMINGS[0];
  var statusTxt = String(matched.status || 'Open').toLowerCase();
  var stepMatch = String(matched.slotDuration || '15').match(/\d+/);
  var step = stepMatch ? Math.max(5, Math.min(120, parseInt(stepMatch[0], 10))) : 15;
  var morning = [];
  var afternoon = [];
  var evening = [];
  var all = [];
  var minStart = 9 * 60;
  var maxEnd = 20 * 60 + 30;
  if (statusTxt !== 'closed') {
    var ranges = [];
    var r1 = parseTimeRangeMins(matched.slot1);
    var r2 = parseTimeRangeMins(matched.slot2);
    if (r1) ranges.push(r1);
    if (r2) ranges.push(r2);
    if (!ranges.length) ranges.push({ start: 9 * 60, end: 13 * 60 }, { start: 16 * 60, end: 20 * 60 + 30 });
    minStart = ranges[0].start;
    maxEnd = ranges[ranges.length - 1].end;
    var seen = {};
    ranges.forEach(function (rg) {
      if (rg.start < minStart) minStart = rg.start;
      if (rg.end > maxEnd) maxEnd = rg.end;
      for (var m = rg.start; m < rg.end; m += step) {
        var hh = Math.floor(m / 60);
        var mm = m % 60;
        var per = hh >= 12 ? 'PM' : 'AM';
        var h12 = hh % 12 || 12;
        var lbl = String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' ' + per;
        if (seen[lbl]) continue;
        seen[lbl] = true;
        all.push(lbl);
        if (m < 12 * 60) morning.push(lbl);
        else if (m < 17 * 60) afternoon.push(lbl);
        else evening.push(lbl);
      }
    });
  }
  return { morning: morning, afternoon: afternoon, evening: evening, all: all, step: step, minStart: minStart, maxEnd: maxEnd, closed: statusTxt === 'closed' };
}

function buildCustomScrollableTimePicker(hostEl, timeInput, dateInput, initialBooked, opts) {
  if (!hostEl || !timeInput) return;
  var pickerOpts = opts || {};
  var locSelect = pickerOpts.locSelect || null;
  var currentEventId = String(pickerOpts.eventId || '0');
  var conflictEl = pickerOpts.conflictEl || null;
  var isTodayDate = Boolean(pickerOpts.isToday);
  var nowMinsIST = (pickerOpts.nowMinutesIST !== undefined && pickerOpts.nowMinutesIST !== null) ? Number(pickerOpts.nowMinutesIST) : -1;
  var pastSet = new Set((Array.isArray(pickerOpts.pastTimes) ? pickerOpts.pastTimes : []).map(function (t) { return parseTime12h(t).label; }));
  var bookedDetails = Array.isArray(pickerOpts.bookedDetails) ? pickerOpts.bookedDetails.slice() : [];
  var bookedSet = new Set((Array.isArray(initialBooked) ? initialBooked : []).map(function (t) { return parseTime12h(t).label; }));
  var blockedSlots = Array.isArray(pickerOpts.blockedSlots) ? pickerOpts.blockedSlots.slice() : [];
  var blockedSet = new Set((Array.isArray(pickerOpts.blockedTimes) ? pickerOpts.blockedTimes : []).map(function (t) { return parseTime12h(t).label; }));

  function toMins24(tp) {
    var h = tp.hour % 12;
    if (tp.period === 'PM') h += 12;
    return h * 60 + tp.minute;
  }

  var initialTimeLabel = parseTime12h(timeInput.value || '09:00 AM').label;

  function isSlotPast(slotLabel) {
    if (!isTodayDate) return false;
    if (currentEventId !== '0' && slotLabel === initialTimeLabel) return false;
    if (pastSet.has(slotLabel)) return true;
    if (nowMinsIST >= 0) return toMins24(parseTime12h(slotLabel)) < nowMinsIST;
    return false;
  }

  function getBlockedSlotFor(slotLabel) {
    var activeLoc = (locSelect && locSelect.value) || '';
    var mins = toMins24(parseTime12h(slotLabel));
    for (var i = 0; i < blockedSlots.length; i++) {
      var b = blockedSlots[i];
      if (!b) continue;
      if (activeLoc && b.locationId && String(b.locationId) !== String(activeLoc)) continue;
      var hasRange = b.startMins !== undefined && b.startMins !== null && b.endMins !== undefined && b.endMins !== null && Number.isFinite(Number(b.startMins)) && Number.isFinite(Number(b.endMins));
      var inRange = hasRange
        ? (mins >= Number(b.startMins) && mins < Number(b.endMins))
        : (b.startTime ? parseTime12h(b.startTime).label === slotLabel : false);
      if (inRange) {
        return {
          reason: String(b.reason || b.title || 'Blocked slot').trim() || 'Blocked slot',
          startTime: b.startTime ? parseTime12h(b.startTime).label : '',
          endTime: b.endTime ? parseTime12h(b.endTime).label : ''
        };
      }
    }
    if (blockedSet.has(slotLabel)) {
      return { reason: 'Blocked slot', startTime: '', endTime: '' };
    }
    return null;
  }

  var current = parseTime12h(timeInput.value || '09:00 AM');
  function periodForTime(tp) {
    var mins = toMins24(tp);
    if (mins < 12 * 60) return 'morning';
    if (mins < 17 * 60) return 'afternoon';
    return 'evening';
  }
  var activePeriodTab = periodForTime(current);

  function getSlotsModel() {
    var dVal = (dateInput && dateInput.value || '').trim();
    return buildClinicSlotsForDateClient(dVal);
  }

  uiSwapHtml(hostEl, 
    '<div class="ui-qb-slot-panel">' +
      '<div class="ui-qb-slot-head">' +
        '<div class="ui-qb-period-pills" role="tablist" aria-label="Time slot period">' +
          '<button type="button" class="ui-qb-period-pill" data-tp-tab="morning" role="tab">Morning</button>' +
          '<button type="button" class="ui-qb-period-pill" data-tp-tab="afternoon" role="tab">Afternoon</button>' +
          '<button type="button" class="ui-qb-period-pill" data-tp-tab="evening" role="tab">Evening</button>' +
        '</div>' +
        '<span class="small text-muted tabular-nums" data-tp-live="1">' + escHtml(current.label) + '</span>' +
      '</div>' +
      '<div class="ui-qb-slot-chips" data-tp-slots="1" aria-label="Available time slots"></div>' +
    '</div>');

  var liveBadge = hostEl.querySelector('[data-tp-live]');
  var slotsGrid = hostEl.querySelector('[data-tp-slots]');

  function syncConflictWarning() {
    if (!conflictEl) return;
    var activeLoc = (locSelect && locSelect.value) || '';
    var chosen = current.label;
    var blockedHit = getBlockedSlotFor(chosen);
    if (blockedHit) {
      var rangeTxt = (blockedHit.startTime && blockedHit.endTime) ? (' (' + escHtml(blockedHit.startTime) + ' &ndash; ' + escHtml(blockedHit.endTime) + ')') : '';
      uiSwapHtml(conflictEl, '<strong>Time slot blocked:</strong> ' + escHtml(chosen) + rangeTxt + ' &mdash; ' + escHtml(blockedHit.reason) + '. Please choose another slot.');
      conflictEl.style.display = 'block';
      return;
    }
    var hit = bookedDetails.find(function (b) {
      if (!b || parseTime12h(b.time).label !== chosen) return false;
      if (currentEventId && currentEventId !== '0' && String(b.id) === currentEventId) return false;
      if (activeLoc && b.locationId && String(b.locationId) !== String(activeLoc)) return false;
      return true;
    });
    var sm = getSlotsModel();
    if (hit) {
      uiSwapHtml(conflictEl, '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' is reserved for <strong>' + escHtml(hit.title || 'another patient') + '</strong> &mdash; saving will prompt before double-booking.');
      conflictEl.style.display = 'block';
    } else if (!activeLoc && bookedSet.has(chosen) && !bookedDetails.length) {
      uiSwapHtml(conflictEl, '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' already has an appointment &mdash; saving will prompt before double-booking.');
      conflictEl.style.display = 'block';
    } else if (sm.closed) {
      uiSwapHtml(conflictEl, '<strong>Clinic closed:</strong> ' + escHtml(chosen) + ' is on a closed day &mdash; saving will ask for confirmation before booking.');
      conflictEl.style.display = 'block';
    } else if (toMins24(current) < sm.minStart || toMins24(current) > sm.maxEnd) {
      uiSwapHtml(conflictEl, '<strong>Outside clinic hours:</strong> ' + escHtml(chosen) + ' is outside configured clinic working hours.');
      conflictEl.style.display = 'block';
    } else {
      conflictEl.style.display = 'none';
      uiSwapHtml(conflictEl, '');
    }
  }

  function renderQuickSlots() {
    if (!slotsGrid) return;
    var sm = getSlotsModel();
    var list = sm[activePeriodTab] || [];
    if (!list.length) {
      if (sm.morning.length) activePeriodTab = 'morning';
      else if (sm.afternoon.length) activePeriodTab = 'afternoon';
      else if (sm.evening.length) activePeriodTab = 'evening';
      list = sm[activePeriodTab] || [];
    }
    hostEl.querySelectorAll('[data-tp-tab]').forEach(function (t) {
      var k = t.getAttribute('data-tp-tab');
      var on = k === activePeriodTab;
      var cnt = (sm[k] && sm[k].length) || 0;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
      t.setAttribute('tabindex', on ? '0' : '-1');
      t.style.display = cnt ? '' : 'none';
    });
    var activeLoc = (locSelect && locSelect.value) || '';
    if (!list.length) {
      uiSwapHtml(slotsGrid, '<span class="small text-muted">Clinic is closed on this day. Type a custom time above if needed.</span>');
      syncConflictWarning();
      return;
    }
    uiSwapHtml(slotsGrid, list.map(function (slot) {
      var blockedInfo = getBlockedSlotFor(slot);
      var isBlocked = Boolean(blockedInfo);
      var isBooked = !isBlocked && (bookedDetails.length
        ? bookedDetails.some(function (b) {
            return b && parseTime12h(b.time).label === slot &&
              (!currentEventId || currentEventId === '0' || String(b.id) !== currentEventId) &&
              (!activeLoc || !b.locationId || String(b.locationId) === String(activeLoc));
          })
        : bookedSet.has(slot));
      var past = isSlotPast(slot);
      var isSel = !past && !isBlocked && slot === current.label;
      var disAttr = past
        ? ' disabled aria-disabled="true" data-past="true"'
        : (isBlocked
          ? ' disabled aria-disabled="true" data-blocked="true" data-blocked-reason="' + escHtml(blockedInfo.reason) + '" aria-label="' + escHtml(slot + ' (Blocked: ' + blockedInfo.reason + ')') + '"'
          : '');
      var ttl = past
        ? 'Past time slot (already passed IST)'
        : (isBlocked
          ? ('Blocked: ' + blockedInfo.reason)
          : (isBooked ? 'Already booked — click to select or inspect conflict' : 'Select ' + slot));
      return '<button type="button" class="ui-qb-slot-chip tabular-nums' + (isBlocked ? ' is-blocked' : (isBooked ? ' is-booked' : '')) + (past ? ' is-past' : '') + (isSel ? ' is-selected' : '') + '"' + disAttr + ' data-tp-slot="' + escHtml(slot) + '" title="' + escHtml(ttl) + '">' +
        escHtml(slot) +
      '</button>';
    }).join(''));
    syncConflictWarning();
  }

  function syncVisualState() {
    current.label = String(current.hour).padStart(2, '0') + ':' + String(current.minute).padStart(2, '0') + ' ' + current.period;
    timeInput.value = current.label;
    if (liveBadge) liveBadge.textContent = current.label;
    renderQuickSlots();
  }

  hostEl.addEventListener('click', function (e) {
    var tab = e.target && e.target.closest ? e.target.closest('[data-tp-tab]') : null;
    if (tab) {
      activePeriodTab = tab.getAttribute('data-tp-tab') || 'morning';
      renderQuickSlots();
      return;
    }
    var slotBtn = e.target && e.target.closest ? e.target.closest('[data-tp-slot]') : null;
    if (slotBtn) {
      if (slotBtn.disabled || slotBtn.classList.contains('is-past') || slotBtn.getAttribute('data-past') === 'true' || slotBtn.classList.contains('is-blocked') || slotBtn.getAttribute('data-blocked') === 'true') return;
      current = parseTime12h(slotBtn.getAttribute('data-tp-slot'));
      syncVisualState();
    }
  });

  timeInput.addEventListener('input', function () {
    var val = (timeInput.value || '').trim();
    if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(val)) {
      current = parseTime12h(val);
      activePeriodTab = periodForTime(current);
      syncConflictWarning();
    }
  });
  timeInput.addEventListener('change', function () {
    current = parseTime12h(timeInput.value);
    activePeriodTab = periodForTime(current);
    syncVisualState();
  });

  function refetchBookedForDateAndLoc() {
    var dVal = (dateInput && dateInput.value || '').trim();
    if (!dVal) return;
    var locQ = (locSelect && locSelect.value) ? ('&locationId=' + encodeURIComponent(locSelect.value)) : '';
    window.fetch('/api/booked-times?date=' + encodeURIComponent(dVal) + locQ, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null; })
      .then(function (data) {
        if (data && Array.isArray(data.bookedTimes)) {
          bookedSet = new Set(data.bookedTimes.map(function (t) { return parseTime12h(t).label; }));
          if (Array.isArray(data.bookedDetails)) bookedDetails = data.bookedDetails;
          blockedSlots = Array.isArray(data.blockedSlots) ? data.blockedSlots : [];
          blockedSet = new Set((Array.isArray(data.blockedTimes) ? data.blockedTimes : []).map(function (t) { return parseTime12h(t).label; }));
          isTodayDate = Boolean(data.isToday);
          nowMinsIST = (data.nowMinutesIST !== undefined && data.nowMinutesIST !== null) ? Number(data.nowMinutesIST) : -1;
          pastSet = new Set((Array.isArray(data.pastTimes) ? data.pastTimes : []).map(function (t) { return parseTime12h(t).label; }));
          var qbWrap = hostEl.closest('.ui-quick-book-body');
          if (qbWrap) {
            qbWrap.setAttribute('data-is-today', isTodayDate ? '1' : '0');
            qbWrap.setAttribute('data-now-mins', String(nowMinsIST));
          }
          if ((isSlotPast(current.label) || getBlockedSlotFor(current.label)) && data.nextOpenSlot) {
            current = parseTime12h(data.nextOpenSlot);
            activePeriodTab = periodForTime(current);
            syncVisualState();
          } else {
            renderQuickSlots();
          }
        }
      })
      .catch(function (err) {
        recordUiWarning('quickbook.bookedTimes', err);
        showToast(formatFriendlyError(err, 'Could not refresh booked slots for this date.'), 'error');
      });
  }

  if (dateInput) {
    dateInput.addEventListener('change', function () {
      var qbWrapNow = hostEl.closest('.ui-quick-book-body');
      var todayIst = qbWrapNow ? qbWrapNow.getAttribute('data-today-ist') : '';
      var pSel = parseDatePartsUi(dateInput.value);
      var pTod = parseDatePartsUi(todayIst);
      if (pSel && pTod) {
        isTodayDate = (pSel.d === pTod.d && pSel.m === pTod.m && pSel.y === pTod.y);
        if (qbWrapNow) qbWrapNow.setAttribute('data-is-today', isTodayDate ? '1' : '0');
        if (!isTodayDate) {
          nowMinsIST = -1;
          pastSet = new Set();
          if (qbWrapNow) qbWrapNow.setAttribute('data-now-mins', '-1');
        } else if (qbWrapNow && qbWrapNow.getAttribute('data-today-now-mins')) {
          nowMinsIST = Number(qbWrapNow.getAttribute('data-today-now-mins') || -1);
          qbWrapNow.setAttribute('data-now-mins', String(nowMinsIST));
        }
        renderQuickSlots();
      }
      refetchBookedForDateAndLoc();
    });
  }
  if (locSelect) {
    locSelect.addEventListener('change', refetchBookedForDateAndLoc);
  }

  syncVisualState();
}

function resolveUniqueCachedPatient(query) {
  var q = String(query || '').trim().toLowerCase();
  if (!q || !Array.isArray(coreState.patientsCache) || !coreState.patientsCache.length) return null;
  var qNoTitle = q.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').trim();
  var exact = coreState.patientsCache.filter(function (p) {
    if (!p) return false;
    var fn = String(p.fullName || '').trim().toLowerCase();
    var fnNoTitle = fn.replace(/^(mr|ms|mrs|dr)\.?\s+/i, '').trim();
    var first = String(p.firstName || '').trim().toLowerCase();
    return fn === q || fnNoTitle === qNoTitle || (first && first === qNoTitle);
  });
  if (exact.length === 1) return exact[0];
  var partial = coreState.patientsCache.filter(function (p) {
    if (!p) return false;
    var hay = (String(p.fullName || '') + ' ' + String(p.mobile || '') + ' ' + String(p.fileNumber || '')).toLowerCase();
    return hay.indexOf(qNoTitle || q) !== -1;
  });
  return partial.length === 1 ? partial[0] : null;
}

export function openQuickBookModal(opts, dateArg, timeArg) {
  var cfg = (opts && typeof opts === 'object') ? opts : { patientId: opts, date: dateArg, time: timeArg };
  var prevFocus = document.activeElement;
  var existing = document.getElementById('uiQuickBookBackdrop');
  if (existing) {
    if (typeof window.uiCloseModal === 'function') window.uiCloseModal(existing, { restoreFocus: false });
    existing.remove();
  }
  closeBookedSlotPopover();

  var isEdit = Boolean(cfg.eventId && String(cfg.eventId) !== '0');
  var backdrop = document.createElement('div');
  backdrop.id = 'uiQuickBookBackdrop';
  backdrop.className = 'ui-modal-backdrop';
  backdrop.setAttribute('data-ui-modal', 'open');

  var dialog = document.createElement('div');
  dialog.className = 'ui-confirm-dialog ui-quickbook-dialog';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'uiQuickBookTitle');

  uiSwapHtml(dialog, 
    '<div class="ui-confirm-dialog-header ui-d-flex ui-items-center ui-justify-between ui-gap-3">' +
      '<span id="uiQuickBookTitle">' + (isEdit ? 'Edit Appointment' : 'Book Appointment') + '</span>' +
      '<button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close booking modal">&times;</button>' +
    '</div>' +
    '<div id="uiQuickBookModalBody" class="ui-confirm-dialog-body ui-qb-scroll-body">' +
      '<div class="ui-loading-skeleton ui-rounded ui-qb-skeleton" aria-label="Loading booking form"></div>' +
    '</div>' +
    '<div class="ui-confirm-dialog-actions ui-qb-footer">' +
      '<div class="ui-qb-footer-left" id="uiQbFooterLeft"></div>' +
      '<div class="ui-qb-footer-right">' +
        '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-cancel-btn-compact" data-ui-modal-close="cancel">' + (isEdit ? 'Close' : 'Cancel') + '</button>' +
        '<button type="submit" form="uiQuickBookForm" class="ui-btn ui-btn-primary ui-btn-sm ui-process-btn" id="uiQuickBookSubmitBtn" data-ui-process="1">' + (isEdit ? 'Update Appointment' : 'Save Appointment') + '</button>' +
      '</div>' +
    '</div>');

  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  var closed = false;
  function closeModal() {
    if (closed) return;
    closed = true;
    if (typeof window.uiCloseModal === 'function') {
      window.uiCloseModal(backdrop, { openerEl: prevFocus, onClosed: function () { backdrop.remove(); } });
    } else {
      if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
      }
      backdrop.remove();
    }
  }

  if (typeof window.uiOpenModal === 'function') {
    window.uiOpenModal(backdrop, prevFocus);
  }

  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
  backdrop.addEventListener('ui:escape-modal', function (ev) {
    ev.preventDefault();
    closeModal();
  });
  backdrop.addEventListener('ui:modal-close', closeModal);
  dialog.querySelectorAll('[data-ui-modal-close]').forEach(function (b) {
    b.addEventListener('click', closeModal);
  });

  var qs = [];
  if (cfg.patientId) qs.push('patientid=' + encodeURIComponent(cfg.patientId));
  if (cfg.eventId) qs.push('eventID=' + encodeURIComponent(cfg.eventId));
  if (cfg.date) qs.push('date=' + encodeURIComponent(cfg.date));
  if (cfg.time) qs.push('time=' + encodeURIComponent(cfg.time));
  if (cfg.locationId) qs.push('locationId=' + encodeURIComponent(cfg.locationId));
  if (cfg.autoNext) qs.push('autoNext=' + encodeURIComponent(cfg.autoNext));

  var bodyEl = dialog.querySelector('#uiQuickBookModalBody');
  var submitBtn = dialog.querySelector('#uiQuickBookSubmitBtn');
  var footerLeft = dialog.querySelector('#uiQbFooterLeft');

  window.fetch('/calendar/bookpatientappointment' + (qs.length ? '?' + qs.join('&') : ''), { credentials: 'same-origin' })
    .then(function (r) {
      if (!r.ok) throw new Error('Failed to load appointment form');
      return r.text();
    })
    .then(function (html) {
      function hydrateQuickBookBody() {
        uiSwapHtml(bodyEl, html);
        var wrap = bodyEl.querySelector('.ui-quick-book-body');
        if (wrap) {
          var rawTimings = wrap.getAttribute('data-clinic-timings');
          if (rawTimings) {
            try {
              var parsedTimings = JSON.parse(rawTimings);
              if (Array.isArray(parsedTimings) && parsedTimings.length) {
                window.__CLINIC_TIMINGS__ = parsedTimings;
              }
            } catch (e) { recordUiWarning('quickbook.timingsParse', e); }
          }
        }
        var pidInput = bodyEl.querySelector('#bookPatientId');
        var isNewInput = bodyEl.querySelector('#bookIsNewPatient');
        var resolvedPid = (pidInput && pidInput.value) || cfg.patientId || '';
        hydrateQuickBookSafety(dialog, resolvedPid);

      if (isEdit && footerLeft) {
        uiSwapHtml(footerLeft, 
          '<button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="uiQbCancelApptBtn">Cancel Appointment</button>' +
          (resolvedPid ? '<a href="/dental/consultation?patientid=' + encodeURIComponent(resolvedPid) + '" class="ui-btn ui-btn-secondary ui-btn-sm">Consult</a>' : ''));
        var cancelBtn = footerLeft.querySelector('#uiQbCancelApptBtn');
        if (cancelBtn) {
          cancelBtn.addEventListener('click', function () {
            openConfirmModal({
              title: 'Cancel Appointment',
              message: 'Are you sure you want to cancel this appointment?',
              cancelLabel: 'Keep Appointment',
              confirmLabel: 'Confirm Cancellation',
              danger: true,
              inputLabel: 'Reason (optional)',
              inputPlaceholder: 'e.g. Patient rescheduled'
            }).then(function (res) {
              if (!res) return;
              var cancelReason = (res && typeof res === 'object' && res.value) ? String(res.value).trim() : '';
              window.fetch('/calendar/deleteevent', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({ EventID: cfg.eventId, cancelReason: cancelReason, DashboardLocationId: getDashboardBranchId() })
              }).then(function (r) {
                if (!r.ok) throw new Error('Could not cancel appointment.');
                applyKpisFromResponse(r);
                return r.json().catch(function () { return {}; });
              }).then(function (data) {
                closeModal();
                refreshActiveScheduleViews(cfg.date || '');
                notifyDataChanged('appointments');
                if (data && Array.isArray(data.waitlistMatches) && data.waitlistMatches.length > 0) {
                  showWaitlistMatchBanner(data.waitlistMatches, data.slot || { date: cfg.date || '', time: cfg.time || '', locationId: cfg.locationId || '' }, data.dialCode);
                } else {
                  showToast('Appointment cancelled.', 'info');
                }
              }).catch(function (err) {
                showToast(formatFriendlyError(err, 'Could not cancel appointment.'), 'error');
              });
            });
          });
        }
      }

      var qbAddPatBtn = bodyEl.querySelector('[data-qb-open-new-patient], #uiQbAddPatientBtn');
      if (qbAddPatBtn) {
        qbAddPatBtn.addEventListener('click', function () {
          if (typeof window.openUnifiedAddPatientModal === 'function') {
            window.openUnifiedAddPatientModal({
              mode: 'appt',
              prefillName: titleInput ? (titleInput.value || '').trim() : '',
              prefillMobile: mobileInput ? (mobileInput.value || '').trim() : '',
              onSuccess: function (pt) {
                if (!pt) return;
                if (pidInput) pidInput.value = String(pt.id || pt.patientId || '');
                if (titleInput) titleInput.value = pt.name || ((pt.firstName || '') + (pt.lastName ? ' ' + pt.lastName : '')).trim();
                if (mobileInput) mobileInput.value = pt.mobile || '';
                if (locSelect && pt.locationId) locSelect.value = String(pt.locationId);
                hydrateQuickBookSafety(dialog, String(pt.id || pt.patientId || ''));
              }
            });
          }
        });
      }

      // Live searchable existing-patient autocomplete dropdown inside modal
      var titleInput = bodyEl.querySelector('#eventTitle');
      var mobileInput = bodyEl.querySelector('#mobile');
      var locSelect = bodyEl.querySelector('#Lname');
      if (locSelect && cfg.locationId && !isEdit) {
        var hasLocOpt = Array.prototype.some.call(locSelect.options, function (o) { return String(o.value) === String(cfg.locationId); });
        if (hasLocOpt) locSelect.value = String(cfg.locationId);
      }
      var sugBox = bodyEl.querySelector('#uiQbPatientSuggestions');

      if (titleInput && !titleInput.readOnly && sugBox) {
        function hideSuggestions() { sugBox.classList.add('ui-d-none'); sugBox.style.display = 'none'; }
        function showSuggestions() { sugBox.classList.remove('ui-d-none'); sugBox.style.display = 'block'; }
        function renderSuggestions(q) {
          fetchPatientsList().then(function (list) {
            if (!list.length) {
              uiSwapHtml(sugBox, 
                '<div class="ui-qb-sug-empty">' +
                  '<span>No patients registered yet &mdash; switch to New Patient / Walk-in.</span>' +
                  '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-qb-switch-new="1">+ New Patient</button>' +
                '</div>');
              var swEmpty = sugBox.querySelector('[data-qb-switch-new]');
              if (swEmpty) {
                swEmpty.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                swEmpty.addEventListener('click', function () {
                  hideSuggestions();
                  var modeNewBtn = bodyEl.querySelector('#uiQbModeNew');
                  if (modeNewBtn) { modeNewBtn.click(); return; }
                });
              }
              showSuggestions();
              return;
            }
            var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
              ? window.pulseWasm.rankPatients(q, list, 6)
              : list.filter(function (p) {
                  return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
                }).slice(0, 6).map(function (p) { return { item: p, score: 60 }; });
            if (!ranked.length) {
              uiSwapHtml(sugBox, 
                '<div class="ui-qb-sug-empty">' +
                  '<span>No matching patient.</span>' +
                  '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qb-switch-new="1">+ New Patient / Walk-in</button>' +
                '</div>');
              var sw = sugBox.querySelector('[data-qb-switch-new]');
              if (sw) {
                sw.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                sw.addEventListener('click', function () {
                  hideSuggestions();
                  var modeNewBtn = bodyEl.querySelector('#uiQbModeNew');
                  if (modeNewBtn) { modeNewBtn.click(); return; }
                });
              }
              showSuggestions();
              return;
            }
            uiSwapHtml(sugBox, ranked.map(function (r) {
              var p = r.item;
              var defaultLocId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.locations && window.__DENTAGRAM_DOCTOR__.locations[0] && window.__DENTAGRAM_DOCTOR__.locations[0].id) || 'loc-1';
              return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '" data-loc="' + escHtml(p.locationId || defaultLocId) + '">' +
                '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
                '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
              '</button>';
            }).join(''));
            sugBox.querySelectorAll('.ui-qb-sug-item').forEach(function (itemBtn) {
              itemBtn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
              itemBtn.addEventListener('click', function () {
                var pid = itemBtn.getAttribute('data-pid') || '';
                titleInput.value = itemBtn.getAttribute('data-name') || '';
                if (pidInput) pidInput.value = pid;
                if (mobileInput) mobileInput.value = itemBtn.getAttribute('data-mobile') || '';
                if (locSelect && itemBtn.getAttribute('data-loc')) locSelect.value = itemBtn.getAttribute('data-loc');
                hideSuggestions();
                hydrateQuickBookSafety(dialog, pid);
              });
            });
            showSuggestions();
          });
        }

        titleInput.addEventListener('focus', function () {
          if (isNewInput && isNewInput.value === '1') { hideSuggestions(); return; }
          renderSuggestions((titleInput.value || '').trim());
        });
        titleInput.addEventListener('input', function () {
          if (pidInput) pidInput.value = '';
          if (isNewInput && isNewInput.value === '1') { hideSuggestions(); return; }
          renderSuggestions((titleInput.value || '').trim());
        });
        titleInput.addEventListener('blur', function () { setTimeout(hideSuggestions, 160); });
        titleInput.addEventListener('keydown', function (ev) {
          if (ev.key === 'Enter' && sugBox && sugBox.style.display === 'block') {
            var topSug = sugBox.querySelector('.ui-qb-sug-item');
            if (topSug) {
              ev.preventDefault();
              topSug.click();
            }
          }
        });
      }

      // Mount Custom Scrollable Time Picker
      var pickerHost = bodyEl.querySelector('#uiQbTimePickerHost');
      var timeInput = bodyEl.querySelector('#eventTime');
      if (timeInput && isEdit) {
        timeInput.setAttribute('data-initial-time', parseTime12h(timeInput.value || '09:00 AM').label);
      }
      var dateInput = bodyEl.querySelector('#eventDate');
      var eidInput = bodyEl.querySelector('#bookEventId');
      var conflictBanner = bodyEl.querySelector('#uiQuickBookConflict');
      var initialBooked = [];
      var initialDetails = [];
      var initialPastTimes = [];
      var initialBlockedTimes = [];
      var initialBlockedSlots = [];
      try {
        initialBooked = JSON.parse((wrap && wrap.getAttribute('data-booked-times')) || '[]');
        initialDetails = JSON.parse((wrap && wrap.getAttribute('data-booked-details')) || '[]');
        initialPastTimes = JSON.parse((wrap && wrap.getAttribute('data-past-times')) || '[]');
        initialBlockedTimes = JSON.parse((wrap && wrap.getAttribute('data-blocked-times')) || '[]');
        initialBlockedSlots = JSON.parse((wrap && wrap.getAttribute('data-blocked-slots')) || '[]');
      } catch (e) { recordUiWarning('nonfatal', e); }
      if (pickerHost) {
        buildCustomScrollableTimePicker(pickerHost, timeInput, dateInput, initialBooked, {
          locSelect: locSelect,
          eventId: (eidInput && eidInput.value) || '0',
          conflictEl: conflictBanner,
          bookedDetails: initialDetails,
          blockedTimes: initialBlockedTimes,
          blockedSlots: initialBlockedSlots,
          isToday: Boolean(wrap && wrap.getAttribute('data-is-today') === '1'),
          nowMinutesIST: Number((wrap && wrap.getAttribute('data-now-mins')) || -1),
          pastTimes: initialPastTimes
        });
      } else if (timeInput) {
        (function () {
          var liveBooked = initialBooked.slice();
          var liveDetails = initialDetails.slice();
          var liveBlocked = initialBlockedTimes.slice();
          var livePast = initialPastTimes.slice();
          var curEid = String((eidInput && eidInput.value) || '0');
          function rebuildSelectOptions(slotsArr, nextOpen) {
            if (timeInput.tagName !== 'SELECT' || !Array.isArray(slotsArr)) return;
            var prevSel = parseTime12h(timeInput.value || '').label;
            var bookedMap = {};
            liveBooked.forEach(function (t) { bookedMap[parseTime12h(t).label] = true; });
            var blockedMap = {};
            liveBlocked.forEach(function (t) { blockedMap[parseTime12h(t).label] = true; });
            var buckets = { morning: [], afternoon: [], evening: [] };
            slotsArr.forEach(function (s) {
              var tp = parseTime12h(s);
              var mins = ((tp.hour % 12) + (tp.period === 'PM' ? 12 : 0)) * 60 + tp.minute;
              if (mins < 12 * 60) buckets.morning.push(tp.label);
              else if (mins < 17 * 60) buckets.afternoon.push(tp.label);
              else buckets.evening.push(tp.label);
            });
            var chosen = slotsArr.indexOf(prevSel) !== -1 ? prevSel : (nextOpen || slotsArr[0] || prevSel);
            function renderGroup(label, arr) {
              if (!arr.length) return '';
              return '<optgroup label="' + escHtml(label) + '">' + arr.map(function (t) {
                var tag = bookedMap[t] ? ' (Booked)' : (blockedMap[t] ? ' (Blocked)' : '');
                return '<option value="' + escHtml(t) + '"' + (t === chosen ? ' selected' : '') + '>' + escHtml(t + tag) + '</option>';
              }).join('') + '</optgroup>';
            }
            var customOpt = (chosen && slotsArr.indexOf(chosen) === -1)
              ? '<option value="' + escHtml(chosen) + '" selected>' + escHtml(chosen) + ' (Custom)</option>'
              : '';
            uiSwapHtml(timeInput, customOpt + renderGroup('Morning', buckets.morning) + renderGroup('Afternoon', buckets.afternoon) + renderGroup('Evening', buckets.evening));
          }
          function refreshSelectOptions() {
            if (timeInput.tagName !== 'SELECT') return;
            var pastSet = {};
            livePast.forEach(function (t) { pastSet[parseTime12h(t).label] = true; });
            var opts = timeInput.querySelectorAll('option');
            opts.forEach(function (opt) {
              var lbl = parseTime12h(opt.value || '').label;
              if (pastSet[lbl] && !(isEdit && lbl === timeInput.getAttribute('data-initial-time'))) {
                opt.disabled = true;
              } else {
                opt.disabled = false;
              }
            });
          }
          function checkSelectConflict() {
            if (!conflictBanner) return;
            var selTime = parseTime12h(timeInput.value || '').label;
            var activeLoc = (locSelect && locSelect.value) || '';
            var hit = liveDetails.find(function (d) {
              if (!d || String(d.id || '') === curEid) return false;
              if (activeLoc && d.locationId && String(d.locationId) !== String(activeLoc)) return false;
              return parseTime12h(d.time || '').label === selTime;
            });
            var initLbl = parseTime12h(timeInput.getAttribute('data-initial-time') || '').label;
            var isBookedFallback = !hit && !liveDetails.length && !(isEdit && selTime === initLbl) && liveBooked.some(function (t) { return parseTime12h(t).label === selTime; });
            var isBlocked = liveBlocked.some(function (t) { return parseTime12h(t).label === selTime; });
            var smSel = buildClinicSlotsForDateClient((dateInput && dateInput.value || '').trim());
            var tpCur = parseTime12h(selTime);
            var curMins = ((tpCur.hour % 12) + (tpCur.period === 'PM' ? 12 : 0)) * 60 + tpCur.minute;
            var isOutsideHours = smSel.closed || curMins < smSel.minStart || curMins > smSel.maxEnd;
            if (isBlocked) {
              conflictBanner.textContent = 'Warning: ' + selTime + ' is a blocked slot.';
              conflictBanner.classList.remove('ui-d-none');
              conflictBanner.style.display = 'block';
            } else if (hit || isBookedFallback) {
              conflictBanner.textContent = 'Warning: ' + selTime + ' is already booked' + (hit && hit.title ? ' (' + hit.title + ')' : '') + '. Choose another slot or confirm double-booking.';
              conflictBanner.classList.remove('ui-d-none');
              conflictBanner.style.display = 'block';
            } else if (smSel.closed) {
              conflictBanner.textContent = 'Note: Clinic is closed on this day — saving will ask for confirmation before booking.';
              conflictBanner.classList.remove('ui-d-none');
              conflictBanner.style.display = 'block';
            } else if (isOutsideHours) {
              conflictBanner.textContent = 'Note: ' + selTime + ' is outside configured clinic hours — saving will proceed as an after-hours booking.';
              conflictBanner.classList.remove('ui-d-none');
              conflictBanner.style.display = 'block';
            } else {
              conflictBanner.textContent = '';
              conflictBanner.classList.add('ui-d-none');
              conflictBanner.style.display = 'none';
            }
          }
          refreshSelectOptions();
          checkSelectConflict();
          timeInput.addEventListener('change', checkSelectConflict);
          if (locSelect) locSelect.addEventListener('change', checkSelectConflict);
          if (dateInput) {
            dateInput.addEventListener('change', function () {
              var dv = (dateInput.value || '').trim();
              if (!dv) return;
              var locQ = (locSelect && locSelect.value) ? '&locationId=' + encodeURIComponent(locSelect.value) : '';
              window.fetch('/api/booked-times?date=' + encodeURIComponent(dv) + locQ, { credentials: 'same-origin' })
                .then(function (r) { return r.ok ? r.json() : null; })
                .then(function (d) {
                  if (!d) return;
                  liveBooked = Array.isArray(d.bookedTimes) ? d.bookedTimes : [];
                  liveDetails = Array.isArray(d.bookedDetails) ? d.bookedDetails : [];
                  liveBlocked = Array.isArray(d.blockedTimes) ? d.blockedTimes : [];
                  livePast = Array.isArray(d.pastTimes) ? d.pastTimes : [];
                  if (wrap) {
                    wrap.setAttribute('data-is-today', d.isToday ? '1' : '0');
                    wrap.setAttribute('data-now-mins', String(d.nowMinutesIST !== undefined ? d.nowMinutesIST : -1));
                  }
                  if (Array.isArray(d.slots)) rebuildSelectOptions(d.slots, d.nextOpenSlot || '');
                  refreshSelectOptions();
                  checkSelectConflict();
                }).catch(function (err) {
                  recordUiWarning('quickbook.selectBookedTimes', err);
                  showToast(formatFriendlyError(err, 'Could not refresh slot availability.'), 'error');
                });
            });
          }
        })();
      }

        var qbForm = bodyEl.querySelector('#uiQuickBookForm');
        if (qbForm && !qbForm.querySelector('#qbAutoCheckIn')) {
          var metaWrap = document.createElement('div');
          metaWrap.className = 'mt-2 pt-2 border-top';
          uiSwapHtml(metaWrap,
            '<div class="ui-qb-grid-2 mb-2">' +
              '<div class="ui-qb-field">' +
                '<label class="ui-qb-label" for="qbChairLabel">Chair</label>' +
                '<select class="form-control form-control-sm" id="qbChairLabel" name="ChairLabel">' +
                  '<option value="">Auto / Any</option>' +
                  '<option value="Chair 1">Chair 1</option>' +
                  '<option value="Chair 2">Chair 2</option>' +
                  '<option value="Chair 3">Chair 3</option>' +
                '</select>' +
              '</div>' +
              '<div class="ui-qb-field">' +
                '<label class="ui-qb-label" for="qbAppointmentType">Visit Type</label>' +
                '<select class="form-control form-control-sm" id="qbAppointmentType" name="AppointmentType">' +
                  '<option value="Consult">Consult</option>' +
                  '<option value="RCT">RCT</option>' +
                  '<option value="Ortho">Ortho</option>' +
                  '<option value="Surgery">Surgery</option>' +
                  '<option value="Scaling">Scaling</option>' +
                  '<option value="Follow-Up">Follow-Up</option>' +
                '</select>' +
              '</div>' +
            '</div>' +
            (isEdit ? '' : (
              '<div class="custom-control custom-checkbox">' +
                '<input type="checkbox" class="custom-control-input" id="qbAutoCheckIn" name="autoCheckIn" value="1">' +
                '<label class="custom-control-label small" for="qbAutoCheckIn">Check In immediately (send straight to waiting queue)</label>' +
              '</div>'
            )));
          qbForm.appendChild(metaWrap);
        }
        if (qbForm) {
          qbForm.addEventListener('submit', function (ev) {
            ev.preventDefault();
            handleQuickBookModalSubmit();
          });
        }
        if (window.uiA11y && window.uiA11y.enhance) window.uiA11y.enhance();
        if (!isEdit && titleInput && !titleInput.readOnly && !titleInput.value) {
          setTimeout(function () { try { titleInput.focus(); } catch (e) { recordUiWarning('nonfatal', e); } }, 30);
        } else if (window.uiA11y && window.uiA11y.focusInto) {
          window.uiA11y.focusInto(dialog);
        }
      }
      if (window.uiMotion && typeof window.uiMotion.handoff === 'function') {
        window.uiMotion.handoff(bodyEl, hydrateQuickBookBody);
      } else {
        hydrateQuickBookBody();
      }
    })
    .catch(function (err) {
      uiSwapHtml(bodyEl, '<div class="ui-error-banner" role="alert">' + escHtml(formatFriendlyError(err, 'Could not load booking form.')) + '</div>');
    });

  submitBtn.addEventListener('click', function () {
    if (bodyEl.querySelector('#uiQuickBookForm')) return;
    handleQuickBookModalSubmit();
  });

  function handleQuickBookModalSubmit() {
    if (submitBtn && submitBtn.dataset && submitBtn.dataset.uiProcessBusy === '1') return;
    var errEl = bodyEl.querySelector('#uiQuickBookError');
    var isNew = (bodyEl.querySelector('#bookIsNewPatient') && bodyEl.querySelector('#bookIsNewPatient').value === '1');
    var titleEl = bodyEl.querySelector('#eventTitle');
    var mobileEl = bodyEl.querySelector('#mobile');
    var fnEl = bodyEl.querySelector('#qbFirstName');
    var lnEl = bodyEl.querySelector('#qbLastName');
    var newMobEl = bodyEl.querySelector('#qbNewMobile');
    var qbAllergiesEl = bodyEl.querySelector('#qbAllergies');
    var genderChecked = bodyEl.querySelector('input[name="qbGender"]:checked');
    var dateEl = bodyEl.querySelector('#eventDate');
    var timeEl = bodyEl.querySelector('#eventTime');
    var durEl = bodyEl.querySelector('#eventDuration');
    var docEl = bodyEl.querySelector('#Dname');
    var locEl = bodyEl.querySelector('#Lname');
    var treatEl = bodyEl.querySelector('#treatment');
    var chairEl = bodyEl.querySelector('#qbChairLabel');
    var typeEl = bodyEl.querySelector('#qbAppointmentType');
    var autoCheckInEl = bodyEl.querySelector('#qbAutoCheckIn');
    var pidEl = bodyEl.querySelector('#bookPatientId');
    var eidEl = bodyEl.querySelector('#bookEventId');

    var dateVal = (dateEl && dateEl.value || '').trim();
    var timeVal = parseTime12h((timeEl && timeEl.value || '').trim()).label;
    if (timeEl) timeEl.value = timeVal;

    [titleEl, mobileEl, fnEl, newMobEl, dateEl, timeEl].forEach(function (fEl) {
      if (fEl) clearFieldError(fEl);
    });

    var nameFieldEl = fnEl || titleEl;
    var mobFieldEl = newMobEl || mobileEl;
    var firstNameVal = '';
    var lastNameVal = '';
    if (isNew) {
      if (fnEl) {
        firstNameVal = (fnEl.value || '').trim();
        lastNameVal = (lnEl && lnEl.value || '').trim();
      } else {
        var rawWalkinName = (titleEl && titleEl.value || '').trim();
        var nameParts = rawWalkinName ? rawWalkinName.split(/\s+/) : [];
        firstNameVal = nameParts[0] || '';
        lastNameVal = nameParts.length > 1 ? nameParts.slice(1).join(' ') : '';
      }
    }
    var titleVal = isNew ? (firstNameVal + (lastNameVal ? ' ' + lastNameVal : '')).trim() : (titleEl && titleEl.value || '').trim();
    var rawMob = isNew ? (mobFieldEl && mobFieldEl.value || '') : (mobileEl && mobileEl.value || '');
    var cleanMob = normalizePhoneDigits(rawMob);

    var missing = [];
    if (isNew) {
      if (!firstNameVal) missing.push({ el: nameFieldEl, msg: 'First name is required.' });
      if (cleanMob.length !== 10) missing.push({ el: mobFieldEl, msg: 'Enter a valid 10-digit mobile number (+' + getClinicDialCode() + '/spaces auto-stripped).' });
    } else {
      if (!titleVal) {
        missing.push({ el: titleEl, msg: 'Patient name is required.' });
      } else if (!isEdit && !((pidEl && pidEl.value) || cfg.patientId)) {
        var autoPt = resolveUniqueCachedPatient(titleVal);
        if (autoPt && autoPt.id) {
          if (pidEl) pidEl.value = String(autoPt.id);
          titleVal = autoPt.fullName || titleVal;
          if (titleEl) titleEl.value = titleVal;
          if (mobileEl && autoPt.mobile && !mobileEl.value.trim()) mobileEl.value = autoPt.mobile;
          if (!cleanMob && autoPt.mobile) cleanMob = normalizePhoneDigits(autoPt.mobile);
        } else {
          missing.push({ el: titleEl, msg: 'Select an existing patient from the suggestions list, or switch to Walk-in / New.' });
        }
      }
    }
    if (!dateVal) missing.push({ el: dateEl, msg: 'Appointment date is required.' });
    if (!timeVal) missing.push({ el: timeEl, msg: 'Appointment time is required.' });
    var qbWrapEl = bodyEl.querySelector('.ui-quick-book-body');
    var todayIstVal = (qbWrapEl && qbWrapEl.getAttribute('data-today-ist')) || '';
    var pDateSel = parseDatePartsUi(dateVal);
    var pTodayIst = parseDatePartsUi(todayIstVal);
    if (!pTodayIst) {
      try {
        var isoIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        pTodayIst = parseDatePartsUi(isoIst);
      } catch (_e) {
        var nowFb = new Date();
        pTodayIst = { d: nowFb.getDate(), m: nowFb.getMonth() + 1, y: nowFb.getFullYear() };
      }
    }
    var selDateObj = null;
    if (dateVal) {
      if (!pDateSel || pDateSel.m < 1 || pDateSel.m > 12 || pDateSel.d < 1 || pDateSel.d > 31) {
        missing.push({ el: dateEl, msg: 'Enter a valid appointment date (DD/MM/YYYY or DD MMM YYYY).' });
      } else {
        var tmpDt = new Date(pDateSel.y, pDateSel.m - 1, pDateSel.d);
        if (tmpDt.getFullYear() !== pDateSel.y || tmpDt.getMonth() !== pDateSel.m - 1 || tmpDt.getDate() !== pDateSel.d) {
          missing.push({ el: dateEl, msg: 'Enter a valid calendar date.' });
        } else {
          tmpDt.setHours(0, 0, 0, 0);
          selDateObj = tmpDt;
        }
      }
    }
    var todayDateObj = pTodayIst ? new Date(pTodayIst.y, pTodayIst.m - 1, pTodayIst.d) : null;
    if (todayDateObj) todayDateObj.setHours(0, 0, 0, 0);
    var matchesTodayParts = Boolean(selDateObj && todayDateObj && selDateObj.getTime() === todayDateObj.getTime());
    var isTodayQb = (selDateObj && todayDateObj)
      ? matchesTodayParts
      : Boolean(
          qbWrapEl &&
          (qbWrapEl.getAttribute('data-is-today') === '1' ||
            (todayIstVal && (dateVal === todayIstVal || dateVal === formatDisplayDateShort(todayIstVal))))
        );
    if (selDateObj && todayDateObj) {
      if (selDateObj.getTime() < todayDateObj.getTime()) {
        missing.push({ el: dateEl, msg: 'Cannot book an appointment in the past. Choose today or a future date.' });
      } else {
        var maxFutureObj = new Date(todayDateObj.getFullYear() + 2, todayDateObj.getMonth(), todayDateObj.getDate());
        maxFutureObj.setHours(0, 0, 0, 0);
        if (selDateObj.getTime() > maxFutureObj.getTime()) {
          missing.push({ el: dateEl, msg: 'Appointment date cannot be more than 2 years in the future.' });
        }
      }
    }
    var rawNowMinsAttr = qbWrapEl ? qbWrapEl.getAttribute('data-now-mins') : null;
    var rawTodayNowAttr = qbWrapEl ? qbWrapEl.getAttribute('data-today-now-mins') : null;
    var isDemoModeQb = rawTodayNowAttr === '-1';
    var nowMinsQb = rawNowMinsAttr !== null && rawNowMinsAttr !== '' ? Number(rawNowMinsAttr) : -1;
    if (!isDemoModeQb && nowMinsQb < 0 && rawTodayNowAttr) {
      nowMinsQb = Number(rawTodayNowAttr);
    }
    if (!isDemoModeQb && nowMinsQb < 0 && isTodayQb) {
      try {
        var hmParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
        if (hmParts.length >= 2) nowMinsQb = parseInt(hmParts[0], 10) * 60 + parseInt(hmParts[1], 10);
      } catch (_e2) { recordUiWarning('nonfatal', _e2); }
    }
    var tpSel = timeVal ? parseTime12h(timeVal) : null;
    var selMinsQb = tpSel ? (((tpSel.hour % 12) + (tpSel.period === 'PM' ? 12 : 0)) * 60 + tpSel.minute) : -1;
    var initialEditTime = (timeEl && timeEl.getAttribute('data-initial-time')) || '';
    if (dateVal && timeVal && isTodayQb && nowMinsQb >= 0 && selMinsQb >= 0 && selMinsQb < nowMinsQb && (!isEdit || timeVal !== initialEditTime)) {
      missing.push({ el: timeEl, msg: 'Selected time slot has already passed today. Choose a future slot or tomorrow\'s date.' });
    }

    if (missing.length) {
      missing.forEach(function (m) {
        if (m.el) setFieldError(m.el, m.msg);
      });
      if (errEl) {
        errEl.textContent = missing.map(function (m) { return m.msg; }).join(' ');
        errEl.classList.remove('ui-d-none'); errEl.style.display = 'block';
      }
      if (window.uiMotion && typeof window.uiMotion.error === 'function') window.uiMotion.error(submitBtn);
      if (missing[0].el) try { missing[0].el.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
      return;
    }
    if (errEl) { errEl.classList.add('ui-d-none'); errEl.style.display = 'none'; }

    var useMotionProcess = !!(submitBtn && window.uiMotion && typeof window.uiMotion.process === 'function');
    var origSubmitLabel = isEdit ? 'Update Appointment' : 'Save Appointment';
    function setSubmitBusy(busy) {
      if (!submitBtn || useMotionProcess) return;
      if (busy) {
        submitBtn.disabled = true;
        submitBtn.setAttribute('aria-busy', 'true');
        submitBtn.textContent = 'Saving...';
      } else {
        submitBtn.disabled = false;
        submitBtn.setAttribute('aria-busy', 'false');
        submitBtn.textContent = origSubmitLabel;
      }
    }
    setSubmitBusy(true);

    var payload = {
      EventID: (eidEl && eidEl.value) || '0',
      PatientID: isNew ? '' : ((pidEl && pidEl.value) || cfg.patientId || ''),
      IsNewPatient: isNew,
      Title: titleVal,
      NewEventTitle: titleVal,
      FirstName: isNew ? firstNameVal : '',
      LastName: isNew ? lastNameVal : '',
      Gender: (genderChecked && genderChecked.value) || '1',
      Allergies: isNew && qbAllergiesEl ? (qbAllergiesEl.value || '').trim() : '',
      Mobile: cleanMob || rawMob.trim(),
      UserID: (docEl && docEl.value) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '',
      DoctorID: (docEl && docEl.value) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '',
      Location: (locEl && locEl.value) || ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.locations && window.__DENTAGRAM_DOCTOR__.locations[0] && window.__DENTAGRAM_DOCTOR__.locations[0].id) || 'loc-1'),
      DashboardLocationId: getDashboardBranchId(),
      NewEventDate: dateVal,
      NewEventTime: timeVal,
      NewEventDuration: (durEl && durEl.value) || '15',
      Treatment: (treatEl && treatEl.value || 'Consultation').trim(),
      ChairLabel: (chairEl && chairEl.value) || '',
      AppointmentType: (typeEl && typeEl.value) || 'Consult',
      autoCheckIn: Boolean(!isEdit && autoCheckInEl && autoCheckInEl.checked),
      CheckConflict: true,
      AllowAfterHours: false
    };

    var savePromise = submitSaveEventWithConfirm(payload, {
      on409: function (conflictMsg) {
        setSubmitBusy(false);
        if (errEl) {
          errEl.textContent = conflictMsg;
          errEl.classList.remove('ui-d-none');
          errEl.style.display = 'block';
        }
      },
      onRetry: function () {
        if (errEl) {
          errEl.classList.add('ui-d-none');
          errEl.style.display = 'none';
        }
        setSubmitBusy(true);
      }
    });
    if (useMotionProcess) {
      savePromise = window.uiMotion.process(submitBtn, savePromise, {
        successText: isEdit ? 'Appointment updated' : 'Appointment booked',
        errorText: 'Could not save appointment'
      });
    }
    savePromise
      .then(function (saveRes) {
        setSubmitBusy(false);
        closeModal();
        finalizeQuickBookSuccess(payload, dateVal, timeVal, isEdit, payload.Mobile || '', { afterHours: Boolean(saveRes && saveRes.afterHours) });
      })
      .catch(function (err) {
        setSubmitBusy(false);
        if (!err || (!err.cancelled && !err.alreadyShown)) {
          if (errEl) {
            errEl.textContent = formatFriendlyError(err, 'Could not save appointment. Please try again.');
            errEl.classList.remove('ui-d-none'); errEl.style.display = 'block';
          }
        }
      });
  }
}

/* Dashboard Slot Helpers: Day Selection, WASM Slot Period Filter & Anchored Booked Slot Popover */
var _pendingDaySwitchPeriodSync = false;

function getClinicIstTodayDMY() {
  try {
    return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  } catch (e) {
    recordUiWarning('getClinicIstTodayDMY', e);
    return '';
  }
}

export function selectDayCard(el) {
  if (!el) return;
  var root = el.closest('#appointmentDayScroll') || document;
  root.querySelectorAll('.DayScrollItem').forEach(function (item) {
    var on = item === el;
    item.classList.toggle('active', on);
    item.classList.toggle('selectedDayScrollItem', on);
    item.setAttribute('aria-pressed', on ? 'true' : 'false');
  });
  var clickedDate = (el.getAttribute('data-appointmentdate') || el.getAttribute('data-date') || '').trim();
  var todayStr = getClinicIstTodayDMY();
  _pendingDaySwitchPeriodSync = Boolean(clickedDate && todayStr && clickedDate !== todayStr);
}

export function filterSlotPeriod(btn, period) {
  if (!btn) return;
  var wrap = btn.closest('.ui-slots-wrap');
  if (!wrap) return;
  var want = period || 'all';
  if (_pendingDaySwitchPeriodSync && wrap.closest('#AppointmentTimingsdiv')) {
    var nextPeriod = '';
    var nextChip = wrap.querySelector('.AppointmentTime[data-next-open-slot="true"]');
    if (nextChip) {
      var nextSec = nextChip.closest('.ui-slot-section');
      if (nextSec) nextPeriod = nextSec.getAttribute('data-slot-period') || '';
    }
    if (!nextPeriod) {
      var nextSlotLabel = wrap.getAttribute('data-next-open-slot') || '';
      var parsedNext = nextSlotLabel ? parseTimeLabel(nextSlotLabel) : null;
      if (parsedNext) {
        var nextMins = ((parsedNext.hour % 12) + (parsedNext.period === 'PM' ? 12 : 0)) * 60 + parsedNext.minute;
        nextPeriod = nextMins < 12 * 60 ? 'morning' : (nextMins < 17 * 60 ? 'afternoon' : 'evening');
      }
    }
    if (!nextPeriod && want === 'evening') {
      var earlierOrder = ['morning', 'afternoon'];
      for (var ei = 0; ei < earlierOrder.length; ei++) {
        var eSec = wrap.querySelector('.ui-slot-section[data-slot-period="' + earlierOrder[ei] + '"]');
        if (eSec && Number(eSec.getAttribute('data-open') || 0) > 0) {
          nextPeriod = earlierOrder[ei];
          break;
        }
      }
    }
    if (nextPeriod && nextPeriod !== want && (want === 'evening' || (want !== 'all' && !wrap.querySelector('.ui-slot-section[data-slot-period="' + want + '"] .AppointmentTime[data-next-open-slot="true"]')))) {
      var altBtn = wrap.querySelector('.ui-slot-filter[data-period="' + nextPeriod + '"]');
      if (altBtn) {
        want = nextPeriod;
        btn = altBtn;
      }
    }
    _pendingDaySwitchPeriodSync = false;
  }
  wrap.querySelectorAll('.ui-slot-filter').forEach(function (b) {
    var on = b === btn;
    b.classList.toggle('is-active', on);
    b.classList.toggle('active', on);
    b.setAttribute('aria-selected', on ? 'true' : 'false');
    b.setAttribute('tabindex', on ? '0' : '-1');
  });

  var openCnt = 0, bookedCnt = 0, blockedCnt = 0, pastCnt = 0;
  wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
    var p = sec.getAttribute('data-slot-period') || '';
    var show = (want === 'all' || p === want);
    sec.hidden = !show;
    sec.style.display = show ? '' : 'none';
    if (!show) return;
    if (sec.hasAttribute('data-booked')) {
      openCnt += Number(sec.getAttribute('data-open') || 0);
      bookedCnt += Number(sec.getAttribute('data-booked') || 0);
      blockedCnt += Number(sec.getAttribute('data-blocked') || 0);
      pastCnt += Number(sec.getAttribute('data-past') || 0);
      return;
    }
    sec.querySelectorAll('.AppointmentTime').forEach(function (slotEl) {
      if (slotEl.classList.contains('is-blocked') || slotEl.classList.contains('BlockedSlot') || slotEl.getAttribute('data-blocked') === 'true') {
        blockedCnt++;
      } else if (slotEl.getAttribute('data-booked') === 'true' || slotEl.classList.contains('HasAppointment')) {
        bookedCnt++;
      } else if (slotEl.getAttribute('data-past') === 'true' || slotEl.classList.contains('is-past')) {
        pastCnt++;
      } else {
        openCnt++;
      }
    });
  });

  var setCount = function (sel, val) {
    var el = wrap.querySelector(sel);
    if (el) el.textContent = String(val);
  };
  setCount('[data-legend-count="open"]', openCnt);
  setCount('[data-legend-count="booked"]', bookedCnt);
  setCount('[data-legend-count="blocked"]', blockedCnt);
  setCount('[data-legend-count="past"]', pastCnt);
}

var _qbpPrevFocus = null;
function closeQuickBookPopover() {
  var bd = document.getElementById('uiQuickBookPopoverBackdrop');
  if (bd) bd.remove();
  var existing = document.getElementById('uiQuickBookPopover');
  if (existing) existing.remove();
  if (_qbpPrevFocus && document.contains(_qbpPrevFocus) && typeof _qbpPrevFocus.focus === 'function') {
    try { _qbpPrevFocus.focus(); } catch (e) { recordUiWarning('qbp.restoreFocus', e); }
  }
  _qbpPrevFocus = null;
}

function resolvePatientMobileSync(patientId, fallbackMobile) {
  var clean = String(fallbackMobile || '').trim();
  if (clean.replace(/\D/g, '').length >= 10) return clean;
  if (patientId && Array.isArray(coreState.patientsCache)) {
    var hit = coreState.patientsCache.find(function (p) { return String(p.id) === String(patientId); });
    if (hit && hit.mobile) return String(hit.mobile);
  }
  return clean;
}

function finalizeQuickBookSuccess(payload, dateVal, timeVal, isEdit, rawMobile, opts) {
  var afterHours = Boolean(opts && opts.afterHours);
  var titleVal = (payload && (payload.Title || payload.NewEventTitle || payload.FirstName)) || 'patient';
  var clinicName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
  var mobile = resolvePatientMobileSync(payload && payload.PatientID, rawMobile || (payload && payload.Mobile));
  var waMsg = 'Hi ' + titleVal + ', your appointment at ' + clinicName + ' is confirmed for ' + formatDisplayDateShort(dateVal) + ' at ' + timeVal + '.';
  var waUrl = uiBuildWaUrl(mobile, waMsg);
  refreshActiveScheduleViews(dateVal);
  notifyDataChanged('appointments');
  uiTrack(isEdit ? 'appointment_updated' : 'appointment_booked');
  var tags = [];
  if (payload && payload.autoCheckIn && !isEdit) tags.push('Checked in');
  if (afterHours) tags.push('After-hours');
  var suffix = tags.length ? (' · ' + tags.join(' · ')) : '';
  var actions = waUrl ? [{ label: 'Send WhatsApp confirmation', href: waUrl, target: '_blank', ariaLabel: 'Send WhatsApp confirmation to ' + titleVal }] : [];
  showToast((isEdit ? 'Updated appointment for ' : 'Booked ') + titleVal + ' · ' + formatDisplayDateShort(dateVal) + ' ' + timeVal + suffix + '.', {
    type: 'success',
    actions: actions,
    durationMs: actions.length ? 7500 : 3500
  });
}

function computeNextOpenSlots(dateStr, bookedTimes, blockedTimes, isToday, nowMins, maxCount) {
  var limit = maxCount || 3;
  var model = buildClinicSlotsForDateClient(dateStr);
  if (!model || !Array.isArray(model.all) || !model.all.length) return [];
  var bookedSet = {};
  (Array.isArray(bookedTimes) ? bookedTimes : []).forEach(function (t) { bookedSet[parseTime12h(t).label] = true; });
  var blockedSet = {};
  (Array.isArray(blockedTimes) ? blockedTimes : []).forEach(function (t) { blockedSet[parseTime12h(t).label] = true; });
  var out = [];
  for (var i = 0; i < model.all.length && out.length < limit; i++) {
    var lbl = model.all[i];
    if (bookedSet[lbl] || blockedSet[lbl]) continue;
    if (isToday && Number.isFinite(nowMins) && nowMins >= 0) {
      var tp = parseTime12h(lbl);
      var mins = ((tp.hour % 12) + (tp.period === 'PM' ? 12 : 0)) * 60 + tp.minute;
      if (mins < nowMins) continue;
    }
    out.push(lbl);
  }
  return out;
}

function renderQuickBookOpenChips(containerEl, slots, selectedTime, onPick) {
  if (!containerEl) return;
  if (!Array.isArray(slots) || !slots.length) {
    uiSwapHtml(containerEl, '<span class="small text-muted">No open slots left today.</span>');
    return;
  }
  uiSwapHtml(containerEl, slots.map(function (slot) {
    var isSel = parseTime12h(slot).label === parseTime12h(selectedTime || '').label;
    return '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-qb-next-chip tabular-nums' + (isSel ? ' is-selected is-active' : '') + '" data-qbp-slot="' + escHtml(slot) + '">' + escHtml(slot) + '</button>';
  }).join(''));
  containerEl.querySelectorAll('[data-qbp-slot]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      var val = btn.getAttribute('data-qbp-slot') || '';
      containerEl.querySelectorAll('[data-qbp-slot]').forEach(function (b) {
        var on = b === btn;
        b.classList.toggle('is-selected', on);
        b.classList.toggle('is-active', on);
      });
      if (typeof onPick === 'function') onPick(val);
    });
  });
}

function submitSaveEventWithConfirm(reqPayload, opts) {
  var cfg = opts || {};
  return window.fetch('/calendar/saveevent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(reqPayload)
  }).then(function (r) {
    applyKpisFromResponse(r);
    if (r.status === 409) {
      return parseJsonResponse(r).catch(function () { return { conflict: true, error: 'This time slot is already booked.' }; }).then(function (conflictData) {
        var conflictMsg = (conflictData && (conflictData.error || conflictData.message)) || 'This time slot is already booked.';
        if (typeof cfg.on409 === 'function') cfg.on409(conflictMsg);
        var isBlockedConflict = Boolean(conflictData && (conflictData.blocked || conflictData.blockedSlot || /blocked/i.test(conflictMsg)));
        if (isBlockedConflict) {
          var blkErr = new Error(conflictMsg);
          blkErr.status = 409;
          blkErr.alreadyShown = true;
          throw blkErr;
        }
        var isClosedConflict = Boolean(
          conflictData && (
            conflictData.closed ||
            conflictData.afterHours ||
            conflictData.requiresAfterHoursConfirm ||
            (!conflictData.conflict && /clinic is closed/i.test(conflictMsg))
          )
        );
        if (isClosedConflict) {
          if (reqPayload.AllowAfterHours) {
            var closedErr = new Error(conflictMsg);
            closedErr.status = 409;
            closedErr.alreadyShown = true;
            throw closedErr;
          }
          return openConfirmModal({
            title: 'Clinic Closed',
            message: conflictMsg + ' Do you want to book this appointment on a closed day anyway?',
            confirmLabel: 'Book Anyway',
            cancelLabel: 'Choose Another Day',
            danger: false
          }).then(function (confirmed) {
            if (!confirmed) {
              var cancelClosedErr = new Error(conflictMsg);
              cancelClosedErr.cancelled = true;
              cancelClosedErr.alreadyShown = true;
              throw cancelClosedErr;
            }
            if (typeof cfg.onRetry === 'function') cfg.onRetry();
            return submitSaveEventWithConfirm(Object.assign({}, reqPayload, { AllowAfterHours: true }), cfg);
          });
        }
        if (reqPayload.ForceDoubleBook) {
          var dblErr = new Error(conflictMsg);
          dblErr.status = 409;
          dblErr.alreadyShown = true;
          throw dblErr;
        }
        return openConfirmModal({
          title: 'Time Slot Conflict',
          message: conflictMsg + ' Do you want to double-book this slot anyway?',
          confirmLabel: 'Double-Book Anyway',
          cancelLabel: 'Choose Another Slot',
          danger: false
        }).then(function (confirmed) {
          if (!confirmed) {
            var cancelErr = new Error(conflictMsg);
            cancelErr.cancelled = true;
            cancelErr.alreadyShown = true;
            throw cancelErr;
          }
          if (typeof cfg.onRetry === 'function') cfg.onRetry();
          return submitSaveEventWithConfirm(Object.assign({}, reqPayload, { ForceDoubleBook: true }), cfg);
        });
      });
    }
    var isAfterHours = Boolean(r.headers && typeof r.headers.get === 'function' && r.headers.get('X-Dentagram-After-Hours') === '1');
    return r.text().then(function (txt) {
      if (!r.ok || String(txt || '').trim() !== 'True') {
        var errText = String(txt || '').trim();
        try {
          if (errText && errText.charAt(0) === '{') {
            var jErr = JSON.parse(errText);
            if (jErr && (jErr.error || jErr.message)) errText = String(jErr.error || jErr.message);
          }
        } catch (_pe) { recordUiWarning('nonfatal', _pe); }
        var httpErr = new Error(errText || (r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : ('Server returned HTTP ' + r.status)));
        httpErr.status = r.status;
        throw httpErr;
      }
      return { ok: true, txt: txt, afterHours: isAfterHours };
    });
  });
}

function submitQuickBookPayload(payload, opts) {
  var cfg = opts || {};
  return submitSaveEventWithConfirm(payload, {
    on409: cfg.on409,
    onRetry: cfg.onRetry
  }).then(function (res) {
    if (typeof cfg.onSuccess === 'function') cfg.onSuccess();
    finalizeQuickBookSuccess(payload, payload.NewEventDate, payload.NewEventTime, Boolean(cfg.isEdit), cfg.mobile || payload.Mobile || '', { afterHours: Boolean(res && res.afterHours) });
    return res;
  });
}

export function openQuickBookPopover(opts) {
  var cfg = (opts && typeof opts === 'object') ? opts : {};
  if (cfg.eventId && String(cfg.eventId) !== '0') {
    openQuickBookModal(cfg);
    return;
  }
  var anchor = cfg.anchor || null;
  closeBookedSlotPopover();
  closeQuickBookPopover();

  var selDate = cfg.date || '';
  if (!selDate) {
    var activeDay = document.querySelector('#appointmentDayScroll .DayScrollItem.active, #appointmentDayScroll .DayScrollItem.selectedDayScrollItem');
    if (activeDay) selDate = activeDay.getAttribute('data-date') || activeDay.getAttribute('data-appointmentdate') || '';
  }
  if (!selDate) {
    try {
      selDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    } catch (e) { recordUiWarning('qbp.dateFmt', e); selDate = ''; }
  }
  var selTime = cfg.time || '';
  if (!selTime) {
    var nextChip = document.querySelector('#AppointmentTimingsdiv .AppointmentTime[data-next-open-slot="true"]')
      || document.querySelector('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([aria-disabled="true"])');
    if (nextChip) selTime = nextChip.getAttribute('data-time') || nextChip.textContent.replace(/·\s*Next/i, '').trim();
  }
  if (!selTime) {
    try {
      var nowParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
      var hh = Number((nowParts.find(function (p) { return p.type === 'hour'; }) || {}).value || 10);
      var mm = Number((nowParts.find(function (p) { return p.type === 'minute'; }) || {}).value || 0);
      var nowMinsPop = hh * 60 + mm;
      var todaySlots = computeNextOpenSlots(selDate, [], [], true, nowMinsPop, 1);
      if (todaySlots.length) {
        selTime = todaySlots[0];
      } else {
        var tmr = new Date(Date.now() + 86400000);
        selDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(tmr);
        var tmrSlots = computeNextOpenSlots(selDate, [], [], false, -1, 1);
        selTime = tmrSlots[0] || '09:00 AM';
      }
    } catch (_e) { recordUiWarning('qbp.timeFmt', _e); selTime = '09:00 AM'; }
  }
  var activeLoc = cfg.locationId || getDashboardBranchId() || '';
  var docs = (window.__DENTAGRAM_DOCTOR__ && Array.isArray(window.__DENTAGRAM_DOCTOR__.locations)) ? window.__DENTAGRAM_DOCTOR__.locations : [];
  if ((!activeLoc || activeLoc === 'all') && docs[0] && docs[0].id) activeLoc = String(docs[0].id);
  if (!activeLoc || activeLoc === 'all') activeLoc = 'loc-1';
  var doctorId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '';
  var doctorName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) || 'Doctor';
  var hideBranch = docs.length <= 1;
  var dialHint = '+' + getClinicDialCode();
  _qbpPrevFocus = document.activeElement;

  var backdrop = document.createElement('div');
  backdrop.id = 'uiQuickBookPopoverBackdrop';
  backdrop.className = 'ui-modal-backdrop ui-qb-popover-backdrop is-open';
  backdrop.setAttribute('data-ui-modal', 'open');
  backdrop.setAttribute('role', 'presentation');

  var pop = document.createElement('div');
  pop.id = 'uiQuickBookPopover';
  pop.className = 'ui-qb-popover ui-qb-popover-centered';
  pop.setAttribute('role', 'dialog');
  pop.setAttribute('aria-modal', 'true');
  pop.setAttribute('aria-label', 'Quick book appointment');
  var locOptions = (docs.length ? docs : [{ id: 'loc-1', name: 'Main Clinic' }]).map(function (l) {
    return '<option value="' + escHtml(l.id) + '"' + (String(l.id) === String(activeLoc) ? ' selected' : '') + '>' + escHtml(l.name || 'Main Clinic') + '</option>';
  }).join('');
  var headerTime = selTime ? (formatDisplayDateShort(selDate) + ' · ' + selTime) : formatDisplayDateShort(selDate);

  uiSwapHtml(pop,
    '<div class="ui-qb-popover-head">' +
      '<div>' +
        '<div class="ui-qb-popover-title" id="qbpHeaderTitle">' + (selTime ? ('Book Next · ' + escHtml(selTime)) : 'Quick Book Slot') + '</div>' +
        '<div class="ui-qb-popover-meta" id="qbpHeaderMeta">' + escHtml(headerTime) + '</div>' +
      '</div>' +
      '<button type="button" class="ui-modal-close" data-qbp-close="1" aria-label="Close quick book">&times;</button>' +
    '</div>' +
    '<div class="ui-qb-popover-tabs" role="tablist" aria-label="Booking mode">' +
      '<button type="button" class="ui-qb-popover-tab is-active" role="tab" aria-selected="true" data-qbp-mode="existing">Existing Patient</button>' +
      '<button type="button" class="ui-qb-popover-tab" role="tab" aria-selected="false" data-qbp-mode="walkin">New Patient / Walk-in</button>' +
    '</div>' +
    '<form id="qbpForm" novalidate>' +
      '<input type="hidden" id="qbpPatientId" value="' + escHtml(cfg.patientId || '') + '">' +
      '<input type="hidden" id="qbpPatientMobile" value="' + escHtml(cfg.mobile || '') + '">' +
      '<div id="qbpExistingWrap" class="ui-relative">' +
        '<label class="ui-qb-label" for="qbpSearch">Patient</label>' +
        '<input class="form-control form-control-sm" id="qbpSearch" type="text" autocomplete="off" placeholder="Type name or 10-digit phone..." value="' + escHtml(cfg.patientName || '') + '">' +
        '<div id="qbpSuggestions" class="ui-qb-suggestions ui-d-none" role="listbox"></div>' +
      '</div>' +
      '<div id="qbpWalkinWrap" class="ui-d-none">' +
        '<div class="ui-qb-grid-2 mb-2">' +
          '<div class="ui-qb-field">' +
            '<label class="ui-qb-label" for="qbpWalkinName">First Name *</label>' +
            '<input class="form-control form-control-sm" id="qbpWalkinName" type="text" placeholder="e.g. Aarav" maxlength="50" autocomplete="off">' +
          '</div>' +
          '<div class="ui-qb-field">' +
            '<label class="ui-qb-label" for="qbpWalkinLastName">Last Name</label>' +
            '<input class="form-control form-control-sm" id="qbpWalkinLastName" type="text" placeholder="Optional" maxlength="50" autocomplete="off">' +
          '</div>' +
        '</div>' +
        '<div class="ui-qb-grid-2 mb-2">' +
          '<div class="ui-qb-field">' +
            '<label class="ui-qb-label" for="qbpWalkinMobile">Mobile *</label>' +
            '<input class="form-control form-control-sm tabular-nums" id="qbpWalkinMobile" type="tel" placeholder="10-digit mobile (' + escHtml(dialHint) + ' ok)" maxlength="20" autocomplete="off">' +
          '</div>' +
          '<div class="ui-qb-field">' +
            '<span class="ui-qb-label">Gender</span>' +
            '<div class="ui-gender-pills" role="radiogroup" aria-label="Patient gender">' +
              '<label class="ui-gender-pill" for="qbpGenM"><input type="radio" name="qbpWalkinGender" id="qbpGenM" value="1"><span>Male</span></label>' +
              '<label class="ui-gender-pill" for="qbpGenF"><input type="radio" name="qbpWalkinGender" id="qbpGenF" value="2"><span>Female</span></label>' +
              '<label class="ui-gender-pill" for="qbpGenO"><input type="radio" name="qbpWalkinGender" id="qbpGenO" value="3"><span>Other</span></label>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ui-qb-field mb-2">' +
          '<label class="ui-qb-label" for="qbpWalkinAllergies">Allergies / Medical Alerts</label>' +
          '<input class="form-control form-control-sm" id="qbpWalkinAllergies" type="text" placeholder="e.g. Penicillin, Diabetes (optional)" maxlength="200" autocomplete="off">' +
        '</div>' +
        '<div class="custom-control custom-checkbox">' +
          '<input type="checkbox" class="custom-control-input" id="qbpAutoCheckIn" value="1">' +
          '<label class="custom-control-label small" for="qbpAutoCheckIn">Check In immediately (add straight to waiting queue)</label>' +
        '</div>' +
      '</div>' +
      '<div class="mt-2">' +
        '<label class="ui-qb-label" for="qbpTreatment">Visit</label>' +
        '<select class="form-control form-control-sm" id="qbpTreatment">' +
          '<option value="Consultation|15" selected>Consultation (15m)</option>' +
          '<option value="Scaling & Polishing|30">Scaling &amp; Polishing (30m)</option>' +
          '<option value="Follow-up|15">Follow-up (15m)</option>' +
          '<option value="RCT Sitting|45">RCT Sitting (45m)</option>' +
          '<option value="Extraction|30">Extraction (30m)</option>' +
        '</select>' +
      '</div>' +
      '<div class="mt-2">' +
        '<label class="ui-qb-label" for="qbpTime">Time &middot; Next open</label>' +
        '<div class="d-flex flex-wrap align-items-center ui-gap-1-5">' +
          '<input class="form-control form-control-sm tabular-nums ui-flex-none ui-qbp-time" id="qbpTime" value="' + escHtml(selTime || '10:00 AM') + '">' +
          '<div id="qbpNextSlots" class="d-flex flex-wrap ui-gap-1 ui-flex-auto"></div>' +
        '</div>' +
      '</div>' +
      '<details class="ui-qb-popover-more">' +
        '<summary>More (Doctor' + (hideBranch ? '' : ', Branch') + ', Chair, Type, Date, Notes)</summary>' +
        '<div class="pt-2 ui-d-grid ui-gap-2">' +
          '<div class="ui-d-grid ui-grid-2 ui-gap-2">' +
            '<div><label class="ui-qb-label" for="qbpDate">Date</label><input class="form-control form-control-sm tabular-nums" id="qbpDate" value="' + escHtml(selDate) + '"></div>' +
            '<div><label class="ui-qb-label" for="qbpDoctor">Doctor</label><select class="form-control form-control-sm" id="qbpDoctor"><option value="' + escHtml(doctorId) + '">' + escHtml(doctorName) + '</option></select></div>' +
          '</div>' +
          '<div class="ui-d-grid ui-grid-2 ui-gap-2">' +
            '<div><label class="ui-qb-label" for="qbpChairLabel">Chair</label><select class="form-control form-control-sm" id="qbpChairLabel"><option value="">Auto / Any</option><option value="Chair 1">Chair 1</option><option value="Chair 2">Chair 2</option><option value="Chair 3">Chair 3</option></select></div>' +
            '<div><label class="ui-qb-label" for="qbpAppointmentType">Visit Type</label><select class="form-control form-control-sm" id="qbpAppointmentType"><option value="Consult">Consult</option><option value="RCT">RCT</option><option value="Ortho">Ortho</option><option value="Surgery">Surgery</option><option value="Scaling">Scaling</option><option value="Follow-Up">Follow-Up</option></select></div>' +
          '</div>' +
          '<div class="' + (hideBranch ? 'd-none' : '') + '"' + (hideBranch ? ' hidden' : '') + '><label class="ui-qb-label" for="qbpBranch">Branch</label><select class="form-control form-control-sm" id="qbpBranch">' + locOptions + '</select></div>' +
          '<div><label class="ui-qb-label" for="qbpNotes">Notes</label><input class="form-control form-control-sm" id="qbpNotes" placeholder="Optional chief complaint"></div>' +
        '</div>' +
      '</details>' +
      '<div id="qbpError" class="ui-field-error ui-d-none ui-mt-2" role="alert"></div>' +
      '<div class="ui-qb-popover-actions">' +
        '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-cancel-btn-compact" data-qbp-close="1">Cancel</button>' +
        '<button type="submit" class="ui-btn ui-btn-primary ui-btn-sm ui-process-btn" id="qbpSubmitBtn" data-ui-process="1">Book Slot</button>' +
      '</div>' +
    '</form>');

  backdrop.appendChild(pop);
  document.body.appendChild(backdrop);
  backdrop.addEventListener('click', function (ev) {
    if (ev.target === backdrop) closeQuickBookPopover();
  });

  var mode = 'existing';
  var searchEl = pop.querySelector('#qbpSearch');
  var pidEl = pop.querySelector('#qbpPatientId');
  var pmobEl = pop.querySelector('#qbpPatientMobile');
  var sugEl = pop.querySelector('#qbpSuggestions');
  var walkinWrap = pop.querySelector('#qbpWalkinWrap');
  var existWrap = pop.querySelector('#qbpExistingWrap');
  var walkinNameEl = pop.querySelector('#qbpWalkinName');
  var walkinLastEl = pop.querySelector('#qbpWalkinLastName');
  var walkinMobEl = pop.querySelector('#qbpWalkinMobile');
  var walkinAllergiesEl = pop.querySelector('#qbpWalkinAllergies');
  var dateEl = pop.querySelector('#qbpDate');
  var timeEl = pop.querySelector('#qbpTime');
  var nextSlotsEl = pop.querySelector('#qbpNextSlots');
  var branchEl = pop.querySelector('#qbpBranch');
  var errEl = pop.querySelector('#qbpError');
  var submitBtn = pop.querySelector('#qbpSubmitBtn');
  var hdrTitle = pop.querySelector('#qbpHeaderTitle');
  var hdrMeta = pop.querySelector('#qbpHeaderMeta');

  function syncHeaderTime() {
    var dv = (dateEl && dateEl.value) || selDate;
    var tv = parseTime12h((timeEl && timeEl.value) || selTime || '10:00 AM').label;
    if (hdrTitle) hdrTitle.textContent = 'Book Next · ' + tv;
    if (hdrMeta) hdrMeta.textContent = formatDisplayDateShort(dv) + ' · ' + tv;
  }

  function refreshNextOpenChips() {
    if (!nextSlotsEl) return;
    var dv = (dateEl && dateEl.value) || selDate;
    var locVal = (branchEl && branchEl.value) || activeLoc;
    var qs = '?date=' + encodeURIComponent(dv) + (locVal && locVal !== 'all' ? ('&locationId=' + encodeURIComponent(locVal)) : '');
    uiFetch('/api/booked-times' + qs, { cache: 'no-store', silent: true, parseJson: true })
      .then(function (data) {
        if (!document.contains(pop)) return;
        var chips = computeNextOpenSlots(
          dv,
          data && data.bookedTimes,
          data && data.blockedTimes,
          Boolean(data && data.isToday),
          Number(data && data.nowMinutesIST != null ? data.nowMinutesIST : -1),
          3
        );
        renderQuickBookOpenChips(nextSlotsEl, chips, timeEl ? timeEl.value : selTime, function (picked) {
          if (timeEl) timeEl.value = picked;
          selTime = picked;
          syncHeaderTime();
        });
      })
      .catch(function (err) {
        recordUiWarning('qbp.nextSlots', err);
        var fallbackChips = computeNextOpenSlots(dv, [], [], false, -1, 3);
        renderQuickBookOpenChips(nextSlotsEl, fallbackChips, timeEl ? timeEl.value : selTime, function (picked) {
          if (timeEl) timeEl.value = picked;
          selTime = picked;
          syncHeaderTime();
        });
      });
  }
  refreshNextOpenChips();
  if (dateEl) dateEl.addEventListener('change', function () { syncHeaderTime(); refreshNextOpenChips(); });
  if (branchEl) branchEl.addEventListener('change', refreshNextOpenChips);
  if (timeEl) timeEl.addEventListener('change', syncHeaderTime);

  pop.querySelectorAll('[data-qbp-close]').forEach(function (b) {
    b.addEventListener('click', closeQuickBookPopover);
  });

  function setMode(nextMode) {
    mode = nextMode;
    pop.querySelectorAll('[data-qbp-mode]').forEach(function (t) {
      var on = t.getAttribute('data-qbp-mode') === mode;
      t.classList.toggle('is-active', on);
      t.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    existWrap.classList.toggle('ui-d-none', mode !== 'existing');
    walkinWrap.classList.toggle('ui-d-none', mode !== 'walkin');
    errEl.classList.add('ui-d-none');
    if (mode === 'walkin') {
      if (!walkinNameEl.value && searchEl.value) {
        var preParts = searchEl.value.trim().split(/\s+/);
        walkinNameEl.value = preParts[0] || '';
        if (walkinLastEl && !walkinLastEl.value && preParts.length > 1) {
          walkinLastEl.value = preParts.slice(1).join(' ');
        }
      }
      try { walkinNameEl.focus(); } catch (e) { recordUiWarning('qbp.focusWalkin', e); }
    } else {
      try { searchEl.focus(); } catch (e) { recordUiWarning('qbp.focusSearch', e); }
    }
  }

  pop.querySelectorAll('[data-qbp-mode]').forEach(function (t) {
    t.addEventListener('click', function () { setMode(t.getAttribute('data-qbp-mode')); });
  });

  function renderSug(q) {
    fetchPatientsList().then(function (list) {
      if (!document.contains(pop)) return;
      var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
        ? window.pulseWasm.rankPatients(q, list, 6)
        : list.filter(function (p) {
            return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
          }).slice(0, 6).map(function (p) { return { item: p }; });
      if (!ranked.length) {
        uiSwapHtml(sugEl, '<div class="ui-qb-sug-empty"><span>No match found.</span><button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qbp-to-walkin="1">Walk-in / New</button></div>');
        var btnW = sugEl.querySelector('[data-qbp-to-walkin]');
        if (btnW) {
          btnW.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
          btnW.addEventListener('click', function () { sugEl.classList.add('ui-d-none'); setMode('walkin'); });
        }
        sugEl.classList.remove('ui-d-none');
        return;
      }
      uiSwapHtml(sugEl, ranked.map(function (r) {
        var p = r.item;
        return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '">' +
          '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
          '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
        '</button>';
      }).join(''));
      sugEl.querySelectorAll('.ui-qb-sug-item').forEach(function (btn) {
        btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
        btn.addEventListener('click', function () {
          pidEl.value = btn.getAttribute('data-pid') || '';
          if (pmobEl) pmobEl.value = btn.getAttribute('data-mobile') || '';
          searchEl.value = btn.getAttribute('data-name') || '';
          sugEl.classList.add('ui-d-none');
          clearFieldError(searchEl);
        });
      });
      sugEl.classList.remove('ui-d-none');
    });
  }

  searchEl.addEventListener('focus', function () { renderSug(searchEl.value.trim()); });
  searchEl.addEventListener('input', function () { pidEl.value = ''; if (pmobEl) pmobEl.value = ''; renderSug(searchEl.value.trim()); });
  searchEl.addEventListener('blur', function () { setTimeout(function () { if (sugEl) sugEl.classList.add('ui-d-none'); }, 160); });
  searchEl.addEventListener('keydown', function (ev) {
    if (ev.key === 'Enter' && sugEl && !sugEl.classList.contains('ui-d-none')) {
      var topSug = sugEl.querySelector('.ui-qb-sug-item');
      if (topSug) {
        ev.preventDefault();
        topSug.click();
      }
    }
  });

  pop.querySelector('#qbpForm').addEventListener('submit', function (ev) {
    ev.preventDefault();
    errEl.classList.add('ui-d-none');
    clearFieldError(searchEl);
    clearFieldError(walkinNameEl);
    clearFieldError(walkinMobEl);
    var parsedDate = parseFlexibleDate(dateEl.value);
    var dVal = parsedDate ? parsedDate.ddmmyyyy : (dateEl.value || selDate).trim();
    var tVal = parseTime12h(timeEl.value || selTime || '10:00 AM').label;
    var visitRaw = (pop.querySelector('#qbpTreatment').value || 'Consultation|15').split('|');
    var treatment = visitRaw[0] || 'Consultation';
    var duration = visitRaw[1] || '15';
    var notes = (pop.querySelector('#qbpNotes').value || '').trim();
    var branchVal = (branchEl && branchEl.value) || activeLoc;
    var docVal = (pop.querySelector('#qbpDoctor').value || doctorId);
    var chairVal = (pop.querySelector('#qbpChairLabel') && pop.querySelector('#qbpChairLabel').value) || '';
    var typeVal = (pop.querySelector('#qbpAppointmentType') && pop.querySelector('#qbpAppointmentType').value) || 'Consult';
    var qbpAutoCheckInEl = pop.querySelector('#qbpAutoCheckIn');

    var payload = {
      EventID: '0',
      Location: branchVal,
      DashboardLocationId: getDashboardBranchId(),
      UserID: docVal,
      DoctorID: docVal,
      NewEventDate: dVal,
      NewEventTime: tVal,
      NewEventDuration: duration,
      Treatment: notes ? (treatment + ' - ' + notes) : treatment,
      ChairLabel: chairVal,
      AppointmentType: typeVal,
      autoCheckIn: Boolean(mode === 'walkin' && qbpAutoCheckInEl && qbpAutoCheckInEl.checked),
      CheckConflict: true
    };
    var patientMobile = pmobEl ? pmobEl.value : '';

    if (mode === 'walkin') {
      var wnFirst = (walkinNameEl.value || '').trim();
      var wnLast = (walkinLastEl && walkinLastEl.value || '').trim();
      var wm = normalizePhoneDigits(walkinMobEl.value);
      if (!wnFirst) { setFieldError(walkinNameEl, 'Enter the patient first name.'); walkinNameEl.focus(); return; }
      if (wm.length !== 10) { setFieldError(walkinMobEl, 'Enter a valid 10-digit mobile number.'); walkinMobEl.focus(); return; }
      if (!wnLast && /\s+/.test(wnFirst)) {
        var wnParts = wnFirst.split(/\s+/);
        wnFirst = wnParts[0] || wnFirst;
        wnLast = wnParts.slice(1).join(' ');
      }
      var wnFull = (wnFirst + (wnLast ? ' ' + wnLast : '')).trim();
      var qbpGen = pop.querySelector('input[name="qbpWalkinGender"]:checked');
      payload.IsNewPatient = true;
      payload.FirstName = wnFirst;
      payload.LastName = wnLast;
      payload.Gender = (qbpGen && qbpGen.value) || '1';
      payload.Allergies = (walkinAllergiesEl && walkinAllergiesEl.value || '').trim();
      payload.Title = wnFull;
      payload.NewEventTitle = wnFull;
      payload.Mobile = wm;
      patientMobile = wm;
    } else {
      var nm = (searchEl.value || '').trim();
      if (!nm) { setFieldError(searchEl, 'Search and select a patient, or switch to Walk-in / New.'); searchEl.focus(); return; }
      if (!pidEl.value) {
        var autoMatch = resolveUniqueCachedPatient(nm);
        if (autoMatch && autoMatch.id) {
          pidEl.value = String(autoMatch.id);
          nm = autoMatch.fullName || nm;
          searchEl.value = nm;
          if (pmobEl && autoMatch.mobile) {
            pmobEl.value = autoMatch.mobile;
            patientMobile = autoMatch.mobile;
          }
        } else {
          setFieldError(searchEl, 'Select a patient from the suggestions list, or switch to Walk-in / New.');
          searchEl.focus();
          renderSug(nm);
          return;
        }
      }
      payload.IsNewPatient = false;
      payload.PatientID = pidEl.value;
      payload.Title = nm;
      payload.NewEventTitle = nm;
    }

    if (submitBtn.disabled || submitBtn.getAttribute('aria-busy') === 'true') return;
    submitBtn.disabled = true;
    submitBtn.setAttribute('aria-busy', 'true');
    var useMotionQb = Boolean(window.uiMotion && typeof window.uiMotion.process === 'function');
    if (!useMotionQb) submitBtn.textContent = 'Booking...';
    var qbReq = submitQuickBookPayload(payload, {
      isEdit: false,
      mobile: patientMobile,
      onSuccess: closeQuickBookPopover,
      on409: function (conflictMsg) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        if (!useMotionQb) submitBtn.textContent = 'Book Slot';
        errEl.textContent = conflictMsg;
        errEl.classList.remove('ui-d-none');
      },
      onRetry: function () {
        errEl.classList.add('ui-d-none');
        submitBtn.disabled = true;
        submitBtn.setAttribute('aria-busy', 'true');
        if (!useMotionQb) submitBtn.textContent = 'Booking...';
      }
    });
    if (useMotionQb) {
      qbReq = window.uiMotion.process(submitBtn, qbReq, {
        successText: 'Appointment booked',
        errorText: 'Could not book slot'
      });
    }
    qbReq.catch(function (err) {
      submitBtn.disabled = false;
      submitBtn.removeAttribute('aria-busy');
      if (!useMotionQb) submitBtn.textContent = 'Book Slot';
      if (!err || (!err.cancelled && !err.alreadyShown)) {
        errEl.textContent = formatFriendlyError(err, 'Could not book this slot.');
        errEl.classList.remove('ui-d-none');
      }
    });
  });

  setTimeout(function () { try { searchEl.focus(); } catch (e) { recordUiWarning('qbp.initFocus', e); } }, 20);
}

function closeBookedSlotPopover() {
  var existing = document.getElementById('uiBookedSlotPopover');
  if (existing) existing.remove();
}


export function wireBookedSlotPopovers() {
  document.addEventListener('click', function (e) {
    var qbPop = document.getElementById('uiQuickBookPopover');
    if (qbPop && qbPop.contains(e.target)) return;
    var bookNextBtn = e.target && e.target.closest ? e.target.closest('#homeBookNextSlotBtn') : null;
    if (bookNextBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var nextChip = document.querySelector('#AppointmentTimingsdiv .AppointmentTime[data-next-open-slot="true"]')
        || document.querySelector('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([aria-disabled="true"])');
      var nextDt = (nextChip && nextChip.getAttribute('data-appointmentdate')) || '';
      var nextTm = (nextChip && (nextChip.getAttribute('data-time') || nextChip.textContent.replace(/·\s*Next/i, '').trim())) || '';
      openQuickBookPopover({ anchor: bookNextBtn, date: nextDt, time: nextTm, locationId: getDashboardBranchId() });
      return;
    }
    var openSlot = e.target && e.target.closest ? e.target.closest('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([aria-disabled="true"]):not(.is-blocked):not(.BlockedSlot)') : null;
    if (openSlot) {
      e.preventDefault();
      e.stopImmediatePropagation();
      openQuickBookPopover({
        anchor: openSlot,
        date: openSlot.getAttribute('data-appointmentdate') || '',
        time: openSlot.getAttribute('data-time') || openSlot.textContent.replace(/·\s*Next/i, '').trim(),
        locationId: openSlot.getAttribute('data-location-id') || getDashboardBranchId()
      });
      return;
    }
    if (qbPop) {
      var activeModalBd = e.target && e.target.closest ? e.target.closest('.ui-modal-backdrop') : null;
      if (activeModalBd && activeModalBd.id !== 'uiQuickBookPopoverBackdrop') return;
      closeQuickBookPopover();
    }

    var pop = document.getElementById('uiBookedSlotPopover');
    if (pop && pop.contains(e.target)) return;
    if (e.target && e.target.closest && e.target.closest('.ui-status-stepper, .ui-status-step, .ui-slot-pill')) return;
    var slot = e.target && e.target.closest ? e.target.closest('.AppointmentTime.HasAppointment, .AppointmentTime.bookedAppointment') : null;
    if (!slot) {
      closeBookedSlotPopover();
      return;
    }
    e.preventDefault();
    closeBookedSlotPopover();
    var dt = slot.getAttribute('data-appointmentdate') || '';
    var tm = slot.getAttribute('data-time') || slot.textContent.trim();
    var locId = slot.getAttribute('data-location-id') || getDashboardBranchId() || '';
    var box = document.createElement('div');
    box.id = 'uiBookedSlotPopover';
    box.className = 'ui-slot-popover';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-label', 'Booked appointment details');
    uiSwapHtml(box, '<div class="ui-p-3 ui-fs-13 ui-text-muted">Loading appointment details...</div>');
    document.body.appendChild(box);

    var rect = slot.getBoundingClientRect();
    var top = rect.bottom + 8;
    var left = Math.min(window.innerWidth - 300, Math.max(12, rect.left));
    if (top + 220 > window.innerHeight) top = Math.max(64, rect.top - 220);
    box.style.top = top + 'px';
    box.style.left = left + 'px';

    var popUrl = '/home/getappointmentdetailspopover?date=' + encodeURIComponent(dt) + '&time=' + encodeURIComponent(tm);
    if (locId && locId !== 'all') popUrl += '&locationId=' + encodeURIComponent(locId);
    uiFetch(popUrl, { silent: true })
      .then(function (r) { return r.text(); })
      .then(function (html) {
        if (html && document.contains(box)) uiSwapHtml(box, html);
      })
      .catch(function (err) {
        if (document.contains(box)) {
          uiSwapHtml(box, '<div class="p-3 small text-danger" role="alert">' + escHtml(formatFriendlyError(err, 'Unable to load appointment details.')) + '</div>');
        }
      });
  }, true);

  document.addEventListener('htmx:afterRequest', function (e) {
    var detail = e && e.detail;
    var elt = detail && detail.elt;
    if (!elt) return;
    var reqPath = String((detail.pathInfo && detail.pathInfo.requestPath) || (detail.requestConfig && detail.requestConfig.path) || '').toLowerCase();
    var ok = Boolean(detail.successful);
    if (ok && (reqPath.indexOf('/home/appointmentstatus') === 0 || reqPath.indexOf('/home/patientcheckin') === 0)) {
      var stepBtn = elt.matches && elt.matches('.ui-status-step, .ui-slot-pill') ? elt : null;
      if (stepBtn) {
        var group = stepBtn.closest('.ui-status-stepper');
        if (group) {
          group.querySelectorAll('.ui-status-step, .ui-slot-pill').forEach(function (b) {
            var on = b === stepBtn;
            b.classList.toggle('is-active', on);
            b.setAttribute('aria-pressed', on ? 'true' : 'false');
            if (on) b.setAttribute('aria-current', 'step');
            else b.removeAttribute('aria-current');
          });
        }
      }
      if (elt.closest && elt.closest('#uiBookedSlotPopover')) {
        refreshActiveScheduleViews();
      }
    }
  });

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      var confirmOpen = document.querySelector('.ui-modal-backdrop[data-ui-modal="open"]:not(#uiQuickBookPopoverBackdrop)');
      if (confirmOpen) return;
      closeBookedSlotPopover();
      closeQuickBookPopover();
    }
  });
}

