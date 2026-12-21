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

    function saveMovedEvent(ev, newDateObj, newHour) {
      var prevStart = parseEvDateTime(ev);
      var post = function (dateDmy, time12h) {
        return fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            EventID: ev.id,
            PatientID: ev.patientId,
            PatientName: ev.title,
            NewEventDate: dateDmy,
            NewAppointmentTime: time12h,
            Duration: ev.duration || 30,
            Treatment: ev.treatment || 'Consultation',
            DashboardLocationId: ev.locationId || ''
          })
        }).then(function (r) {
          if (!r.ok) return r.text().then(function (txt) { throw new Error(txt || 'Could not move appointment'); });
          return true;
        });
      };
      var newTime = fmt12h(newHour, 0);
      post(dmyOf(newDateObj), newTime).then(function () {
        if (window.dentagramSync) window.dentagramSync.notify('appointments');
        if (window.showToast) {
          window.showToast('Rescheduled to ' + displayOf(newDateObj) + ' ' + newTime, {
            type: 'success',
            actionLabel: 'Undo',
            durationMs: 7000,
            onAction: function () {
              if (!prevStart) return;
              var origDt = parseClinicDate(prevStart.iso);
              if (!origDt) return;
              post(dmyOf(origDt), fmt12h(prevStart.hour, prevStart.min)).then(function () {
                fetchAndRender();
                if (window.dentagramSync) window.dentagramSync.notify('appointments');
              }).catch(function (uErr) {
                if (window.uiNotify) window.uiNotify((uErr && uErr.message) || 'Could not undo reschedule.', 'error');
              });
            }
          });
        }
        fetchAndRender();
      }).catch(function (err) {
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

    function eventPillHtml(ev, dtInfo) {
      var cls = ev.blocked ? 'ui-cal-ev is-blocked' : 'ui-cal-ev';
      var tLabel = fmt12h(dtInfo.hour, dtInfo.min);
      var dragAttr = ev.blocked ? '' : ' draggable="true"';
      return '<button type="button" class="' + cls + '" data-ev-id="' + esc(ev.id) + '"' + dragAttr + ' title="' + esc((ev.title || '') + ' · ' + tLabel) + '">' +
        '<span class="ui-cal-ev-time tabular-nums">' + esc(tLabel) + '</span> ' +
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
      var time12h = fmt12h(hr, 0);
      var locVal = (document.getElementById('LnameC') || {}).value;
      var pop = document.createElement('div');
      pop.className = 'card shadow p-2 ui-cal-quick-popover';
      pop.setAttribute('role', 'dialog');
      pop.setAttribute('aria-label', 'Quick book slot');
      pop.innerHTML =
        '<div class="d-flex align-items-center justify-content-between mb-1">' +
          '<strong class="small">' + esc(displayOf(dtObj) + ' · ' + time12h) + '</strong>' +
          '<button type="button" class="ui-modal-close js-cal-pop-close" aria-label="Close">&times;</button>' +
        '</div>' +
        '<input type="search" class="form-control form-control-sm mb-1 js-cal-pop-q" placeholder="Search patient name or phone..." autocomplete="off" aria-label="Search patient">' +
        '<div class="list-group list-group-flush mb-1 js-cal-pop-results ui-max-h-140 ui-overflow-auto-y"></div>' +
        '<div class="d-flex align-items-center justify-content-between mb-2 ui-gap-1" role="group" aria-label="Duration">' +
          '<span class="small text-muted">Duration:</span>' +
          '<div class="btn-group btn-group-sm">' +
            '<button type="button" class="btn btn-outline-secondary js-cal-dur" data-dur="15">15m</button>' +
            '<button type="button" class="btn btn-primary active js-cal-dur" data-dur="30">30m</button>' +
            '<button type="button" class="btn btn-outline-secondary js-cal-dur" data-dur="45">45m</button>' +
          '</div>' +
        '</div>' +
        '<div class="d-flex align-items-center justify-content-between ui-gap-1-5">' +
          '<button type="button" class="btn btn-xs btn-outline-secondary js-cal-pop-full">Full form</button>' +
          '<button type="button" class="btn btn-xs btn-primary js-cal-pop-save" disabled>Book Slot</button>' +
        '</div>';
      pop.style.position = 'fixed';
      pop.style.zIndex = '1060';
      pop.style.width = '280px';
      var rect = cellEl.getBoundingClientRect();
      var left = Math.min(window.innerWidth - 296, Math.max(12, rect.left));
      var top = Math.min(window.innerHeight - 280, Math.max(12, rect.bottom + 4));
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
      document.body.appendChild(pop);
      activeQuickPopover = pop;

      var selDur = 30;
      var selPt = null;
      var qInp = pop.querySelector('.js-cal-pop-q');
      var resEl = pop.querySelector('.js-cal-pop-results');
      var saveBtn = pop.querySelector('.js-cal-pop-save');
      var searchTimer = null;

      pop.querySelector('.js-cal-pop-close').addEventListener('click', closeSlotQuickPopover);
      pop.querySelector('.js-cal-pop-full').addEventListener('click', function () {
        closeSlotQuickPopover();
        if (window.uiOpenQuickBook) {
          var cfg = { date: dateDmy, time: calView === 'month' ? '' : time12h };
          if (locVal && locVal !== 'all') cfg.locationId = locVal;
          window.uiOpenQuickBook(cfg);
        }
      });
      pop.querySelectorAll('.js-cal-dur').forEach(function (db) {
        db.addEventListener('click', function () {
          selDur = parseInt(db.getAttribute('data-dur'), 10) || 30;
          pop.querySelectorAll('.js-cal-dur').forEach(function (b) {
            var on = b === db;
            b.classList.toggle('btn-primary', on);
            b.classList.toggle('active', on);
            b.classList.toggle('btn-outline-secondary', !on);
          });
        });
      });

      function runLookup(q) {
        fetch('/api/patients?active=true&q=' + encodeURIComponent(q || ''), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return r.json();
          })
          .then(function (d) {
            var pts = (d && Array.isArray(d.patients) ? d.patients : []).slice(0, 6);
            if (!pts.length) {
              resEl.innerHTML = '<div class="small text-muted px-2 py-1">No matching patients</div>';
              return;
            }
            resEl.innerHTML = pts.map(function (pt) {
              return '<button type="button" class="list-group-item list-group-item-action py-1 px-2 small js-cal-pop-pt" data-id="' + esc(pt.id) + '" data-name="' + esc(pt.fullName || '') + '">' +
                '<strong>' + esc(pt.fullName || 'Patient') + '</strong> <span class="text-muted tabular-nums">' + esc(pt.mobile || '') + '</span></button>';
            }).join('');
          })
          .catch(function (err) {
            resEl.innerHTML = '<div class="small text-danger px-2 py-1">' + esc((err && err.message) || 'Search failed') + '</div>';
          });
      }
      qInp.addEventListener('input', function () {
        selPt = null;
        saveBtn.disabled = true;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(function () { runLookup(qInp.value.trim()); }, 160);
      });
      resEl.addEventListener('click', function (ev) {
        var b = ev.target && ev.target.closest ? ev.target.closest('.js-cal-pop-pt') : null;
        if (!b) return;
        selPt = { id: b.getAttribute('data-id'), name: b.getAttribute('data-name') };
        qInp.value = selPt.name;
        saveBtn.disabled = false;
        resEl.innerHTML = '';
        saveBtn.focus();
      });
      saveBtn.addEventListener('click', function () {
        if (!selPt || !selPt.id) return;
        saveBtn.disabled = true;
        fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            EventID: '0',
            PatientID: selPt.id,
            PatientName: selPt.name,
            NewEventDate: dateDmy,
            NewAppointmentTime: time12h,
            Duration: selDur,
            Treatment: 'Consultation',
            DashboardLocationId: (locVal && locVal !== 'all') ? locVal : ''
          })
        })
          .then(function (r) {
            if (!r.ok) return r.text().then(function (t) { throw new Error(t || 'Could not book slot.'); });
            return true;
          })
          .then(function () {
            closeSlotQuickPopover();
            if (window.uiNotify) window.uiNotify('Booked ' + selPt.name + ' (' + selDur + 'm).', 'success');
            if (window.dentagramSync) window.dentagramSync.notify('appointments');
            fetchAndRender();
          })
          .catch(function (err) {
            saveBtn.disabled = false;
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not book slot.', 'error');
          });
      });
      runLookup('');
      if (typeof qInp.focus === 'function') qInp.focus();
    }

    function bindGridEvents(host) {
      var suppressNextClick = false;
      host.querySelectorAll('[data-ev-id]').forEach(function (btn) {
        var evId = btn.getAttribute('data-ev-id');
        var ev = allEvents.find(function (x) { return String(x.id) === String(evId); });
        if (!ev) return;
        btn.addEventListener('dragstart', function (e) {
          if (ev.blocked) { e.preventDefault(); return; }
          draggedEventId = ev.id;
          if (e.dataTransfer) e.dataTransfer.setData('text/plain', String(ev.id));
        });
        if (!ev.blocked) {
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

    function fetchAndRender() {
      var loc = (document.getElementById('LnameC') || {}).value || 'all';
      return fetch('/calendar/getdiaryevents?locationId=' + encodeURIComponent(loc), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : []; })
        .then(function (list) {
          allEvents = Array.isArray(list) ? list : [];
          hydrateDoctorFilter(allEvents);
          renderCalendar();
        }).catch(function () { allEvents = []; renderCalendar(); });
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

      document.querySelectorAll('.js-cal-view').forEach(function (b) {
        b.addEventListener('click', function () { calView = b.getAttribute('data-view') || 'week'; renderCalendar(); });
      });
      if (prevBtn) prevBtn.addEventListener('click', function () {
        anchorDate = calView === 'month' ? new Date(anchorDate.getFullYear(), anchorDate.getMonth() - 1, 1) : addDays(anchorDate, calView === 'day' ? -1 : -7);
        renderCalendar();
      });
      if (nextBtn) nextBtn.addEventListener('click', function () {
        anchorDate = calView === 'month' ? new Date(anchorDate.getFullYear(), anchorDate.getMonth() + 1, 1) : addDays(anchorDate, calView === 'day' ? 1 : 7);
        renderCalendar();
      });
      if (todayBtn) todayBtn.addEventListener('click', function () { anchorDate = getIstTodayDate(); renderCalendar(); });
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
