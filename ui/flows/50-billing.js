/* ui/flows/50-billing.js — Quick-Collect payment modal, invoice selection & WhatsApp receipt actions */

import { coreState, escHtml, fetchPatientsList, formatFriendlyError, recordUiWarning, scorePatientWasm, showToast, uiBuildWaUrl, uiFetch, uiSwapHtml, uiTrack } from './00-core.js';
import { applyDashboardKpisToDom, formatMoney, getCurrencyMeta, notifyDataChanged, refreshDashboardKpis } from './10-sync.js';

  document.addEventListener('click', function (e) {
    var splitToggle = e.target && e.target.closest ? e.target.closest('.js-bill-split-toggle') : null;
    if (splitToggle) {
      var sRow = splitToggle.closest('.js-bill-pay-row');
      var splitPanel = sRow && sRow.querySelector('.js-bill-split-row');
      if (!sRow || !splitPanel) return;
      var nextOpen = sRow.getAttribute('data-split-open') !== '1';
      sRow.setAttribute('data-split-open', nextOpen ? '1' : '0');
      splitToggle.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
      splitToggle.classList.toggle('btn-primary', nextOpen);
      splitToggle.classList.toggle('btn-outline-secondary', !nextOpen);
      splitToggle.textContent = nextOpen ? 'Remove Split' : '+ Split';
      splitPanel.classList.toggle('ui-d-none', !nextOpen);
      var amt1El = sRow.querySelector('.js-bill-pay-amt');
      var amt2El = sRow.querySelector('.js-bill-pay-amt-2');
      var mode1El = sRow.querySelector('.js-bill-pay-mode');
      var mode2El = sRow.querySelector('.js-bill-pay-mode-2');
      var balVal = Number(sRow.getAttribute('data-balance') || 0);
      if (nextOpen && amt1El && amt2El) {
        var firstVal = Number(String(amt1El.value || '').replace(/[^0-9.\-]/g, ''));
        if (!Number.isFinite(firstVal) || firstVal <= 0 || firstVal >= balVal) {
          firstVal = Math.round((balVal / 2) * 100) / 100;
          amt1El.value = String(firstVal);
        }
        var remVal = Math.round(Math.max(0, balVal - firstVal) * 100) / 100;
        amt2El.value = remVal > 0 ? String(remVal) : '';
        if (mode1El && mode2El && mode1El.value === mode2El.value) {
          mode2El.value = mode1El.value === 'Cash' ? 'UPI / GPay' : 'Cash';
        }
      }
      if (!nextOpen && amt2El) amt2El.value = '';
      return;
    }

    var voidBtnWarn = e.target && e.target.closest ? e.target.closest('.js-bill-void') : null;
    if (voidBtnWarn && Number(voidBtnWarn.getAttribute('data-bill-paid') || 0) > 0) {
      var paidNumWarn = Number(voidBtnWarn.getAttribute('data-bill-paid') || 0);
      e.preventDefault();
      e.stopImmediatePropagation();
      var billIdWarn = voidBtnWarn.getAttribute('data-bill-id') || '';
      var isConsultVoid = Boolean(voidBtnWarn.closest('#section4'));
      var confirmFn = typeof window.uiConfirm === 'function' ? window.uiConfirm : null;
      (confirmFn ? confirmFn({
        title: 'Refund Payments Before Voiding',
        message: 'This invoice already has ' + formatMoney(paidNumWarn) + ' collected. Refund the payment(s) first so EOD cash and UPI totals stay balanced — voided invoices cannot be refunded afterward. Void anyway?',
        confirmLabel: 'Void Anyway',
        cancelLabel: 'Cancel (Refund First)',
        danger: true
      }) : Promise.resolve(false)).then(function (ok) {
        if (!ok) return;
        uiFetch('/patient/voidbill', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId: billIdWarn, reason: isConsultVoid ? 'Voided from consultation (paid)' : 'Voided by clinic (paid)' }),
          silent: true,
          parseJson: true
        }).then(function (data) {
          if (!data || data.ok === false) throw new Error((data && data.error) || 'Could not void invoice.');
          coreState.patientsCache = null;
          coreState.patientsCacheAt = 0;
          if (data.pending !== undefined && data.pending !== null) {
            var pendHdrV = document.getElementById('pdHeaderPending');
            if (pendHdrV) pendHdrV.textContent = formatMoney(Number(data.pending) || 0);
          }
          if (data.kpis) applyDashboardKpisToDom(data.kpis);
          else refreshDashboardKpis();
          notifyDataChanged('billing', { kpisFresh: Boolean(data.kpis) });
          showToast('Invoice voided. Remember to reconcile ' + formatMoney(paidNumWarn) + ' collected.', 'warning');
          if (isConsultVoid && typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab4');
          else if (typeof window.pdSwitchPrimaryTab === 'function' && document.getElementById('pdInlineBillWrap')) window.pdSwitchPrimaryTab('billing');
          else if (typeof window.GetBillingDetail === 'function') window.GetBillingDetail();
        }).catch(function (err) {
          showToast(formatFriendlyError(err, 'Could not void invoice.'), 'error');
        });
      });
      return;
    }

    var splitPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-add-pay') : null;
    if (splitPayBtn) {
      var spRow = splitPayBtn.closest('.js-bill-pay-row');
      if (!spRow || spRow.getAttribute('data-split-open') !== '1') return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (splitPayBtn.disabled || splitPayBtn.getAttribute('data-submitting') === '1') return;
      var sBillId = splitPayBtn.getAttribute('data-bill-id') || '';
      var sBal = Number(spRow.getAttribute('data-balance') || 0);
      var sAmt1 = Number(String((spRow.querySelector('.js-bill-pay-amt') || {}).value || '').replace(/[^0-9.\-]/g, ''));
      var sAmt2 = Number(String((spRow.querySelector('.js-bill-pay-amt-2') || {}).value || '').replace(/[^0-9.\-]/g, ''));
      var sMode1 = (spRow.querySelector('.js-bill-pay-mode') || {}).value || 'UPI / GPay';
      var sMode2 = (spRow.querySelector('.js-bill-pay-mode-2') || {}).value || 'Cash';
      if (!Number.isFinite(sAmt1) || sAmt1 <= 0 || !Number.isFinite(sAmt2) || sAmt2 <= 0) {
        showToast('Enter positive amounts for both split payments.', 'error');
        return;
      }
      var sSum = Math.round((sAmt1 + sAmt2) * 100) / 100;
      if (sBal > 0 && sSum > sBal + 0.001) {
        showToast('Split total (' + formatMoney(sSum) + ') exceeds remaining balance (' + formatMoney(sBal) + ').', 'error');
        return;
      }
      var isConsultPay = Boolean(splitPayBtn.closest('#section4'));
      splitPayBtn.disabled = true;
      splitPayBtn.setAttribute('data-submitting', '1');
      var prevLabel = splitPayBtn.textContent;
      splitPayBtn.textContent = 'Saving split...';
      var postSplit = function () {
        return uiFetch('/patient/addpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({
            billId: sBillId,
            legs: [
              { amount: sAmt1, mode: sMode1 },
              { amount: sAmt2, mode: sMode2 }
            ],
            notes: 'Split payment'
          }),
          silent: true,
          parseJson: true
        }).then(function (d) {
          if (!d || d.ok === false) throw new Error((d && d.error) || 'Could not record split payment.');
          return d;
        });
      };
      postSplit().then(function (lastData) {
        coreState.patientsCache = null;
        coreState.patientsCacheAt = 0;
        if (lastData && lastData.pending !== undefined && lastData.pending !== null) {
          var pendHdrS = document.getElementById('pdHeaderPending');
          if (pendHdrS) pendHdrS.textContent = formatMoney(Number(lastData.pending) || 0);
        }
        if (lastData && lastData.kpis) applyDashboardKpisToDom(lastData.kpis);
        else refreshDashboardKpis();
        notifyDataChanged('billing', { kpisFresh: Boolean(lastData && lastData.kpis) });
        showToast('Split recorded: ' + formatMoney(sAmt1) + ' ' + sMode1 + ' + ' + formatMoney(sAmt2) + ' ' + sMode2 + '.', 'success');
        if (isConsultPay && typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab4');
        else if (typeof window.pdSwitchPrimaryTab === 'function' && document.getElementById('pdInlineBillWrap')) window.pdSwitchPrimaryTab('billing');
        else if (typeof window.GetBillingDetail === 'function') window.GetBillingDetail();
      }).catch(function (err) {
        splitPayBtn.disabled = false;
        splitPayBtn.removeAttribute('data-submitting');
        splitPayBtn.textContent = prevLabel;
        showToast(formatFriendlyError(err, 'Could not record split payment.'), 'error');
      });
    }
  }, true);

  document.addEventListener('input', function (e) {
    var amt1 = e.target && e.target.closest ? e.target.closest('.js-bill-pay-amt') : null;
    if (!amt1) return;
    var spRow = amt1.closest('.js-bill-pay-row');
    if (!spRow || spRow.getAttribute('data-split-open') !== '1') return;
    var amt2 = spRow.querySelector('.js-bill-pay-amt-2');
    if (!amt2) return;
    var bal = Number(spRow.getAttribute('data-balance') || 0);
    var v1 = Number(String(amt1.value || '').replace(/[^0-9.\-]/g, ''));
    if (bal > 0 && Number.isFinite(v1) && v1 >= 0) {
      var rem = Math.round(Math.max(0, bal - v1) * 100) / 100;
      amt2.value = rem > 0 ? String(rem) : '0';
    }
  });

