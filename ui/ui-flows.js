(function (window, document) {
  'use strict';

  var CLINIC_ANCHOR = '24/10/2026';
  var CLINIC_ANCHOR_TIME = new Date(2026, 9, 24).getTime();

  function getPref(key, fallback) {
    try {
      var val = window.localStorage.getItem('pulse.' + key);
      return val !== null && val !== '' ? val : fallback;
    } catch (e) {
      return fallback;
    }
  }

  function setPref(key, val) {
    try {
      if (val === undefined || val === null || val === '') return;
      window.localStorage.setItem('pulse.' + key, String(val));
    } catch (e) {}
  }

  function normalizePhone(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    if (digits.length === 12 && digits.indexOf('91') === 0) {
      digits = digits.slice(2);
    } else if (digits.length === 11 && digits.indexOf('0') === 0) {
      digits = digits.slice(1);
    }
    return digits;
  }

  function pad2(n) {
    return n < 10 ? '0' + n : String(n);
  }

  function isValidCalendarDate(day, month, year) {
    if (year < 1900 || year > 2100 || month < 1 || month > 12 || day < 1 || day > 31) {
      return false;
    }
    var probe = new Date(year, month - 1, day);
    return probe.getFullYear() === year && probe.getMonth() === month - 1 && probe.getDate() === day;
  }

  function parseDateDDMMYYYY(raw) {
    var text = String(raw || '').trim();
    if (!text) return null;
    var low = text.toLowerCase();
    if (low === 'today') {
      return { day: 24, month: 10, year: 2026, formatted: '24/10/2026' };
    }
    if (low === 'tomorrow') {
      return { day: 25, month: 10, year: 2026, formatted: '25/10/2026' };
    }

    var mIso = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(text);
    if (mIso) {
      var yIso = parseInt(mIso[1], 10);
      var moIso = parseInt(mIso[2], 10);
      var dIso = parseInt(mIso[3], 10);
      if (!isValidCalendarDate(dIso, moIso, yIso)) return null;
      return { day: dIso, month: moIso, year: yIso, formatted: pad2(dIso) + '/' + pad2(moIso) + '/' + yIso };
    }

    var mDmy = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/.exec(text);
    if (mDmy) {
      var d = parseInt(mDmy[1], 10);
      var mo = parseInt(mDmy[2], 10);
      var y = parseInt(mDmy[3], 10);
      if (y < 100) y += 2000;
      if (!isValidCalendarDate(d, mo, y)) return null;
      return { day: d, month: mo, year: y, formatted: pad2(d) + '/' + pad2(mo) + '/' + y };
    }

    return null;
  }

  function normalizeDate(raw) {
    var parsed = parseDateDDMMYYYY(raw);
    return parsed ? parsed.formatted : String(raw || '').trim();
  }

  function isPastClinicDate(ddmmyyyy) {
    var parsed = parseDateDDMMYYYY(ddmmyyyy);
    if (!parsed) return false;
    return new Date(parsed.year, parsed.month - 1, parsed.day).getTime() < CLINIC_ANCHOR_TIME;
  }

  function normalizeTime12h(raw) {
    var text = String(raw || '').trim().toUpperCase();
    if (!text) return '';
    var m12 = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(text);
    if (m12) {
      var h = parseInt(m12[1], 10);
      var min = parseInt(m12[2], 10);
      if (h < 1 || h > 12 || min < 0 || min > 59) return null;
      return pad2(h) + ':' + pad2(min) + ' ' + m12[3];
    }
    var m24 = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (m24) {
      var h24 = parseInt(m24[1], 10);
      var min24 = parseInt(m24[2], 10);
      if (h24 < 0 || h24 > 23 || min24 < 0 || min24 > 59) return null;
      var suffix = h24 >= 12 ? 'PM' : 'AM';
      var h12 = h24 % 12 || 12;
      return pad2(h12) + ':' + pad2(min24) + ' ' + suffix;
    }
    return null;
  }

  function escapeHtml(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function showFlowToast(message, opts) {
    opts = opts || {};
    var $ = window.jQuery;
    if (!$) return;
    if (!opts.actions && typeof window.DisplayMessage === 'function' && window.SuccessCheck && window.SpanStart) {
      var prefix = opts.type === 'error' && window.ErrorCross ? window.ErrorCross : window.SuccessCheck;
      window.DisplayMessage(prefix + window.SpanStart + message + (window.SpanEnd || '</span>'));
      return;
    }
    var existing = document.getElementById('uiFlowToast');
    if (existing) existing.remove();

    var alertClass = opts.type === 'error' ? 'alert-danger' : 'alert-success';
    var toast = document.createElement('div');
    toast.id = 'uiFlowToast';
    toast.className = 'alert ' + alertClass + ' d-flex flex-wrap align-items-center justify-content-between shadow-sm';
    toast.setAttribute('role', 'status');
    toast.setAttribute('aria-live', 'polite');
    toast.style.cssText = 'position:fixed;bottom:16px;right:16px;z-index:1090;max-width:460px;margin:0;gap:8px;border:1px solid var(--ui-line);';

    var msgSpan = document.createElement('span');
    msgSpan.textContent = message;
    toast.appendChild(msgSpan);

    var actionsWrap = document.createElement('div');
    actionsWrap.className = 'd-flex flex-wrap align-items-center';
    actionsWrap.style.gap = '6px';

    if (Array.isArray(opts.actions)) {
      opts.actions.forEach(function (act) {
        var el;
        if (act.href) {
          el = document.createElement('a');
          el.href = act.href;
        } else {
          el = document.createElement('button');
          el.type = 'button';
          el.addEventListener('click', function () {
            if (typeof act.onClick === 'function') act.onClick();
            toast.remove();
          });
        }
        el.className = 'btn btn-sm ' + (act.primary ? 'btn-primary' : 'btn-outline-secondary');
        el.textContent = act.label;
        actionsWrap.appendChild(el);
      });
    }

    var closeBtn = document.createElement('button');
    closeBtn.type = 'button';
    closeBtn.className = 'close ml-1';
    closeBtn.setAttribute('aria-label', 'Dismiss notice');
    closeBtn.style.minWidth = '32px';
    closeBtn.style.minHeight = '32px';
    closeBtn.innerHTML = '<span aria-hidden="true">&times;</span>';
    closeBtn.addEventListener('click', function () { toast.remove(); });
    actionsWrap.appendChild(closeBtn);
    toast.appendChild(actionsWrap);

    document.body.appendChild(toast);
  }

  function extractConditionsSummary(html) {
    var tmp = document.createElement('div');
    tmp.innerHTML = html || '';
    var checked = [];
    tmp.querySelectorAll('input[type="checkbox"]:checked').forEach(function (cb) {
      var lbl = cb.closest('label') ? cb.closest('label').textContent.trim() : (cb.value || '');
      if (lbl) checked.push(lbl);
    });
    if (checked.length) return checked;

    var badges = [];
    tmp.querySelectorAll('td, li, .condition-name, .badge').forEach(function (el) {
      var t = el.textContent.trim();
      if (t && !/no medical|none recorded|update|save/i.test(t) && t.length < 48) {
        badges.push(t);
      }
    });
    return badges.slice(0, 4);
  }

  function extractBalanceAmount(raw) {
    var text = String(raw || '').replace(/<[^>]+>/g, ' ').trim();
    var m = /(?:₹|Rs\.?|pending|due|balance)[^0-9]*([0-9]+(?:\.[0-9]+)?)/i.exec(text);
    if (m) return Number(m[1]);
    var num = /^\s*([0-9]+(?:\.[0-9]+)?)\s*$/.exec(text);
    return num ? Number(num[1]) : 0;
  }

  function extractConsentStatus(html) {
    var text = String(html || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
    if (!text || /no consent|pending|not signed/i.test(text)) {
      return 'Consent Pending';
    }
    if (/signed|accepted|consent/i.test(text)) {
      return 'Consent On File';
    }
    return 'Check Consent';
  }

  function loadSafetyStrip(patientId, target) {
    var $ = window.jQuery;
    if (!$ || !target) return;
    var $box = $(target);
    if (!$box.length) return;
    var pid = String(patientId || '').trim();
    if (!pid || pid === '0') {
      $box.hide().empty();
      return;
    }

    $box.show().attr('class', 'alert alert-light border mb-3 py-2 px-3')
      .html('<span class="text-muted">Checking medical alerts, balance due &amp; consent status...</span>');

    var reqCond = $.get('/patient/getmedicalconditionlist', { patientid: pid });
    var reqBal = $.get('/patient/getpendingamount', { patientid: pid });
    var reqCon = $.get('/patient/getconsentlist', { patientid: pid });

    $.when(reqCond, reqBal, reqCon).done(function (cRes, bRes, conRes) {
      var conditions = extractConditionsSummary(cRes && cRes[0]);
      var pending = extractBalanceAmount(bRes && bRes[0]);
      var consentLabel = extractConsentStatus(conRes && conRes[0]);

      var medHtml = conditions.length
        ? '<span class="badge badge-warning mr-2 p-2" style="font-size:12px;">Medical Alert: ' + escapeHtml(conditions.join(', ')) + '</span>'
        : '<span class="badge badge-light border mr-2 p-2" style="font-size:12px;">Medical Alerts: None recorded</span>';
      var balHtml = pending > 0
        ? '<span class="badge badge-danger mr-2 p-2" style="font-size:12px;">Balance Due: ₹' + pending + '</span>'
        : '<span class="badge badge-light border mr-2 p-2" style="font-size:12px;">Balance Due: ₹0</span>';
      var conClass = /On File/i.test(consentLabel) ? 'badge-success' : 'badge-secondary';
      var conHtml = '<span class="badge ' + conClass + ' p-2" style="font-size:12px;">' + escapeHtml(consentLabel) + '</span>';

      var onDetailPage = window.location.pathname.toLowerCase().indexOf('/patient/detail') !== -1 ||
        window.location.pathname.toLowerCase().indexOf('/patient/patientdetail') !== -1;
      $box.attr('class', 'border rounded bg-light px-3 py-2 mb-3 d-flex flex-wrap align-items-center justify-content-between')
        .css('gap', '6px')
        .html(
          '<div class="d-flex flex-wrap align-items-center" style="gap:6px;">' +
            '<strong class="mr-2" style="font-size:13px;color:var(--ui-ink);">Patient Safety:</strong>' +
            medHtml + balHtml + conHtml +
          '</div>' +
          (onDetailPage ? '' : '<a href="/patient/detail?patientid=' + encodeURIComponent(pid) + '" class="btn btn-link btn-sm p-0" style="font-size:12px;">Open Patient Chart</a>')
        );
    }).fail(function () {
      $box.hide().empty();
    });
  }

  function parseSearchLabel(raw) {
    var parts = String(raw || '').split('-').map(function (s) { return s.trim(); });
    if (parts.length >= 4 && /^\d+$/.test(parts[0])) {
      return {
        id: parts[0],
        name: parts.slice(1, parts.length - 2).join(' - '),
        mobile: parts[parts.length - 2],
        fileNo: parts[parts.length - 1],
        raw: raw
      };
    }
    if (parts.length >= 3 && /^\d+$/.test(parts[0])) {
      return { id: parts[0], name: parts[1], mobile: parts[2], fileNo: parts[3] || '', raw: raw };
    }
    return {
      id: (/^\d+$/.test(parts[0]) ? parts[0] : ''),
      name: parts[1] || parts[0] || String(raw || ''),
      mobile: parts[2] || '',
      fileNo: parts[3] || '',
      raw: raw
    };
  }

  function triggerQuickCheckIn(patientId, patientName) {
    var $ = window.jQuery;
    if (!patientId) return;
    if ($ && $('#dialogDoctor').length) {
      $('#PatientID1').val(patientId);
      $('#dialogDoctor .modal-title').text('Check In: ' + (patientName || 'Patient'));
      $('#dialogDoctor').modal('show');
      return;
    }
    if ($) {
      $.post('../Home/PatientCheckIn', { patientID: patientId }, function (res) {
        if (String(res).trim() === 'False') {
          showFlowToast((patientName || 'Patient') + ' is already checked in', { type: 'info' });
        } else {
          showFlowToast((patientName || 'Patient') + ' checked in');
          if (typeof window.GetTodayCheckIns === 'function') window.GetTodayCheckIns();
        }
      });
    }
  }

  function enhanceGlobalSearchInputs() {
    var $ = window.jQuery;
    if (!$ || !$.fn || !$.fn.autocomplete) return;

    $('.searchfield, .searchfield1, .searchfield2').each(function () {
      var $input = $(this);
      var existing = $input.data('ui-autocomplete') || $input.data('uiAutocomplete') || $input.data('autocomplete');
      if (existing && existing._uiFlowEnhanced) return;

      try {
        if (existing) {
          $input.autocomplete('destroy');
        }
      } catch (e) {}

      $input.autocomplete({
        minLength: 2,
        delay: 150,
        source: function (request, response) {
          var q = String(request.term || '').trim();
          var normDigits = normalizePhone(q);
          var searchKey = (normDigits.length >= 6 && /^[\d+\-\s()]+$/.test(q)) ? normDigits : q;
          $.ajax({
            type: 'POST',
            url: '../Home/PatientSearch',
            dataType: 'json',
            data: { Prefix: searchKey },
            success: function (data) {
              var items = Array.isArray(data) ? data : [];
              $input.data('uiLastResults', items);
              response($.map(items, function (item) {
                var text = typeof item === 'string' ? item : (item.PatientName || item.label || '');
                return { label: text, value: parseSearchLabel(text).name, parsed: parseSearchLabel(text) };
              }));
            },
            error: function () { response([]); }
          });
        },
        select: function (event, ui) {
          event.preventDefault();
          var parsed = ui && ui.item ? ui.item.parsed : null;
          if (parsed && parsed.id) {
            window.location.href = '/patient/detail?patientid=' + encodeURIComponent(parsed.id);
          }
          return false;
        }
      });

      var ac = $input.data('ui-autocomplete') || $input.data('uiAutocomplete') || $input.data('autocomplete');
      if (ac) {
        ac._uiFlowEnhanced = true;
        ac._renderItem = function (ul, item) {
          var p = item.parsed || parseSearchLabel(item.label);
          var detailHref = '/patient/detail?patientid=' + encodeURIComponent(p.id);
          var $row = $('<div class="d-flex align-items-center justify-content-between px-2 py-1" style="gap:8px;min-height:44px;"></div>');
          var $infoLink = $('<a class="flex-grow-1 ui-search-link" style="min-width:0;cursor:pointer;text-decoration:none;color:inherit;display:block;"></a>').attr('href', detailHref);
          $infoLink.append($('<div class="font-weight-bold text-truncate"></div>').text(p.name));
          $infoLink.append($('<small class="text-muted d-block text-truncate"></small>').text((p.mobile || 'No phone') + (p.fileNo ? ' · #' + p.fileNo : '')));
          $infoLink.on('mousedown', function (ev) {
            if (ev.which === 1) {
              ev.preventDefault();
              window.location.href = detailHref;
            }
          });

          var $acts = $('<div class="d-flex align-items-center flex-shrink-0" style="gap:4px;"></div>');
          var $btnBook = $('<button type="button" class="btn btn-sm btn-outline-primary SearchBookApp" title="Book Appointment" aria-label="Book appointment for ' + escapeHtml(p.name) + '">Book</button>');
          var $btnCheckIn = $('<button type="button" class="btn btn-sm btn-outline-secondary SearchCheckIn" title="Check In Patient" aria-label="Check in ' + escapeHtml(p.name) + '">Check In</button>');
          var $btnConsult = $('<button type="button" class="btn btn-sm btn-outline-secondary SearchConsultation" title="Open Consultation" aria-label="Open consultation for ' + escapeHtml(p.name) + '">Chart</button>');

          $btnBook.on('mousedown click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            $input.autocomplete('close');
            window.uiOpenQuickBook({ patientId: p.id, patientName: p.name, mobile: p.mobile });
          });
          $btnCheckIn.on('mousedown click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            $input.autocomplete('close');
            triggerQuickCheckIn(p.id, p.name);
          });
          $btnConsult.on('mousedown click', function (ev) {
            ev.preventDefault();
            ev.stopPropagation();
            $input.autocomplete('close');
            window.location.href = '../Dental/Consultation?patientID=' + encodeURIComponent(p.id) + '&patientName=' + encodeURIComponent(p.name);
          });

          $acts.append($btnBook, $btnCheckIn, $btnConsult);
          $row.append($infoLink, $acts);
          return $('<li class="ui-menu-item"></li>').data('ui-autocomplete-item', item).append($row).appendTo(ul);
        };
      }

      $input.on('keydown', function (ev) {
        if (ev.key === 'Enter') {
          var q = $input.val().trim();
          if (!q) return;
          var $menu = $input.autocomplete('widget');
          if ($menu && $menu.is(':visible') && $menu.find('.ui-state-focus, .ui-state-active').length) {
            return;
          }
          ev.preventDefault();
          var last = $input.data('uiLastResults') || [];
          if (last.length === 1) {
            var only = parseSearchLabel(last[0]);
            if (only.id) {
              window.location.href = '/patient/detail?patientid=' + encodeURIComponent(only.id);
              return;
            }
          }
          window.location.href = '/home/search?q=' + encodeURIComponent(q);
        }
      });
    });
  }

  function refreshCurrentScheduleViews(savedDate) {
    if (typeof window.GetAppointmentTimings === 'function') {
      window.GetAppointmentTimings(savedDate || CLINIC_ANCHOR);
    }
    if (typeof window.GetTodayAppointments === 'function') {
      window.GetTodayAppointments();
    }
    if (window.jQuery && window.jQuery('#calendar').length && typeof window.jQuery('#calendar').fullCalendar === 'function') {
      try {
        window.jQuery('#calendar').fullCalendar('refetchEvents');
      } catch (e) {}
    }
    if (window.location.pathname.toLowerCase().indexOf('appointmentlist') !== -1 && window.jQuery && window.jQuery('#AppointmentListTable').length) {
      window.location.reload();
    }
  }

  function setupQuickBookModalContent($modal, opts) {
    var $ = window.jQuery;
    var $body = $modal.find('.modal-body');

    var locPref = getPref('lastLocationId', '1395');
    var docPref = getPref('lastDoctorId', '17472');
    var durPref = getPref('lastDuration', '15');

    var $loc = $body.find('#Lname');
    var $doc = $body.find('#Dname');
    var $dur = $body.find('#eventDuration');
    var $date = $body.find('#eventDate');
    var $time = $body.find('#eventTime');
    var $treat = $body.find('#treatment');
    var $title = $body.find('#eventTitle');
    var $mob = $body.find('#mobile');
    var $pid = $body.find('#bookPatientId');

    if ($loc.length && !$loc.val()) $loc.val(locPref);
    if ($doc.length && !$doc.val()) $doc.val(docPref);
    if ($dur.length && !$dur.val()) $dur.val(durPref);
    if (opts && opts.date && $date.length) $date.val(opts.date);
    else if ($date.length && !$date.val()) $date.val(CLINIC_ANCHOR);
    if (opts && opts.time && $time.length) $time.val(opts.time);
    else if ($time.length && !$time.val()) $time.val('09:00 AM');
    if (opts && opts.treatment && $treat.length) $treat.val(opts.treatment);
    else if ($treat.length && !$treat.val()) $treat.val('Consultation');

    if (opts && opts.patientName && !$title.val()) $title.val(opts.patientName);
    if (opts && opts.mobile && !$mob.val()) $mob.val(opts.mobile);
    if (opts && opts.patientId && !$pid.val()) $pid.val(opts.patientId);

    if (!$body.find('#uiQuickNewHint').length && !$pid.val()) {
      $title.after('<small id="uiQuickNewHint" class="form-text text-muted">Type to pick a returning patient, or enter First Name + 10-digit Mobile for a new patient.</small>');
    }

    var currentPid = $pid.val();
    if (currentPid) {
      loadSafetyStrip(currentPid, $body.find('#uiQuickBookSafety'));
    }

    if ($title.length && !$title.prop('readonly') && $.fn.autocomplete) {
      try {
        if ($title.data('ui-autocomplete') || $title.data('uiAutocomplete') || $title.data('autocomplete')) {
          $title.autocomplete('destroy');
        }
      } catch (e) {}
      $title.autocomplete({
        minLength: 1,
        source: function (request, response) {
          $.post('../Calendar/PatientNameAutoComplete', { Prefix: request.term }, function (data) {
            var rows = Array.isArray(data) ? data : [];
            response($.map(rows, function (raw) {
              var parsed = parseSearchLabel(raw);
              return { label: parsed.name + (parsed.mobile ? ' (' + parsed.mobile + ')' : ''), value: parsed.name, parsed: parsed };
            }));
          });
        },
        select: function (event, ui) {
          event.preventDefault();
          var p = ui && ui.item ? ui.item.parsed : null;
          if (p) {
            $pid.val(p.id);
            $title.val(p.name);
            if (p.mobile) $mob.val(p.mobile);
            loadSafetyStrip(p.id, $body.find('#uiQuickBookSafety'));
          }
          return false;
        }
      });

      $title.off('input.uiQuickBook').on('input.uiQuickBook', function () {
        if ($pid.val() && $title.val().trim() !== '') {
          $pid.val('');
          $body.find('#uiQuickBookSafety').hide().empty();
        }
      });
    }
  }

  function submitQuickBookModal($modal) {
    var $ = window.jQuery;
    var $err = $modal.find('#uiQuickBookError');
    $err.hide().text('');

    var $title = $modal.find('#eventTitle');
    var $mob = $modal.find('#mobile');
    var $date = $modal.find('#eventDate');
    var $time = $modal.find('#eventTime');
    var $dur = $modal.find('#eventDuration');
    var $doc = $modal.find('#Dname');
    var $loc = $modal.find('#Lname');
    var $treat = $modal.find('#treatment');
    var eventId = $modal.find('#bookEventId').val() || '0';
    var patientId = ($modal.find('#bookPatientId').val() || '').trim();

    var patientName = ($title.val() || '').trim();
    var cleanMobile = normalizePhone($mob.val());
    $mob.val(cleanMobile);

    var dateVal = normalizeDate($date.val());
    var timeVal = normalizeTime12h($time.val());
    var durVal = parseInt($dur.val() || '15', 10) || 15;
    var docVal = $doc.val() || '17472';
    var locVal = $loc.val() || '1395';
    var treatVal = ($treat.val() || '').trim() || 'Consultation';

    $modal.find('.form-group').removeClass('has-error');

    if (!patientName) {
      $title.closest('.form-group').addClass('has-error');
      $err.text('Please select a returning patient or enter First Name for a new patient.').show();
      $title.focus();
      return;
    }
    if (cleanMobile.length !== 10) {
      $mob.closest('.form-group').addClass('has-error');
      $err.text('Please enter a valid 10-digit mobile number (e.g., 9876543210).').show();
      $mob.focus();
      return;
    }
    if (!parseDateDDMMYYYY(dateVal)) {
      $date.closest('.form-group').addClass('has-error');
      $err.text('Please enter a valid date in DD/MM/YYYY format (e.g., 24/10/2026).').show();
      $date.focus();
      return;
    }
    $date.val(dateVal);

    if (isPastClinicDate(dateVal) && eventId === '0') {
      $date.closest('.form-group').addClass('has-error');
      $err.text('Appointment date cannot be earlier than clinic day 24/10/2026.').show();
      $date.focus();
      return;
    }
    if (!timeVal) {
      $time.closest('.form-group').addClass('has-error');
      $err.text('Please enter a valid time (e.g., 09:30 AM or 14:30).').show();
      $time.focus();
      return;
    }
    $time.val(timeVal);

    setPref('lastLocationId', locVal);
    setPref('lastDoctorId', docVal);
    setPref('lastDuration', durVal);

    var payload = {
      EventID: eventId,
      PatientID: patientId || '',
      Title: patientName,
      FirstName: patientId ? '' : patientName,
      Mobile: cleanMobile,
      Location: locVal,
      UserID: docVal,
      NewEventDate: dateVal,
      NewEventTime: timeVal,
      NewEventDuration: String(durVal),
      Treatment: treatVal,
      IsNewPatient: patientId ? 'false' : 'true'
    };

    $.post('/Calendar/SaveEvent', payload, function (resp) {
      if (String(resp).trim() === 'True') {
        $modal.modal('hide');
        refreshCurrentScheduleViews(dateVal);
        var msg = (eventId && eventId !== '0')
          ? 'Appointment rescheduled to ' + dateVal + ' at ' + timeVal
          : 'Appointment booked for ' + patientName + ' on ' + dateVal + ' at ' + timeVal;
        showFlowToast(msg, {
          actions: [
            { label: 'View Schedule', href: '/calendar/index', primary: true },
            { label: 'Book Another', onClick: function () { window.uiOpenQuickBook({ date: dateVal }); } }
          ]
        });
      } else {
        $err.text('Could not save appointment. Please check fields and try again.').show();
      }
    }).fail(function () {
      $err.text('Unable to reach local server. Your entries have been kept.').show();
    });
  }

  window.uiOpenQuickBook = function (opts) {
    opts = opts || {};
    var $ = window.jQuery;
    if (!$) return;
    var $modal = $('#dialogAppointmentLayout1');
    if (!$modal.length) $modal = $('#dialogAppointmentLayout');
    if (!$modal.length) $modal = $('#dialogAppointment');
    if (!$modal.length) {
      window.location.href = '/calendar/index';
      return;
    }

    var titleText = opts.eventId && opts.eventId !== '0' ? 'Reschedule Appointment' : 'Book An Appointment';
    $modal.find('#patientNameLayout1, #patientNameLayout, .modal-title').first().text(titleText);

    var $target = $modal.find('#patientAppointmentLayout1, #patientAppointmentLayout, .modal-body').first();
    var $saveBtn = $modal.find('#btnPopupSave1, #btnPopupSave').first();
    $saveBtn.removeAttr('data-dismiss');

    $.get('/Calendar/BookPatientAppointment', {
      eventID: opts.eventId || '0',
      patientID: opts.patientId || '0',
      patientName: opts.patientName || ''
    }, function (html) {
      $target.html(html);
      setupQuickBookModalContent($modal, opts);
      $saveBtn.off('click.uiFlow').on('click.uiFlow', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        submitQuickBookModal($modal);
      });
      $modal.modal('show');
    });
  };

  window.uiOpenReschedule = function (opts) {
    opts = opts || {};
    opts.eventId = opts.eventId || opts.id || '0';
    window.uiOpenQuickBook(opts);
  };

  function wireHeaderBookingModals() {
    var $ = window.jQuery;
    if (!$) return;

    $('[id="btnPopupSave"], [id="btnPopupSave1"]').removeAttr('data-dismiss');

    $(document).off('click.uiTopBook', '[id="top-book-appointment"], [id="top-book-appointment"] a');
    $(document).on('click.uiTopBook', '[id="top-book-appointment"], [id="top-book-appointment"] a', function (e) {
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.which === 2) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      window.uiOpenQuickBook({ patientId: '0', date: CLINIC_ANCHOR });
    });

    $(document).off('shown.bs.modal.uiDlgInit', '#dialogAppointment, #dialogAppointmentLayout, #dialogAppointmentLayout1');
    $(document).on('shown.bs.modal.uiDlgInit', '#dialogAppointment, #dialogAppointmentLayout, #dialogAppointmentLayout1', function () {
      var $m = $(this);
      $m.find('[id="btnPopupSave"], [id="btnPopupSave1"]').removeAttr('data-dismiss');
      if ($m.find('#bookEventId').length) {
        setupQuickBookModalContent($m, {});
      }
    });

    $(document).off('click.uiDlgSave', '#dialogAppointment [id="btnPopupSave"], #dialogAppointmentLayout [id="btnPopupSave"]');
    $(document).on('click.uiDlgSave', '#dialogAppointment [id="btnPopupSave"], #dialogAppointmentLayout [id="btnPopupSave"]', function (e) {
      var $modal = $(this).closest('.modal');
      if ($modal.find('#eventDate').length) {
        e.preventDefault();
        e.stopPropagation();
        submitQuickBookModal($modal);
      }
    });
  }

  function wireFieldNormalizers() {
    var $ = window.jQuery;
    if (!$) return;

    $(document).on('blur.uiFlow', '#cellPhone2, #mobile1, #mobile, #patientMobileGlobal', function () {
      var val = $(this).val();
      if (!val) return;
      $(this).val(normalizePhone(val));
    });

    $(document).on('change.uiFlow blur.uiFlow', '#eventDate1, #eventDate, #Orderdate', function () {
      var $el = $(this);
      var raw = ($el.val() || '').trim();
      if (!raw) return;
      var parsed = parseDateDDMMYYYY(raw);
      if (parsed) {
        $el.val(parsed.formatted);
        $el.closest('.form-group').removeClass('has-error');
      } else {
        $el.closest('.form-group').addClass('has-error');
      }
    });

    $(document).on('change.uiFlow', '#Lname1, #Lname2, #Lname, #locationSelect', function () {
      var v = $(this).val();
      if (v && /^\d+$/.test(v)) setPref('lastLocationId', v);
    });
    $(document).on('change.uiFlow', '#eventDuration1, #eventDuration', function () {
      var v = $(this).val();
      if (v) setPref('lastDuration', v);
    });
  }

  function injectPatientPageSafetyBar() {
    var $ = window.jQuery;
    if (!$) return;
    var path = window.location.pathname.toLowerCase();
    if (path.indexOf('/patient/patientdetail') === -1 &&
        path.indexOf('/patient/detail') === -1 &&
        path.indexOf('/dental/consultation') === -1) {
      return;
    }
    var params = new URLSearchParams(window.location.search);
    var pid = params.get('patientID') || params.get('patientid') || '2223997';
    if ($('#uiClinicalSafetyBar').length) return;

    var $anchor = path.indexOf('/dental/consultation') !== -1
      ? $('#tabs1').first()
      : $('#HideShowMenu, .PatientDetailtitlerow, #AccordianContainer').first();
    if (!$anchor.length) return;

    var $bar = $('<div id="uiClinicalSafetyBar" class="mb-2"></div>');
    $bar.insertBefore($anchor);
    loadSafetyStrip(pid, $bar);
  }

  function wireSearchPage() {
    var $ = window.jQuery;
    if (!$) return;
    if (window.location.pathname.toLowerCase().indexOf('/home/search') === -1) return;

    var params = new URLSearchParams(window.location.search);
    var q = params.get('q') || '';
    var $fn = $('#firstName');
    if (q && $fn.length && !$fn.val()) {
      $fn.val(q);
    }

    function applyMultiFilter() {
      var fn = ($('#firstName').val() || '').trim().toLowerCase();
      var ln = ($('#lastName').val() || '').trim().toLowerCase();
      var fileNo = ($('#fileNumber').val() || '').trim().toLowerCase();
      var cell = normalizePhone($('#cellPhone').val() || '');
      var email = ($('#email').val() || '').trim().toLowerCase();
      var hasCriteria = !!(fn || ln || fileNo || cell || email);
      var shown = 0;

      $('#searchTable tbody tr').each(function () {
        var rowText = $(this).text().toLowerCase();
        var match = true;
        if (fn && rowText.indexOf(fn) === -1) match = false;
        if (ln && rowText.indexOf(ln) === -1) match = false;
        if (fileNo && rowText.indexOf(fileNo) === -1) match = false;
        if (cell && rowText.indexOf(cell) === -1) match = false;
        if (email && rowText.indexOf(email) === -1) match = false;
        $(this).toggle(match);
        if (match) shown++;
      });

      var $empty = $('#uiSearchEmptyState');
      if (!$empty.length) {
        $empty = $('<div id="uiSearchEmptyState" class="alert alert-info mt-3" style="display:none;"></div>');
        $('#searchTable').after($empty);
      }
      if (hasCriteria && shown === 0) {
        var label = ($('#firstName').val() || $('#cellPhone').val() || $('#fileNumber').val() || q || '').trim();
        $empty.html(
          '<span>No patients matched "' + escapeHtml(label) + '". </span>' +
          '<a href="/home/index#quickAdd" class="btn btn-sm btn-primary ml-2">Add New Patient</a>' +
          '<button type="button" class="btn btn-sm btn-outline-secondary ml-2" onclick="uiOpenQuickBook({patientName:\'' + escapeHtml(label).replace(/'/g, '') + '\'})">Book Walk-In Slot</button>'
        ).show();
      } else {
        $empty.hide();
      }
    }

    $('#btnSearch').off('click').on('click', function (e) {
      e.preventDefault();
      e.stopImmediatePropagation();
      $('#errSearch').hide();
      var hasAny = $('#firstName, #lastName, #fileNumber, #cellPhone, #email').toArray().some(function (el) {
        return (el.value || '').trim().length > 0;
      });
      if (!hasAny) {
        applyMultiFilter();
        $('#errSearch').text('Enter at least one field to filter, or clear filters to see all patients.').show();
        return;
      }
      applyMultiFilter();
    });

    $('#searchTable').on('click', '.SearchBookApp, a[title*="Book"]', function (e) {
      e.preventDefault();
      var $tr = $(this).closest('tr');
      var pid = $tr.attr('data-patientid') || '';
      var name = $tr.find('td').first().text().trim();
      window.uiOpenQuickBook({ patientId: pid, patientName: name });
    });

    if (q) applyMultiFilter();
  }

  function wireKeyboardShortcuts() {
    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      var isEditing = tag === 'input' || tag === 'textarea' || tag === 'select' || (document.activeElement && document.activeElement.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        var el = document.querySelector('#dashboardGlobalSearch, .searchfield:not([style*="display: none"]), .searchfield1');
        if (el) el.focus();
      } else if (!isEditing && e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey) {
        var box = document.querySelector('#dashboardGlobalSearch, .searchfield');
        if (box) {
          e.preventDefault();
          box.focus();
        }
      }
    });
  }

  function init() {
    enhanceGlobalSearchInputs();
    wireHeaderBookingModals();
    wireFieldNormalizers();
    injectPatientPageSafetyBar();
    wireSearchPage();
    wireKeyboardShortcuts();
  }

  window.uiNormalizePhone = normalizePhone;
  window.uiParseDateDDMMYYYY = parseDateDDMMYYYY;
  window.uiNormalizeDate = normalizeDate;
  window.uiIsPastClinicDate = isPastClinicDate;
  window.uiNormalizeTime12h = normalizeTime12h;
  window.uiNotify = showFlowToast;
  window.uiLoadSafetyStrip = loadSafetyStrip;
  window.uiGetPref = getPref;
  window.uiSetPref = setPref;
  window.uiRefreshSchedule = refreshCurrentScheduleViews;

  function boot() {
    if (window.jQuery) {
      window.jQuery(function () {
        setTimeout(init, 0);
      });
      window.jQuery(window).on('load', enhanceGlobalSearchInputs);
    } else if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', init);
    } else {
      init();
    }
  }

  boot();
})(window, document);
