/* ui/flows/60-clinical.js — Doctor context hydration, Rx allergy alerts, clinical form validations & unified billing/Rx/procedure workspaces */

import { clearErrorBanner, escHtml, formatFriendlyError, recordUiWarning, showToast, uiSwapHtml } from './00-core.js';
import { applyKpisFromResponse, formatMoney, notifyDataChanged } from './10-sync.js';
import { resolveChartPatientId } from './30-patients.js';
import { openConfirmModal } from './80-shell.js';

export function hydrateDoctorContext(root) {
  var doc = window.__DENTAGRAM_DOCTOR__;
  if (!doc) return;
  var scope = root || document;
  var rawLocs = Array.isArray(doc.locations) && doc.locations.length ? doc.locations : [{ id: 'loc-1', name: 'Main Clinic' }];
  var seenLocNames = {};
  var locs = rawLocs.filter(function (l) {
    var key = String((l && l.name) || 'Main Clinic').trim().toLowerCase();
    if (!key || seenLocNames[key]) return false;
    seenLocNames[key] = true;
    return true;
  });
  if (!locs.length) locs = [{ id: 'loc-1', name: 'Main Clinic' }];

  scope.querySelectorAll('select[data-clinic-locations]').forEach(function (sel) {
    if (sel.getAttribute('data-loc-hydrated') === '1') return;
    var mode = sel.getAttribute('data-clinic-locations') || 'all';
    var prev = sel.value;
    uiSwapHtml(sel, '');
    if (mode === 'all') {
      var oAll = document.createElement('option');
      oAll.value = 'all';
      oAll.textContent = 'All Clinic Branches';
      sel.appendChild(oAll);
    } else if (mode === 'na') {
      var oNa = document.createElement('option');
      oNa.value = 'N/A';
      oNa.textContent = 'All Locations';
      sel.appendChild(oNa);
    }
    locs.forEach(function (l, idx) {
      var opt = document.createElement('option');
      opt.value = String(l.id || ('loc-' + (idx + 1)));
      opt.textContent = String(l.name || 'Main Clinic');
      sel.appendChild(opt);
    });
    if (prev && Array.from(sel.options).some(function (o) { return o.value === prev; })) sel.value = prev;
    sel.setAttribute('data-loc-hydrated', '1');
    // U7: hide branch selector cleanly when clinic has only 1 branch (preserve DOM node)
    var hideSingleBranch = locs.length <= 1;
    var branchWrap = sel.closest && sel.closest('.ui-branch-group, .ui-cal-branch, #branchFilterWrap, .form-group, .ui-select-wrap');
    if (branchWrap) {
      branchWrap.hidden = hideSingleBranch;
      branchWrap.classList.toggle('d-none', hideSingleBranch);
    } else {
      sel.hidden = hideSingleBranch;
      sel.classList.toggle('d-none', hideSingleBranch);
    }
  });

  scope.querySelectorAll('select[data-clinic-doctor]').forEach(function (sel) {
    if (sel.getAttribute('data-doc-hydrated') === '1') return;
    uiSwapHtml(sel, '');
    var opt = document.createElement('option');
    opt.value = String(doc.userId || '');
    opt.textContent = String(doc.name || 'Doctor');
    opt.selected = true;
    sel.appendChild(opt);
    sel.setAttribute('data-doc-hydrated', '1');
  });

  var sName = scope.getElementById ? scope.getElementById('supportName') : null;
  if (sName && !sName.value && doc.name) sName.value = doc.name;
  var sEmail = scope.getElementById ? scope.getElementById('supportEmail') : null;
  if (sEmail && !sEmail.value && doc.email) sEmail.value = doc.email;
  var dBranches = scope.getElementById ? scope.getElementById('diagBranchesText') : null;
  if (dBranches) {
    dBranches.textContent = locs.map(function (l) { return l.name + (l.city ? ' (' + l.city + ')' : ''); }).join(' \u00B7 ');
  }
}