export function openQuickCollectModal(opts) {
  var cfg = (opts && typeof opts === 'object') ? opts : {};
  var opener = cfg.opener || document.activeElement;
  var prevModal = document.getElementById('uiQuickCollectBackdrop');
  if (prevModal) prevModal.remove();

  var state = {
    patientId: String(cfg.patientId || ''),
    patientName: String(cfg.patientName || ''),
    mobile: String(cfg.mobile || ''),
    dueAmount: Number(cfg.dueAmount || 0),
    billId: String(cfg.billId || ''),
    bills: []
  };
  var savedMode = 'UPI / GPay';
  try {
    savedMode = (window.localStorage && window.localStorage.getItem('pulse.lastPayMode')) || 'UPI / GPay';
  } catch (err) { recordUiWarning('quickCollect.lastMode', err); }

  var backdrop = document.createElement('div');
  backdrop.id = 'uiQuickCollectBackdrop';
  backdrop.className = 'ui-modal-backdrop';
  backdrop.setAttribute('data-ui-modal', 'open');

  var dialog = document.createElement('div');
  dialog.className = 'ui-confirm-dialog ui-quick-collect';
  dialog.setAttribute('role', 'dialog');
  dialog.setAttribute('aria-modal', 'true');
  dialog.setAttribute('aria-labelledby', 'uiQuickCollectTitle');
  backdrop.appendChild(dialog);
  document.body.appendChild(backdrop);

  var closed = false;
  function closeQc() {
    if (closed) return;
    closed = true;
    if (typeof window.uiCloseModal === 'function') {
      window.uiCloseModal(backdrop, { openerEl: opener, onClosed: function () { backdrop.remove(); } });
    } else {
      backdrop.remove();
    }
  }

  function renderForm() {
    var curSym = getCurrencyMeta().symbol;
    var hasPatient = Boolean(state.patientId);
    var patientSection = hasPatient
      ? ('<div class="d-flex align-items-center justify-content-between mb-3 p-2 ui-bg-subtle ui-rounded">' +
          '<div>' +
            '<div class="ui-fw-semibold">' + escHtml(state.patientName || 'Patient') + '</div>' +
            (state.mobile ? '<div class="small text-muted tabular-nums">' + escHtml(state.mobile) + '</div>' : '') +
          '</div>' +
          '<span class="badge badge-danger tabular-nums" id="qcDueBadge">' + (state.dueAmount > 0 ? ('Due ' + escHtml(formatMoney(state.dueAmount))) : 'Checking dues...') + '</span>' +
        '</div>')
      : ('<div class="mb-3 ui-relative">' +
          '<label class="ui-qb-label" for="qcPatientSearch">Select Patient</label>' +
          '<input id="qcPatientSearch" class="form-control form-control-sm" type="text" autocomplete="off" placeholder="Search patient name or mobile...">' +
          '<div id="qcPatientSug" class="ui-qb-suggestions ui-d-none" role="listbox"></div>' +
        '</div>');

    var billOptionsHtml = state.bills.map(function (b) {
      return '<option value="' + escHtml(b.id) + '"' + (String(b.id) === String(state.billId) ? ' selected' : '') + ' data-balance="' + escHtml(b.balance) + '">' +
        escHtml(b.label) + ' — Due ' + escHtml(formatMoney(b.balance)) +
      '</option>';
    }).join('');

    var modeOpts = ['UPI / GPay', 'Cash', 'Card', 'Bank Transfer', 'Cheque'].map(function (m) {
      return '<option value="' + escHtml(m) + '"' + (m === savedMode ? ' selected' : '') + '>' + escHtml(m) + '</option>';
    }).join('');

    uiSwapHtml(dialog,
      '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">' +
        '<span id="uiQuickCollectTitle">Quick Collect Payment</span>' +
        '<button type="button" class="ui-modal-close" data-qc-close="1" aria-label="Close collect payment">&times;</button>' +
      '</div>' +
      '<form id="uiQuickCollectForm" class="ui-confirm-dialog-body" novalidate>' +
        patientSection +
        '<div id="qcInvoiceStatus" class="small text-muted mb-2' + (hasPatient ? '' : ' ui-d-none') + '">Loading pending invoices...</div>' +
        '<div id="qcBillWrap" class="mb-2 ui-d-none">' +
          '<label class="ui-qb-label" for="qcBillSelect">Invoice</label>' +
          '<select id="qcBillSelect" class="form-control form-control-sm">' + billOptionsHtml + '</select>' +
        '</div>' +
        '<div class="form-row">' +
          '<div class="col-6 mb-2">' +
            '<label class="ui-qb-label" for="qcAmount">Amount (' + escHtml(curSym) + ')</label>' +
            '<input id="qcAmount" class="form-control form-control-sm tabular-nums" type="number" step="0.01" min="0.01" value="' + (state.dueAmount > 0 ? escHtml(state.dueAmount) : '') + '" placeholder="0.00">' +
          '</div>' +
          '<div class="col-6 mb-2">' +
            '<label class="ui-qb-label" for="qcMode">Mode</label>' +
            '<select id="qcMode" class="form-control form-control-sm">' + modeOpts + '</select>' +
          '</div>' +
        '</div>' +
        '<div class="mb-2">' +
          '<label class="ui-qb-label" for="qcNotes">Notes (optional)</label>' +
          '<input id="qcNotes" class="form-control form-control-sm" type="text" maxlength="240" placeholder="Receipt reference or note">' +
        '</div>' +
        '<div id="qcError" class="ui-field-error ui-d-none" role="alert"></div>' +
        '<div class="ui-confirm-dialog-actions mt-3">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-qc-close="1">Cancel</button>' +
          '<button type="submit" class="ui-btn ui-btn-primary" id="qcSubmitBtn"' + (hasPatient ? '' : ' disabled') + '>Collect Payment</button>' +
        '</div>' +
      '</form>');

    dialog.querySelectorAll('[data-qc-close]').forEach(function (b) { b.addEventListener('click', closeQc); });

    var psEl = dialog.querySelector('#qcPatientSearch');
    var psSug = dialog.querySelector('#qcPatientSug');
    if (psEl && psSug) {
      function renderPatSug(q) {
        fetchPatientsList().then(function (list) {
          if (!document.contains(backdrop)) return;
          var filtered = list.filter(function (p) {
            return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
          }).sort(function (a, b) { return Number(b.pending || 0) - Number(a.pending || 0); }).slice(0, 6);
          if (!filtered.length) {
            uiSwapHtml(psSug, '<div class="ui-qb-sug-empty"><span>No matching patients.</span></div>');
            psSug.classList.remove('ui-d-none');
            return;
          }
          uiSwapHtml(psSug, filtered.map(function (p) {
            var pend = Number(p.pending || 0);
            return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '" data-due="' + escHtml(pend) + '">' +
              '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
              '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (pend > 0 ? ' · Due ' + escHtml(formatMoney(pend)) : '') + '</span>' +
            '</button>';
          }).join(''));
          psSug.querySelectorAll('.ui-qb-sug-item').forEach(function (btn) {
            btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
            btn.addEventListener('click', function () {
              state.patientId = btn.getAttribute('data-pid') || '';
              state.patientName = btn.getAttribute('data-name') || '';
              state.mobile = btn.getAttribute('data-mobile') || '';
              state.dueAmount = Number(btn.getAttribute('data-due') || 0);
              state.billId = '';
              state.bills = [];
              renderForm();
              loadPendingBills();
            });
          });
          psSug.classList.remove('ui-d-none');
        });
      }
      psEl.addEventListener('focus', function () { renderPatSug(psEl.value.trim()); });
      psEl.addEventListener('input', function () { renderPatSug(psEl.value.trim()); });
      psEl.addEventListener('blur', function () { setTimeout(function () { if (psSug) psSug.classList.add('ui-d-none'); }, 160); });
    }

    var billSel = dialog.querySelector('#qcBillSelect');
    var amtEl = dialog.querySelector('#qcAmount');
    var modeEl = dialog.querySelector('#qcMode');
    if (billSel && amtEl) {
      billSel.addEventListener('change', function () {
        var opt = billSel.options[billSel.selectedIndex];
        var bal = Number(opt && opt.getAttribute('data-balance') || 0);
        state.billId = billSel.value;
        if (bal > 0) amtEl.value = String(bal);
      });
    }

    var form = dialog.querySelector('#uiQuickCollectForm');
    if (form) {
      form.addEventListener('submit', function (ev) {
        ev.preventDefault();
        var errEl = dialog.querySelector('#qcError');
        var submitBtn = dialog.querySelector('#qcSubmitBtn');
        if (errEl) { errEl.classList.add('ui-d-none'); errEl.textContent = ''; }
        var chosenBill = (billSel && billSel.value) || state.billId;
        var amtVal = Number(amtEl && amtEl.value);
        var modeVal = (modeEl && modeEl.value) || 'UPI / GPay';
        var notesVal = String((dialog.querySelector('#qcNotes') && dialog.querySelector('#qcNotes').value) || '').trim();
        if (!chosenBill) {
          if (errEl) { errEl.textContent = 'No pending invoice found for this patient.'; errEl.classList.remove('ui-d-none'); }
          return;
        }
        if (!Number.isFinite(amtVal) || amtVal <= 0) {
          if (errEl) { errEl.textContent = 'Enter a payment amount greater than zero.'; errEl.classList.remove('ui-d-none'); }
          if (amtEl) amtEl.focus();
          return;
        }
        if (submitBtn) { submitBtn.disabled = true; submitBtn.textContent = 'Saving...'; }
        try { if (window.localStorage) window.localStorage.setItem('pulse.lastPayMode', modeVal); } catch (e) { recordUiWarning('quickCollect.saveMode', e); }
        uiFetch('/patient/addpayment', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          body: JSON.stringify({ billId: chosenBill, amount: amtVal, mode: modeVal, notes: notesVal }),
          silent: true,
          parseJson: true
        }).then(function (data) {
          if (!data || data.ok === false) throw new Error((data && data.error) || 'Could not record payment.');
          coreState.patientsCache = null;
          coreState.patientsCacheAt = 0;
          if (data.pending !== undefined && data.pending !== null) {
            var pendHdr = document.getElementById('pdHeaderPending');
            if (pendHdr) pendHdr.textContent = formatMoney(Number(data.pending) || 0);
          }
          if (data.kpis) applyDashboardKpisToDom(data.kpis);
          else refreshDashboardKpis();
          notifyDataChanged('billing', { kpisFresh: Boolean(data.kpis) });
          uiTrack('quick_collect_saved');
          var clinicName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
          var remDue = data.pending !== undefined ? Number(data.pending) : Math.max(0, state.dueAmount - amtVal);
          var rcptText = 'Receipt from ' + clinicName + ': Payment of ' + formatMoney(amtVal) + ' via ' + modeVal + ' received for ' + (state.patientName || 'Patient') + (remDue > 0 ? ('. Balance due: ' + formatMoney(remDue) + '.') : '. Balance settled. Thank you!');
          var waUrl = uiBuildWaUrl(state.mobile, rcptText);
          uiSwapHtml(dialog,
            '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">' +
              '<span id="uiQuickCollectTitle">Payment Recorded</span>' +
              '<button type="button" class="ui-modal-close" data-qc-close="1" aria-label="Close">&times;</button>' +
            '</div>' +
            '<div class="ui-confirm-dialog-body">' +
              '<div class="ui-alert ui-alert-success mb-3">Collected <strong>' + escHtml(formatMoney(amtVal)) + '</strong> via ' + escHtml(modeVal) + ' from <strong>' + escHtml(state.patientName || 'Patient') + '</strong>.' + (remDue > 0 ? (' Remaining due: <strong>' + escHtml(formatMoney(remDue)) + '</strong>.') : ' Account settled.') + '</div>' +
              '<div class="d-flex flex-wrap ui-gap-2">' +
                (waUrl ? '<a href="' + escHtml(waUrl) + '" target="_blank" rel="noopener noreferrer" class="ui-btn ui-btn-primary"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>Send receipt on WhatsApp</a>' : '<span class="small text-muted align-self-center">Add a valid patient mobile to send WhatsApp receipts.</span>') +
                (state.patientId ? '<a href="/patient/detail?patientid=' + encodeURIComponent(state.patientId) + '#billing" class="ui-btn ui-btn-secondary">Open Billing</a>' : '') +
                '<button type="button" class="ui-btn ui-btn-ghost" data-qc-close="1">Done</button>' +
              '</div>' +
            '</div>');
          dialog.querySelectorAll('[data-qc-close]').forEach(function (b) { b.addEventListener('click', closeQc); });
          showToast('Payment of ' + formatMoney(amtVal) + ' recorded.', {
            type: 'success',
            actions: waUrl ? [{ label: 'Send receipt on WhatsApp', href: waUrl, target: '_blank' }] : []
          });
        }).catch(function (err) {
          if (submitBtn) { submitBtn.disabled = false; submitBtn.textContent = 'Collect Payment'; }
          var msg = formatFriendlyError(err, 'Could not record payment.');
          if (errEl) { errEl.textContent = msg; errEl.classList.remove('ui-d-none'); }
          showToast(msg, 'error');
        });
      });
    }
  }

  function loadPendingBills() {
    if (!state.patientId) return;
    var statusEl = dialog.querySelector('#qcInvoiceStatus');
    var billWrap = dialog.querySelector('#qcBillWrap');
    var billSel = dialog.querySelector('#qcBillSelect');
    var amtEl = dialog.querySelector('#qcAmount');
    var badgeEl = dialog.querySelector('#qcDueBadge');
    var submitBtn = dialog.querySelector('#qcSubmitBtn');
    Promise.all([
      uiFetch('/api/patients/' + encodeURIComponent(state.patientId) + '/summary', { silent: true, parseJson: true }).catch(function (err) { recordUiWarning('qc.summary', err); return null; }),
      uiFetch('/patient/getaddbill?patientID=' + encodeURIComponent(state.patientId) + '&_ts=' + Date.now(), { silent: true }).then(function (r) { return r.text(); }).catch(function (err) { recordUiWarning('qc.billsHtml', err); return ''; })
    ]).then(function (pair) {
      if (!document.contains(backdrop)) return;
      var summary = pair[0];
      var html = pair[1] || '';
      if (summary && summary.patient) {
        state.patientName = summary.patient.fullName || state.patientName;
        state.mobile = summary.patient.mobile || state.mobile;
        if (summary.dueAmount !== undefined && summary.dueAmount !== null) state.dueAmount = Number(summary.dueAmount) || 0;
      }
      var bills = [];
      if (html) {
        var tmp = document.createElement('div');
        uiSwapHtml(tmp, html);
        tmp.querySelectorAll('.js-bill-pay-row[data-bill-id]').forEach(function (row) {
          var bid = row.getAttribute('data-bill-id') || '';
          var card = row.closest('[data-bill-card]');
          var pr = card ? card.querySelector('.js-bill-print-receipt') : null;
          var amtIn = row.querySelector('.js-bill-pay-amt');
          var bal = Number((amtIn && (amtIn.value || amtIn.getAttribute('max'))) || (pr && pr.getAttribute('data-bill-balance')) || 0);
          var title = (pr && pr.getAttribute('data-bill-title')) || 'Invoice';
          var bNo = (pr && pr.getAttribute('data-bill-no')) || bid.slice(-6);
          if (!state.mobile && pr && pr.getAttribute('data-patient-mobile')) state.mobile = pr.getAttribute('data-patient-mobile');
          if (bid && bal > 0) bills.push({ id: bid, balance: bal, label: title + ' #' + bNo });
        });
      }
      state.bills = bills;
      if (badgeEl) badgeEl.textContent = state.dueAmount > 0 ? ('Due ' + formatMoney(state.dueAmount)) : 'No dues';
      if (bills.length) {
        if (!state.billId || !bills.some(function (b) { return b.id === state.billId; })) state.billId = bills[0].id;
        if (billSel) {
          uiSwapHtml(billSel, bills.map(function (b) {
            return '<option value="' + escHtml(b.id) + '"' + (b.id === state.billId ? ' selected' : '') + ' data-balance="' + escHtml(b.balance) + '">' +
              escHtml(b.label) + ' — Due ' + escHtml(formatMoney(b.balance)) +
            '</option>';
          }).join(''));
        }
        if (billWrap) billWrap.classList.toggle('ui-d-none', bills.length <= 1);
        var chosen = bills.find(function (b) { return b.id === state.billId; }) || bills[0];
        if (amtEl && (!amtEl.value || Number(amtEl.value) <= 0 || Number(amtEl.value) > chosen.balance)) {
          amtEl.value = String(chosen.balance);
        }
        if (statusEl) {
          statusEl.textContent = 'Invoice: ' + chosen.label + ' · Balance ' + formatMoney(chosen.balance);
        }
        if (submitBtn) submitBtn.disabled = false;
      } else if (state.billId) {
        if (statusEl) statusEl.textContent = 'Ready to collect payment.';
        if (submitBtn) submitBtn.disabled = false;
      } else {
        if (statusEl) {
          uiSwapHtml(statusEl, 'No pending invoices found. <a href="/patient/detail?patientid=' + encodeURIComponent(state.patientId) + '#billing">Create an invoice in Billing</a>.');
        }
        if (submitBtn) submitBtn.disabled = true;
      }
    });
  }

  backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeQc(); });
  backdrop.addEventListener('ui:escape-modal', function (ev) { ev.preventDefault(); closeQc(); });
  backdrop.addEventListener('ui:modal-close', closeQc);

  renderForm();
  if (typeof window.uiOpenModal === 'function') window.uiOpenModal(backdrop, opener);
  if (state.patientId) loadPendingBills();
}

