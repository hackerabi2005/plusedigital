/* ui/flows/30-patients.js — Unified Quick Add patient modal, duplicate phone checks, case paper print & patient detail actions */

import { clearFieldError, coreState, escHtml, formatFriendlyError, getClinicDialCode, normalizePhoneDigits, parseFlexibleDate, parseJsonResponse, recordUiWarning, setFieldError, showToast, uiSwapHtml, uiTrack } from './00-core.js';
import { applyKpisFromResponse, formatMoney, getDashboardBranchId, notifyDataChanged } from './10-sync.js';
import { buildClinicSlotsForDateClient, openQuickBookPopover, refreshActiveScheduleViews } from './40-quick-book.js';
import { openConfirmModal } from './80-shell.js';

/* Unified Global Add Patient Modal (#quickAddPatientModal in lib/shell.js) */
var unifiedAddPatientOpts = {};
var unifiedAddPatientBusy = false;

function clearUnifiedQuickAddErrors() {
  var errBox = document.getElementById('quickAddError');
  if (errBox) { errBox.classList.add('d-none'); errBox.textContent = ''; }
  ['errorFirstname', 'errorLastname', 'fileerror'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.add('d-none');
  });
  ['firstName2', 'cellPhone2', 'lastName2', 'DateOfBirth2'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.classList.remove('is-invalid');
  });
}

export function openUnifiedAddPatientModal(opts) {
  var isEl = opts && opts.nodeType === 1;
  unifiedAddPatientOpts = (!isEl && opts && typeof opts === 'object') ? opts : {};
  var opener = isEl ? opts : (unifiedAddPatientOpts.opener || document.activeElement);
  var modal = document.getElementById('quickAddPatientModal');
  if (!modal) {
    window.location.href = '/home/index#quickAdd';
    return;
  }
  clearUnifiedQuickAddErrors();
  var form = document.getElementById('fmborder');
  if (form && typeof form.reset === 'function') form.reset();
  var dupWarn = document.getElementById('dupPhoneWarn');
  if (dupWarn) { dupWarn.classList.add('d-none'); dupWarn.textContent = ''; }
  var fn = document.getElementById('firstName2');
  var ln = document.getElementById('lastName2');
  var mob = document.getElementById('cellPhone2');
  var pq = String(unifiedAddPatientOpts.prefillQuery || '').trim();
  if (!pq && !unifiedAddPatientOpts.prefillName && !unifiedAddPatientOpts.prefillMobile) {
    var dirInp = document.getElementById('firstName');
    if (dirInp && dirInp.closest && dirInp.closest('#searchPatientForm')) {
      pq = String(dirInp.value || '').trim();
    }
  }
  if (pq && !unifiedAddPatientOpts.prefillName && !unifiedAddPatientOpts.prefillMobile) {
    var pqDigits = pq.replace(/\D/g, '');
    if (pqDigits.length >= 7 && !/[a-zA-Z]/.test(pq)) {
      if (mob) mob.value = pqDigits;
    } else {
      var parts = pq.split(/\s+/);
      if (fn) fn.value = parts[0] || '';
      if (ln && parts.length > 1) ln.value = parts.slice(1).join(' ');
    }
  }
  if (fn && unifiedAddPatientOpts.prefillName) fn.value = String(unifiedAddPatientOpts.prefillName);
  if (mob && unifiedAddPatientOpts.prefillMobile) mob.value = String(unifiedAddPatientOpts.prefillMobile);
  var saveBookBtn = document.getElementById('btnSaveAndBook');
  var hideInlineBook = unifiedAddPatientOpts.mode === 'lab' || unifiedAddPatientOpts.mode === 'appt';
  if (saveBookBtn) {
    saveBookBtn.style.display = hideInlineBook ? 'none' : '';
  }
  var bookBox = document.getElementById('quickAddBookBox');
  var bookNowChk = document.getElementById('quickAddBookNow');
  var bookFields = document.getElementById('quickAddBookFields');
  if (bookBox) bookBox.classList.toggle('ui-d-none', hideInlineBook);
  if (bookNowChk) bookNowChk.checked = false;
  if (bookFields) bookFields.classList.add('ui-d-none');
  modal.setAttribute('aria-hidden', 'false');
  if (window.uiOpenModal) {
    window.uiOpenModal('#quickAddPatientModal', opener);
  } else {
    modal.classList.add('is-open');
    modal.setAttribute('data-ui-modal', 'open');
    modal.style.display = 'flex';
  }
  if (fn) setTimeout(function () { try { fn.focus(); } catch (e) { recordUiWarning('nonfatal', e); } }, 40);
}


