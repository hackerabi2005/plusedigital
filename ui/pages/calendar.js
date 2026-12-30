(function () {
    'use strict';

    var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    var HOURS = [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20];
    var calView = window.innerWidth < 768 ? 'day' : 'week';
    var anchorDate = getIstTodayDate();
    var allEvents = [];
    var closedDows = {};
    var draggedEventId = null;

    function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
    function pad2(n) { return String(n).padStart(2, '0'); }
    function isoOf(d) { return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
    function dmyOf(d) { return pad2(d.getDate()) + '/' + pad2(d.getMonth() + 1) + '/' + d.getFullYear(); }
    function displayOf(d) { return pad2(d.getDate()) + ' ' + MONTHS[d.getMonth()] + ' ' + d.getFullYear(); }
    function addDays(d, n) { var x = new Date(d.getFullYear(), d.getMonth(), d.getDate() + n); return x; }
    function fmt12h(hr, min) {
      var h = ((hr + 11) % 12) + 1;
      return pad2(h) + ':' + pad2(min || 0) + ' ' + (hr >= 12 ? 'PM' : 'AM');
    }

    function isSingleKeyEnabled() {
      try {
        var raw = window.localStorage.getItem('dentagram_single_key_shortcuts');
        return raw !== 'false' && raw !== '0';
      } catch (e) {
        console.warn('Shortcut pref read failed:', e);
        return true;
      }
    }

    function getIstTodayDate() {
      try {
        var iso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
        var p = iso.split('-');
        if (p.length === 3) return new Date(parseInt(p[0], 10), parseInt(p[1], 10) - 1, parseInt(p[2], 10));
      } catch (_e) {
        console.warn('IST date fallback:', _e);
      }
      var now = new Date();
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    }

    function makeStrictDate(y, mZero, d) {
      if (!Number.isInteger(y) || !Number.isInteger(mZero) || !Number.isInteger(d)) return null;
      if (y < 1900 || y > 2100 || mZero < 0 || mZero > 11 || d < 1 || d > 31) return null;
      var dt = new Date(y, mZero, d);
      if (dt.getFullYear() !== y || dt.getMonth() !== mZero || dt.getDate() !== d) return null;
      return dt;
    }

    function parseClinicDate(raw) {
      var s = String(raw || '').trim();
      if (!s) return null;
      var iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
      if (iso) return makeStrictDate(parseInt(iso[1], 10), parseInt(iso[2], 10) - 1, parseInt(iso[3], 10));
      var monMap = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
      var monM = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})$/);
      if (monM && monMap[monM[2].slice(0, 3).toLowerCase()] !== undefined) {
        return makeStrictDate(parseInt(monM[3], 10), monMap[monM[2].slice(0, 3).toLowerCase()], parseInt(monM[1], 10));
      }
      var dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
      if (dmy) return makeStrictDate(parseInt(dmy[3], 10), parseInt(dmy[2], 10) - 1, parseInt(dmy[1], 10));
      return null;
    }

    function parseEvDateTime(ev) {
      var s = String((ev && ev.start) || '');
      var m = s.match(/^(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);
      if (!m) return null;
      return {
        iso: m[1] + '-' + m[2] + '-' + m[3],
        hour: m[4] ? parseInt(m[4], 10) : 9,
        min: m[5] ? parseInt(m[5], 10) : 0
      };
    }

    function loadClosedDays() {
      return fetch('/api/appointments', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load clinic timings (HTTP ' + r.status + ').');
          return r.json();
        })
        .then(function (st) {
          closedDows = {};
          var list = (st && Array.isArray(st.appointmentTimingsList)) ? st.appointmentTimingsList : [];
          var dayNames = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
          list.forEach(function (t) {
            if (!t || !/closed|holiday|off/i.test(String(t.status || ''))) return;
            var raw = String(t.day || '').toLowerCase();
            dayNames.forEach(function (dn, idx) {
              if (raw.indexOf(dn) !== -1) closedDows[idx] = true;
            });
          });
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not load clinic timings.', 'error');
        });
    }

    function hydrateDoctorFilter(evs) {
      var docSel = document.getElementById('calDoctorFilter');
      if (!docSel) return;
      var cur = docSel.value || 'all';
      var names = {};
      evs.forEach(function (ev) { if (ev.doctorName) names[ev.doctorName] = true; });
      var list = Object.keys(names).sort();
      docSel.innerHTML = '<option value="all">All Doctors</option>' + list.map(function (n) {
        return '<option value="' + esc(n) + '"' + (n === cur ? ' selected' : '') + '>' + esc(n) + '</option>';
      }).join('');
    }

    function postMoveEvent(ev, dateDmy, time12h, flags) {
      var extra = flags || {};
      var payload = {
        EventID: ev.id,
        PatientID: ev.patientId,
        PatientName: ev.title,
        NewEventDate: dateDmy,
        NewAppointmentTime: time12h,
        Duration: ev.duration || 30,
        Treatment: ev.treatment || 'Consultation',
        DashboardLocationId: ev.locationId || ''
      };
      if (ev.chairLabel || ev.chair_label) payload.ChairLabel = ev.chairLabel || ev.chair_label;
      if (ev.appointmentType || ev.appointment_type) payload.AppointmentType = ev.appointmentType || ev.appointment_type;
      if (extra.AllowAfterHours) payload.AllowAfterHours = true;
      if (extra.ForceDoubleBook) payload.ForceDoubleBook = true;
      return fetch('/calendar/saveevent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      }).then(function (r) {
        if (r.status === 409) {
          return r.json().catch(function () { return { conflict: true, error: 'This time slot is already booked.' }; }).then(function (cData) {
            var msg = (cData && (cData.error || cData.message)) || 'This time slot is already booked.';
            var isBlocked = Boolean(cData && (cData.blocked || cData.blockedSlot || /blocked/i.test(msg)));
            if (isBlocked) throw new Error(msg);
            var isClosed = Boolean(cData && (cData.closed || cData.afterHours || cData.requiresAfterHoursConfirm || (!cData.conflict && /clinic is closed/i.test(msg))));
            var confirmFn = typeof window.uiConfirm === 'function' ? window.uiConfirm : null;
            if (isClosed) {
              if (extra.AllowAfterHours || !confirmFn) throw new Error(msg);
              return confirmFn({
                title: 'Clinic Closed',
                message: msg + ' Move this appointment onto a closed day anyway?',
                confirmLabel: 'Move Anyway',
                cancelLabel: 'Cancel',
                danger: false
              }).then(function (ok) {
                if (!ok) {
                  var ce = new Error(msg);
                  ce.cancelled = true;
                  throw ce;
                }
                return postMoveEvent(ev, dateDmy, time12h, Object.assign({}, extra, { AllowAfterHours: true }));
              });
            }
            if (extra.ForceDoubleBook || !confirmFn) throw new Error(msg);
            return confirmFn({
              title: 'Time Slot Conflict',
              message: msg + ' Double-book this slot anyway?',
              confirmLabel: 'Double-Book Anyway',
              cancelLabel: 'Cancel',
              danger: false
            }).then(function (ok) {
              if (!ok) {
                var ce2 = new Error(msg);
                ce2.cancelled = true;
                throw ce2;
              }
              return postMoveEvent(ev, dateDmy, time12h, Object.assign({}, extra, { ForceDoubleBook: true }));
            });
          });
        }
        var afterHours = Boolean(r.headers && r.headers.get && r.headers.get('X-Dentagram-After-Hours') === '1');
        if (!r.ok) return r.text().then(function (txt) { throw new Error(txt || 'Could not move appointment'); });
        return { ok: true, afterHours: afterHours };
      });
    }

    function saveMovedEvent(ev, newDateObj, newHour) {
      var prevStart = parseEvDateTime(ev);
      var newTime = fmt12h(newHour, 0);
      postMoveEvent(ev, dmyOf(newDateObj), newTime, {}).then(function (res) {
        if (window.dentagramSync) window.dentagramSync.notify('appointments');
        var ahTag = (res && res.afterHours) ? ' · After-hours' : '';
        if (window.showToast) {
          window.showToast('Rescheduled to ' + displayOf(newDateObj) + ' ' + newTime + ahTag, {
            type: 'success',
            actionLabel: 'Undo',
            durationMs: 7000,
            onAction: function () {
              if (!prevStart) return;
              var origDt = parseClinicDate(prevStart.iso);
              if (!origDt) return;
              postMoveEvent(ev, dmyOf(origDt), fmt12h(prevStart.hour, prevStart.min), {}).then(function () {
                fetchAndRender();
                if (window.dentagramSync) window.dentagramSync.notify('appointments');
              }).catch(function (uErr) {
                if (uErr && uErr.cancelled) return;
                if (window.uiNotify) window.uiNotify((uErr && uErr.message) || 'Could not undo reschedule.', 'error');
              });
            }
          });
        }
        fetchAndRender();
      }).catch(function (err) {
        if (err && err.cancelled) return;
        if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not move appointment.', 'error');
      });
    }

    function filteredEvents() {
      var docVal = (document.getElementById('calDoctorFilter') || {}).value || 'all';
      return allEvents.filter(function (ev) {
        if (ev.blocked) return true;
        return docVal === 'all' || !ev.doctorName || String(ev.doctorName).toLowerCase() === docVal.toLowerCase();
      });
    }

    function getEventStatusMeta(ev) {
      if (ev && ev.blocked) return { cls: 'is-blocked', label: 'Blocked', icon: 'fas fa-ban', draggable: false };
      var st = String((ev && ev.status) || 'Confirmed').trim().toLowerCase();
      if (st === 'checked in' || st === 'checked-in' || st === 'waiting') {
        return { cls: 'is-checked-in', label: ev.status || 'Checked In', icon: 'far fa-clock', draggable: true };
      }
      if (st === 'in chair' || st === 'in progress' || st === 'consulting') {
        return { cls: 'is-in-chair', label: ev.status || 'In Chair', icon: 'fas fa-stethoscope', draggable: true };
      }
      if (st === 'completed' || st === 'done') {
        return { cls: 'is-completed', label: 'Completed', icon: 'far fa-check-circle', draggable: false };
      }
      if (st === 'cancelled' || st === 'canceled' || st === 'no-show' || st === 'no show') {
        return { cls: 'is-cancelled', label: ev.status || 'Cancelled', icon: 'far fa-times-circle', draggable: false };
      }
      return { cls: 'is-confirmed', label: ev && ev.status ? ev.status : 'Confirmed', icon: 'far fa-calendar-check', draggable: true };
    }

    function getEventDurationMins(ev) {
      var d = Number(ev && ev.duration);
      if (Number.isFinite(d) && d > 0) return Math.round(d);
      var s = ev && ev.start ? new Date(ev.start) : null;
      var e = ev && ev.end ? new Date(ev.end) : null;
      if (s && e && !Number.isNaN(s.getTime()) && !Number.isNaN(e.getTime()) && e > s) {
        return Math.max(5, Math.round((e.getTime() - s.getTime()) / 60000));
      }
      return 15;
    }

    function getDurationClass(mins) {
      if (mins > 75) return 'dur-90';
      if (mins > 50) return 'dur-60';
      if (mins > 35) return 'dur-45';
      if (mins > 20) return 'dur-30';
      return 'dur-15';
    }

    function getEventTypeClass(ev) {
      if (!ev || ev.blocked) return '';
      var raw = String(ev.appointmentType || ev.appointment_type || ev.treatment || '').toLowerCase();
      if (/\brct\b|root\s*canal|endo|pulp/.test(raw)) return 'is-type-rct';
      if (/ortho|braces|aligner|wire|retainer/.test(raw)) return 'is-type-ortho';
      if (/extract|surg|implant|flap|impaction|biopsy/.test(raw)) return 'is-type-surgery';
      if (/scal|clean|polish|whitening|bleach|fluoride/.test(raw)) return 'is-type-scaling';
      if (/consult|checkup|exam|follow/.test(raw)) return 'is-type-consult';
      return '';
    }

    function getResourceColsClass(count) {
      var n = Math.max(1, Math.min(6, Number(count) || 1));
      return 'is-cols-' + n;
    }

    function eventPillHtml(ev, dtInfo) {
      var meta = getEventStatusMeta(ev);
      var typeCls = getEventTypeClass(ev);
      var durMins = getEventDurationMins(ev);
      var durCls = getDurationClass(durMins);
      var tLabel = fmt12h(dtInfo.hour, dtInfo.min);
      var dragAttr = meta.draggable ? ' draggable="true"' : '';
      var tip = (ev.title || 'Appointment') + ' · ' + tLabel + ' · ' + durMins + 'm · ' + meta.label + (ev.cancelReason ? ' (' + ev.cancelReason + ')' : '');
      var ariaLabel = tLabel + ' ' + durMins + 'm ' + (ev.title || 'Appointment') + ' — ' + meta.label + (ev.cancelReason ? ' (' + ev.cancelReason + ')' : '');
      return '<button type="button" class="ui-cal-ev ' + meta.cls + (typeCls ? (' ' + typeCls) : '') + ' ' + durCls + '" data-ev-id="' + esc(ev.id) + '" data-ev-status="' + esc(meta.label) + '" data-duration="' + esc(durMins) + '"' + dragAttr + ' title="' + esc(tip) + '" aria-label="' + esc(ariaLabel) + '">' +
        '<span class="ui-cal-ev-top">' +
          '<span class="ui-cal-ev-meta"><i class="' + meta.icon + ' ui-cal-ev-icon" aria-hidden="true"></i><span class="ui-cal-ev-time tabular-nums">' + esc(tLabel) + '</span></span>' +
          '<span class="ui-cal-ev-dur tabular-nums">' + esc(durMins) + 'm</span>' +
        '</span>' +
        '<span class="ui-cal-ev-title">' + esc(ev.title || 'Appointment') + '</span></button>';
    }

    function renderCalendar() {
      var host = document.getElementById('calendar');
      var titleEl = document.getElementById('calPeriodTitle');
      if (!host) return;
      document.querySelectorAll('.js-cal-view').forEach(function (b) {
        var on = b.getAttribute('data-view') === calView;
        b.classList.toggle('btn-primary', on);
        b.classList.toggle('active', on);
        b.classList.toggle('btn-outline-secondary', !on);
      });
      var evs = filteredEvents();
      var todayIso = isoOf(getIstTodayDate());
      var byDate = {};
      evs.forEach(function (ev) {
        var info = parseEvDateTime(ev);
        if (!info) return;
        (byDate[info.iso] = byDate[info.iso] || []).push({ ev: ev, info: info });
      });

      if (calView === 'month') {
        if (titleEl) titleEl.textContent = MONTHS[anchorDate.getMonth()] + ' ' + anchorDate.getFullYear();
        var first = new Date(anchorDate.getFullYear(), anchorDate.getMonth(), 1);
        var start = addDays(first, -first.getDay());
        var html = '<div class="ui-cal-month">';
        DAYS.forEach(function (dn) { html += '<div class="ui-cal-head">' + dn + '</div>'; });
        for (var i = 0; i < 42; i++) {
          var d = addDays(start, i);
          var iso = isoOf(d);
          var isMuted = d.getMonth() !== anchorDate.getMonth();
          var isClosed = Boolean(closedDows[d.getDay()]);
          var dayCls = 'ui-cal-day' + (iso === todayIso ? ' is-today' : '') + (isMuted ? ' is-other' : '') + (isClosed ? ' ui-cal-closed' : '');
          var items = (byDate[iso] || []).map(function (x) { return eventPillHtml(x.ev, x.info); }).join('');
          html += '<div class="' + dayCls + '" data-date="' + iso + '" data-hour="10">' +
            '<div class="ui-cal-day-num tabular-nums">' + d.getDate() + (isClosed ? ' <span class="ui-cal-closed-tag">CLOSED</span>' : '') + '</div>' +
            '<div class="ui-cal-day-evs">' + items + '</div></div>';
        }
        html += '</div>';
        if (window.uiSwapHtml) window.uiSwapHtml(host, html);
        else { host.innerHTML = html; if (window.htmx) window.htmx.process(host); }
      } else if (calView === 'doctor' || calView === 'chair') {
        var dayIso = isoOf(anchorDate);
        var isClosedDay = Boolean(closedDows[anchorDate.getDay()]);
        var dayEvs = (byDate[dayIso] || []);
        var labelsMap = {};
        if (calView === 'doctor') {
          allEvents.forEach(function (e) {
            if (!e.blocked && e.doctorName) labelsMap[String(e.doctorName).trim()] = true;
          });
          dayEvs.forEach(function (x) {
            if (!x.ev.blocked && !x.ev.doctorName) labelsMap['Unassigned'] = true;
          });
          var resCols = Object.keys(labelsMap).sort();
          if (!resCols.length) resCols = [(window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) || 'Doctor 1'];
        } else {
          ['Chair 1', 'Chair 2'].forEach(function (c) { labelsMap[c] = true; });
          allEvents.forEach(function (e) {
            var ch = String(e.chairLabel || e.chair_label || '').trim();
            if (!e.blocked && ch) labelsMap[ch] = true;
          });
          var resCols = Object.keys(labelsMap).sort();
        }
        if (titleEl) titleEl.textContent = DAYS[anchorDate.getDay()] + ', ' + displayOf(anchorDate) + (calView === 'chair' ? ' · By Chair' : ' · By Doctor');
        var resGridCls = 'ui-cal-timegrid is-resource-cols ' + getResourceColsClass(resCols.length);
        var rOut = '<div class="' + resGridCls + '"><div class="ui-cal-corner"></div>';
        resCols.forEach(function (colLabel) {
          rOut += '<div class="ui-cal-head' + (dayIso === todayIso ? ' is-today' : '') + (isClosedDay ? ' ui-cal-closed' : '') + '">' +
            esc(colLabel) + (isClosedDay ? '<div class="ui-cal-closed-tag">CLOSED</div>' : '') + '</div>';
        });
        HOURS.forEach(function (hr) {
          rOut += '<div class="ui-cal-hour tabular-nums">' + fmt12h(hr, 0).replace(':00 ', ' ') + '</div>';
          resCols.forEach(function (colLabel) {
            var matched = dayEvs.filter(function (x) {
              if (x.info.hour !== hr) return false;
              if (x.ev.blocked) return true;
              if (calView === 'doctor') {
                return (String(x.ev.doctorName || '').trim() || 'Unassigned') === colLabel;
              }
              var ch = String(x.ev.chairLabel || x.ev.chair_label || '').trim() || 'Chair 1';
              return ch === colLabel;
            }).map(function (x) { return eventPillHtml(x.ev, x.info); }).join('');
            rOut += '<div class="ui-cal-slot' + (dayIso === todayIso ? ' is-today' : '') + (isClosedDay ? ' ui-cal-closed' : '') + '" data-date="' + dayIso + '" data-hour="' + hr + '" data-resource="' + esc(colLabel) + '">' + matched + '</div>';
          });
        });
        rOut += '</div>';
        if (window.uiSwapHtml) window.uiSwapHtml(host, rOut);
        else host.innerHTML = rOut;
      } else {
        var cols = [];
        if (calView === 'day') {
          cols = [anchorDate];
          if (titleEl) titleEl.textContent = DAYS[anchorDate.getDay()] + ', ' + displayOf(anchorDate);
        } else {
          var wkStart = addDays(anchorDate, -anchorDate.getDay());
          for (var w = 0; w < 7; w++) cols.push(addDays(wkStart, w));
          if (titleEl) titleEl.textContent = displayOf(cols[0]) + ' — ' + displayOf(cols[6]);
        }
        var gridCls = calView === 'day' ? 'ui-cal-timegrid is-day' : 'ui-cal-timegrid';
        var out = '<div class="' + gridCls + '"><div class="ui-cal-corner"></div>';
        cols.forEach(function (d) {
          var iso = isoOf(d);
          var isClosed = Boolean(closedDows[d.getDay()]);
          out += '<div class="ui-cal-head' + (iso === todayIso ? ' is-today' : '') + (isClosed ? ' ui-cal-closed' : '') + '">' +
            DAYS[d.getDay()] + ' <span class="tabular-nums">' + d.getDate() + ' ' + MONTHS[d.getMonth()] + '</span>' +
            (isClosed ? '<div class="ui-cal-closed-tag">CLOSED</div>' : '') + '</div>';
        });
        HOURS.forEach(function (hr) {
          out += '<div class="ui-cal-hour tabular-nums">' + fmt12h(hr, 0).replace(':00 ', ' ') + '</div>';
          cols.forEach(function (d) {
            var iso = isoOf(d);
            var isClosed = Boolean(closedDows[d.getDay()]);
            var cellEvs = (byDate[iso] || []).filter(function (x) { return x.info.hour === hr; })
              .map(function (x) { return eventPillHtml(x.ev, x.info); }).join('');
            out += '<div class="ui-cal-slot' + (iso === todayIso ? ' is-today' : '') + (isClosed ? ' ui-cal-closed' : '') + '" data-date="' + iso + '" data-hour="' + hr + '">' + cellEvs + '</div>';
          });
        });
        out += '</div>';
        host.innerHTML = out;
      }
      bindGridEvents(host);
    }

    var activeQuickPopover = null;
    function closeSlotQuickPopover() {
      if (activeQuickPopover) {
        activeQuickPopover.remove();
        activeQuickPopover = null;
      }
    }

    function openSlotQuickPopover(cellEl, dtObj, hr) {
      closeSlotQuickPopover();
      var dateDmy = dmyOf(dtObj);
      var time12h = calView === 'month' ? '' : fmt12h(hr, 0);
      var locVal = (document.getElementById('LnameC') || {}).value;
      var cfg = { date: dateDmy, time: time12h };
      if (locVal && locVal !== 'all') cfg.locationId = locVal;
      if (typeof window.uiOpenQuickBookPopover === 'function') {
        window.uiOpenQuickBookPopover(cfg);
      } else if (typeof window.uiOpenQuickBook === 'function') {
        window.uiOpenQuickBook(cfg);
      }
    }

    function bindGridEvents(host) {
      var suppressNextClick = false;
      host.querySelectorAll('[data-ev-id]').forEach(function (btn) {
        var evId = btn.getAttribute('data-ev-id');
        var ev = allEvents.find(function (x) { return String(x.id) === String(evId); });
        if (!ev) return;
        var metaEv = getEventStatusMeta(ev);
        btn.addEventListener('dragstart', function (e) {
          if (!metaEv.draggable) { e.preventDefault(); return; }
          draggedEventId = ev.id;
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', String(ev.id));
        });
        if (metaEv.draggable) {
          btn.addEventListener('pointerdown', function (e) {
            if (e.button !== 0 && e.pointerType === 'mouse') return;
            var startX = e.clientX, startY = e.clientY;
            var moved = false;
            var lastHover = null;
            function onMove(me) {
              if (!moved && Math.hypot(me.clientX - startX, me.clientY - startY) > 8) moved = true;
              if (!moved) return;
              var under = document.elementFromPoint(me.clientX, me.clientY);
              var cell = under && under.closest ? under.closest('.ui-cal-slot, .ui-cal-day') : null;
              if (lastHover && lastHover !== cell) lastHover.classList.remove('is-drop-target');
              if (cell) { cell.classList.add('is-drop-target'); lastHover = cell; }
            }
            function onUp(ue) {
              document.removeEventListener('pointermove', onMove);
              document.removeEventListener('pointerup', onUp);
              if (lastHover) lastHover.classList.remove('is-drop-target');
              if (!moved) return;
              suppressNextClick = true;
              setTimeout(function () { suppressNextClick = false; }, 120);
              var under = document.elementFromPoint(ue.clientX, ue.clientY);
              var cell = under && under.closest ? under.closest('.ui-cal-slot, .ui-cal-day') : null;
              if (!cell) return;
              var dt = parseClinicDate(cell.getAttribute('data-date'));
              var hr = parseInt(cell.getAttribute('data-hour') || '10', 10);
              if (dt) saveMovedEvent(ev, dt, hr);
            }
            document.addEventListener('pointermove', onMove);
            document.addEventListener('pointerup', onUp);
          });
        }
        btn.addEventListener('click', function (e) {
          if (suppressNextClick) { e.preventDefault(); e.stopPropagation(); return; }
          e.stopPropagation();
          if (ev.blocked) {
            var removeBlk = function () {
              fetch('/calendar/deleteblockevent', {
                method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin', body: JSON.stringify({ id: ev.id })
              }).then(function (r) {
                if (!r.ok) throw new Error('Could not remove blocked slot.');
                if (window.uiNotify) window.uiNotify('Blocked slot removed.', 'success');
                if (window.dentagramSync) window.dentagramSync.notify('appointments');
                fetchAndRender();
              }).catch(function (err) { if (window.uiNotify) window.uiNotify((err && err.message) || 'Error', 'error'); });
            };
            if (typeof window.uiConfirm === 'function') {
              window.uiConfirm({ title: 'Remove Blocked Slot', message: 'Remove "' + (ev.title || 'Blocked Time') + '"?', confirmLabel: 'Remove', onConfirm: removeBlk });
            } else removeBlk();
            return;
          }
          var dt = parseEvDateTime(ev);
          if (window.uiOpenQuickBook) {
            window.uiOpenQuickBook({
              eventId: ev.id,
              patientId: ev.patientId,
              date: dt ? dmyOf(parseClinicDate(dt.iso)) : '',
              time: dt ? fmt12h(dt.hour, dt.min) : ''
            });
          }
        });
      });
      host.querySelectorAll('.ui-cal-slot, .ui-cal-day').forEach(function (cell) {
        cell.addEventListener('dragover', function (e) {
          if (!draggedEventId) return;
          e.preventDefault();
          cell.classList.add('is-drop-target');
        });
        cell.addEventListener('dragleave', function () { cell.classList.remove('is-drop-target'); });
        cell.addEventListener('drop', function (e) {
          e.preventDefault();
          cell.classList.remove('is-drop-target');
          var ev = allEvents.find(function (x) { return String(x.id) === String(draggedEventId); });
          draggedEventId = null;
          if (!ev) return;
          var dt = parseClinicDate(cell.getAttribute('data-date'));
          var hr = parseInt(cell.getAttribute('data-hour') || '10', 10);
          if (dt) saveMovedEvent(ev, dt, hr);
        });
        cell.setAttribute('tabindex', '0');
        cell.addEventListener('click', function () {
          var dt = parseClinicDate(cell.getAttribute('data-date'));
          if (!dt) return;
          var hr = parseInt(cell.getAttribute('data-hour') || '10', 10);
          openSlotQuickPopover(cell, dt, hr);
        });
        cell.addEventListener('keydown', function (e) {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            var dt = parseClinicDate(cell.getAttribute('data-date'));
            if (dt) openSlotQuickPopover(cell, dt, parseInt(cell.getAttribute('data-hour') || '10', 10));
          }
        });
      });
    }

    function setCalendarError(msg) {
      var banner = document.getElementById('calErrorBanner');
      var msgEl = document.getElementById('calErrorMsg');
      if (!banner) return;
      if (!msg) {
        banner.classList.add('d-none');
        return;
      }
      if (msgEl) msgEl.textContent = msg;
      banner.classList.remove('d-none');
    }

    function fetchAndRender() {
      var loc = (document.getElementById('LnameC') || {}).value || 'all';
      var showCancelledEl = document.getElementById('calShowCancelled');
      var incCancel = Boolean(showCancelledEl && showCancelledEl.checked);
      var url = '/calendar/getdiaryevents?locationId=' + encodeURIComponent(loc) + (incCancel ? '&includeCancelled=1' : '');
      return fetch(url, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load calendar appointments (HTTP ' + r.status + ').');
          return r.json();
        })
        .then(function (list) {
          setCalendarError('');
          allEvents = Array.isArray(list) ? list : [];
          hydrateDoctorFilter(allEvents);
          renderCalendar();
        }).catch(function (err) {
          setCalendarError((err && err.message) || 'Could not load calendar appointments. Check your connection and retry.');
          renderCalendar();
        });
    }

    document.addEventListener('DOMContentLoaded', function () {
      var locEl = document.getElementById('LnameC');
      var docEl = document.getElementById('calDoctorFilter');
      var prevBtn = document.getElementById('calPrevBtn');
      var nextBtn = document.getElementById('calNextBtn');
      var todayBtn = document.getElementById('btnTodayCal');
      var bookBtn = document.getElementById('btnBookApptCal');
      var blkBtn = document.getElementById('btnBlockTimeCal');
      var blkForm = document.getElementById('blockSlotForm');
      var gotoForm = document.getElementById('gotoDateInlineForm');

      var viewGroup = document.querySelector('[aria-label="Calendar view switcher"]');
      if (viewGroup && !viewGroup.querySelector('[data-view="doctor"]')) {
        [
          { view: 'doctor', label: 'By Doctor' },
          { view: 'chair', label: 'By Chair' }
        ].forEach(function (spec) {
          var vBtn = document.createElement('button');
          vBtn.type = 'button';
          vBtn.className = 'btn btn-outline-secondary js-cal-view';
          vBtn.setAttribute('data-view', spec.view);
          vBtn.textContent = spec.label;
          viewGroup.appendChild(vBtn);
        });
      }
      document.querySelectorAll('.js-cal-view').forEach(function (b) {
        b.addEventListener('click', function () { calView = b.getAttribute('data-view') || 'week'; renderCalendar(); });
      });
      if (prevBtn) prevBtn.addEventListener('click', function () {
        anchorDate = calView === 'month' ? new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1) : addDays(anchorDate, (calView === 'day' || calView === 'doctor' || calView === 'chair') ? -1 : -7);
        renderCalendar();
      });
      if (nextBtn) nextBtn.addEventListener('click', function () {
        anchorDate = calView === 'month' ? new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1) : addDays(anchorDate, (calView === 'day' || calView === 'doctor' || calView === 'chair') ? 1 : 7);
        renderCalendar();
      });
      if (todayBtn) todayBtn.addEventListener('click', function () { anchorDate = getIstTodayDate(); renderCalendar(); });
      var retryBtn = document.getElementById('calRetryBtn');
      var showCancelledEl = document.getElementById('calShowCancelled');
      if (retryBtn) retryBtn.addEventListener('click', fetchAndRender);
      if (showCancelledEl) showCancelledEl.addEventListener('change', fetchAndRender);
      if (locEl) locEl.addEventListener('change', fetchAndRender);
      if (docEl) docEl.addEventListener('change', renderCalendar);
      if (bookBtn) bookBtn.addEventListener('click', function () { if (window.uiOpenQuickBook) window.uiOpenQuickBook({ date: dmyOf(anchorDate) }); });
      if (blkBtn) blkBtn.addEventListener('click', function () {
        var sd = document.getElementById('startDate'); var ed = document.getElementById('endDate');
        if (sd && !sd.value) sd.value = displayOf(anchorDate);
        if (ed && !ed.value) ed.value = displayOf(anchorDate);
        if (window.uiOpenModal) window.uiOpenModal('#blockSlotModal', blkBtn);
      });
      if (gotoForm) gotoForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var dt = parseClinicDate((document.getElementById('txtGotodate') || {}).value);
        if (dt) { anchorDate = dt; renderCalendar(); }
        else if (window.uiNotify) window.uiNotify('Enter a valid date (e.g. 10 Dec 2026 or DD/MM/YYYY).', 'error');
      });
      if (blkForm) blkForm.addEventListener('submit', function (e) {
        e.preventDefault();
        var errEl = document.getElementById('blockSlotErr');
        var fd = new FormData(blkForm);
        var payload = {};
        fd.forEach(function (v, k) { payload[k] = v; });
        fetch('/calendar/blockevent', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin', body: JSON.stringify(payload)
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
        }).then(function (w) {
          if (!w.ok || (w.data && w.data.ok === false)) throw new Error((w.data && w.data.error) || 'Could not block slot.');
          if (errEl) errEl.classList.add('d-none');
          if (window.uiCloseModal) window.uiCloseModal('#blockSlotModal');
          if (window.uiNotify) window.uiNotify('Slot blocked.', 'success');
          if (window.dentagramSync) window.dentagramSync.notify('appointments');
          fetchAndRender();
        }).catch(function (err) {
          if (errEl) { errEl.textContent = (err && err.message) || 'Error'; errEl.classList.remove('d-none'); }
        });
      });

      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && activeQuickPopover) {
          e.preventDefault();
          closeSlotQuickPopover();
          return;
        }
        var tgt = e.target;
        if (tgt && (/^(INPUT|TEXTAREA|SELECT)$/.test(tgt.tagName) || tgt.isContentEditable)) return;
        if (e.ctrlKey || e.altKey || e.metaKey || !isSingleKeyEnabled()) return;
        if (e.key === 't') {
          anchorDate = getIstTodayDate();
          renderCalendar();
        } else if (e.key === '[') {
          if (prevBtn) prevBtn.click();
        } else if (e.key === ']') {
          if (nextBtn) nextBtn.click();
        }
      });

      document.addEventListener('dentagram:data-changed', function () { fetchAndRender(); });
      loadClosedDays().then(fetchAndRender);
    });
  })();