export function openInlineRefundForm(btn, opts) {
  if (!btn) return;
  var cfg = (opts && typeof opts === 'object') ? opts : {};
  var card = btn.closest ? btn.closest('[data-bill-card]') : null;
  var host = card && card.querySelector('.js-bill-inline-editor');
  if (!host) return;
  var paymentId = btn.getAttribute('data-payment-id') || '';
  var refundable = Number(btn.getAttribute('data-refundable') || btn.getAttribute('data-amount') || 0);
  var mode = btn.getAttribute('data-mode') || 'Payment';
  if (!paymentId || !Number.isFinite(refundable) || refundable <= 0) return;

  var curSym = getCurrencyMeta().symbol;
  var amtId = 'refAmt_' + paymentId;
  var reasonId = 'refReason_' + paymentId;
  host.classList.remove('ui-d-none');
  uiSwapHtml(host,
    '<div class="p-2 rounded border ui-bg-saffron" data-refund-form="1">' +
      '<div class="small font-weight-bold mb-1">Issue Refund (' + escHtml(mode) + ')</div>' +
      '<div class="small text-muted mb-2 tabular-nums">Max refundable: <strong>' + escHtml(formatMoney(refundable)) + '</strong>. Payment history is preserved.</div>' +
      '<div class="form-row">' +
        '<div class="col-12 col-sm-4 mb-2">' +
          '<label for="' + escHtml(amtId) + '" class="small mb-1">Refund Amount (' + escHtml(curSym) + ')</label>' +
          '<input id="' + escHtml(amtId) + '" type="number" inputmode="decimal" min="0.01" step="0.01" max="' + escHtml(refundable) + '" class="form-control form-control-sm tabular-nums js-ref-amt" value="' + escHtml(refundable) + '">' +
        '</div>' +
        '<div class="col-12 col-sm-8 mb-2">' +
          '<label for="' + escHtml(reasonId) + '" class="small mb-1">Reason (optional)</label>' +
          '<input id="' + escHtml(reasonId) + '" type="text" maxlength="240" class="form-control form-control-sm js-ref-reason" placeholder="e.g. Cancelled crown, deposit returned">' +
        '</div>' +
      '</div>' +
      '<div class="small text-danger mb-2 ui-d-none js-ref-err" role="alert"></div>' +
      '<div class="d-flex justify-content-end ui-gap-1-5">' +
        '<button type="button" class="btn btn-xs btn-outline-secondary js-ref-cancel">Cancel</button>' +
        '<button type="button" class="btn btn-xs btn-danger js-ref-submit">Confirm Refund</button>' +
      '</div>' +
    '</div>');

  var amtEl = host.querySelector('.js-ref-amt');
  var reasonEl = host.querySelector('.js-ref-reason');
  var errEl = host.querySelector('.js-ref-err');
  var submitBtn = host.querySelector('.js-ref-submit');
  var cancelBtn = host.querySelector('.js-ref-cancel');

  function closeInline() {
    host.classList.add('ui-d-none');
    uiSwapHtml(host, '');
  }
  if (cancelBtn) cancelBtn.addEventListener('click', closeInline);
  if (amtEl) try { amtEl.focus(); } catch (_e) { /* ignore */ }

  if (submitBtn) {
    submitBtn.addEventListener('click', function () {
      var val = Number(amtEl && amtEl.value);
      if (errEl) { errEl.classList.add('ui-d-none'); errEl.textContent = ''; }
      if (!Number.isFinite(val) || val <= 0 || val > refundable + 0.0001) {
        if (errEl) {
          errEl.textContent = 'Enter a refund amount between ' + formatMoney(0.01) + ' and ' + formatMoney(refundable) + '.';
          errEl.classList.remove('ui-d-none');
        }
        return;
      }
      submitBtn.disabled = true;
      submitBtn.textContent = 'Refunding...';
      uiFetch('/patient/refundpayment', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({
          paymentId: paymentId,
          amount: Math.round(val * 100) / 100,
          reason: String((reasonEl && reasonEl.value) || '').trim()
        }),
        silent: true,
        parseJson: true
      }).then(function (data) {
        if (!data || data.ok === false) throw new Error((data && data.error) || 'Could not record refund.');
        coreState.patientsCache = null;
        coreState.patientsCacheAt = 0;
        if (data.pending !== undefined && data.pending !== null) {
          var pendHdr = document.getElementById('pdHeaderPending');
          if (pendHdr) pendHdr.textContent = formatMoney(Number(data.pending) || 0);
        }
        if (data.kpis) applyDashboardKpisToDom(data.kpis);
        else refreshDashboardKpis();
        notifyDataChanged('billing', { kpisFresh: Boolean(data.kpis) });
        if (typeof cfg.onSuccess === 'function') {
          cfg.onSuccess(data.message || 'Refund recorded.', data);
        } else {
          showToast(data.message || 'Refund recorded.', 'success');
          closeInline();
        }
      }).catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Confirm Refund';
        var msg = formatFriendlyError(err, 'Could not record refund.');
        if (errEl) { errEl.textContent = msg; errEl.classList.remove('ui-d-none'); }
        showToast(msg, 'error');
      });
    });
  }
}