export function wireUnifiedAddPatientModal() {
  var modal = document.getElementById('quickAddPatientModal');
  if (!modal || modal.dataset.uiUnifiedBound) return;
  modal.dataset.uiUnifiedBound = '1';

  function closeUnifiedModal() {
    modal.setAttribute('aria-hidden', 'true');
    if (window.uiCloseModal) window.uiCloseModal('#quickAddPatientModal');
    else { modal.classList.remove('is-open'); modal.removeAttribute('data-ui-modal'); modal.style.display = 'none'; }
  }

  var dupTimer = null;
  var dupConfirmedForDigits = '';
  var mobEl = document.getElementById('cellPhone2');
  if (mobEl) {
    mobEl.addEventListener('input', function () {
      dupConfirmedForDigits = '';
      if (dupTimer) clearTimeout(dupTimer);
      var val = (mobEl.value || '').replace(/\D/g, '');
      var warn = document.getElementById('dupPhoneWarn');
      if (val.length < 10) {
        if (warn) { warn.classList.add('d-none'); warn.textContent = ''; }
        return;
      }
      dupTimer = setTimeout(function () {
        var tail = val.slice(-10);
        window.fetch('/api/patients?q=' + encodeURIComponent(tail), { credentials: 'same-origin' })
          .then(function (r) { return r.ok ? r.json() : []; })
          .then(function (rows) {
            var arr = Array.isArray(rows) ? rows : (rows && rows.patients) || [];
            var hit = arr.find(function (p) { return String(p.mobile || '').replace(/\D/g, '').slice(-10) === tail; });
            if (warn) {
              if (hit) {
                warn.textContent = 'Existing patient found with this mobile: ' + (hit.fullName || hit.firstName || 'Patient') + '. Click Save again to add a family member.';
                warn.classList.remove('d-none');
              } else {
                warn.classList.add('d-none');
                warn.textContent = '';
              }
            }
          }).catch(function (err) { recordUiWarning('quickAdd.dupCheck', err); });
      }, 280);
    });
  }

  var dobInputEl = document.getElementById('DateOfBirth2');
  if (dobInputEl && !dobInputEl.dataset.uiPostelBound) {
    dobInputEl.dataset.uiPostelBound = '1';
    dobInputEl.addEventListener('blur', function () {
      var echoId = 'DateOfBirth2-echo';
      var echoEl = document.getElementById(echoId);
      var raw = String(dobInputEl.value || '').trim();
      if (!raw) { if (echoEl) echoEl.remove(); clearFieldError(dobInputEl); return; }
      var parsed = parseFlexibleDate(raw);
      if (!parsed) {
        if (echoEl) echoEl.remove();
        setFieldError(dobInputEl, 'Try DD/MM/YYYY, YYYY-MM-DD, or 12 Mar 1990.');
        return;
      }
      clearFieldError(dobInputEl);
      dobInputEl.value = parsed.ddmmyyyy;
      if (parsed.ambiguous) {
        if (!echoEl) {
          echoEl = document.createElement('small');
          echoEl.id = echoId;
          echoEl.className = 'ui-field-echo';
          if (dobInputEl.parentNode) dobInputEl.parentNode.appendChild(echoEl);
        }
        echoEl.textContent = 'Parsed as ' + parsed.human + ' (DD/MM/YYYY)';
      } else if (echoEl) {
        echoEl.remove();
      }
    });
  }

  var bookNowChkEl = document.getElementById('quickAddBookNow');
  var bookFieldsEl = document.getElementById('quickAddBookFields');
  var bookDateEl = document.getElementById('quickAddApptDate');
  var bookTimeEl = document.getElementById('quickAddApptTime');

  function getIstTodayDmy() {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    } catch (_e) {
      var d = new Date();
      return String(d.getDate()).padStart(2, '0') + '/' + String(d.getMonth() + 1).padStart(2, '0') + '/' + d.getFullYear();
    }
  }

  function hydrateQuickAddApptSlots(dateStr) {
    if (!bookTimeEl) return;
    var dv = (dateStr || (bookDateEl && bookDateEl.value) || getIstTodayDmy()).trim();
    if (bookDateEl && !bookDateEl.value) bookDateEl.value = dv;
    var locElNow = document.getElementById('Lname2');
    var locQs = (locElNow && locElNow.value) ? ('&locationId=' + encodeURIComponent(locElNow.value)) : '';
    window.fetch('/api/booked-times?date=' + encodeURIComponent(dv) + '&findNext=1' + locQs, { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (data) {
        if (!bookTimeEl) return;
        var slots = (data && Array.isArray(data.slots) && data.slots.length)
          ? data.slots
          : ((buildClinicSlotsForDateClient(dv) || {}).all || ['09:00 AM', '10:00 AM', '11:00 AM', '04:00 PM', '05:00 PM']);
        if (data && !data.nextOpenSlot && data.nextAvailableDate && data.nextAvailableSlot && bookDateEl && dv === getIstTodayDmy()) {
          bookDateEl.value = data.nextAvailableDate;
          hydrateQuickAddApptSlots(data.nextAvailableDate);
          return;
        }
        var bookedSet = {};
        ((data && data.bookedTimes) || []).forEach(function (t) { bookedSet[t] = true; });
        var pastSet = {};
        ((data && data.pastTimes) || []).forEach(function (t) { pastSet[t] = true; });
        var blockedSet = {};
        ((data && data.blockedTimes) || []).forEach(function (t) { blockedSet[t] = true; });
        var chosen = (data && data.nextOpenSlot) || slots.find(function (t) { return !bookedSet[t] && !pastSet[t] && !blockedSet[t]; }) || slots[0] || '09:00 AM';
        uiSwapHtml(bookTimeEl, slots.map(function (t) {
          var dis = (pastSet[t] || blockedSet[t]) ? ' disabled' : '';
          var tag = bookedSet[t] ? ' (Booked)' : (blockedSet[t] ? ' (Blocked)' : '');
          return '<option value="' + escHtml(t) + '"' + (t === chosen ? ' selected' : '') + dis + '>' + escHtml(t + tag) + '</option>';
        }).join(''));
      })
      .catch(function (err) {
        recordUiWarning('quickAdd.slots', err);
        var fallback = (buildClinicSlotsForDateClient(dv) || {}).all || ['09:00 AM', '10:00 AM', '11:00 AM', '04:00 PM', '05:00 PM'];
        uiSwapHtml(bookTimeEl, fallback.map(function (t, i) {
          return '<option value="' + escHtml(t) + '"' + (i === 0 ? ' selected' : '') + '>' + escHtml(t) + '</option>';
        }).join(''));
      });
  }

  if (bookNowChkEl && bookFieldsEl) {
    bookNowChkEl.addEventListener('change', function () {
      var on = Boolean(bookNowChkEl.checked);
      bookFieldsEl.classList.toggle('ui-d-none', !on);
      if (on) {
        if (bookDateEl && !bookDateEl.value) bookDateEl.value = getIstTodayDmy();
        hydrateQuickAddApptSlots(bookDateEl ? bookDateEl.value : '');
      }
    });
  }
  if (bookDateEl) {
    bookDateEl.addEventListener('change', function () {
      var parsed = parseFlexibleDate(bookDateEl.value);
      if (parsed) bookDateEl.value = parsed.ddmmyyyy;
      hydrateQuickAddApptSlots(bookDateEl.value);
    });
  }

  function submitUnifiedPatient(afterAction) {
    var andBook = afterAction === true || afterAction === 'book';
    var openChart = afterAction === 'chart';
    if (unifiedAddPatientBusy) return;
    var warnBox = document.getElementById('dupPhoneWarn');
    var errBox = document.getElementById('quickAddError');
    if (errBox) { errBox.textContent = ''; errBox.classList.add('d-none'); }
    modal.querySelectorAll('.is-invalid').forEach(function (el) { clearFieldError(el); });
    var fnEl = document.getElementById('firstName2');
    var lnEl = document.getElementById('lastName2');
    var mobIn = document.getElementById('cellPhone2');
    var locEl = document.getElementById('Lname2');
    var allEl = document.getElementById('allergies2');
    var fileEl = document.getElementById('fileNumber2');
    var dobEl = document.getElementById('DateOfBirth2');
    var ageEl = document.getElementById('age');
    var emailEl = document.getElementById('email2');
    var saveBtn = document.getElementById('btnSaveAndClose') || document.getElementById('btnSave');
    var saveBookBtn = document.getElementById('btnSaveAndBook');
    var saveChartBtn = document.getElementById('btnSaveAndOpenChart') || modal.querySelector('[data-save-mode="chart"]') || modal.querySelector('[data-save-open-chart]');
    var primaryBtn = openChart ? saveChartBtn : (andBook ? saveBookBtn : saveBtn);

    var fnVal = (fnEl && fnEl.value || '').trim();
    var lnVal = (lnEl && lnEl.value || '').trim();
    var digits = normalizePhoneDigits(mobIn && mobIn.value);
    var genderChecked = modal.querySelector('input[name="Gender2"]:checked');
    var genderVal = genderChecked ? genderChecked.value : '';
    var rawDob = (dobEl && dobEl.value || '').trim();
    var parsedDob = rawDob ? parseFlexibleDate(rawDob) : null;
    var dobVal = parsedDob ? parsedDob.ddmmyyyy : rawDob;

    var errs = [];
    if (!fnVal) { errs.push('First Name is required.'); if (fnEl) setFieldError(fnEl, 'Enter the patient first name.'); }
    if (digits.length !== 10) { errs.push('Enter a valid 10-digit mobile number.'); if (mobIn) setFieldError(mobIn, 'Enter a 10-digit mobile number (+' + getClinicDialCode() + '/spaces auto-stripped).'); }
    if (rawDob && !parsedDob) { errs.push('Date of Birth format not recognized.'); if (dobEl) setFieldError(dobEl, 'Try DD/MM/YYYY, YYYY-MM-DD, or 12 Mar 1990.'); }
    if (errs.length) {
      if (errBox) { errBox.textContent = errs.join(' '); errBox.classList.remove('d-none'); }
      if (window.uiMotion && typeof window.uiMotion.error === 'function') window.uiMotion.error(openChart ? saveChartBtn : (andBook ? saveBookBtn : saveBtn));
      return;
    }
    if (dobEl && parsedDob) dobEl.value = parsedDob.ddmmyyyy;

    function doPostPatient() {
      unifiedAddPatientBusy = true;
      var useMotionSave = !!(primaryBtn && primaryBtn.id === 'btnSave' && window.uiMotion && typeof window.uiMotion.process === 'function');
      if (saveBtn && !(useMotionSave && saveBtn === primaryBtn)) { saveBtn.disabled = true; saveBtn.textContent = 'Saving...'; }
      if (saveBookBtn) saveBookBtn.disabled = true;
      if (saveChartBtn && saveChartBtn !== saveBtn && !(useMotionSave && saveChartBtn === primaryBtn)) saveChartBtn.disabled = true;

      var payload = {
        FirstName: fnVal,
        LastName: lnVal,
        CellPhone: digits,
        Location: (locEl && locEl.value) || 'loc-1',
        Gender: genderVal,
        Allergies: (allEl && allEl.value || '').trim(),
        FileNumber: (fileEl && fileEl.value || '').trim(),
        DateOfBirth: dobVal,
        Age: (ageEl && ageEl.value || '').trim(),
        Email: (emailEl && emailEl.value || '').trim()
      };

      var postReq = window.fetch('/home/quickaddpatient', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      })
        .then(function (r) {
          var kpisFresh = applyKpisFromResponse(r);
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d, kpisFresh: kpisFresh }; });
        })
        .then(function (res) {
          if (!res.ok || (res.data && res.data.ok === false)) {
            throw new Error((res.data && (res.data.error || res.data.message)) || 'Could not register patient.');
          }
          return res;
        });

      if (useMotionSave) {
        postReq = window.uiMotion.process(primaryBtn, postReq, {
          successText: 'Patient registered',
          errorText: 'Could not register patient'
        });
      }

      postReq
        .then(function (res) {
          dupConfirmedForDigits = '';
          var rawData = res.data;
          var isPrimId = (typeof rawData === 'string' || typeof rawData === 'number') && String(rawData).trim() !== '';
          var p = (!isPrimId && rawData && typeof rawData === 'object') ? (rawData.patient || rawData) : {};
          var pid = isPrimId
            ? String(rawData).trim()
            : String(p.id || p.patientId || (rawData && (rawData.patientId || rawData.id)) || '');
          var fullName = p.fullName || (fnVal + (lnVal ? ' ' + lnVal : '')).trim();
          var patientObj = {
            id: pid,
            patientId: pid,
            name: fullName,
            fullName: fullName,
            firstName: fnVal,
            lastName: lnVal,
            mobile: p.mobile || digits,
            locationId: p.locationId || payload.Location,
            gender: genderVal,
            allergies: payload.Allergies
          };
          coreState.patientsCache = null;
          var bookNowOn = Boolean(bookNowChkEl && bookNowChkEl.checked && pid && !andBook);
          var inlineApptDate = bookDateEl ? String(bookDateEl.value || '').trim() : '';
          var inlineApptTime = bookTimeEl ? String(bookTimeEl.value || '').trim() : '';
          var inlineVisitRaw = (document.getElementById('quickAddApptVisit') && document.getElementById('quickAddApptVisit').value) || 'Consultation|15';
          var inlineVisitParts = inlineVisitRaw.split('|');
          closeUnifiedModal();
          patientObj.kpisFresh = Boolean(res && res.kpisFresh);
          notifyDataChanged('patients', { kpisFresh: patientObj.kpisFresh });
          uiTrack('patient_added');
          document.dispatchEvent(new CustomEvent('dentagram:patient-added', { detail: patientObj }));
          if (typeof unifiedAddPatientOpts.onSuccess === 'function') {
            try { unifiedAddPatientOpts.onSuccess(patientObj); } catch (e) { recordUiWarning('quickAdd.onSuccess', e); }
          }
          if (bookNowOn && inlineApptDate && inlineApptTime) {
            var parsedInlineDt = parseFlexibleDate(inlineApptDate);
            var normInlineDt = parsedInlineDt ? parsedInlineDt.ddmmyyyy : inlineApptDate;
            var docId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '';
            window.fetch('/calendar/saveevent', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({
                EventID: '0',
                PatientID: pid,
                IsNewPatient: false,
                Title: fullName,
                NewEventTitle: fullName,
                Mobile: patientObj.mobile,
                UserID: docId,
                DoctorID: docId,
                Location: patientObj.locationId,
                DashboardLocationId: getDashboardBranchId(),
                NewEventDate: normInlineDt,
                NewEventTime: inlineApptTime,
                NewEventDuration: inlineVisitParts[1] || '15',
                Treatment: inlineVisitParts[0] || 'Consultation',
                CheckConflict: true
              })
            }).then(function (br) {
              applyKpisFromResponse(br);
              return br.text().then(function (txt) { return { ok: br.ok, status: br.status, txt: txt }; });
            }).then(function (bres) {
              if (bres.ok && String(bres.txt || '').trim() === 'True') {
                refreshActiveScheduleViews(normInlineDt);
                notifyDataChanged('appointments');
                uiTrack('appointment_booked');
                if (openChart) {
                  window.location.href = '/patient/detail?patientid=' + encodeURIComponent(pid);
                } else {
                  showToast('Registered "' + fullName + '" & booked ' + inlineApptTime + '.', {
                    type: 'success',
                    actions: [{ label: 'Open Chart', href: '/patient/detail?patientid=' + encodeURIComponent(pid) }],
                    durationMs: 7000
                  });
                }
              } else {
                showToast('Patient "' + fullName + '" registered. Choose another time slot to complete booking.', 'info');
                openQuickBookPopover({ patientId: pid, patientName: fullName, mobile: patientObj.mobile, date: normInlineDt, time: inlineApptTime });
              }
            }).catch(function () {
              showToast('Patient "' + fullName + '" registered. Open Book to pick a time slot.', 'info');
              openQuickBookPopover({ patientId: pid, patientName: fullName, mobile: patientObj.mobile, date: normInlineDt });
            });
            return;
          }
          if (openChart && pid) {
            window.location.href = '/patient/detail?patientid=' + encodeURIComponent(pid);
          } else if (andBook && typeof window.uiOpenQuickBookPopover === 'function') {
            setTimeout(function () { window.uiOpenQuickBookPopover({ patientId: pid, patientName: fullName, mobile: patientObj.mobile }); }, 80);
          } else {
            var nextActions = [];
            if (pid) {
              nextActions.push({ label: 'Book Appointment', onClick: function () { openQuickBookPopover({ patientId: pid, patientName: fullName, mobile: patientObj.mobile }); } });
              nextActions.push({ label: 'Open Chart', href: '/patient/detail?patientid=' + encodeURIComponent(pid) });
            }
            showToast('Patient "' + fullName + '" registered.', { type: 'success', actions: nextActions, durationMs: nextActions.length ? 7500 : 3500 });
          }
        })
        .catch(function (err) {
          if (errBox) { errBox.textContent = formatFriendlyError(err, 'Could not register patient.'); errBox.classList.remove('d-none'); }
        })
        .finally(function () {
          unifiedAddPatientBusy = false;
          if (saveBtn && !useMotionSave) { saveBtn.disabled = false; saveBtn.textContent = 'Save & Close'; }
          if (saveBookBtn) saveBookBtn.disabled = false;
          if (saveChartBtn) saveChartBtn.disabled = false;
        });
    }

    if (dupConfirmedForDigits === digits) {
      doPostPatient();
      return;
    }

    unifiedAddPatientBusy = true;
    window.fetch('/api/patients?q=' + encodeURIComponent(digits), { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (d) {
        var arr = Array.isArray(d) ? d : (d && d.patients) || [];
        var hit = arr.find(function (p) { return String(p.mobile || '').replace(/\D/g, '').slice(-10) === digits; });
        if (hit) {
          dupConfirmedForDigits = digits;
          unifiedAddPatientBusy = false;
          if (warnBox) {
            warnBox.textContent = 'Existing patient found with this mobile: ' + (hit.fullName || hit.firstName || 'Patient') + '. Click Save again to register a family member.';
            warnBox.classList.remove('d-none');
          }
          return;
        }
        unifiedAddPatientBusy = false;
        doPostPatient();
      })
      .catch(function () {
        unifiedAddPatientBusy = false;
        doPostPatient();
      });
  }

  var saveBtnEl = document.getElementById('btnSaveAndClose') || document.getElementById('btnSave');
  var saveBookBtnEl = document.getElementById('btnSaveAndBook');
  var saveChartBtnEl = document.getElementById('btnSaveAndOpenChart') || modal.querySelector('[data-save-mode="chart"]') || modal.querySelector('[data-save-open-chart]');
  var formEl = document.getElementById('fmborder');
  if (saveBtnEl && saveBtnEl !== saveChartBtnEl) saveBtnEl.addEventListener('click', function () { submitUnifiedPatient(false); });
  if (saveBookBtnEl) saveBookBtnEl.addEventListener('click', function () { submitUnifiedPatient('book'); });
  if (saveChartBtnEl) saveChartBtnEl.addEventListener('click', function () { submitUnifiedPatient('chart'); });
  if (formEl) formEl.addEventListener('submit', function (e) { e.preventDefault(); submitUnifiedPatient(saveChartBtnEl ? 'chart' : false); });
}