export function wireRxAllergyCheck() {
  var CLASSES = [
    { kind: 'allergy', allergy: /penicillin|amoxicill|amoxycill|amox|ampicill|augmentin|amoxyclav|co-amoxiclav|beta[- ]?lactam|cephalosporin|cefixime|cephalexin/i, drugs: /penicillin|amoxicill|amoxycill|amox|augmentin|amoxyclav|co-amoxiclav|ampicill|cloxacill|piperacill|clavulan|tazobactam|cephalexin|cefixime|cefadroxil|cefuroxime|cefazolin|cefpodoxime|ceftriaxone|\bmox\b/i, label: 'Penicillin / Beta-lactam allergy' },
    { kind: 'allergy', allergy: /nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic/i, drugs: /ibuprofen|ketorol|diclofenac|aceclofenac|aspirin|naproxen|piroxicam|mefenamic|combiflam|zerodol|etoricoxib|celecoxib|indomethacin|lornoxicam|brufen|voveran|ecosprin|disprin/i, label: 'NSAID / Aspirin allergy' },
    { kind: 'allergy', allergy: /sulfa|sulfonamide|cotrimoxazole/i, drugs: /sulfa|cotrimoxazole|bactrim|septran|sulfamethoxazole/i, label: 'Sulfonamide allergy' },
    { kind: 'allergy', allergy: /lidocaine|lignocaine|local anaes|local anes|articaine|bupivacaine/i, drugs: /lidocaine|lignocaine|xylocaine|articaine|bupivacaine|mepivacaine/i, label: 'Local anaesthetic allergy' },
    { kind: 'interaction', allergy: /warfarin|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|acenocoumarol|acitrom|anticoagulant|antiplatelet|blood[- ]?thinner|bleeding disorder|hemophilia|haemophilia|thrombocytopenia/i, drugs: /ibuprofen|aspirin|diclofenac|ketorol|aceclofenac|naproxen|piroxicam|mefenamic|combiflam|zerodol|etoricoxib|celecoxib|indomethacin|lornoxicam|brufen|voveran|ecosprin|disprin|metronidazole|clopidogrel|warfarin|heparin|apixaban|rivaroxaban|nsaid/i, label: 'Bleeding / Anticoagulant interaction' },
    { kind: 'pregnancy', allergy: /pregnan|lactat|breast\s*feed/i, drugs: /doxycycline|tetracycline|minocycline|ibuprofen|diclofenac|ketorolac|ketorol|naproxen|aspirin|ciprofloxacin|levofloxacin|ofloxacin|combiflam|brufen|voveran|ecosprin|disprin/i, label: 'Pregnancy / Lactation contraindication' },
    { kind: 'pregnancy', allergy: /pregnan|lactat|breast\s*feed/i, drugs: /metronidazole|flagyl|metrogyl/i, label: 'Pregnancy / Lactation 1st-trimester caution (Metronidazole)' },
    { kind: 'interaction', allergy: /diabet/i, drugs: /prednisolone|dexamethasone|methylprednisolone|hydrocortisone|wysolone|decadron|medrol/i, label: 'Diabetes / Systemic corticosteroid interaction (hyperglycemia risk)' },
    { kind: 'interaction', allergy: /hypertens|\bbp\b|high\s*blood\s*pressure/i, drugs: /ibuprofen|diclofenac|ketorolac|ketorol|aceclofenac|etoricoxib|combiflam|brufen|voveran|zerodol|nucoxia/i, label: 'Hypertension / NSAID interaction (BP elevation risk)' },
    { kind: 'interaction', allergy: /hypertens|\bbp\b|high\s*blood\s*pressure/i, drugs: /epinephrine|adrenaline|lignocaine\s+with\s+adrenaline|lidocaine\s+with\s+adrenaline|xylocaine\s+with\s+adrenaline/i, label: 'Hypertension / Vasoconstrictor caution (Adrenaline / Epinephrine)' }
  ];
  function collectAlertsForInput(inp) {
    var form = inp.closest ? inp.closest('form') : null;
    var container = inp.closest ? inp.closest('.ui-clinical-modal-panel, .card, form') : null;
    var metaEl = (form && form.hasAttribute('data-rx-allergies') ? form : null)
      || (form && form.querySelector('[data-rx-allergies]'))
      || (container && container.querySelector('[data-rx-allergies]'))
      || (container && container.parentElement && container.parentElement.querySelector('[data-rx-allergies]'))
      || (form && form.parentElement && form.parentElement.querySelector('[data-rx-allergies]'));
    var warnId = (form && form.getAttribute('data-rx-warn-target')) || (metaEl && metaEl.getAttribute('data-rx-warn-target')) || '';
    var warn = warnId ? document.getElementById(warnId) : null;
    if (!warn && form) {
      warn = form.querySelector('[id^="rxAllergyWarn"]')
        || (form.parentElement && form.parentElement.querySelector('[id^="rxAllergyWarn"]'))
        || (container && container.querySelector('[id^="rxAllergyWarn"]'));
    }

    var alerts = [];
    var seen = Object.create(null);
    function pushAlert(item) {
      var clean = String(item || '').replace(/^(?:Medical\s*Alerts?|Allergies(?:\s*&\s*Alerts?)?|Patient\s*Medical\s*\/\s*Allergy\s*Alert)\s*:\s*/i, '').trim();
      if (!clean || /^(none|nil|n\/a|na|no known allergies)$/i.test(clean)) return;
      var k = clean.toLowerCase();
      if (seen[k]) return;
      seen[k] = true;
      alerts.push(clean);
    }
    function parseAttr(el) {
      if (!el) return;
      var raw = el.getAttribute('data-rx-allergies');
      if (!raw) return;
      try {
        var arr = JSON.parse(raw);
        if (Array.isArray(arr)) { arr.forEach(pushAlert); return; }
      } catch (e) { recordUiWarning('nonfatal', e); }
      String(raw).split(/[,;\n\u00B7|]+/).forEach(pushAlert);
    }
    parseAttr(form);
    parseAttr(metaEl);
    var hdrBanner = document.querySelector('#pdHeaderAllergyBanner, #dcHeaderAllergyBanner');
    if (hdrBanner) {
      parseAttr(hdrBanner);
      var hdrTxt = String(hdrBanner.textContent || '').trim();
      if (hdrTxt && !/no known allergies/i.test(hdrTxt)) {
        hdrTxt.split(/[,;\n\u00B7|]+/).forEach(pushAlert);
      }
    }
    var panelWarn = container && container.querySelector('.alert-warning');
    if (panelWarn) {
      parseAttr(panelWarn);
      var pwTxt = String(panelWarn.textContent || '').replace(/^Patient Medical \/ Allergy Alert:\s*/i, '').trim();
      if (pwTxt && !/no known allergies/i.test(pwTxt)) {
        pwTxt.split(/[,;\n\u00B7|]+/).forEach(pushAlert);
      }
    }
    [window.__PD_CURRENT_PATIENT__, window.__DC_CURRENT_PATIENT__].forEach(function (curPt) {
      if (!curPt) return;
      [curPt.allergies, curPt.medicalAlerts, curPt.medicalHistory, curPt.medicalConditions, curPt.conditions].forEach(function (fld) {
        if (!fld) return;
        if (Array.isArray(fld)) {
          fld.forEach(function (it) { pushAlert(it && typeof it === 'object' ? (it.name || it.label || it.title || '') : it); });
        } else {
          String(fld).split(/[,;\n\u00B7|]+/).forEach(pushAlert);
        }
      });
    });
    var accEl = document.getElementById('PatientDetailsAccordions');
    if (accEl) {
      var accTxt = String(accEl.textContent || '');
      if (/penicillin|amoxicill|nsaid|aspirin|sulfa|lidocaine|lignocaine|warfarin|clopidogrel|apixaban|rivaroxaban|heparin|anticoagulant|bleeding|pregnan|lactat|diabet|hypertens/i.test(accTxt)) {
        accTxt.split(/[,;\n\u00B7|]+/).forEach(function (seg) {
          var s = String(seg || '').trim();
          if (s && s.length <= 80 && /penicillin|amoxicill|nsaid|aspirin|sulfa|lidocaine|lignocaine|warfarin|clopidogrel|apixaban|rivaroxaban|heparin|anticoagulant|bleeding|pregnan|lactat|diabet|hypertens/i.test(s)) {
            pushAlert(s);
          }
        });
      }
    }
    if (container) {
      container.querySelectorAll('table tbody td:first-child').forEach(function (td) {
        var rxName = String(td.textContent || '').trim();
        if (rxName && /warfarin|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|acenocoumarol|acitrom|aspirin/i.test(rxName)) {
          pushAlert(rxName);
        }
      });
    }
    return { alerts: alerts, warn: warn };
  }
  function isMedicineInput(inp) {
    if (!inp || inp.nodeType !== 1) return false;
    var nm = String(inp.name || '').toLowerCase();
    var id = String(inp.id || '');
    return nm === 'medicine' || nm === 'drugname' || id === 'rxMed' || id === 'rxMedConsult';
  }
  function evaluateDetailed(inp) {
    if (!isMedicineInput(inp)) return { hits: [], kinds: [] };
    var ctx = collectAlertsForInput(inp);
    var alerts = ctx.alerts;
    var warn = ctx.warn;
    var v = String(inp.value || '').trim();
    if (!v || !alerts.length) {
      if (warn) {
        warn.classList.add('d-none');
        warn.textContent = '';
      }
      return { hits: [], kinds: [] };
    }
    var vl = v.toLowerCase();
    var alertLower = alerts.map(function (a) { return String(a || '').toLowerCase(); });
    var hits = [];
    var kinds = [];
    var hitSeen = Object.create(null);
    function addHit(msg, kind) {
      if (!msg || hitSeen[msg]) return;
      hitSeen[msg] = true;
      hits.push(msg);
      if (kind && kinds.indexOf(kind) === -1) kinds.push(kind);
    }
    CLASSES.forEach(function (c) {
      if (alertLower.some(function (a) { return c.allergy.test(a); }) && c.drugs.test(vl)) {
        addHit(c.label, c.kind);
      }
    });
    alerts.forEach(function (a) {
      var toks = String(a).toLowerCase().split(/[^a-z0-9]+/).filter(function (t) {
        return t.length >= 4 && !/^(allergy|allergies|history|none|mild|high|severe|therapy|disorder|bleeding)$/.test(t);
      });
      if (toks.some(function (t) { return vl.indexOf(t) !== -1; })) {
        var inferredKind = /pregnan|lactat|breast\s*feed/i.test(a)
          ? 'pregnancy'
          : (/warfarin|clopidogrel|apixaban|rivaroxaban|heparin|anticoagulant|interaction|diabet|hypertens/i.test(a)
            ? 'interaction'
            : (kinds.length ? kinds[0] : 'allergy'));
        addHit('Matches recorded alert: ' + a, inferredKind);
      }
    });
    if (hits.length) {
      if (warn) {
        warn.textContent = 'Safety Warning: ' + hits.join(' \u00B7 ') + '. Verify before prescribing.';
        warn.classList.remove('d-none');
      }
      return { hits: hits, kinds: kinds };
    } else {
      if (warn) {
        warn.classList.add('d-none');
        warn.textContent = '';
      }
      return { hits: [], kinds: [] };
    }
  }
  function evaluate(inp) {
    return evaluateDetailed(inp).hits;
  }
  function resolveRxWarningTitle(kinds) {
    if (Array.isArray(kinds) && kinds.length === 1) {
      if (kinds[0] === 'pregnancy') return 'Pregnancy Contraindication';
      if (kinds[0] === 'allergy') return 'Drug Allergy Warning';
      if (kinds[0] === 'interaction') return 'Drug Interaction Warning';
    }
    return 'Clinical Drug Safety Warning';
  }
  function handleRxSubmit(form, ev) {
    if (!form) return false;
    if (ev && ev._uiRxChecked) return false;
    if (form.getAttribute('data-rx-override-confirmed') === '1') {
      form.removeAttribute('data-rx-override-confirmed');
      if (ev) ev._uiRxChecked = true;
      return false;
    }
    var medInp = form.querySelector && form.querySelector('input[name="medicine"], input[name="drugName"], #rxMed, #rxMedConsult');
    if (!medInp) return false;
    var result = evaluateDetailed(medInp);
    var hits = result.hits || [];
    if (!hits.length) return false;
    if (ev) {
      ev._uiRxChecked = true;
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    openConfirmModal({
      title: resolveRxWarningTitle(result.kinds),
      message: 'Potential conflict for "' + String(medInp.value || '').trim() + '": ' + hits.join(' \u00B7 ') + '. Are you sure you want to prescribe this medication?',
      confirmLabel: 'Prescribe Anyway',
      cancelLabel: 'Cancel Prescription',
      danger: true
    }).then(function (ok) {
      if (!ok) return;
      form.setAttribute('data-rx-override-confirmed', '1');
      if (window.htmx && (form.hasAttribute('hx-post') || form.hasAttribute('hx-get'))) {
        window.htmx.trigger(form, 'submit');
      } else if (typeof form.requestSubmit === 'function') {
        form.requestSubmit();
      } else {
        form.submit();
      }
    });
    return true;
  }
  window.uiEvaluateRxAllergy = evaluate;
  window.uiCheckRxFormSubmit = handleRxSubmit;
  document.addEventListener('input', function (ev) { evaluate(ev.target); });
  document.addEventListener('change', function (ev) { evaluate(ev.target); });
  window.addEventListener('submit', function (ev) {
    handleRxSubmit(ev.target, ev);
  }, true);
}

export function wireClinicalFormValidations() {
  function validateVitalsForm(form, ev) {
    var bpEl = form.querySelector('input[name="bp"]');
    var pulseEl = form.querySelector('input[name="pulse"]');
    var tempEl = form.querySelector('input[name="temp"]');
    var spo2El = form.querySelector('input[name="spo2"]');
    var bpRaw = String(bpEl ? bpEl.value : '').trim();
    var pulseRaw = String(pulseEl ? pulseEl.value : '').trim();
    var tempRaw = String(tempEl ? tempEl.value : '').trim();
    var spo2Raw = String(spo2El ? spo2El.value : '').trim();

    var errMsg = '';
    var badEl = null;
    if (!bpRaw && !pulseRaw && !tempRaw && !spo2Raw) {
      errMsg = 'Please enter at least one vital sign (BP, Pulse, Temp, or SpO2).';
      badEl = bpEl || pulseEl;
    }
    if (!errMsg && bpRaw) {
      var bpM = bpRaw.match(/^\s*(\d+(?:\.\d+)?)\s*\/\s*(\d+(?:\.\d+)?)\s*$/);
      if (!bpM) {
        errMsg = 'Blood Pressure must be in positive systolic/diastolic format (e.g. 120/80).';
        badEl = bpEl;
      } else {
        var sys = Number(bpM[1]);
        var dia = Number(bpM[2]);
        if (!Number.isFinite(sys) || !Number.isFinite(dia) || sys < 40 || sys > 300 || dia < 20 || dia > 200 || sys <= dia) {
          errMsg = 'Blood Pressure must have systolic 40\u2013300, diastolic 20\u2013200, and systolic greater than diastolic.';
          badEl = bpEl;
        }
      }
    }
    if (!errMsg && pulseRaw) {
      var pVal = Number(pulseRaw);
      if (!Number.isFinite(pVal) || pVal < 20 || pVal > 250) {
        errMsg = 'Pulse must be a valid number between 20 and 250 /min.';
        badEl = pulseEl;
      }
    }
    if (!errMsg && tempRaw) {
      var tVal = Number(tempRaw);
      if (!Number.isFinite(tVal) || tVal < 90 || tVal > 110) {
        errMsg = 'Temperature must be a valid number between 90 and 110 \u00B0F.';
        badEl = tempEl;
      }
    }
    if (!errMsg && spo2Raw) {
      var sVal = Number(spo2Raw);
      if (!Number.isFinite(sVal) || sVal < 50 || sVal > 100) {
        errMsg = 'SpO2 must be a valid number between 50 and 100%.';
        badEl = spo2El;
      }
    }
    if (!errMsg) return false;
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    var fb = form.querySelector('.ui-clinical-feedback');
    if (fb) {
      fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
      fb.textContent = errMsg;
    } else {
      showToast(errMsg, 'error');
    }
    if (badEl) try { badEl.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
    return true;
  }

  function validateConsultBillingForm(form, ev) {
    var amtEl = form.querySelector('input[name="amount"]');
    var paidEl = form.querySelector('input[name="paid"]');
    var total = Number(amtEl ? amtEl.value : 0);
    var paidRaw = String(paidEl ? paidEl.value : '').trim();
    var paid = paidRaw === '' ? 0 : Number(paidRaw);
    var errMsg = '';
    if (!Number.isFinite(paid) || paid < 0) {
      errMsg = 'Paid amount cannot be negative.';
    } else if (Number.isFinite(total) && paid > total + 0.001) {
      errMsg = 'Paid amount cannot exceed invoice total (' + formatMoney(total) + ').';
    }
    if (!errMsg) return false;
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    var resEl = document.getElementById('consultBillResult') || form.parentElement.querySelector('#consultBillResult');
    if (resEl) {
      uiSwapHtml(resEl, '<div class="alert alert-danger py-2 px-3 mt-2 mb-0" role="alert">' + escHtml(errMsg) + '</div>');
    }
    showToast(errMsg, 'error');
    if (paidEl) try { paidEl.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
    return true;
  }

  function validateExpenseForm(form, ev) {
    var amtEl = form.querySelector('input[name="amount"]');
    var raw = String(amtEl ? amtEl.value : '').trim();
    var val = Number(raw);
    var catEl = form.querySelector('input[name="category"]');
    var venEl = form.querySelector('input[name="vendor"]');
    var msg = '';
    var badEl = null;
    if (catEl && !String(catEl.value || '').trim()) {
      msg = 'Expense category is required.';
      badEl = catEl;
    } else if (venEl && !String(venEl.value || '').trim()) {
      msg = 'Expense vendor is required.';
      badEl = venEl;
    } else if (raw === '' || !Number.isFinite(val) || val <= 0) {
      msg = 'Expense amount must be greater than ' + formatMoney(0) + '.';
      badEl = amtEl;
    }
    if (!msg) {
      var oldErr = form.querySelector('.ui-expense-err');
      if (oldErr) oldErr.remove();
      return false;
    }
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    var errEl = form.querySelector('.ui-expense-err');
    if (!errEl) {
      errEl = document.createElement('div');
      errEl.className = 'ui-expense-err alert alert-danger py-2 px-3 mt-2 mb-0';
      errEl.setAttribute('role', 'alert');
      form.appendChild(errEl);
    }
    errEl.textContent = msg;
    showToast(msg, 'error');
    if (badEl) try { badEl.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
    return true;
  }

  function submitExpenseEditSafely(form, ev) {
    if (validateExpenseForm(form, ev)) return;
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    var sb = form.querySelector('button[type="submit"]');
    if (sb && sb.disabled) return;
    if (sb) sb.disabled = true;
    var data = Object.fromEntries(new FormData(form).entries());
    window.fetch('/expense/update', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Accept': 'application/json, text/html' },
      credentials: 'same-origin',
      cache: 'no-store',
      body: JSON.stringify(data)
    }).then(function (r) {
      return r.text().then(function (txt) { return { ok: r.ok, status: r.status, ct: (r.headers && r.headers.get('content-type')) || '', text: txt }; });
    }).then(function (res) {
      if (!res.ok) {
        var errMsg = '';
        try {
          var trimmed = String(res.text || '').trim();
          if (trimmed && (/json/i.test(res.ct) || trimmed.charAt(0) === '{')) {
            var j = JSON.parse(trimmed);
            if (j && (j.error || j.message)) errMsg = String(j.error || j.message);
          }
        } catch (_e) { recordUiWarning('nonfatal', _e); }
        var e = new Error(errMsg || (res.status >= 500 ? ('Server error (HTTP ' + res.status + '). Please try again.') : ('Could not update expense (HTTP ' + res.status + ').')));
        e.status = res.status;
        throw e;
      }
      clearErrorBanner();
      var oldErr = form.querySelector('.ui-expense-err');
      if (oldErr) oldErr.remove();
      var box = document.getElementById('expenseInlineEdit');
      if (box) box.style.display = 'none';
      var wrap = document.getElementById('expenseTableWrap');
      if (wrap) {
        var tmp = document.createElement('div');
        tmp.innerHTML = res.text;
        var oobBadge = tmp.querySelector('#expenseTotalBadge');
        if (oobBadge) {
          var curBadge = document.getElementById('expenseTotalBadge');
          if (curBadge) curBadge.outerHTML = oobBadge.outerHTML;
          oobBadge.remove();
        }
        uiSwapHtml(wrap, tmp.innerHTML);
      }
      notifyDataChanged('expense');
      showToast('Expense updated', 'success');
    }).catch(function (err) {
      var friendly = formatFriendlyError(err, 'Could not update expense.');
      var errEl = form.querySelector('.ui-expense-err');
      if (!errEl) {
        errEl = document.createElement('div');
        errEl.className = 'ui-expense-err alert alert-danger py-2 px-3 mt-2 mb-0';
        errEl.setAttribute('role', 'alert');
        form.appendChild(errEl);
      }
      errEl.textContent = friendly;
      showToast(friendly, 'error');
    }).finally(function () {
      if (sb && document.contains(sb)) sb.disabled = false;
    });
  }

  function markCustomValidatedForms(root) {
    var scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('form[hx-post="/patient/savebill"], form[hx-post="/expense/add"], #expenseEditForm, #uiAddVitalsForm').forEach(function (f) {
      f.setAttribute('novalidate', '');
    });
  }
  markCustomValidatedForms(document);
  document.addEventListener('htmx:afterSwap', function (ev) {
    markCustomValidatedForms((ev && ev.detail && ev.detail.target) || document);
  });
  if (window.MutationObserver && document.body) {
    new window.MutationObserver(function () { markCustomValidatedForms(document); })
      .observe(document.body, { childList: true, subtree: true });
  }

  window.addEventListener('submit', function (ev) {
    var form = ev.target;
    if (!form || form.tagName !== 'FORM') return;
    if (form.hasAttribute('data-r2-uploader-form') || (form.closest && form.closest('[data-r2-uploader]'))) return;
    if (form.id === 'uiAddVitalsForm' || /\/patient\/addpatientvitals1/i.test(String(form.getAttribute('action') || ''))) {
      validateVitalsForm(form, ev);
      return;
    }
    if (form.matches && form.matches('form[hx-post="/patient/savebill"]')) {
      validateConsultBillingForm(form, ev);
      return;
    }
    if (form.id === 'expenseEditForm') {
      submitExpenseEditSafely(form, ev);
      return;
    }
    if (form.matches && form.matches('form[hx-post="/expense/add"]')) {
      validateExpenseForm(form, ev);
    }
  }, true);

  document.addEventListener('htmx:beforeRequest', function (ev) {
    var elt = ev.detail && ev.detail.elt;
    if (!elt || elt.tagName !== 'FORM') return;
    if (elt.matches && elt.matches('form[hx-post="/patient/savebill"]')) {
      if (validateConsultBillingForm(elt, null)) ev.preventDefault();
    } else if (elt.matches && elt.matches('form[hx-post="/expense/add"]')) {
      if (validateExpenseForm(elt, null)) ev.preventDefault();
    }
  });
}


export function wireUnifiedClinicalWorkspaces() {
  function syncBillingModeForForm(form) {
    if (!form) return;
    var paidInp = form.querySelector('.js-bill-init-paid, input[name="paid"]');
    var modeSel = form.querySelector('.js-bill-init-mode, select[name="mode"]');
    if (!paidInp || !modeSel) return;
    var paidVal = Number(paidInp.value || 0);
    if (!Number.isFinite(paidVal) || paidVal <= 0) {
      if (Array.from(modeSel.options).some(function (o) { return o.value === 'Pending'; })) {
        modeSel.value = 'Pending';
      }
      modeSel.disabled = true;
    } else {
      modeSel.disabled = false;
      if (modeSel.value === 'Pending') {
        var firstReal = Array.from(modeSel.options).find(function (o) { return o.value && o.value !== 'Pending'; });
        if (firstReal) modeSel.value = firstReal.value;
      }
    }
  }

  function wireBillingPaymentModeSync(root) {
    var scope = root && root.querySelectorAll ? root : document;
    scope.querySelectorAll('.js-unified-bill-form, form[id^="uiAddBillForm_"]').forEach(syncBillingModeForForm);
  }
  window.uiWireBillingPaymentModeSync = wireBillingPaymentModeSync;

  function fillSelectedUnbilledProcedures(ledger) {
    if (!ledger) return;
    var checked = Array.prototype.slice.call(ledger.querySelectorAll('.js-unbilled-proc-cb:checked'));
    var ids = [];
    var names = [];
    var sum = 0;
    checked.forEach(function (cb) {
      if (cb.value) ids.push(cb.value);
      var nm = cb.getAttribute('data-proc-name') || '';
      if (nm) names.push(nm);
      var amt = Number(cb.getAttribute('data-proc-total') || 0);
      if (Number.isFinite(amt)) sum += amt;
    });
    var descInp = ledger.querySelector('.js-bill-init-desc');
    var totalInp = ledger.querySelector('.js-bill-init-total');
    var srcInp = ledger.querySelector('.js-bill-source-procs');
    if (srcInp) srcInp.value = ids.join(',');
    if (descInp && names.length) descInp.value = names.join(', ');
    if (totalInp && sum > 0) totalInp.value = String(Math.round(sum * 100) / 100);
  }

  function buildPrintLetterheadHtml() {
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var clinicName = doc.clinicName || 'Dentagram Dental Clinic';
    var logoUrl = String(doc.clinicLogoUrl || '').trim();
    var docName = doc.name ? (doc.name.indexOf('Dr') === 0 ? doc.name : ('Dr. ' + doc.name)) : '';
    var docSub = [docName, doc.qualification, doc.registrationNo ? ('Reg. No: ' + doc.registrationNo) : ''].filter(Boolean).join(' \u00B7 ');
    var contactLine = [doc.address || doc.city || '', doc.phone ? ('Tel: ' + doc.phone) : ''].filter(Boolean).join(' \u00B7 ');
    var logoHtml = logoUrl
      ? '<img src="' + escHtml(logoUrl) + '" alt="' + escHtml(clinicName) + ' logo" class="ui-print-logo">'
      : '';
    return '<header class="ui-print-popup-letterhead">' +
      logoHtml +
      '<div class="ui-print-popup-brand">' +
        '<h1>' + escHtml(clinicName) + '</h1>' +
        (docSub ? '<div class="ui-print-popup-doc">' + escHtml(docSub) + '</div>' : '') +
        (contactLine ? '<div class="ui-print-popup-contact">' + escHtml(contactLine) + '</div>' : '') +
      '</div>' +
    '</header>';
  }

  function openPrintWindow(title, bodyHtml) {
    var w = window.open('', '_blank', 'width=760,height=680');
    if (!w) {
      window.print();
      return;
    }
    var assetHash = (document.querySelector('meta[name="ui-asset-hash"]') && document.querySelector('meta[name="ui-asset-hash"]').content) || '';
    var vQs = assetHash ? ('?v=' + encodeURIComponent(assetHash)) : '';
    var origin = (window.location && window.location.origin) ? window.location.origin : '';
    w.document.open();
    w.document.write(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title>' +
      '<link rel="stylesheet" href="' + escHtml(origin + '/ui/tokens.css' + vQs) + '">' +
      '<link rel="stylesheet" href="' + escHtml(origin + '/ui/ui.css' + vQs) + '">' +
      '</head><body class="ui-print-popup">' + buildPrintLetterheadHtml() + bodyHtml +
      '<div class="foot"><span>Generated via Dentagram</span><span>Authorized Signature</span></div>' +
      '</body></html>'
    );
    w.document.close();
    var _didPrint = false;
    function _triggerPrint() {
      if (_didPrint) return;
      _didPrint = true;
      try { w.focus(); w.print(); } catch (_e) { recordUiWarning('nonfatal', _e); }
    }
    try { w.addEventListener('load', _triggerPrint); } catch (_e) { recordUiWarning('nonfatal', _e); }
    setTimeout(_triggerPrint, 350);
  }

  function reloadBillingWorkspace(originEl, msg) {
    var ledger = originEl && originEl.closest ? originEl.closest('.ui-billing-ledger') : null;
    var ws = ledger && ledger.getAttribute('data-billing-workspace');
    notifyDataChanged('billing');
    if (ws === 'consultation' && typeof window.dcActivateTabById === 'function') {
      window.dcActivateTabById('tab4');
    } else if (typeof window.pdSwitchPrimaryTab === 'function' && document.getElementById('pdInlineBillWrap')) {
      window.pdSwitchPrimaryTab('billing');
    } else if (typeof window.GetBillingDetail === 'function') {
      window.GetBillingDetail();
    }
    if (msg) showToast(msg, 'success');
  }

  function reloadRxWorkspace(originEl, msg) {
    var wsEl = originEl && originEl.closest ? originEl.closest('.ui-rx-workspace') : null;
    var ws = wsEl && wsEl.getAttribute('data-rx-workspace');
    notifyDataChanged('clinical');
    if (ws === 'consultation' && typeof window.dcActivateTabById === 'function') {
      window.dcActivateTabById('tab3');
    } else if (typeof window.pdSwitchPrimaryTab === 'function' && document.getElementById('pdInlineRxWrap')) {
      window.pdSwitchPrimaryTab('rx');
    }
    if (msg) showToast(msg, 'success');
  }

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (t && (t.classList.contains('js-bill-init-paid') || (t.name === 'paid' && t.closest && t.closest('.js-unified-bill-form')))) {
      syncBillingModeForForm(t.closest('form'));
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('js-unbilled-proc-cb')) {
      fillSelectedUnbilledProcedures(t.closest('.ui-billing-ledger'));
    }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.classList) return;
    if (form.classList.contains('js-unified-bill-form')) {
      var modeSel = form.querySelector('.js-bill-init-mode');
      if (modeSel && modeSel.disabled) {
        modeSel.disabled = false;
        setTimeout(function () { syncBillingModeForForm(form); }, 50);
      }
    }
    if (form.classList.contains('js-unified-estimate-form')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var sb = form.querySelector('button[type="submit"]');
      if (sb && sb.disabled) return;
      var pidEst = (form.querySelector('input[name="patientId"]') && form.querySelector('input[name="patientId"]').value) || form.getAttribute('data-patient-id') || resolveChartPatientId();
      var nameInp = form.querySelector('input[name="name"]');
      var totalInp = form.querySelector('input[name="total"]');
      var estName = nameInp ? nameInp.value.trim() : '';
      var estTotal = totalInp ? Number(totalInp.value) : 0;
      if (!estName || !Number.isFinite(estTotal) || estTotal <= 0) {
        showToast('Enter an estimate description and positive cost.', 'error');
        return;
      }
      if (sb) sb.disabled = true;
      window.fetch('/patient/saveestimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ patientId: pidEst, name: estName, total: estTotal })
      }).then(function (r) {
        applyKpisFromResponse(r);
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
          throw new Error((wrap.data && wrap.data.error) || 'Could not save estimate.');
        }
        notifyDataChanged('estimate');
        reloadBillingWorkspace(form, (wrap.data && wrap.data.message) || 'Estimate saved.');
      }).catch(function (err) {
        if (sb && document.contains(sb)) sb.disabled = false;
        showToast(formatFriendlyError(err, 'Could not save estimate.'), 'error');
      });
    }
  }, true);

  document.addEventListener('click', function (e) {
    var fillBtn = e.target && e.target.closest ? e.target.closest('.js-bill-fill-procs') : null;
    if (fillBtn) {
      e.preventDefault();
      fillSelectedUnbilledProcedures(fillBtn.closest('.ui-billing-ledger'));
      return;
    }

    var viewInvBtn = e.target && e.target.closest ? e.target.closest('.js-bill-view-invoice') : null;
    if (viewInvBtn) {
      e.preventDefault();
      var vNo = viewInvBtn.getAttribute('data-bill-no') || '';
      var vTitle = viewInvBtn.getAttribute('data-bill-title') || 'Dental Invoice';
      var vAmt = viewInvBtn.getAttribute('data-bill-amount') || '0';
      var vPaid = viewInvBtn.getAttribute('data-bill-paid') || '0';
      var vBal = viewInvBtn.getAttribute('data-bill-balance') || '0';
      var vDate = viewInvBtn.getAttribute('data-bill-date') || '';
      var vStatus = viewInvBtn.getAttribute('data-bill-status') || '';
      var vNotes = viewInvBtn.getAttribute('data-bill-notes') || '';
      var vPat = viewInvBtn.getAttribute('data-patient-name') || (window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.fullName) || (window.__DC_CURRENT_PATIENT__ && window.__DC_CURRENT_PATIENT__.fullName) || 'Patient';
      var vFile = viewInvBtn.getAttribute('data-patient-file') || '';
      var vMob = viewInvBtn.getAttribute('data-patient-mobile') || '';
      var modalSel = document.getElementById('dcClinicalModal') ? '#dcClinicalModal' : (document.getElementById('pdActionModal') ? '#pdActionModal' : '');
      var titleNode = modalSel ? document.querySelector(modalSel + 'Title') : null;
      var bodyNode = modalSel ? document.querySelector(modalSel + 'Body') : null;
      if (modalSel && bodyNode) {
        if (titleNode) titleNode.textContent = 'Invoice #' + vNo;
        var invHtml =
          '<div class="ui-invoice-preview">' +
            buildPrintLetterheadHtml() +
            '<div class="small text-muted mb-3 tabular-nums"><strong>Invoice #' + escHtml(vNo) + '</strong> &middot; Date: ' + escHtml(vDate) + ' &middot; Status: <strong>' + escHtml(vStatus) + '</strong><br>' +
            'Patient: <strong>' + escHtml(vPat) + '</strong>' + (vFile ? (' &middot; File #' + escHtml(vFile)) : '') + (vMob ? (' &middot; ' + escHtml(vMob)) : '') + '</div>' +
            '<table class="table table-sm table-bordered mb-3"><thead><tr><th>Description</th><th>Total</th><th>Paid</th><th>Balance Due</th></tr></thead>' +
            '<tbody class="tabular-nums"><tr><td>' + escHtml(vTitle) + '</td><td>' + escHtml(formatMoney(vAmt)) + '</td><td class="text-success">' + escHtml(formatMoney(vPaid)) + '</td><td class="font-weight-bold">' + escHtml(formatMoney(vBal)) + '</td></tr></tbody></table>' +
            (vNotes ? '<div class="small text-muted mb-3"><strong>Notes:</strong> ' + escHtml(vNotes) + '</div>' : '') +
            '<div class="d-flex justify-content-end ui-gap-1-5">' +
              '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-modal-close="1">Close</button>' +
              '<button type="button" class="btn btn-sm btn-primary js-bill-print-receipt" data-bill-no="' + escHtml(vNo) + '" data-bill-title="' + escHtml(vTitle) + '" data-bill-date="' + escHtml(vDate) + '" data-bill-amount="' + escHtml(vAmt) + '" data-bill-paid="' + escHtml(vPaid) + '" data-bill-balance="' + escHtml(vBal) + '" data-patient-name="' + escHtml(vPat) + '" data-patient-file="' + escHtml(vFile) + '" data-patient-mobile="' + escHtml(vMob) + '"><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Receipt</button>' +
            '</div>' +
          '</div>';
        uiSwapHtml(bodyNode, invHtml);
        if (typeof window.uiOpenModal === 'function') window.uiOpenModal(modalSel, viewInvBtn);
        return;
      }
      openPrintWindow('Invoice #' + vNo + ' — ' + vPat,
        '<div class="meta"><strong>Invoice #' + escHtml(vNo) + '</strong> &middot; Date: ' + escHtml(vDate) + '<br>Patient: <strong>' + escHtml(vPat) + '</strong>' + (vMob ? (' &middot; ' + escHtml(vMob)) : '') + '</div>' +
        '<table><thead><tr><th>Description</th><th>Total</th><th>Paid</th><th>Balance Due</th></tr></thead>' +
        '<tbody><tr><td>' + escHtml(vTitle) + '</td><td>' + escHtml(formatMoney(vAmt)) + '</td><td>' + escHtml(formatMoney(vPaid)) + '</td><td class="tot">' + escHtml(formatMoney(vBal)) + '</td></tr></tbody></table>'
      );
      return;
    }

    var printRcptBtn = e.target && e.target.closest ? e.target.closest('.js-bill-print-receipt') : null;
    if (printRcptBtn) {
      e.preventDefault();
      var bTitle = printRcptBtn.getAttribute('data-bill-title') || 'Dental Invoice';
      var bAmt = printRcptBtn.getAttribute('data-bill-amount') || '0';
      var bPaid = printRcptBtn.getAttribute('data-bill-paid') || '0';
      var bBal = printRcptBtn.getAttribute('data-bill-balance') || '0';
      var bDate = printRcptBtn.getAttribute('data-bill-date') || '';
      var pName = printRcptBtn.getAttribute('data-patient-name') || (window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.fullName) || (window.__DC_CURRENT_PATIENT__ && window.__DC_CURRENT_PATIENT__.fullName) || 'Patient';
      var pMob = printRcptBtn.getAttribute('data-patient-mobile') || (window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.mobile) || '';
      openPrintWindow('Payment Receipt — ' + pName,
        '<div class="meta"><strong>Receipt</strong> &middot; Date: ' + escHtml(bDate || new Date().toLocaleDateString('en-IN')) + '<br>Patient: <strong>' + escHtml(pName) + '</strong>' + (pMob ? (' &middot; ' + escHtml(pMob)) : '') + '</div>' +
        '<table><thead><tr><th>Description</th><th>Total</th><th>Paid</th><th>Balance Due</th></tr></thead>' +
        '<tbody><tr><td>' + escHtml(bTitle) + '</td><td>' + escHtml(formatMoney(bAmt)) + '</td><td>' + escHtml(formatMoney(bPaid)) + '</td><td class="tot">' + escHtml(formatMoney(bBal)) + '</td></tr></tbody></table>'
      );
      return;
    }

    var estConvBtn = e.target && e.target.closest ? e.target.closest('.js-est-convert') : null;
    if (estConvBtn && !estConvBtn.disabled) {
      e.preventDefault();
      var estId = estConvBtn.getAttribute('data-estimate-id') || estConvBtn.getAttribute('data-eid') || '';
      var pidC = estConvBtn.getAttribute('data-patient-id') || resolveChartPatientId();
      if (!estId || !pidC) return;
      estConvBtn.disabled = true;
      window.fetch('/patient/estimate/convert', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ patientId: pidC, estimateId: estId, estimateID: estId })
      }).then(function (r) {
        applyKpisFromResponse(r);
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
          throw new Error((wrap.data && wrap.data.error) || 'Could not convert estimate to invoice.');
        }
        reloadBillingWorkspace(estConvBtn, (wrap.data && wrap.data.message) || 'Estimate converted to invoice.');
      }).catch(function (err) {
        estConvBtn.disabled = false;
        showToast(formatFriendlyError(err, 'Could not convert estimate.'), 'error');
      });
      return;
    }

    var estDelBtn = e.target && e.target.closest ? e.target.closest('.js-est-delete') : null;
    if (estDelBtn && !estDelBtn.disabled) {
      e.preventDefault();
      var delEstId = estDelBtn.getAttribute('data-estimate-id') || '';
      if (!delEstId) return;
      var doDelEst = function () {
        estDelBtn.disabled = true;
        window.fetch('/dental/deleteestimate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ estimateID: delEstId, estimateId: delEstId })
        }).then(function () {
          reloadBillingWorkspace(estDelBtn, 'Estimate removed.');
        }).catch(function () {
          estDelBtn.disabled = false;
          showToast('Could not remove estimate.', 'error');
        });
      };
      openConfirmModal({ title: 'Delete Estimate', message: 'Remove this cost estimate?', confirmLabel: 'Delete', danger: true }).then(function (ok) { if (ok) doDelEst(); });
      return;
    }

    var pkgBtn = e.target && e.target.closest ? e.target.closest('.js-rx-apply-pkg') : null;
    if (pkgBtn && !pkgBtn.disabled) {
      e.preventDefault();
      var selId = pkgBtn.getAttribute('data-select-id') || '';
      var endpoint = pkgBtn.getAttribute('data-endpoint') || '/patient/applypackage';
      var wsEl = pkgBtn.closest('.ui-rx-workspace') || document;
      var sel = (selId && document.getElementById(selId)) || wsEl.querySelector('select[name="packageId"], select.js-rx-pkg-select');
      var pkgId = sel ? String(sel.value || '').trim() : '';
      var pidP = pkgBtn.getAttribute('data-patient-id') || resolveChartPatientId();
      if (!pkgId) { showToast('Select a remedy package first.', 'error'); return; }
      var opt = sel && sel.options && sel.options[sel.selectedIndex];
      var rawMeds = (opt && (opt.getAttribute('data-medicines') || opt.getAttribute('data-drugs') || opt.textContent)) || '';
      var medNames = String(rawMeds).split(/[,;|+]+/).map(function (s) { return s.trim(); }).filter(Boolean);
      var conflicts = [];
      if (typeof window.uiEvaluateRxAllergy === 'function' && medNames.length) {
        var probeInp = wsEl.querySelector('input[name="medicine"], #rxMed, #rxMedConsult');
        if (probeInp) {
          var origVal = probeInp.value;
          medNames.forEach(function (mn) {
            probeInp.value = mn;
            var hits = window.uiEvaluateRxAllergy(probeInp) || [];
            if (hits.length) conflicts.push(mn + ' (' + hits.join(', ') + ')');
          });
          probeInp.value = origVal;
          window.uiEvaluateRxAllergy(probeInp);
        }
      }
      var runApplyPkg = function () {
        pkgBtn.disabled = true;
        window.fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ patientId: pidP, packageId: pkgId })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
        }).then(function (wrap) {
          if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
            throw new Error((wrap.data && wrap.data.error) || 'Could not apply remedy package.');
          }
          reloadRxWorkspace(pkgBtn, (wrap.data && wrap.data.message) || 'Package remedies applied.');
        }).catch(function (err) {
          pkgBtn.disabled = false;
          showToast(formatFriendlyError(err, 'Could not apply package.'), 'error');
        });
      };
      if (conflicts.length) {
        openConfirmModal({
          title: 'Drug Allergy Warning',
          message: 'Package contains medication(s) conflicting with patient alerts: ' + conflicts.join('; ') + '. Apply package anyway?',
          confirmLabel: 'Prescribe Anyway',
          cancelLabel: 'Cancel',
          danger: true
        }).then(function (ok) { if (ok) runApplyPkg(); });
      } else {
        runApplyPkg();
      }
      return;
    }

    var printRxBtn = e.target && e.target.closest ? e.target.closest('.js-rx-print') : null;
    if (printRxBtn) {
      e.preventDefault();
      var rxWs = printRxBtn.closest('.ui-rx-workspace') || document;
      var pNameRx = printRxBtn.getAttribute('data-patient-name') || (window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.fullName) || (window.__DC_CURRENT_PATIENT__ && window.__DC_CURRENT_PATIENT__.fullName) || 'Patient';
      var pFileRx = printRxBtn.getAttribute('data-patient-file') || (window.__PD_CURRENT_PATIENT__ && window.__PD_CURRENT_PATIENT__.fileNumber) || (window.__DC_CURRENT_PATIENT__ && window.__DC_CURRENT_PATIENT__.fileNumber) || '';
      var rowsHtml = '';
      rxWs.querySelectorAll('table tbody tr').forEach(function (tr) {
        var tds = tr.querySelectorAll('td');
        if (tds.length >= 4) {
          rowsHtml += '<tr><td>' + escHtml(tds[0].textContent.trim()) + '</td><td>' + escHtml(tds[1].textContent.trim()) + '</td><td>' + escHtml(tds[2].textContent.trim()) + '</td><td>' + escHtml(tds[3].textContent.trim()) + '</td></tr>';
        }
      });
      if (!rowsHtml) { showToast('Add at least one prescription before printing.', 'error'); return; }
      openPrintWindow('Prescription (Rx) — ' + pNameRx,
        '<div class="meta"><strong>Prescription (Rx)</strong> &middot; Date: ' + escHtml(new Date().toLocaleDateString('en-IN')) + '<br>Patient: <strong>' + escHtml(pNameRx) + '</strong>' + (pFileRx ? (' &middot; File #' + escHtml(pFileRx)) : '') + '</div>' +
        '<table><thead><tr><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instruction</th></tr></thead><tbody>' + rowsHtml + '</tbody></table>'
      );
      return;
    }

    // Consultation Tab 4 Billing Edit/EditPay/Void/Delete
    var consultBillRoot = e.target && e.target.closest ? e.target.closest('#section4') : null;
    if (consultBillRoot) {
      function postConsultBill(ep, bodyObj, okMsg) {
        return window.fetch(ep, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(bodyObj)
        }).then(function (r) {
          applyKpisFromResponse(r);
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
        }).then(function (wrap) {
          if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not update billing.');
          reloadBillingWorkspace(consultBillRoot, (wrap.data && wrap.data.message) || okMsg);
        }).catch(function (err) {
          showToast(formatFriendlyError(err, 'Could not update billing.'), 'error');
        });
      }
      var cbEditPay = e.target.closest('.js-bill-edit-pay');
      if (cbEditPay) {
        var cardP = cbEditPay.closest('[data-bill-card]');
        var edP = cardP && cardP.querySelector('.js-bill-inline-editor');
        if (!edP) return;
        var payIdC = cbEditPay.getAttribute('data-payment-id') || '';
        var curModeC = cbEditPay.getAttribute('data-mode') || 'UPI / GPay';
        var mOpts = ['UPI / GPay', 'Cash', 'Card', 'Bank Transfer'].map(function (m) { return '<option value="' + escHtml(m) + '"' + (m === curModeC ? ' selected' : '') + '>' + escHtml(m) + '</option>'; }).join('');
        edP.style.display = 'block';
        uiSwapHtml(edP, 
          '<div class="p-2 rounded border ui-bg-subtle"><div class="small font-weight-bold mb-2">Edit Payment</div>' +
          '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Amount</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-amt" value="' + escHtml(cbEditPay.getAttribute('data-amount') || '0') + '"></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Mode</label><select class="form-control form-control-sm js-ep-mode">' + mOpts + '</select></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Date</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-date" value="' + escHtml(cbEditPay.getAttribute('data-date') || '') + '"></div></div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-ep-save">Save Payment</button></div></div>');
        edP.querySelector('.js-ed-cancel').addEventListener('click', function () { edP.style.display = 'none'; uiSwapHtml(edP, ''); });
        edP.querySelector('.js-ep-save').addEventListener('click', function (ev2) {
          var amt = Number(edP.querySelector('.js-ep-amt').value);
          if (!Number.isFinite(amt) || amt <= 0) { showToast('Payment amount must be greater than zero.', 'error'); return; }
          ev2.currentTarget.disabled = true;
          postConsultBill('/patient/editpayment', { paymentId: payIdC, amount: amt, mode: edP.querySelector('.js-ep-mode').value, date: edP.querySelector('.js-ep-date').value.trim() }, 'Payment updated.');
        });
        return;
      }
      var cbEdit = e.target.closest('.js-bill-edit');
      if (cbEdit) {
        var cardB = cbEdit.closest('[data-bill-card]');
        var edB = cardB && cardB.querySelector('.js-bill-inline-editor');
        if (!edB) return;
        var billIdC = cbEdit.getAttribute('data-bill-id') || '';
        edB.style.display = 'block';
        uiSwapHtml(edB, 
          '<div class="p-2 rounded border ui-bg-subtle"><div class="small font-weight-bold mb-2">Edit Invoice</div>' +
          '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Description</label><input type="text" class="form-control form-control-sm js-eb-title" value="' + escHtml(cbEdit.getAttribute('data-bill-title') || '') + '"></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Total</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-eb-amt" value="' + escHtml(cbEdit.getAttribute('data-bill-amount') || '0') + '"></div>' +
          '<div class="col-12 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-eb-notes" value="' + escHtml(cbEdit.getAttribute('data-bill-notes') || '') + '"></div></div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-eb-save">Save Invoice</button></div></div>');
        edB.querySelector('.js-ed-cancel').addEventListener('click', function () { edB.style.display = 'none'; uiSwapHtml(edB, ''); });
        edB.querySelector('.js-eb-save').addEventListener('click', function (ev2) {
          var amt = Number(edB.querySelector('.js-eb-amt').value);
          var ttl = edB.querySelector('.js-eb-title').value.trim();
          if (!ttl || !Number.isFinite(amt) || amt <= 0) { showToast('Enter a valid description and positive total.', 'error'); return; }
          ev2.currentTarget.disabled = true;
          postConsultBill('/patient/editbill', { billId: billIdC, title: ttl, amount: amt, notes: edB.querySelector('.js-eb-notes').value.trim() }, 'Invoice updated.');
        });
        return;
      }
      var cbVoid = e.target.closest('.js-bill-void');
      if (cbVoid) {
        var vBillIdC = cbVoid.getAttribute('data-bill-id') || '';
        openConfirmModal({ title: 'Void Invoice', message: 'Void this invoice while preserving the audit trail?', confirmLabel: 'Confirm Void', danger: true }).then(function (ok) {
          if (ok) postConsultBill('/patient/voidbill', { billId: vBillIdC, reason: 'Voided from consultation' }, 'Invoice voided.');
        });
        return;
      }
      var cbDel = e.target.closest('.js-bill-delete');
      if (cbDel) {
        var dBillIdC = cbDel.getAttribute('data-bill-id') || '';
        openConfirmModal({ title: 'Delete Invoice', message: 'Permanently delete this invoice and its payments?', confirmLabel: 'Delete Invoice', danger: true }).then(function (ok) {
          if (ok) postConsultBill('/patient/deletebill', { billId: dBillIdC }, 'Invoice deleted.');
        });
        return;
      }
    }

    // Consultation Tab 3 Rx Edit/Delete
    var consultRxRoot = e.target && e.target.closest ? e.target.closest('#section3') : null;
    if (consultRxRoot) {
      var cRxEdit = e.target.closest('.js-rx-edit');
      if (cRxEdit) {
        e.preventDefault();
        var rxId = cRxEdit.getAttribute('data-rx-id') || '';
        var edHost = consultRxRoot.querySelector('.js-rx-inline-editor');
        if (!edHost) {
          edHost = document.createElement('div');
          edHost.className = 'js-rx-inline-editor mb-2';
          var tbl = consultRxRoot.querySelector('.table-responsive');
          if (tbl && tbl.parentNode) tbl.parentNode.insertBefore(edHost, tbl);
          else consultRxRoot.appendChild(edHost);
        }
        edHost.style.display = 'block';
        uiSwapHtml(edHost, 
          '<div class="p-2 rounded border ui-bg-subtle">' +
            '<div class="small font-weight-bold mb-2">Edit Prescription</div>' +
            '<div class="form-row">' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Medicine *</label><input type="text" class="form-control form-control-sm js-erx-med" value="' + escHtml(cRxEdit.getAttribute('data-rx-medicine') || '') + '" required></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Dosage</label><input type="text" class="form-control form-control-sm tabular-nums js-erx-dose" value="' + escHtml(cRxEdit.getAttribute('data-rx-dosage') || '') + '"></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Duration</label><input type="text" class="form-control form-control-sm js-erx-dur" value="' + escHtml(cRxEdit.getAttribute('data-rx-duration') || '') + '"></div>' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Instruction</label><input type="text" class="form-control form-control-sm js-erx-inst" value="' + escHtml(cRxEdit.getAttribute('data-rx-instruction') || '') + '"></div>' +
            '</div>' +
            '<div class="d-flex justify-content-end ui-gap-1-5">' +
              '<button type="button" class="btn btn-xs btn-outline-secondary js-erx-cancel">Cancel</button>' +
              '<button type="button" class="btn btn-xs btn-primary js-erx-save">Save Changes</button>' +
            '</div>' +
          '</div>');
        edHost.querySelector('.js-erx-cancel').addEventListener('click', function () { edHost.style.display = 'none'; uiSwapHtml(edHost, ''); });
        edHost.querySelector('.js-erx-save').addEventListener('click', function (ev2) {
          var sb = ev2.currentTarget;
          var med = edHost.querySelector('.js-erx-med').value.trim();
          if (!med) { showToast('Medicine name is required.', 'error'); return; }
          sb.disabled = true;
          window.fetch('/patient/editprescription', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({
              id: rxId,
              patientId: resolveChartPatientId(),
              medicine: med,
              dosage: edHost.querySelector('.js-erx-dose').value.trim(),
              duration: edHost.querySelector('.js-erx-dur').value.trim(),
              instruction: edHost.querySelector('.js-erx-inst').value.trim()
            })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not update prescription.');
            reloadRxWorkspace(cRxEdit, 'Prescription updated.');
          }).catch(function (err) {
            sb.disabled = false;
            showToast(formatFriendlyError(err, 'Could not update prescription.'), 'error');
          });
        });
        return;
      }
      var cRxDel = e.target.closest('.js-rx-delete');
      if (cRxDel && !cRxDel.hasAttribute('hx-post') && !cRxDel.disabled) {
        e.preventDefault();
        var dRxId = cRxDel.getAttribute('data-rx-id') || '';
        var dRxMed = cRxDel.getAttribute('data-rx-medicine') || 'this prescription';
        openConfirmModal({ title: 'Delete Prescription', message: 'Remove "' + dRxMed + '"?', confirmLabel: 'Delete', danger: true }).then(function (ok) {
          if (!ok) return;
          cRxDel.disabled = true;
          window.fetch('/patient/deleteprescription', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: dRxId, patientId: resolveChartPatientId() })
          }).then(function () {
            reloadRxWorkspace(cRxDel, 'Prescription deleted.');
          }).catch(function () { cRxDel.disabled = false; });
        });
        return;
      }
    }

    // Consultation Tab 2 Procedures Edit/Delete
    var procEditBtn = e.target && e.target.closest ? e.target.closest('.js-proc-edit') : null;
    if (procEditBtn) {
      e.preventDefault();
      var procRoot = procEditBtn.closest('#section2, .card') || document;
      var pId = procEditBtn.getAttribute('data-proc-id') || '';
      var pHost = procRoot.querySelector('.js-proc-inline-editor');
      if (!pHost) {
        pHost = document.createElement('div');
        pHost.className = 'js-proc-inline-editor mb-2';
        var pTbl = procRoot.querySelector('.table-responsive');
        if (pTbl && pTbl.parentNode) pTbl.parentNode.insertBefore(pHost, pTbl);
        else procRoot.appendChild(pHost);
      }
      pHost.style.display = 'block';
      uiSwapHtml(pHost, 
        '<div class="p-2 rounded border ui-bg-subtle">' +
          '<div class="small font-weight-bold mb-2">Edit Procedure</div>' +
          '<div class="form-row">' +
            '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Procedure *</label><input type="text" class="form-control form-control-sm js-ep-name" value="' + escHtml(procEditBtn.getAttribute('data-proc-name') || '') + '" required></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Tooth #</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-teeth" value="' + escHtml(procEditBtn.getAttribute('data-proc-teeth') || '') + '"></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Cost</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-cost" value="' + escHtml(procEditBtn.getAttribute('data-proc-cost') || '0') + '"></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Discount</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-disc" value="' + escHtml(procEditBtn.getAttribute('data-proc-discount') || '0') + '"></div>' +
            '<div class="col-6 col-md-9 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-ep-notes" value="' + escHtml(procEditBtn.getAttribute('data-proc-notes') || '') + '"></div>' +
          '</div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5">' +
            '<button type="button" class="btn btn-xs btn-outline-secondary js-ep-cancel">Cancel</button>' +
            '<button type="button" class="btn btn-xs btn-primary js-ep-save">Save Procedure</button>' +
          '</div>' +
        '</div>');
      pHost.querySelector('.js-ep-cancel').addEventListener('click', function () { pHost.style.display = 'none'; uiSwapHtml(pHost, ''); });
      pHost.querySelector('.js-ep-save').addEventListener('click', function (ev2) {
        var sb = ev2.currentTarget;
        var nm = pHost.querySelector('.js-ep-name').value.trim();
        var cost = Number(pHost.querySelector('.js-ep-cost').value || 0);
        var disc = Number(pHost.querySelector('.js-ep-disc').value || 0);
        if (!nm) { showToast('Procedure name is required.', 'error'); return; }
        sb.disabled = true;
        window.fetch('/dental/updateprocedure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({
            id: pId,
            patientId: resolveChartPatientId(),
            teeth: pHost.querySelector('.js-ep-teeth').value.trim(),
            name: nm,
            cost: cost,
            discount: disc,
            notes: pHost.querySelector('.js-ep-notes').value.trim()
          })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
        }).then(function (wrap) {
          if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not update procedure.');
          notifyDataChanged('clinical');
          if (typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab2');
          if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
          showToast('Procedure updated.', 'success');
        }).catch(function (err) {
          sb.disabled = false;
          showToast(formatFriendlyError(err, 'Could not update procedure.'), 'error');
        });
      });
      return;
    }

    var procDelBtn = e.target && e.target.closest ? e.target.closest('.js-proc-delete') : null;
    if (procDelBtn && !procDelBtn.disabled) {
      e.preventDefault();
      var dpId = procDelBtn.getAttribute('data-proc-id') || '';
      var dpName = procDelBtn.getAttribute('data-proc-name') || 'this procedure';
      if (!dpId) return;
      openConfirmModal({ title: 'Delete Procedure', message: 'Remove "' + dpName + '" from this patient\'s procedures?', confirmLabel: 'Delete', danger: true }).then(function (ok) {
        if (!ok) return;
        procDelBtn.disabled = true;
        window.fetch('/dental/deleteprocedure', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({ id: dpId, patientId: resolveChartPatientId() })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
        }).then(function (wrap) {
          if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not delete procedure.');
          notifyDataChanged('clinical');
          if (typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab2');
          if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
          showToast('Procedure deleted.', 'success');
        }).catch(function (err) {
          procDelBtn.disabled = false;
          showToast(formatFriendlyError(err, 'Could not delete procedure.'), 'error');
        });
      });
    }
  });

  wireBillingPaymentModeSync(document);
  document.body.addEventListener('htmx:afterSwap', function (ev) {
    if (ev && ev.target) wireBillingPaymentModeSync(ev.target);
  });
}