function hydrateBillingEnhancements(rootEl) {
  var scope = rootEl || document;
  var qrNodes = scope.querySelectorAll('.js-bill-upi-qr');
  if (qrNodes.length) {
    if (typeof window.uiRenderQrSvg === 'function' && typeof window.uiBuildUpiUrl === 'function') {
      qrNodes.forEach(function (box) {
        if (box.getAttribute('data-qr-rendered') === '1') return;
        var pa = box.getAttribute('data-upi-pa') || '';
        var pn = box.getAttribute('data-upi-pn') || 'Clinic';
        var am = box.getAttribute('data-upi-am') || '';
        var tn = box.getAttribute('data-upi-tn') || '';
        if (!pa || !(Number(am) > 0)) return;
        try {
          var url = window.uiBuildUpiUrl({ pa: pa, pn: pn, am: am, tn: tn });
          var svg = window.uiRenderQrSvg(url, 96);
          if (svg) {
            box.insertBefore(svg, box.firstChild);
            box.setAttribute('data-qr-rendered', '1');
          }
        } catch (_e) { recordUiWarning('billing.qr', _e); }
      });
    } else if (typeof window.uiEnsureQrPdf === 'function') {
      window.uiEnsureQrPdf().then(function () { hydrateBillingEnhancements(scope); }).catch(function (err) { recordUiWarning('billing.qrLazy', err); });
    }
  }
  scope.querySelectorAll('.js-patient-wallet-card[data-patient-id]').forEach(function (card) {
    if (card.getAttribute('data-wallet-loaded') === '1') return;
    card.setAttribute('data-wallet-loaded', '1');
    loadWalletCard(card);
  });
  scope.querySelectorAll('.js-patient-emi-card[data-patient-id]').forEach(function (card) {
    if (card.getAttribute('data-emi-loaded') === '1') return;
    card.setAttribute('data-emi-loaded', '1');
    loadEmiCard(card);
  });
}