export function resolveChartPatientId() {
  var params = new URLSearchParams(window.location.search || '');
  var fromUrl = (params.get('patientid') || params.get('patientID') || params.get('PatientID') || '').trim();
  if (fromUrl) return fromUrl;
  var inp = document.getElementById('patientID');
  var val = (inp && inp.value || '').trim();
  if (val && !/^0+$/.test(val)) return val;
  return '';
}

export function printCasePaper(triggerEl) {
  var inModal = Boolean(triggerEl && triggerEl.closest && triggerEl.closest('#pdActionModal'));
  if (!inModal) {
    window.print();
    return;
  }
  var cleanup = function () {
    document.body.classList.remove('ui-print-modal-active');
    window.removeEventListener('afterprint', cleanup);
  };
  document.body.classList.add('ui-print-modal-active');
  window.addEventListener('afterprint', cleanup);
  window.print();
  setTimeout(cleanup, 1200);
}

export function wirePatientDetailActions() {
  function syncPdAfterBillingMutation(resData) {
    if (resData && resData.pending !== undefined && resData.pending !== null) {
      var pendHdr = document.getElementById('pdHeaderPending');
      if (pendHdr) pendHdr.textContent = formatMoney(Number(resData.pending) || 0);
    }
    notifyDataChanged('billing');
    if (typeof window.GetTimelineView === 'function') {
      try { window.GetTimelineView(window.flagA || 'all'); } catch (ex) { recordUiWarning('nonfatal', ex); }
    }
    if (typeof window.GetBillingDetail === 'function') {
      try { window.GetBillingDetail(); } catch (ex) { recordUiWarning('nonfatal', ex); }
    }
    var pid = resolveChartPatientId();
    var inlineBillWrap = document.getElementById('pdInlineBillWrap');
    if (inlineBillWrap && pid && typeof window.pdSwitchPrimaryTab === 'function') {
      window.pdSwitchPrimaryTab('billing');
    }
    var sec4 = document.getElementById('section4');
    if (sec4 && !sec4.classList.contains('d-none') && typeof window.dcActivateTabById === 'function') {
      window.dcActivateTabById('tab4');
    }
    var bodyEl = document.getElementById('pdActionModalBody');
    if (bodyEl && pid && (bodyEl.querySelector('[data-bill-card]') || bodyEl.querySelector('[id^="uiAddBillForm_"]'))) {
      var isIndoor = Boolean(bodyEl.querySelector('#uiAddBillForm_indoor'));
      var panelUrl = (isIndoor ? '/patient/getaddindoorbill' : '/patient/getaddbill') + '?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now();
      window.fetch(panelUrl, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (!html || !bodyEl) return;
          uiSwapHtml(bodyEl, html);
          var fb = bodyEl.querySelector('.ui-clinical-feedback');
          if (fb && resData && resData.message) {
            fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
            fb.textContent = resData.message;
          }
        }).catch(function (err) {
          recordUiWarning('pd.billingRefresh', err);
          showToast(formatFriendlyError(err, 'Could not refresh billing panel.'), 'error');
        });
    }
  }

  function submitPdBillingAction(endpoint, payload, fallbackMsg, triggerBtn) {
    var bodyEl = document.getElementById('pdActionModalBody');
    var fb = bodyEl && bodyEl.querySelector('.ui-clinical-feedback');
    if (fb) { fb.className = 'ui-clinical-feedback'; fb.textContent = ''; }
    if (triggerBtn) triggerBtn.disabled = true;
    return window.fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify(payload)
    }).then(function (r) {
      applyKpisFromResponse(r);
      if (!r.ok) {
        return parseJsonResponse(r, r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : 'Could not update billing.')
          .catch(function () { return { ok: false, error: r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : ('Could not update billing (HTTP ' + r.status + ').') }; })
          .then(function (d) { return { ok: false, status: r.status, data: d }; });
      }
      return parseJsonResponse(r, 'Received an unexpected response while updating billing. Please try again.')
        .then(function (d) { return { ok: true, status: r.status, data: d }; });
    }).then(function (res) {
      if (!res.ok || (res.data && res.data.ok === false)) {
        var bErr = new Error((res.data && res.data.error) || (res.status >= 500 ? ('Server error (HTTP ' + res.status + '). Please try again.') : 'Could not update billing.'));
        bErr.status = res.status || 400;
        throw bErr;
      }
      var d = res.data || {};
      if (!d.message) d.message = fallbackMsg;
      var hasInlineFeedback = Boolean(bodyEl && bodyEl.querySelector('.ui-clinical-feedback'));
      if (!hasInlineFeedback) showToast(d.message, 'success');
      syncPdAfterBillingMutation(d);
    }).catch(function (err) {
      var msg = formatFriendlyError(err, 'Billing update failed.');
      var fbErr = bodyEl && bodyEl.querySelector('.ui-clinical-feedback');
      if (fbErr) {
        fbErr.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
        fbErr.textContent = msg;
      } else {
        showToast(msg, 'error');
      }
    }).finally(function () {
      if (triggerBtn && document.contains(triggerBtn)) triggerBtn.disabled = false;
    });
  }

  document.addEventListener('click', function (e) {
    var caseBtn = e.target && e.target.closest ? e.target.closest('#PatientCasePaper') : null;
    if (caseBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var pid = resolveChartPatientId();
      if (!pid) {
        showToast('Select a patient first.', 'error');
        return;
      }
      var titleEl = document.getElementById('pdActionModalTitle');
      var bodyEl = document.getElementById('pdActionModalBody');
      if (titleEl) titleEl.textContent = 'Patient Case Paper';
      if (bodyEl) uiSwapHtml(bodyEl, '<div class="p-3 text-muted small">Loading case paper...</div>');
      if (typeof window.uiOpenModal === 'function') window.uiOpenModal('#pdActionModal', caseBtn);
      window.fetch('/dental/previewandprint?patientid=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Unable to load case paper.');
          return r.text();
        })
        .then(function (html) {
          if (bodyEl) uiSwapHtml(bodyEl, html);
        })
        .catch(function (err) {
          if (bodyEl) uiSwapHtml(bodyEl, '<div class="alert alert-danger m-0">' + escHtml(formatFriendlyError(err, 'Unable to load case paper.')) + '</div>');
        });
      return;
    }

    var delPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-del-pay') : null;
    if (delPayBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (delPayBtn.disabled) return;
      var payId = delPayBtn.getAttribute('data-payment-id');
      if (!payId) return;
      var pAmt = delPayBtn.getAttribute('data-amount');
      var pMode = delPayBtn.getAttribute('data-mode') || '';
      var pDetail = (pAmt && Number.isFinite(Number(pAmt)))
        ? (' of ' + formatMoney(Number(pAmt)) + (pMode ? ' (' + pMode + ')' : ''))
        : '';
      openConfirmModal({
        title: 'Delete Payment',
        message: 'Remove this payment' + pDetail + ' and recalculate the invoice balance?',
        confirmLabel: 'Delete Payment',
        cancelLabel: 'Cancel',
        danger: true
      }).then(function (ok) {
        if (!ok) return;
        submitPdBillingAction('/patient/deletepayment', { paymentId: payId }, 'Payment deleted.', delPayBtn);
      });
      return;
    }

    var addPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-add-pay') : null;
    if (addPayBtn) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (addPayBtn.disabled) return;
      var row = addPayBtn.closest('.js-bill-pay-row');
      var amtEl = row && row.querySelector('.js-bill-pay-amt');
      var modeEl = row && row.querySelector('.js-bill-pay-mode');
      var amtVal = Number(amtEl && amtEl.value || 0);
      var maxVal = Number(amtEl && amtEl.getAttribute('max') || 0);
      if (!Number.isFinite(amtVal) || amtVal <= 0) {
        var bodyErr = document.getElementById('pdActionModalBody');
        var fbPay = bodyErr && bodyErr.querySelector('.ui-clinical-feedback');
        if (fbPay) {
          fbPay.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
          fbPay.textContent = 'Enter a valid payment amount.';
        } else {
          showToast('Enter a valid payment amount.', 'error');
        }
        return;
      }
      if (maxVal > 0 && amtVal > maxVal + 0.001) {
        var bodyErrMax = document.getElementById('pdActionModalBody');
        var fbMax = bodyErrMax && bodyErrMax.querySelector('.ui-clinical-feedback');
        var maxMsg = 'Payment amount cannot exceed remaining balance (' + formatMoney(maxVal) + ').';
        if (fbMax) {
          fbMax.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
          fbMax.textContent = maxMsg;
        } else {
          showToast(maxMsg, 'error');
        }
        return;
      }
      var modeVal = (modeEl && modeEl.value) || 'UPI / GPay';
      var billId = addPayBtn.getAttribute('data-bill-id');
      openConfirmModal({
        title: 'Confirm Payment',
        message: 'Record payment of ' + formatMoney(amtVal) + ' via ' + modeVal + '?',
        confirmLabel: 'Record Payment',
        cancelLabel: 'Cancel',
        danger: false
      }).then(function (ok) {
        if (!ok) return;
        submitPdBillingAction('/patient/addpayment', {
          billId: billId,
          amount: amtVal,
          mode: modeVal
        }, 'Payment recorded.', addPayBtn);
      });
    }
  }, true);
}