function loadWalletCard(card) {
  var pid = card.getAttribute('data-patient-id') || '';
  if (!pid) return;
  uiFetch('/patient/wallet?patientId=' + encodeURIComponent(pid), { silent: true, parseJson: true })
    .then(function (data) {
      if (!data || !data.ok) return;
      var badge = card.querySelector('.js-wallet-bal-badge');
      if (badge) badge.textContent = 'Balance: ' + formatMoney(Number(data.balance || 0));
      card.setAttribute('data-wallet-balance', String(Number(data.balance || 0)));
      var txHost = card.querySelector('.js-wallet-tx-list');
      if (txHost) {
        var txs = Array.isArray(data.transactions) ? data.transactions.slice(0, 4) : [];
        if (!txs.length) {
          txHost.textContent = 'No advance deposits yet.';
        } else {
          uiSwapHtml(txHost, txs.map(function (t) {
            var isDebit = t.txType === 'debit' || t.txType === 'apply';
            return '<div class="tabular-nums">' + (isDebit ? '&minus;' : '+') + escHtml(formatMoney(t.amount)) + ' &middot; ' + escHtml(t.mode || '') + (t.notes ? ' — ' + escHtml(t.notes) : '') + '</div>';
          }).join(''));
        }
      }
    }).catch(function () {});
}

function loadEmiCard(card) {
  var pid = card.getAttribute('data-patient-id') || '';
  if (!pid) return;
  uiFetch('/patient/schedules?patientId=' + encodeURIComponent(pid), { silent: true, parseJson: true })
    .then(function (data) {
      if (!data || !data.ok) return;
      var listHost = card.querySelector('.js-emi-list');
      if (!listHost) return;
      var scheds = Array.isArray(data.schedules) ? data.schedules : [];
      if (!scheds.length) {
        listHost.textContent = 'No installment schedules yet.';
        return;
      }
      uiSwapHtml(listHost, scheds.map(function (s) {
        var insts = Array.isArray(s.installments) ? s.installments : [];
        return '<div class="border rounded p-2 mb-2">' +
          '<div class="d-flex justify-content-between align-items-center mb-1"><strong class="ui-text-ink">' + escHtml(s.title) + '</strong><span class="tabular-nums">' + escHtml(formatMoney(s.totalAmount)) + ' &middot; ' + escHtml(s.status) + '</span></div>' +
          insts.map(function (it) {
            return '<div class="d-flex flex-wrap justify-content-between align-items-center py-1 ui-border-t-dashed">' +
              '<span class="tabular-nums">' + escHtml(it.label) + ' &middot; Due ' + escHtml(it.dueDate) + ' &middot; <strong>' + escHtml(formatMoney(it.amount)) + '</strong></span>' +
              (it.status === 'Paid'
                ? '<span class="ui-status ui-status-done">Paid ' + escHtml(it.paidDate || '') + '</span>'
                : '<button type="button" class="btn btn-xs btn-outline-primary js-emi-pay-btn" data-schedule-id="' + escHtml(s.id) + '" data-inst-index="' + escHtml(it.index) + '" data-patient-id="' + escHtml(pid) + '">Mark Paid</button>') +
            '</div>';
          }).join('') +
        '</div>';
      }).join(''));
    }).catch(function () {});
}

function reloadBillingContainer(targetEl) {
  var isConsult = Boolean(targetEl && targetEl.closest && targetEl.closest('#section4'));
  if (isConsult && typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab4');
  else if (typeof window.pdSwitchPrimaryTab === 'function' && document.getElementById('pdInlineBillWrap')) window.pdSwitchPrimaryTab('billing');
  else if (typeof window.GetBillingDetail === 'function') window.GetBillingDetail();
}

function openPresentationModal(btn) {
  var sec = btn.closest('[data-estimates-section]');
  if (!sec) return;
  var cards = Array.prototype.slice.call(sec.querySelectorAll('.ui-est-card[data-estimate-id]'));
  if (!cards.length) return;
  var patName = btn.getAttribute('data-patient-name') || 'Patient';
  var prev = document.getElementById('uiPresentPlanBackdrop');
  if (prev) prev.remove();
  var bd = document.createElement('div');
  bd.id = 'uiPresentPlanBackdrop';
  bd.className = 'ui-modal-backdrop';
  bd.setAttribute('data-ui-modal', 'open');
  var dlg = document.createElement('div');
  dlg.className = 'ui-confirm-dialog ui-quick-collect';
  dlg.setAttribute('role', 'dialog');
  dlg.setAttribute('aria-modal', 'true');
  dlg.setAttribute('aria-labelledby', 'uiPresentTitle');
  bd.appendChild(dlg);
  document.body.appendChild(bd);
  var cardsHtml = cards.map(function (c) {
    var eid = c.getAttribute('data-estimate-id') || '';
    var nm = c.getAttribute('data-est-name') || 'Treatment Plan';
    var lbl = c.getAttribute('data-option-label') || '';
    var tot = Number(c.getAttribute('data-est-total') || 0);
    var rec = c.getAttribute('data-recommended') === '1';
    var war = c.getAttribute('data-warranty') || '';
    var tim = c.getAttribute('data-timeline') || '';
    var rawItems = c.getAttribute('data-estimate-items') || '[]';
    var items = [];
    try { items = JSON.parse(rawItems) || []; } catch (_e) { items = []; }
    return '<div class="ui-present-card' + (rec ? ' is-recommended' : '') + '">' +
      '<div class="ui-present-head"><span class="ui-present-title">' + escHtml(lbl ? (lbl + ': ' + nm) : nm) + '</span>' + (rec ? '<span class="ui-present-badge">Recommended</span>' : '') + '</div>' +
      '<div class="ui-present-price tabular-nums">' + escHtml(formatMoney(tot)) + '</div>' +
      ((war || tim) ? '<div class="ui-present-meta">' + [tim ? ('Timeline: ' + escHtml(tim)) : '', war ? ('Warranty: ' + escHtml(war)) : ''].filter(Boolean).join(' · ') + '</div>' : '') +
      (items.length ? '<ul class="ui-present-items">' + items.map(function (it) { return '<li>' + escHtml(it.name || '') + (it.teeth ? ' (#' + escHtml(it.teeth) + ')' : '') + '</li>'; }).join('') + '</ul>' : '') +
      '<div class="ui-present-actions"><button type="button" class="btn btn-sm btn-primary btn-block js-present-approve-btn" data-estimate-id="' + escHtml(eid) + '">Approve This Plan</button></div>' +
    '</div>';
  }).join('');
  uiSwapHtml(dlg,
    '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between"><span id="uiPresentTitle">Treatment Plan Options — ' + escHtml(patName) + '</span><button type="button" class="ui-modal-close" data-present-close="1" aria-label="Close">&times;</button></div>' +
    '<div class="ui-confirm-dialog-body"><div class="ui-present-grid">' + cardsHtml + '</div></div>');
  function closeP() {
    if (typeof window.uiCloseModal === 'function') window.uiCloseModal(bd, { openerEl: btn, onClosed: function () { bd.remove(); } });
    else bd.remove();
  }
  dlg.querySelectorAll('[data-present-close]').forEach(function (b) { b.addEventListener('click', closeP); });
  bd.addEventListener('click', function (ev) { if (ev.target === bd) closeP(); });
  dlg.querySelectorAll('.js-present-approve-btn').forEach(function (ab) {
    ab.addEventListener('click', function () {
      var eid = ab.getAttribute('data-estimate-id') || '';
      ab.disabled = true;
      ab.textContent = 'Approving...';
      uiFetch('/patient/estimate/approve-to-procedures', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ estimateId: eid }),
        silent: true,
        parseJson: true
      }).then(function (data) {
        if (!data || !data.ok) throw new Error((data && data.error) || 'Could not approve plan.');
        notifyDataChanged('clinical');
        showToast('Plan approved and added to active procedures.', 'success');
        closeP();
        reloadBillingContainer(btn);
      }).catch(function (err) {
        ab.disabled = false;
        ab.textContent = 'Approve This Plan';
        showToast(formatFriendlyError(err, 'Could not approve plan.'), 'error');
      });
    });
  });
  if (typeof window.uiOpenModal === 'function') window.uiOpenModal(bd, btn);
}

document.addEventListener('DOMContentLoaded', function () { hydrateBillingEnhancements(document); });
document.addEventListener('htmx:afterSwap', function (ev) { hydrateBillingEnhancements((ev && ev.detail && ev.detail.target) || document); });

document.addEventListener('click', function (e) {
  var t = e.target && e.target.closest ? e.target : null;
  if (!t) return;

  var shareBtn = t.closest('.js-bill-share-pdf');
  if (shareBtn) {
    var ensurePdf = typeof window.uiEnsureQrPdf === 'function' ? window.uiEnsureQrPdf() : Promise.resolve(true);
    ensurePdf.then(function () {
      if (typeof window.uiShareInvoicePdf === 'function') {
        return window.uiShareInvoicePdf({
          billNo: shareBtn.getAttribute('data-bill-no') || '',
          title: shareBtn.getAttribute('data-bill-title') || 'Invoice',
          date: shareBtn.getAttribute('data-bill-date') || '',
          amount: Number(shareBtn.getAttribute('data-bill-amount') || 0),
          paid: Number(shareBtn.getAttribute('data-bill-paid') || 0),
          balance: Number(shareBtn.getAttribute('data-bill-balance') || 0),
          patientName: shareBtn.getAttribute('data-patient-name') || '',
          patientMobile: shareBtn.getAttribute('data-patient-mobile') || '',
          upiId: shareBtn.getAttribute('data-clinic-upi') || ''
        });
      }
      if (typeof window.uiBuildDocumentPdfBlob === 'function' && typeof window.uiShareOrDownloadPdf === 'function') {
        var bn = shareBtn.getAttribute('data-bill-no') || 'Invoice';
        return window.uiBuildDocumentPdfBlob({
          title: 'Invoice #' + bn,
          subtitle: shareBtn.getAttribute('data-patient-name') || '',
          clinic: (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'Dentagram Clinic',
          lines: [
            'Date: ' + (shareBtn.getAttribute('data-bill-date') || ''),
            'Treatment: ' + (shareBtn.getAttribute('data-bill-title') || ''),
            'Total: ' + formatMoney(Number(shareBtn.getAttribute('data-bill-amount') || 0)),
            'Paid: ' + formatMoney(Number(shareBtn.getAttribute('data-bill-paid') || 0)),
            'Balance Due: ' + formatMoney(Number(shareBtn.getAttribute('data-bill-balance') || 0))
          ],
          qrText: (shareBtn.getAttribute('data-clinic-upi') && typeof window.uiBuildUpiUrl === 'function' && Number(shareBtn.getAttribute('data-bill-balance') || 0) > 0)
            ? window.uiBuildUpiUrl({ pa: shareBtn.getAttribute('data-clinic-upi'), pn: (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'Clinic', am: shareBtn.getAttribute('data-bill-balance'), tn: bn })
            : ''
        }).then(function (blob) {
          return window.uiShareOrDownloadPdf(blob, 'invoice-' + bn.replace(/[^A-Za-z0-9_-]/g, '_') + '.pdf', 'Invoice #' + bn);
        });
      }
      showToast('PDF sharing is still loading. Try again in a moment.', 'warning');
      return false;
    }).catch(function (err) { showToast(formatFriendlyError(err, 'Could not generate invoice PDF.'), 'error'); });
    return;
  }

  var walletAddBtn = t.closest('.js-wallet-add-btn');
  if (walletAddBtn) {
    var wCard = walletAddBtn.closest('.js-patient-wallet-card');
    var wAmt = Number((wCard && wCard.querySelector('.js-wallet-add-amt') && wCard.querySelector('.js-wallet-add-amt').value) || 0);
    var wMode = (wCard && wCard.querySelector('.js-wallet-add-mode') && wCard.querySelector('.js-wallet-add-mode').value) || 'UPI / GPay';
    var wNotes = (wCard && wCard.querySelector('.js-wallet-add-notes') && wCard.querySelector('.js-wallet-add-notes').value) || '';
    if (!Number.isFinite(wAmt) || wAmt <= 0) { showToast('Enter a positive advance deposit amount.', 'error'); return; }
    walletAddBtn.disabled = true;
    uiFetch('/patient/wallet/add', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ patientId: walletAddBtn.getAttribute('data-patient-id') || '', amount: wAmt, mode: wMode, notes: wNotes }),
      silent: true,
      parseJson: true
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || 'Could not add advance deposit.');
      if (wCard.querySelector('.js-wallet-add-amt')) wCard.querySelector('.js-wallet-add-amt').value = '';
      if (wCard.querySelector('.js-wallet-add-notes')) wCard.querySelector('.js-wallet-add-notes').value = '';
      loadWalletCard(wCard);
      showToast('Advance deposit added to wallet.', 'success');
    }).catch(function (err) {
      showToast(formatFriendlyError(err, 'Could not add advance deposit.'), 'error');
    }).finally(function () { walletAddBtn.disabled = false; });
    return;
  }

  var walletApplyBtn = t.closest('.js-wallet-apply-btn');
  if (walletApplyBtn) {
    var bid = walletApplyBtn.getAttribute('data-bill-id') || '';
    var pid = walletApplyBtn.getAttribute('data-patient-id') || '';
    walletApplyBtn.disabled = true;
    uiFetch('/patient/wallet/apply', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ patientId: pid, billId: bid }),
      silent: true,
      parseJson: true
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || 'Could not apply wallet credit.');
      if (d.kpis) applyDashboardKpisToDom(d.kpis);
      notifyDataChanged('billing', { kpisFresh: Boolean(d.kpis) });
      showToast(d.message || 'Wallet credit applied.', 'success');
      reloadBillingContainer(walletApplyBtn);
    }).catch(function (err) {
      walletApplyBtn.disabled = false;
      showToast(formatFriendlyError(err, 'Could not apply wallet credit.'), 'error');
    });
    return;
  }

  var cnBtn = t.closest('.js-bill-credit-note');
  if (cnBtn) {
    var cnCard = cnBtn.closest('[data-bill-card]');
    var cnHost = cnCard && cnCard.querySelector('.js-bill-inline-editor');
    if (!cnHost) return;
    var cnMax = Number(cnBtn.getAttribute('data-bill-max') || 0);
    var cnBillId = cnBtn.getAttribute('data-bill-id') || '';
    var cnBillNo = cnBtn.getAttribute('data-bill-no') || '';
    cnHost.classList.remove('ui-d-none');
    uiSwapHtml(cnHost,
      '<div class="p-2 rounded border ui-bg-subtle">' +
        '<div class="small font-weight-bold mb-1">Issue Credit Note — #' + escHtml(cnBillNo) + '</div>' +
        '<div class="form-row">' +
          '<div class="col-5"><input type="number" min="0.01" step="0.01" max="' + escHtml(cnMax) + '" class="form-control form-control-sm tabular-nums js-cn-amt" placeholder="Amount"></div>' +
          '<div class="col-7"><input type="text" maxlength="240" class="form-control form-control-sm js-cn-reason" placeholder="Reason (adjustment / discount)"></div>' +
        '</div>' +
        '<div class="d-flex justify-content-end ui-gap-1 mt-2">' +
          '<button type="button" class="btn btn-xs btn-outline-secondary js-cn-cancel">Cancel</button>' +
          '<button type="button" class="btn btn-xs btn-primary js-cn-submit">Issue Credit Note</button>' +
        '</div>' +
      '</div>');
    cnHost.querySelector('.js-cn-cancel').addEventListener('click', function () { cnHost.classList.add('ui-d-none'); uiSwapHtml(cnHost, ''); });
    cnHost.querySelector('.js-cn-submit').addEventListener('click', function (ev2) {
      var sb = ev2.currentTarget;
      var amt = Number((cnHost.querySelector('.js-cn-amt') && cnHost.querySelector('.js-cn-amt').value) || 0);
      var reason = (cnHost.querySelector('.js-cn-reason') && cnHost.querySelector('.js-cn-reason').value) || '';
      if (!Number.isFinite(amt) || amt <= 0) { showToast('Enter a positive credit note amount.', 'error'); return; }
      sb.disabled = true;
      uiFetch('/patient/creditnote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ billId: cnBillId, amount: amt, reason: reason }),
        silent: true,
        parseJson: true
      }).then(function (d) {
        if (!d || !d.ok) throw new Error((d && d.error) || 'Could not issue credit note.');
        if (d.kpis) applyDashboardKpisToDom(d.kpis);
        notifyDataChanged('billing', { kpisFresh: Boolean(d.kpis) });
        showToast(d.message || 'Credit note issued.', 'success');
        reloadBillingContainer(cnBtn);
      }).catch(function (err) {
        sb.disabled = false;
        showToast(formatFriendlyError(err, 'Could not issue credit note.'), 'error');
      });
    });
    return;
  }

  var emiCreateBtn = t.closest('.js-emi-create-btn');
  if (emiCreateBtn) {
    var eCard = emiCreateBtn.closest('.js-patient-emi-card');
    var eTitle = (eCard && eCard.querySelector('.js-emi-title') && eCard.querySelector('.js-emi-title').value) || 'Installment Plan';
    var eTotal = Number((eCard && eCard.querySelector('.js-emi-total') && eCard.querySelector('.js-emi-total').value) || 0);
    var eCount = Number((eCard && eCard.querySelector('.js-emi-count') && eCard.querySelector('.js-emi-count').value) || 3);
    if (!Number.isFinite(eTotal) || eTotal <= 0) { showToast('Enter a positive total amount for the installment schedule.', 'error'); return; }
    emiCreateBtn.disabled = true;
    uiFetch('/patient/schedule/save', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ patientId: emiCreateBtn.getAttribute('data-patient-id') || '', title: eTitle, totalAmount: eTotal, count: eCount }),
      silent: true,
      parseJson: true
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || 'Could not create schedule.');
      if (eCard.querySelector('.js-emi-title')) eCard.querySelector('.js-emi-title').value = '';
      if (eCard.querySelector('.js-emi-total')) eCard.querySelector('.js-emi-total').value = '';
      loadEmiCard(eCard);
      showToast('Installment schedule created.', 'success');
    }).catch(function (err) {
      showToast(formatFriendlyError(err, 'Could not create schedule.'), 'error');
    }).finally(function () { emiCreateBtn.disabled = false; });
    return;
  }

  var emiPayBtn = t.closest('.js-emi-pay-btn');
  if (emiPayBtn) {
    var eCard2 = emiPayBtn.closest('.js-patient-emi-card');
    emiPayBtn.disabled = true;
    uiFetch('/patient/schedule/pay', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ scheduleId: emiPayBtn.getAttribute('data-schedule-id') || '', installmentIndex: Number(emiPayBtn.getAttribute('data-inst-index') || 0), mode: 'UPI / GPay' }),
      silent: true,
      parseJson: true
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || 'Could not mark installment paid.');
      if (d.kpis) applyDashboardKpisToDom(d.kpis);
      if (eCard2) loadEmiCard(eCard2);
      showToast('Installment marked paid.', 'success');
    }).catch(function (err) {
      emiPayBtn.disabled = false;
      showToast(formatFriendlyError(err, 'Could not mark installment paid.'), 'error');
    });
    return;
  }

  var estApproveBtn = t.closest('.js-est-approve-procs');
  if (estApproveBtn) {
    estApproveBtn.disabled = true;
    uiFetch('/patient/estimate/approve-to-procedures', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
      body: JSON.stringify({ estimateId: estApproveBtn.getAttribute('data-estimate-id') || '' }),
      silent: true,
      parseJson: true
    }).then(function (d) {
      if (!d || !d.ok) throw new Error((d && d.error) || 'Could not approve plan.');
      notifyDataChanged('clinical');
      showToast('Plan approved and added to active procedures.', 'success');
      reloadBillingContainer(estApproveBtn);
    }).catch(function (err) {
      estApproveBtn.disabled = false;
      showToast(formatFriendlyError(err, 'Could not approve plan.'), 'error');
    });
    return;
  }

  var presentBtn = t.closest('.js-est-present-btn');
  if (presentBtn) {
    openPresentationModal(presentBtn);
  }
});

