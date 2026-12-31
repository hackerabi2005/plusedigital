/* ui/flows/60-clinical.js — Doctor context hydration, Rx allergy alerts, clinical form validations & unified billing/Rx/procedure workspaces */

import { clearErrorBanner, escHtml, formatFriendlyError, recordUiWarning, showToast, uiSwapHtml } from './00-core.js';
import { applyKpisFromResponse, formatMoney, getActiveCurrencyCode, notifyDataChanged } from './10-sync.js';
import { resolveChartPatientId } from './30-patients.js';
import { openConfirmModal } from './80-shell.js';
import { openInlineRefundForm } from './50-billing.js';

function parseMoneyInputUi(raw) {
  var s = String(raw == null ? '' : raw).trim();
  if (!s) return NaN;
  s = s.replace(/[₹$€£¥﷼,\s]/g, '').replace(/^(?:rs\.?|inr|usd|eur|gbp|aed|sar|cad|aud|sgd)/i, '');
  if (!s) return NaN;
  var n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

function formatMoneyInputVal(n) {
  return String(Math.round(Number(n) * 100) / 100);
}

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
      oNa.textContent = 'All Clinic Branches';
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
    { kind: 'allergy', allergy: /penicillin|amoxicill|amoxycill|amox|ampicill|augmentin|amoxyclav|co-amoxiclav|beta[- ]?lactam|cephalosporin|cefixime|cephalexin/i, drugs: /penicillin|amoxicill|amoxycill|amox|augmentin|amoxyclav|co-amoxiclav|ampicill|cloxacill|piperacill|clavulan|tazobactam|cephalexin|cefixime|cefadroxil|cefuroxime|cefazolin|cefpodoxime|ceftriaxone|\bmox\b|moxikind|novamox|cipmox|moxclav|clavam|blumox|almox|mega[- ]?cv/i, label: 'Penicillin / Beta-lactam allergy' },
    { kind: 'allergy', allergy: /nsaid|aspirin|ibuprofen|ketorol|diclofenac|aceclofenac|naproxen|piroxicam|mefenamic/i, drugs: /ibuprofen|ketorol|diclofenac|aceclofenac|aspirin|naproxen|piroxicam|mefenamic|combiflam|zerodol|etoricoxib|celecoxib|indomethacin|lornoxicam|brufen|voveran|ecosprin|disprin/i, label: 'NSAID / Aspirin allergy' },
    { kind: 'allergy', allergy: /sulfa|sulfonamide|cotrimoxazole/i, drugs: /sulfa|cotrimoxazole|bactrim|septran|sulfamethoxazole/i, label: 'Sulfonamide allergy' },
    { kind: 'allergy', allergy: /lidocaine|lignocaine|local anaes|local anes|articaine|bupivacaine/i, drugs: /lidocaine|lignocaine|xylocaine|articaine|bupivacaine|mepivacaine/i, label: 'Local anaesthetic allergy' },
    { kind: 'interaction', allergy: /warfarin|clopidogrel|apixaban|rivaroxaban|dabigatran|heparin|acenocoumarol|acitrom|anticoagulant|antiplatelet|blood[- ]?thinner|bleeding disorder|hemophilia|haemophilia|thrombocytopenia/i, drugs: /ibuprofen|aspirin|diclofenac|ketorol|aceclofenac|naproxen|piroxicam|mefenamic|combiflam|zerodol|etoricoxib|celecoxib|indomethacin|lornoxicam|brufen|voveran|ecosprin|disprin|metronidazole|clopidogrel|warfarin|heparin|apixaban|rivaroxaban|nsaid/i, label: 'Bleeding / Anticoagulant interaction' },
    { kind: 'pregnancy', allergy: /pregnan|lactat|breast\s*feed/i, drugs: /doxycycline|tetracycline|minocycline|ibuprofen|diclofenac|ketorolac|ketorol|naproxen|aspirin|ciprofloxacin|levofloxacin|ofloxacin|combiflam|brufen|voveran|ecosprin|disprin|aceclofenac|zerodol|etoricoxib|nucoxia|mefenamic|meftal|piroxicam|diclomol|hifenac|enzoflam|nimesulide|nise|serratiopeptidase/i, label: 'Pregnancy / Lactation contraindication' },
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
    var existingMeds = [];
    if (container) {
      container.querySelectorAll('table tbody td:first-child').forEach(function (td) {
        var medTxt = String(td.textContent || '').trim();
        if (medTxt && !/no prescriptions recorded/i.test(medTxt)) existingMeds.push(medTxt);
      });
    }
    var curPatients = [window.__PD_CURRENT_PATIENT__, window.__DC_CURRENT_PATIENT__];
    var isPregnant = curPatients.some(function (pt) { return Boolean(pt && (pt.isPregnant || pt.pregnant)); }) ||
      alerts.some(function (a) { return /pregnan|lactat|breast\s*feed/i.test(String(a || '')); });
    return { alerts: alerts, existingMeds: existingMeds, isPregnant: isPregnant, warn: warn };
  }
  function isMedicineInput(inp) {
    if (!inp || inp.nodeType !== 1) return false;
    var nm = String(inp.name || '').toLowerCase();
    var id = String(inp.id || '');
    return nm === 'medicine' || nm === 'drugname' || id === 'rxMed' || id === 'rxMedConsult' || (inp.classList && inp.classList.contains('js-erx-med'));
  }
  function evaluateDetailed(inp) {
    if (!isMedicineInput(inp)) return { hits: [], kinds: [] };
    var ctx = collectAlertsForInput(inp);
    var alerts = ctx.alerts;
    var existingMeds = ctx.existingMeds || [];
    var warn = ctx.warn;
    var v = String(inp.value || '').trim();
    if (!v || (!alerts.length && !existingMeds.length)) {
      if (warn) {
        warn.classList.add('d-none');
        warn.textContent = '';
      }
      return { hits: [], kinds: [] };
    }
    var hits = [];
    var kinds = [];
  if (window.DentagramIndiaData && typeof window.DentagramIndiaData.evaluateRxSafety === 'function') {
    var res = window.DentagramIndiaData.evaluateRxSafety({
      med: v,
      existingMeds: existingMeds,
      medicalHistory: alerts,
      allergies: alerts,
      isPregnant: ctx.isPregnant
    });
    hits = Array.isArray(res && res.labels) ? res.labels : [];
    kinds = Array.isArray(res && res.kinds) ? res.kinds : [];
  } else {
    if (typeof window.uiEnsureRxData === 'function') {
      window.uiEnsureRxData().then(function () { evaluateDetailed(inp); }).catch(function () {});
    }
      var vl = v.toLowerCase();
      var alertLower = alerts.map(function (a) { return String(a || '').toLowerCase(); });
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
    }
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
      if (kinds[0] === 'condition') return 'Medical Condition Warning';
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
  window.uiEvaluateRxAllergyDetailed = evaluateDetailed;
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
    var descEl = form.querySelector('input[name="title"], input[name="description"]');
    var amtEl = form.querySelector('input[name="amount"], input[name="total"]');
    var paidEl = form.querySelector('input[name="paid"]');
    var discEl = form.querySelector('input[name="discount"]');
    var taxCb = form.querySelector('.js-bill-apply-tax-cb');
    var taxRateEl = form.querySelector('.js-bill-tax-rate');
    var taxHidden = form.querySelector('.js-bill-apply-tax-hidden');
    if (taxHidden && taxCb) taxHidden.value = taxCb.checked ? '1' : '0';
    var descVal = String(descEl ? descEl.value : '').trim();
    var totalRaw = String(amtEl ? amtEl.value : '').trim();
    var total = parseMoneyInputUi(totalRaw);
    var discRaw = String(discEl ? discEl.value : '').trim();
    var disc = discRaw === '' ? 0 : parseMoneyInputUi(discRaw);
    var taxRate = (taxCb && taxCb.checked && taxRateEl) ? Math.min(28, Math.max(0, Number(taxRateEl.value || 0))) : 0;
    var taxableBase = Number.isFinite(total) ? Math.max(0, total - (Number.isFinite(disc) && disc > 0 ? Math.min(total, disc) : 0)) : 0;
    var effectiveTotal = Math.round((taxableBase + (taxableBase * taxRate / 100)) * 100) / 100;
    var paidRaw = String(paidEl ? paidEl.value : '').trim();
    var paid = paidRaw === '' ? 0 : parseMoneyInputUi(paidRaw);
    var errMsg = '';
    var badEl = null;
    if (descEl && !descVal) {
      errMsg = 'Treatment / description is required.';
      badEl = descEl;
    } else if (!totalRaw || !Number.isFinite(total) || total <= 0) {
      errMsg = 'Invoice total is required and must be greater than ' + formatMoney(0) + '.';
      badEl = amtEl;
    } else if (!Number.isFinite(disc) || disc < 0) {
      errMsg = 'Discount cannot be negative.';
      badEl = discEl;
    } else if (!Number.isFinite(paid) || paid < 0) {
      errMsg = 'Paid amount cannot be negative.';
      badEl = paidEl;
    } else if (paid > effectiveTotal + 0.001) {
      errMsg = 'Paid amount cannot exceed invoice total (' + formatMoney(effectiveTotal) + ').';
      badEl = paidEl;
    }
    var resEl = form.querySelector('.ui-clinical-feedback') || document.getElementById('consultBillResult') || (form.parentElement && form.parentElement.querySelector('#consultBillResult'));
    if (form.matches && form.matches('form[hx-post="/patient/savebill"]')) {
      resEl = document.getElementById('consultBillResult') || (form.parentElement && form.parentElement.querySelector('#consultBillResult')) || resEl;
    }
    if (!errMsg) {
      if (amtEl) amtEl.value = formatMoneyInputVal(total);
      if (paidEl && paidRaw !== '') paidEl.value = formatMoneyInputVal(paid);
      if (resEl) {
        if (resEl.classList && resEl.classList.contains('ui-clinical-feedback')) {
          resEl.className = 'ui-clinical-feedback mt-2';
          resEl.textContent = '';
        } else if (resEl.id === 'consultBillResult') {
          uiSwapHtml(resEl, '');
        }
      }
      return false;
    }
    if (ev) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
    }
    if (resEl) {
      if (resEl.classList && resEl.classList.contains('ui-clinical-feedback')) {
        resEl.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3';
        resEl.textContent = errMsg;
      } else {
        uiSwapHtml(resEl, '<div class="alert alert-danger py-2 px-3 mt-2 mb-0" role="alert">' + escHtml(errMsg) + '</div>');
      }
    }
    showToast(errMsg, 'error');
    if (badEl) try { badEl.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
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
    if (form.matches && form.matches('form[hx-post="/patient/savebill"], .js-unified-bill-form')) {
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
    var paidVal = parseMoneyInputUi(paidInp.value);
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

  function formatDoctorDisplayName(raw) {
    var s = String(raw || '').trim();
    if (!s) return 'Attending Dentist';
    return /^dr\.?\s/i.test(s) ? s : ('Dr. ' + s);
  }

  function safeParseJsonArray(raw) {
    if (!raw) return [];
    try {
      var parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (_e) {
      return [];
    }
  }

  function bindHideOnErrorImages(targetDoc) {
    var d = targetDoc || document;
    if (!d || d._uiHideErrBound || typeof d.addEventListener !== 'function') return;
    d._uiHideErrBound = true;
    d.addEventListener('error', function (ev) {
      var el = ev && ev.target;
      if (el && el.nodeType === 1 && el.getAttribute && el.getAttribute('data-ui-hide-on-error') === '1') {
        el.classList.add('ui-d-none');
      }
    }, true);
  }
  bindHideOnErrorImages(document);

  function hydrateQrContainers(root) {
    var scope = root || document;
    if (!scope || typeof scope.querySelectorAll !== 'function') return;
    var nodes = scope.querySelectorAll('[data-ui-qr-text]');
    if (!nodes.length) return;
    if (typeof window.uiRenderQrSvg !== 'function') {
      if (typeof window.uiEnsureQrPdf === 'function') {
        window.uiEnsureQrPdf().then(function () { hydrateQrContainers(scope); }).catch(function (err) { recordUiWarning('qr.lazy', err); });
      }
      return;
    }
    nodes.forEach(function (host) {
      if (host.getAttribute('data-ui-qr-rendered') === '1') return;
      var text = String(host.getAttribute('data-ui-qr-text') || '').trim();
      var size = parseInt(host.getAttribute('data-ui-qr-size') || '112', 10) || 112;
      if (!text) return;
      try {
        var svg = window.uiRenderQrSvg(text, size);
        if (svg) {
          host.textContent = '';
          host.appendChild(svg);
          var lbl = String(host.getAttribute('data-ui-qr-label') || '').trim();
          if (lbl) {
            var lblEl = (host.ownerDocument || document).createElement('div');
            lblEl.className = 'ui-invoice-qr-label';
            lblEl.textContent = lbl;
            host.appendChild(lblEl);
          }
          host.setAttribute('data-ui-qr-rendered', '1');
        }
      } catch (qrErr) {
        recordUiWarning('qr.render', qrErr);
      }
    });
  }
  window.uiHydrateQrContainers = hydrateQrContainers;

  function resolveDoctorSignatureUrl(doc) {
    var d = doc || window.__DENTAGRAM_DOCTOR__ || {};
    var explicitUrl = String(d.clinicSignatureUrl || '').trim();
    if (explicitUrl) return explicitUrl;
    if (window.__HAS_CLINIC_SIGNATURE__ === true || d.hasClinicSignature === true) return '/api/clinic-signature';
    return '';
  }

  function buildDoctorSignatureHtml(doc, nameOverride, metaOverride) {
    var sigUrl = resolveDoctorSignatureUrl(doc);
    var imgHtml = sigUrl
      ? '<img src="' + escHtml(sigUrl) + '" alt="Authorized signature" class="ui-invoice-sig-img" data-ui-hide-on-error="1">'
      : '';
    return '<div class="ui-invoice-sig">' +
      imgHtml +
      '<div class="ui-invoice-sig-line"></div>' +
      (nameOverride ? '<div class="small font-weight-bold">' + escHtml(nameOverride) + '</div>' : '') +
      (metaOverride ? '<div class="small text-muted">' + escHtml(metaOverride) + '</div>' : '') +
      '<div class="small text-muted">Authorized Signature</div>' +
    '</div>';
  }

  function buildPrintLetterheadHtml() {
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var clinicName = doc.clinicName || 'Dentagram Dental Clinic';
    var logoUrl = String(doc.clinicLogoUrl || '').trim();
    var docName = doc.name ? formatDoctorDisplayName(doc.name) : '';
    var docSub = [docName, doc.qualification, doc.registrationNo ? ('Reg. No: ' + doc.registrationNo) : ''].filter(Boolean).join(' \u00B7 ');
    var rawAddr = String(doc.address || '').trim();
    var rawCity = String(doc.city || '').trim();
    var addrParts = [];
    if (rawAddr) addrParts.push(rawAddr);
    if (rawCity && rawAddr.toLowerCase().indexOf(rawCity.toLowerCase()) === -1) addrParts.push(rawCity);
    var contactLine = [addrParts.join(', '), doc.phone ? ('Tel: ' + doc.phone) : ''].filter(Boolean).join(' \u00B7 ');
    var logoHtml = logoUrl
      ? '<img src="' + escHtml(logoUrl) + '" alt="' + escHtml(clinicName) + ' logo" class="ui-invoice-logo">'
      : '';
    return '<header class="ui-invoice-header">' +
      logoHtml +
      '<h1 class="ui-invoice-clinic-name">' + escHtml(clinicName) + '</h1>' +
      (docSub ? '<div class="ui-invoice-doc-line">' + escHtml(docSub) + '</div>' : '') +
      (contactLine ? '<div class="ui-invoice-clinic-sub">' + escHtml(contactLine) + '</div>' : '') +
    '</header>';
  }

  var CURRENCY_WORDS = {
    INR: { major: 'Rupees', minor: 'Paise' },
    USD: { major: 'Dollars', minor: 'Cents' },
    EUR: { major: 'Euros', minor: 'Cents' },
    GBP: { major: 'Pounds', minor: 'Pence' },
    AED: { major: 'Dirhams', minor: 'Fils' },
    SGD: { major: 'Dollars', minor: 'Cents' },
    AUD: { major: 'Dollars', minor: 'Cents' },
    CAD: { major: 'Dollars', minor: 'Cents' },
    JPY: { major: 'Yen', minor: 'Sen' }
  };

  function numberToWords(num, options) {
    var cur = String((options && options.currency) || getActiveCurrencyCode() || 'INR').trim().toUpperCase();
    var units = CURRENCY_WORDS[cur] || { major: cur, minor: 'Cents' };
    var useIndian = cur === 'INR';
    var n = Number(num);
    if (!Number.isFinite(n) || n === 0) return 'Zero ' + units.major + ' Only';
    var isNeg = n < 0;
    var abs = Math.abs(n);
    var whole = Math.floor(abs);
    var fraction = cur === 'JPY' ? 0 : Math.round((abs - whole) * 100);
    if (fraction === 100) {
      whole += 1;
      fraction = 0;
    }
    var ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    var tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    function group(v) {
      if (v === 0) return '';
      if (v < 20) return ones[v];
      if (v < 100) return tens[Math.floor(v / 10)] + (v % 10 ? ' ' + ones[v % 10] : '');
      return ones[Math.floor(v / 100)] + ' Hundred' + (v % 100 ? ' ' + group(v % 100) : '');
    }
    function toIndian(w) {
      if (w === 0) return '';
      var out = '';
      if (w >= 10000000) out += toIndian(Math.floor(w / 10000000)) + ' Crore ';
      var r = w % 10000000;
      if (r >= 100000) out += group(Math.floor(r / 100000)) + ' Lakh ';
      r %= 100000;
      if (r >= 1000) out += group(Math.floor(r / 1000)) + ' Thousand ';
      r %= 1000;
      if (r > 0) out += group(r);
      return out.trim();
    }
    function toShort(w) {
      if (w === 0) return '';
      var scales = ['', 'Thousand', 'Million', 'Billion', 'Trillion', 'Quadrillion'];
      var parts = [];
      var g = 0;
      var rem = w;
      while (rem > 0 && g < scales.length) {
        var chunk = rem % 1000;
        if (chunk > 0) parts.unshift(group(chunk) + (scales[g] ? ' ' + scales[g] : ''));
        rem = Math.floor(rem / 1000);
        g += 1;
      }
      return parts.join(' ');
    }
    if (whole === 0 && fraction === 0) return 'Zero ' + units.major + ' Only';
    var res = isNeg ? 'Minus ' : '';
    if (whole > 0) {
      res += (useIndian ? toIndian(whole) : toShort(whole)) + ' ' + units.major;
    }
    if (fraction > 0) {
      res += (whole > 0 ? ' and ' : '') + group(fraction) + ' ' + units.minor;
    }
    return (res + ' Only').replace(/\s+/g, ' ').trim();
  }
  window.uiNumberToWords = numberToWords;

  function buildProfessionalInvoiceHtml(inv) {
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var clinicName = doc.clinicName || 'Dentagram Dental Clinic';
    var logoUrl = String(doc.clinicLogoUrl || '').trim();
    var primaryDoc = doc.name ? formatDoctorDisplayName(doc.name) : 'Attending Dentist';
    var attendingDoc = inv.attendingDoctor ? formatDoctorDisplayName(inv.attendingDoctor) : primaryDoc;
    var docCred = [primaryDoc, doc.qualification, doc.registrationNo ? ('Reg. No: ' + doc.registrationNo) : ''].filter(Boolean).join(' \u00B7 ');
    var rawAddr = String(doc.address || '').trim();
    var rawCity = String(doc.city || '').trim();
    var addrParts = [];
    if (rawAddr) addrParts.push(rawAddr);
    if (rawCity && rawAddr.toLowerCase().indexOf(rawCity.toLowerCase()) === -1) addrParts.push(rawCity);
    var clinicAddr = addrParts.join(', ');
    var docPhone = String(doc.phone || '').trim();
    var logoHtml = logoUrl
      ? '<img src="' + escHtml(logoUrl) + '" alt="' + escHtml(clinicName) + ' logo" class="ui-invoice-logo">'
      : '';

    var docType = inv.docType || 'CLINIC INVOICE';
    var items = Array.isArray(inv.items) ? inv.items : [];
    var payments = Array.isArray(inv.payments) ? inv.payments : [];
    var totalAmt = Number(inv.amount || 0);
    var subtotalAmt = (inv.subtotal !== undefined && inv.subtotal !== null && inv.subtotal !== '' && Number.isFinite(Number(inv.subtotal)))
      ? Number(inv.subtotal)
      : totalAmt;
    var discountAmt = Number(inv.discount || 0);
    var taxRateVal = Number(inv.taxRate || 0);
    var taxCompObj = (inv.taxComponents && typeof inv.taxComponents === 'object') ? inv.taxComponents : {};
    var taxRows = Array.isArray(taxCompObj.components) ? taxCompObj.components : [];
    if (taxRateVal > 0 && /clinic invoice/i.test(String(docType))) docType = 'TAX INVOICE';
    var gstinText = String(inv.gstin || '').trim();
    var upiText = String(inv.upiId || '').trim();
    var bankText = String(inv.bankDetails || '').trim();
    var dueDateText = String(inv.dueDate || '').trim();
    var overdueText = String(inv.overdue || '').trim();
    var termsText = String(inv.terms || '').trim();
    var hasPaidInfo = inv.paid !== undefined && inv.paid !== null && inv.paid !== '';
    var paidAmt = hasPaidInfo ? Number(inv.paid || 0) : 0;
    var balAmt = (inv.balance !== undefined && inv.balance !== null && inv.balance !== '')
      ? Number(inv.balance || 0)
      : Math.max(0, totalAmt - paidAmt);

    var tableHtml = '';
    if (items.length) {
      var rows = items.map(function (it, idx) {
        var fee = Number(it.cost != null ? it.cost : it.total || 0);
        var disc = Number(it.discount || 0);
        var net = Number(it.total != null ? it.total : Math.max(0, fee - disc));
        return '<tr>' +
          '<td class="tabular-nums">' + (idx + 1) + '</td>' +
          '<td><strong>' + escHtml(it.name || 'Procedure') + '</strong>' + (it.notes ? '<div class="small text-muted">' + escHtml(it.notes) + '</div>' : '') + '</td>' +
          '<td class="tabular-nums">' + (it.teeth ? ('#' + escHtml(it.teeth)) : '\u2014') + '</td>' +
          '<td class="text-right tabular-nums">' + escHtml(formatMoney(fee)) + '</td>' +
          '<td class="text-right tabular-nums">' + escHtml(formatMoney(disc)) + '</td>' +
          '<td class="text-right tabular-nums font-weight-bold">' + escHtml(formatMoney(net)) + '</td>' +
        '</tr>';
      }).join('');
      tableHtml = '<div class="table-responsive"><table class="table table-sm table-bordered mb-3 ui-invoice-table">' +
        '<thead><tr><th class="ui-w-36">#</th><th>Procedure / Description</th><th class="ui-w-90">Tooth</th><th class="text-right">Fee</th><th class="text-right">Discount</th><th class="text-right">Net Amount</th></tr></thead>' +
        '<tbody>' + rows + '</tbody></table></div>';
    } else {
      tableHtml = '<div class="table-responsive"><table class="table table-sm table-bordered mb-3 ui-invoice-table">' +
        '<thead><tr><th class="ui-w-36">#</th><th>Treatment / Description</th><th class="text-right">Amount</th></tr></thead>' +
        '<tbody><tr><td class="tabular-nums">1</td><td><strong>' + escHtml(inv.title || 'Dental Treatment') + '</strong></td><td class="text-right tabular-nums font-weight-bold">' + escHtml(formatMoney(totalAmt)) + '</td></tr></tbody></table></div>';
    }

    var paymentsHtml = payments.length
      ? '<div class="ui-invoice-payments mb-3"><div class="ui-invoice-section-title">Payment History</div>' +
        '<div class="table-responsive"><table class="table table-sm table-bordered mb-0 ui-invoice-table"><thead><tr><th>Date</th><th>Mode</th><th>Notes</th><th class="text-right">Amount</th></tr></thead><tbody>' +
        payments.map(function (py) {
          var refAmt = Number(py.refundAmount || 0);
          var refNote = refAmt > 0
            ? ('<div class="small text-danger">Refunded ' + escHtml(formatMoney(refAmt)) + (py.refundReason ? (' (' + escHtml(py.refundReason) + ')') : '') + '</div>')
            : '';
          return '<tr><td class="tabular-nums">' + escHtml(py.date || '\u2014') + '</td><td>' + escHtml(py.mode || 'Cash') + '</td><td>' + escHtml(py.notes || '\u2014') + refNote + '</td><td class="text-right tabular-nums font-weight-bold">' + escHtml(formatMoney(py.amount || 0)) + '</td></tr>';
        }).join('') +
        '</tbody></table></div></div>'
      : '';

    var hasBreakdown = discountAmt > 0 || taxRateVal > 0 || Math.abs(subtotalAmt - totalAmt) > 0.009;
    var taxRowsHtml = taxRows.map(function (c) {
      return '<div class="ui-invoice-totals-row"><span>' + escHtml(c.label || c.code || 'GST') + ' (' + escHtml(String(c.rate || 0)) + '%)</span><strong class="tabular-nums">' + escHtml(formatMoney(c.amount || 0)) + '</strong></div>';
    }).join('');
    var totalsHtml = '<div class="ui-invoice-totals">' +
      (hasBreakdown ? '<div class="ui-invoice-totals-row"><span>Subtotal</span><strong class="tabular-nums">' + escHtml(formatMoney(subtotalAmt)) + '</strong></div>' : '') +
      (discountAmt > 0 ? '<div class="ui-invoice-totals-row"><span>Discount</span><strong class="tabular-nums">\u2212' + escHtml(formatMoney(discountAmt)) + '</strong></div>' : '') +
      taxRowsHtml +
      '<div class="ui-invoice-totals-row"><span>Invoice Total</span><strong class="tabular-nums">' + escHtml(formatMoney(totalAmt)) + '</strong></div>' +
      (hasPaidInfo ? '<div class="ui-invoice-totals-row"><span>Amount Paid</span><strong class="tabular-nums text-success">' + escHtml(formatMoney(paidAmt)) + '</strong></div>' : '') +
      (hasPaidInfo ? '<div class="ui-invoice-totals-row ui-invoice-totals-grand"><span>Balance Due</span><strong class="tabular-nums">' + escHtml(formatMoney(balAmt)) + '</strong></div>' : '') +
    '</div>';
    var isReceiptWords = /receipt/i.test(String(docType || '')) && hasPaidInfo && paidAmt > 0;
    var wordsAmt = isReceiptWords ? paidAmt : totalAmt;
    var wordsLabel = isReceiptWords ? 'Amount received in words:' : 'Amount in words:';
    var wordsHtml = '<div class="ui-invoice-words"><span class="ui-invoice-meta-label">' + wordsLabel + '</span> <strong>' + escHtml(numberToWords(wordsAmt, { currency: inv.currency || getActiveCurrencyCode() })) + '</strong></div>';
    var payInfoHtml = (upiText || bankText)
      ? '<div class="ui-invoice-payment-info">' +
          (upiText ? '<div><span class="ui-invoice-meta-label">UPI ID:</span> <strong class="tabular-nums">' + escHtml(upiText) + '</strong></div>' : '') +
          (bankText ? '<div><span class="ui-invoice-meta-label">Bank Details:</span> ' + escHtml(bankText) + '</div>' : '') +
        '</div>'
      : '';
    var qrAmt = balAmt > 0 ? balAmt : (totalAmt > 0 ? totalAmt : 0);
    var upiQrUrl = (upiText && qrAmt > 0)
      ? (typeof window.uiBuildUpiUrl === 'function'
        ? window.uiBuildUpiUrl({ pa: upiText, pn: clinicName, am: qrAmt, tn: inv.billNo || inv.title || 'Dental Bill' })
        : ('upi://pay?pa=' + encodeURIComponent(upiText) + '&pn=' + encodeURIComponent(String(clinicName || 'Clinic').slice(0, 60)) + '&am=' + encodeURIComponent(Number(qrAmt).toFixed(2)) + '&cu=INR&tn=' + encodeURIComponent(String(inv.billNo || inv.title || 'Dental Bill').slice(0, 50))))
      : '';
    var paySectionHtml = upiQrUrl
      ? '<div class="ui-invoice-pay-grid">' +
          payInfoHtml +
          '<div class="ui-invoice-qr" data-ui-qr-text="' + escHtml(upiQrUrl) + '" data-ui-qr-size="112" data-ui-qr-label="Scan to pay via UPI" aria-label="Scan to pay via UPI"></div>' +
        '</div>'
      : payInfoHtml;
    var termsHtml = termsText
      ? '<div class="ui-invoice-terms"><span class="ui-invoice-meta-label">Terms:</span> ' + escHtml(termsText) + '</div>'
      : '';

    return '<div class="ui-invoice-sheet">' +
      '<header class="ui-invoice-header">' +
        logoHtml +
        '<h1 class="ui-invoice-clinic-name">' + escHtml(clinicName) + '</h1>' +
        (clinicAddr ? '<div class="ui-invoice-clinic-sub">' + escHtml(clinicAddr) + '</div>' : '') +
        (gstinText ? '<div class="ui-invoice-clinic-sub tabular-nums">GSTIN: <strong>' + escHtml(gstinText) + '</strong></div>' : '') +
        '<div class="ui-invoice-doc-line">' + escHtml(docCred) + '</div>' +
        '<div class="ui-invoice-clinic-sub">Attending Doctor: <strong>' + escHtml(attendingDoc) + '</strong>' + (docPhone ? (' &middot; Contact: <span class="tabular-nums">' + escHtml(docPhone) + '</span>') : '') + '</div>' +
      '</header>' +
      '<div class="ui-invoice-badge-bar">' + escHtml(docType) + '</div>' +
      '<div class="ui-invoice-meta-grid">' +
        '<div class="ui-invoice-meta-col">' +
          '<div><span class="ui-invoice-meta-label">Patient Name:</span> <strong>' + escHtml(inv.patientName || 'Patient') + '</strong></div>' +
          '<div class="tabular-nums"><span class="ui-invoice-meta-label">Mobile:</span> ' + escHtml(inv.patientMobile || '\u2014') + '</div>' +
          (inv.patientFile ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">File #:</span> ' + escHtml(inv.patientFile) + '</div>' : '') +
        '</div>' +
        '<div class="ui-invoice-meta-col ui-invoice-meta-col-right">' +
          (inv.billNo ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Invoice #:</span> <strong>' + escHtml(inv.billNo) + '</strong></div>' : '') +
          '<div class="tabular-nums"><span class="ui-invoice-meta-label">Date:</span> ' + escHtml(inv.date || new Date().toLocaleDateString('en-IN')) + '</div>' +
          (dueDateText ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Due Date:</span> ' + escHtml(dueDateText) + (overdueText ? (' <span class="ui-status ui-status-cancelled ui-overdue-badge">' + escHtml(overdueText) + '</span>') : '') + '</div>' : '') +
          (inv.status ? '<div><span class="ui-invoice-meta-label">Status:</span> <strong>' + escHtml(inv.status) + '</strong></div>' : '') +
          (inv.mode ? '<div><span class="ui-invoice-meta-label">Payment Mode:</span> ' + escHtml(inv.mode) + '</div>' : '') +
        '</div>' +
      '</div>' +
      tableHtml +
      totalsHtml +
      wordsHtml +
      paymentsHtml +
      paySectionHtml +
      termsHtml +
      (inv.notes ? '<div class="small text-muted mb-3"><strong>Notes:</strong> ' + escHtml(inv.notes) + '</div>' : '') +
      '<div class="ui-invoice-footer">' +
        '<div class="small text-muted">Thank you for visiting ' + escHtml(clinicName) + '.</div>' +
        buildDoctorSignatureHtml(doc, attendingDoc, '') +
      '</div>' +
    '</div>';
  }

  function openPrintWindow(title, bodyHtml, opts) {
    var w = window.open('', '_blank', 'width=820,height=760');
    if (!w) {
      window.print();
      return;
    }
    var assetHash = (document.querySelector('meta[name="ui-asset-hash"]') && document.querySelector('meta[name="ui-asset-hash"]').content) || '';
    var vQs = assetHash ? ('?v=' + encodeURIComponent(assetHash)) : '';
    var origin = (window.location && window.location.origin) ? window.location.origin : '';
    var rawSheet = Boolean(opts && opts.rawSheet);
    var inner = rawSheet
      ? bodyHtml
      : ('<div class="ui-invoice-sheet">' + buildPrintLetterheadHtml() + bodyHtml +
          '<div class="ui-invoice-footer"><span class="small text-muted">Generated via Dentagram</span>' + buildDoctorSignatureHtml(window.__DENTAGRAM_DOCTOR__, '', '') + '</div></div>');
    w.document.open();
    w.document.write(
      '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title>' +
      '<link rel="stylesheet" href="' + escHtml(origin + '/ui/tokens.css' + vQs) + '">' +
      '<link rel="stylesheet" href="' + escHtml(origin + '/ui/ui.css' + vQs) + '">' +
      '<link rel="stylesheet" href="' + escHtml(origin + '/Content/ui/print.css' + vQs) + '" media="print">' +
      '</head><body class="ui-print-popup ui-print-popup-centered">' + inner +
      '</body></html>'
    );
    w.document.close();
    try {
      bindHideOnErrorImages(w.document);
      hydrateQrContainers(w.document);
    } catch (_hydErr) { recordUiWarning('print.hydrate', _hydErr); }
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

  function updateBillTaxPreview(form) {
    if (!form) return;
    var previewEl = form.querySelector('.js-bill-tax-preview');
    var taxCb = form.querySelector('.js-bill-apply-tax-cb');
    var taxHidden = form.querySelector('.js-bill-apply-tax-hidden');
    if (taxHidden && taxCb) taxHidden.value = taxCb.checked ? '1' : '0';
    if (!previewEl) return;
    var totalEl = form.querySelector('.js-bill-init-total');
    var discEl = form.querySelector('.js-bill-discount');
    var rateEl = form.querySelector('.js-bill-tax-rate');
    var sub = parseMoneyInputUi(totalEl ? totalEl.value : '');
    if (!Number.isFinite(sub) || sub <= 0) { previewEl.textContent = ''; return; }
    var disc = parseMoneyInputUi(discEl ? discEl.value : '');
    if (!Number.isFinite(disc) || disc < 0) disc = 0;
    var base = Math.max(0, sub - Math.min(sub, disc));
    var rate = (taxCb && taxCb.checked && rateEl) ? Math.min(28, Math.max(0, Number(rateEl.value || 0))) : 0;
    var taxAmt = Math.round(base * rate) / 100;
    var grand = Math.round((base + taxAmt) * 100) / 100;
    if (disc > 0 || rate > 0) {
      previewEl.textContent = '\u2022 Net ' + formatMoney(grand) + (rate > 0 ? (' (incl. ' + rate + '% GST)') : '');
    } else {
      previewEl.textContent = '';
    }
  }

  document.addEventListener('input', function (e) {
    var t = e.target;
    if (!t || !t.classList) return;
    if (t.classList.contains('js-bill-init-paid') || (t.name === 'paid' && t.closest && t.closest('.js-unified-bill-form'))) {
      syncBillingModeForForm(t.closest('form'));
    }
    if (t.classList.contains('js-bill-init-total') || t.classList.contains('js-bill-discount') || t.classList.contains('js-bill-tax-rate')) {
      updateBillTaxPreview(t.closest('.js-unified-bill-form'));
    }
    if (t.classList.contains('js-bill-init-desc') || t.classList.contains('js-bill-init-total')) {
      var billForm = t.closest && t.closest('.js-unified-bill-form');
      var ledger = t.closest && t.closest('.ui-billing-ledger');
      if (billForm) {
        var srcInp = billForm.querySelector('.js-bill-source-procs');
        if (srcInp && srcInp.value) srcInp.value = '';
      }
      if (ledger) {
        ledger.querySelectorAll('.js-unbilled-proc-cb:checked').forEach(function (cb) { cb.checked = false; });
      }
    }
  });

  document.addEventListener('change', function (e) {
    var t = e.target;
    if (t && t.classList && t.classList.contains('js-unbilled-proc-cb')) {
      fillSelectedUnbilledProcedures(t.closest('.ui-billing-ledger'));
      updateBillTaxPreview((t.closest('.ui-billing-ledger') || document).querySelector('.js-unified-bill-form'));
    }
    if (t && t.classList && (t.classList.contains('js-bill-apply-tax-cb') || t.classList.contains('js-bill-tax-type'))) {
      updateBillTaxPreview(t.closest('.js-unified-bill-form'));
    }
    if (t && t.classList && t.classList.contains('js-est-status')) {
      var stEstId = t.getAttribute('data-estimate-id') || '';
      var stVal = t.value || 'Proposed';
      if (!stEstId) return;
      t.disabled = true;
      window.fetch('/patient/updateestimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ estimateId: stEstId, status: stVal })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not update plan status.');
        notifyDataChanged('estimate');
        reloadBillingWorkspace(t, 'Plan marked ' + stVal + '.');
      }).catch(function (err) {
        t.disabled = false;
        showToast(formatFriendlyError(err, 'Could not update plan status.'), 'error');
      });
    }
  });

  document.addEventListener('submit', function (e) {
    var form = e.target;
    if (!form || !form.classList) return;
    if (form.classList.contains('js-billing-settings-form')) {
      e.preventDefault();
      e.stopImmediatePropagation();
      var sbBs = form.querySelector('button[type="submit"]');
      if (sbBs && sbBs.disabled) return;
      if (sbBs) sbBs.disabled = true;
      var payloadBs = {
        taxEnabled: Boolean(form.querySelector('.js-bs-tax-enabled') && form.querySelector('.js-bs-tax-enabled').checked),
        taxType: (form.querySelector('select[name="taxType"]') && form.querySelector('select[name="taxType"]').value) || 'cgst_sgst',
        taxRate: Number((form.querySelector('input[name="taxRate"]') && form.querySelector('input[name="taxRate"]').value) || 0),
        gstin: String((form.querySelector('input[name="gstin"]') && form.querySelector('input[name="gstin"]').value) || '').trim(),
        upiId: String((form.querySelector('input[name="upiId"]') && form.querySelector('input[name="upiId"]').value) || '').trim(),
        bankDetails: String((form.querySelector('input[name="bankDetails"]') && form.querySelector('input[name="bankDetails"]').value) || '').trim(),
        invoicePrefix: String((form.querySelector('input[name="invoicePrefix"]') && form.querySelector('input[name="invoicePrefix"]').value) || 'INV').trim(),
        defaultDueDays: Number((form.querySelector('select[name="defaultDueDays"]') && form.querySelector('select[name="defaultDueDays"]').value) || 0),
        invoiceTerms: String((form.querySelector('input[name="invoiceTerms"]') && form.querySelector('input[name="invoiceTerms"]').value) || '').trim()
      };
      window.fetch('/settings/billing/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify(payloadBs)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
          throw new Error((wrap.data && wrap.data.error) || 'Could not save billing settings.');
        }
        reloadBillingWorkspace(form, (wrap.data && wrap.data.message) || 'Invoice & tax settings saved.');
      }).catch(function (err) {
        if (sbBs && document.contains(sbBs)) sbBs.disabled = false;
        showToast(formatFriendlyError(err, 'Could not save billing settings.'), 'error');
      });
      return;
    }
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
      var estItems = [];
      form.querySelectorAll('.js-est-phase-item-row').forEach(function (row, idx) {
        var nm = String((row.querySelector('.js-ep-item-name') && row.querySelector('.js-ep-item-name').value) || '').trim();
        if (!nm) return;
        var ph = String((row.querySelector('.js-ep-item-phase') && row.querySelector('.js-ep-item-phase').value) || ('Phase ' + (idx + 1))).trim();
        var th = String((row.querySelector('.js-ep-item-teeth') && row.querySelector('.js-ep-item-teeth').value) || '').trim();
        var cs = Number((row.querySelector('.js-ep-item-cost') && row.querySelector('.js-ep-item-cost').value) || 0);
        estItems.push({ id: 'ph-' + Date.now() + '-' + idx, phase: ph, name: nm, teeth: th, cost: Number.isFinite(cs) && cs >= 0 ? cs : 0, status: 'Planned' });
      });
      var phaseSum = estItems.reduce(function (s, it) { return s + (Number.isFinite(it.cost) ? it.cost : 0); }, 0);
      var estTotalRaw = totalInp ? Number(totalInp.value) : 0;
      var estTotal = (Number.isFinite(estTotalRaw) && estTotalRaw > 0) ? estTotalRaw : phaseSum;
      if (!estName || !Number.isFinite(estTotal) || estTotal <= 0) {
        showToast('Enter a plan description and positive cost.', 'error');
        return;
      }
      if (sb) sb.disabled = true;
      window.fetch('/patient/saveestimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ patientId: pidEst, name: estName, total: estTotal, items: estItems })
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

  // Normalize formatted currency/comma inputs in payment amount boxes before 50-billing.js reads them
  document.addEventListener('click', function (e) {
    var addPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-add-pay') : null;
    if (!addPayBtn) return;
    var row = addPayBtn.closest('.js-bill-pay-row');
    var amtInp = row && row.querySelector('.js-bill-pay-amt');
    if (amtInp && amtInp.value) {
      var parsed = parseMoneyInputUi(amtInp.value);
      if (Number.isFinite(parsed) && parsed > 0) amtInp.value = formatMoneyInputVal(parsed);
    }
  }, true);

  document.addEventListener('click', function (e) {
    var refundPayBtn = e.target && e.target.closest ? e.target.closest('.js-bill-refund-pay') : null;
    if (refundPayBtn) {
      e.preventDefault();
      openInlineRefundForm(refundPayBtn, {
        onSuccess: function (msg) { reloadBillingWorkspace(refundPayBtn, msg); }
      });
      return;
    }

    var fillBtn = e.target && e.target.closest ? e.target.closest('.js-bill-fill-procs') : null;
    if (fillBtn) {
      e.preventDefault();
      fillSelectedUnbilledProcedures(fillBtn.closest('.ui-billing-ledger'));
      return;
    }

    function extractInvoicePayloadFromBtn(btn, defaultDocType) {
      var curPt = window.__DC_CURRENT_PATIENT__ || window.__PD_CURRENT_PATIENT__ || {};
      var taxCompParsed = {};
      var rawTaxComp = btn.getAttribute('data-bill-tax-components') || '';
      if (rawTaxComp) {
        try {
          var p = JSON.parse(rawTaxComp);
          if (p && typeof p === 'object') taxCompParsed = p;
        } catch (_e) { recordUiWarning('invoice.taxComp', _e); }
      }
      var ledgerEl = btn.closest ? btn.closest('.ui-billing-ledger') : null;
      var bsFallback = {};
      if (ledgerEl && ledgerEl.getAttribute('data-billing-settings')) {
        try { bsFallback = JSON.parse(ledgerEl.getAttribute('data-billing-settings')) || {}; } catch (_e) { /* ignore */ }
      }
      return {
        docType: btn.getAttribute('data-doc-type') || defaultDocType || 'CLINIC INVOICE',
        billNo: btn.getAttribute('data-bill-no') || '',
        title: btn.getAttribute('data-bill-title') || 'Dental Invoice',
        date: btn.getAttribute('data-bill-date') || new Date().toLocaleDateString('en-IN'),
        amount: Number(btn.getAttribute('data-bill-amount') || 0),
        subtotal: btn.hasAttribute('data-bill-subtotal') ? Number(btn.getAttribute('data-bill-subtotal') || 0) : undefined,
        discount: btn.hasAttribute('data-bill-discount') ? Number(btn.getAttribute('data-bill-discount') || 0) : 0,
        taxRate: btn.hasAttribute('data-bill-tax-rate') ? Number(btn.getAttribute('data-bill-tax-rate') || 0) : 0,
        taxComponents: taxCompParsed,
        dueDate: btn.getAttribute('data-bill-due-date') || '',
        overdue: btn.getAttribute('data-bill-overdue') || '',
        terms: btn.getAttribute('data-bill-terms') || '',
        gstin: btn.getAttribute('data-clinic-gstin') || bsFallback.gstin || '',
        upiId: btn.getAttribute('data-clinic-upi') || bsFallback.upiId || '',
        bankDetails: btn.getAttribute('data-clinic-bank') || bsFallback.bankDetails || '',
        paid: btn.hasAttribute('data-bill-paid') ? Number(btn.getAttribute('data-bill-paid') || 0) : undefined,
        balance: btn.hasAttribute('data-bill-balance') ? Number(btn.getAttribute('data-bill-balance') || 0) : undefined,
        mode: btn.getAttribute('data-bill-mode') || '',
        status: btn.getAttribute('data-bill-status') || '',
        notes: btn.getAttribute('data-bill-notes') || '',
        patientName: btn.getAttribute('data-patient-name') || curPt.fullName || 'Patient',
        patientFile: btn.getAttribute('data-patient-file') || curPt.fileNumber || '',
        patientMobile: btn.getAttribute('data-patient-mobile') || curPt.mobile || '',
        attendingDoctor: btn.getAttribute('data-doctor-name') || '',
        items: safeParseJsonArray(btn.getAttribute('data-bill-items') || ''),
        payments: safeParseJsonArray(btn.getAttribute('data-bill-payments') || '')
      };
    }

    function renderInvoiceModalOrPopup(inv, triggerEl, modalTitleText) {
      var sheetHtml = buildProfessionalInvoiceHtml(inv);
      var modalSel = document.getElementById('dcClinicalModal') ? '#dcClinicalModal' : (document.getElementById('pdActionModal') ? '#pdActionModal' : (document.getElementById('billingInvoicePreviewModal') ? '#billingInvoicePreviewModal' : ''));
      var titleNode = modalSel ? (document.querySelector(modalSel + 'Title') || (modalSel === '#billingInvoicePreviewModal' ? document.getElementById('billingInvoicePreviewTitle') : null)) : null;
      var bodyNode = modalSel ? (document.querySelector(modalSel + 'Body') || (modalSel === '#billingInvoicePreviewModal' ? document.getElementById('billingInvoicePreviewBody') : null)) : null;
      if (modalSel && bodyNode) {
        if (titleNode) titleNode.textContent = modalTitleText || (inv.billNo ? ('Invoice #' + inv.billNo) : 'Clinic Invoice');
        if (modalSel === '#billingInvoicePreviewModal') {
          var prevEl = document.getElementById('billingInvoicePreviewModal');
          if (prevEl) prevEl.classList.remove('ui-d-none');
          uiSwapHtml(bodyNode, sheetHtml);
          if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf().then(function () { hydrateQrContainers(bodyNode); }).catch(function () {});
          else hydrateQrContainers(bodyNode);
          if (typeof window.uiOpenModal === 'function') window.uiOpenModal(modalSel, triggerEl);
          else if (prevEl) { prevEl.setAttribute('data-ui-modal', 'open'); prevEl.setAttribute('aria-hidden', 'false'); }
          return;
        }
        var itemsAttr = inv.items && inv.items.length ? (' data-bill-items="' + escHtml(JSON.stringify(inv.items)) + '"') : '';
        var paysAttr = inv.payments && inv.payments.length ? (' data-bill-payments="' + escHtml(JSON.stringify(inv.payments)) + '"') : '';
        var paidAttr = inv.paid !== undefined ? (' data-bill-paid="' + escHtml(String(inv.paid)) + '"') : '';
        var balAttr = inv.balance !== undefined ? (' data-bill-balance="' + escHtml(String(inv.balance)) + '"') : '';
        var metaAttrs =
          (inv.subtotal !== undefined ? (' data-bill-subtotal="' + escHtml(String(inv.subtotal)) + '"') : '') +
          (inv.discount ? (' data-bill-discount="' + escHtml(String(inv.discount)) + '"') : '') +
          (inv.taxRate ? (' data-bill-tax-rate="' + escHtml(String(inv.taxRate)) + '" data-bill-tax-components="' + escHtml(JSON.stringify(inv.taxComponents || {})) + '"') : '') +
          (inv.dueDate ? (' data-bill-due-date="' + escHtml(inv.dueDate) + '"') : '') +
          (inv.overdue ? (' data-bill-overdue="' + escHtml(inv.overdue) + '"') : '') +
          (inv.terms ? (' data-bill-terms="' + escHtml(inv.terms) + '"') : '') +
          (inv.gstin ? (' data-clinic-gstin="' + escHtml(inv.gstin) + '"') : '') +
          (inv.upiId ? (' data-clinic-upi="' + escHtml(inv.upiId) + '"') : '') +
          (inv.bankDetails ? (' data-clinic-bank="' + escHtml(inv.bankDetails) + '"') : '');
        var wrapHtml =
          '<div class="ui-invoice-preview">' +
            sheetHtml +
            '<div class="d-flex justify-content-end ui-gap-1-5 mt-3 pt-2 border-top">' +
              '<button type="button" class="btn btn-sm btn-outline-secondary" data-ui-modal-close="1">Close</button>' +
              '<button type="button" class="btn btn-sm btn-primary js-bill-print-receipt" data-doc-type="' + escHtml(inv.docType || 'CLINIC INVOICE') + '" data-bill-no="' + escHtml(inv.billNo || '') + '" data-bill-title="' + escHtml(inv.title || 'Dental Invoice') + '" data-bill-date="' + escHtml(inv.date || '') + '" data-bill-amount="' + escHtml(String(inv.amount || 0)) + '"' + paidAttr + balAttr + metaAttrs + ' data-bill-mode="' + escHtml(inv.mode || '') + '" data-bill-status="' + escHtml(inv.status || '') + '" data-bill-notes="' + escHtml(inv.notes || '') + '" data-patient-name="' + escHtml(inv.patientName || '') + '" data-patient-file="' + escHtml(inv.patientFile || '') + '" data-patient-mobile="' + escHtml(inv.patientMobile || '') + '" data-doctor-name="' + escHtml(inv.attendingDoctor || '') + '"' + itemsAttr + paysAttr + '><i class="fas fa-print mr-1" aria-hidden="true"></i>Print Invoice</button>' +
            '</div>' +
          '</div>';
        uiSwapHtml(bodyNode, wrapHtml);
        if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf().then(function () { hydrateQrContainers(bodyNode); }).catch(function () {});
        else hydrateQrContainers(bodyNode);
        if (typeof window.uiOpenModal === 'function') window.uiOpenModal(modalSel, triggerEl);
        return;
      }
      openPrintWindow((inv.billNo ? ('Invoice #' + inv.billNo) : (inv.docType || 'Clinic Invoice')) + ' — ' + (inv.patientName || 'Patient'), sheetHtml, { rawSheet: true });
    }

    var viewInvBtn = e.target && e.target.closest ? e.target.closest('.js-bill-view-invoice') : null;
    if (viewInvBtn) {
      e.preventDefault();
      var invData = extractInvoicePayloadFromBtn(viewInvBtn, 'CLINIC INVOICE');
      renderInvoiceModalOrPopup(invData, viewInvBtn, invData.billNo ? ('Invoice #' + invData.billNo) : 'Clinic Invoice');
      return;
    }

    var printRcptBtn = e.target && e.target.closest ? e.target.closest('.js-bill-print-receipt') : null;
    if (printRcptBtn) {
      e.preventDefault();
      var rcptData = extractInvoicePayloadFromBtn(printRcptBtn, 'PAYMENT RECEIPT');
      var rcptTitle = (rcptData.docType === 'CLINIC INVOICE' ? 'Invoice' : 'Payment Receipt') + (rcptData.billNo ? (' #' + rcptData.billNo) : '') + ' — ' + rcptData.patientName;
      openPrintWindow(rcptTitle, buildProfessionalInvoiceHtml(rcptData), { rawSheet: true });
      return;
    }

    var procBillBtn = e.target && e.target.closest ? e.target.closest('.js-print-procedures-bill') : null;
    if (procBillBtn) {
      e.preventDefault();
      var curPtPb = window.__DC_CURRENT_PATIENT__ || window.__PD_CURRENT_PATIENT__ || {};
      var pbPid = procBillBtn.getAttribute('data-patient-id') || resolveChartPatientId();
      var pbName = procBillBtn.getAttribute('data-patient-name') || curPtPb.fullName || 'Patient';
      var pbFile = procBillBtn.getAttribute('data-patient-file') || curPtPb.fileNumber || '';
      var pbMob = procBillBtn.getAttribute('data-patient-mobile') || curPtPb.mobile || '';

      function collectProcItemsFromScope(scopeEl) {
        var collected = [];
        if (!scopeEl) return collected;
        scopeEl.querySelectorAll('tbody tr[data-proc-id]').forEach(function (tr) {
          var eb = tr.querySelector('.js-proc-edit');
          var nm = eb ? (eb.getAttribute('data-name') || eb.getAttribute('data-proc-name') || '') : '';
          var th = eb ? (eb.getAttribute('data-teeth') || eb.getAttribute('data-proc-teeth') || '') : '';
          var cost = eb ? Number(eb.getAttribute('data-cost') || eb.getAttribute('data-proc-cost') || 0) : 0;
          var disc = eb ? Number(eb.getAttribute('data-discount') || eb.getAttribute('data-proc-discount') || 0) : 0;
          var notes = eb ? (eb.getAttribute('data-notes') || eb.getAttribute('data-proc-notes') || '') : '';
          if (!nm) {
            var tds = tr.querySelectorAll('td');
            if (tds.length >= 2) nm = tds[1].textContent.trim();
          }
          if (nm) {
            collected.push({
              name: nm,
              teeth: th,
              cost: Number.isFinite(cost) ? cost : 0,
              discount: Number.isFinite(disc) ? disc : 0,
              total: Math.max(0, (Number.isFinite(cost) ? cost : 0) - (Number.isFinite(disc) ? disc : 0)),
              notes: notes
            });
          }
        });
        return collected;
      }

      function openProcsBill(itemsList) {
        if (!itemsList.length) {
          showToast('Add at least one procedure before generating a clinic invoice.', 'error');
          return;
        }
        var grandTotal = Math.round(itemsList.reduce(function (s, it) { return s + Math.max(0, Number(it.total || 0)); }, 0) * 100) / 100;
        var invObj = {
          docType: 'CLINIC INVOICE',
          billNo: pbFile ? ('PROC-' + pbFile) : 'PROCEDURES',
          title: itemsList.map(function (it) { return it.name; }).slice(0, 3).join(', '),
          date: new Date().toLocaleDateString('en-IN'),
          amount: grandTotal,
          status: 'Treatment Bill',
          patientName: pbName,
          patientFile: pbFile,
          patientMobile: pbMob,
          items: itemsList
        };
        renderInvoiceModalOrPopup(invObj, procBillBtn, 'Clinic Invoice — ' + pbName);
      }

      var localScope = procBillBtn.closest('[data-proc-workspace], #section2') || document.getElementById('section2');
      var itemsNow = collectProcItemsFromScope(localScope);
      if (itemsNow.length || !pbPid) {
        openProcsBill(itemsNow);
      } else {
        window.fetch('/dental/getprocedures?patientId=' + encodeURIComponent(pbPid), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            var tmp = document.createElement('div');
            uiSwapHtml(tmp, html);
            openProcsBill(collectProcItemsFromScope(tmp));
          })
          .catch(function () {
            showToast('Could not load procedures for invoice.', 'error');
          });
      }
      return;
    }

    var addPhaseBtn = e.target && e.target.closest ? e.target.closest('.js-est-add-phase-row') : null;
    if (addPhaseBtn) {
      e.preventDefault();
      var builder = addPhaseBtn.closest('.js-est-phase-builder');
      var listHost = builder && builder.querySelector('.js-est-phase-rows');
      if (!listHost) return;
      var nextNum = listHost.querySelectorAll('.js-est-phase-item-row').length + 1;
      var rowDiv = document.createElement('div');
      rowDiv.className = 'form-row align-items-center js-est-phase-item-row';
      uiSwapHtml(rowDiv,
        '<div class="col-4 col-md-2 mb-1 mb-md-0"><input type="text" class="form-control form-control-sm js-ep-item-phase" value="Phase ' + nextNum + '" aria-label="Phase name" placeholder="Phase"></div>' +
        '<div class="col-8 col-md-4 mb-1 mb-md-0"><input type="text" class="form-control form-control-sm js-ep-item-name" aria-label="Phase treatment" placeholder="e.g. Root Canal"></div>' +
        '<div class="col-4 col-md-2"><input type="text" class="form-control form-control-sm tabular-nums js-ep-item-teeth" aria-label="Tooth number" placeholder="Tooth #"></div>' +
        '<div class="col-6 col-md-3"><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-item-cost" aria-label="Phase cost" placeholder="Cost"></div>' +
        '<div class="col-2 col-md-1 text-right"><button type="button" class="btn btn-xs btn-outline-danger js-est-remove-phase-row" aria-label="Remove phase">&times;</button></div>');
      listHost.appendChild(rowDiv);
      return;
    }

    var rmPhaseBtn = e.target && e.target.closest ? e.target.closest('.js-est-remove-phase-row') : null;
    if (rmPhaseBtn) {
      e.preventDefault();
      var prRow = rmPhaseBtn.closest('.js-est-phase-item-row');
      if (prRow) prRow.remove();
      return;
    }

    var estAcceptBtn = e.target && e.target.closest ? e.target.closest('.js-est-accept') : null;
    if (estAcceptBtn && !estAcceptBtn.disabled) {
      e.preventDefault();
      var accEstId = estAcceptBtn.getAttribute('data-estimate-id') || '';
      if (!accEstId) return;
      estAcceptBtn.disabled = true;
      window.fetch('/patient/updateestimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ estimateId: accEstId, status: 'Accepted' })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not accept plan.');
        notifyDataChanged('estimate');
        reloadBillingWorkspace(estAcceptBtn, 'Treatment plan accepted.');
      }).catch(function (err) {
        estAcceptBtn.disabled = false;
        showToast(formatFriendlyError(err, 'Could not accept plan.'), 'error');
      });
      return;
    }

    var estPhaseToggle = e.target && e.target.closest ? e.target.closest('.js-est-phase-toggle') : null;
    if (estPhaseToggle && !estPhaseToggle.disabled) {
      e.preventDefault();
      var ptEstId = estPhaseToggle.getAttribute('data-estimate-id') || '';
      var ptIdx = Number(estPhaseToggle.getAttribute('data-phase-idx'));
      var ptNext = estPhaseToggle.getAttribute('data-next-status') || 'In Progress';
      var ptItems = safeParseJsonArray(estPhaseToggle.getAttribute('data-estimate-items') || '');
      if (!ptEstId || !Number.isFinite(ptIdx) || !ptItems[ptIdx]) return;
      ptItems[ptIdx].status = ptNext;
      estPhaseToggle.disabled = true;
      window.fetch('/patient/updateestimate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ estimateId: ptEstId, items: ptItems })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) throw new Error((wrap.data && wrap.data.error) || 'Could not update phase.');
        notifyDataChanged('estimate');
        reloadBillingWorkspace(estPhaseToggle, 'Phase marked ' + ptNext + '.');
      }).catch(function (err) {
        estPhaseToggle.disabled = false;
        showToast(formatFriendlyError(err, 'Could not update phase.'), 'error');
      });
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
      var curPtRx = window.__PD_CURRENT_PATIENT__ || window.__DC_CURRENT_PATIENT__ || {};
      var docRx = window.__DENTAGRAM_DOCTOR__ || {};
      var pNameRx = printRxBtn.getAttribute('data-patient-name') || curPtRx.fullName || 'Patient';
      var pFileRx = printRxBtn.getAttribute('data-patient-file') || curPtRx.fileNumber || '';
      var pMobRx = printRxBtn.getAttribute('data-patient-mobile') || curPtRx.mobile || '';
      var ageValRx = (function () {
        var rawDob = String(curPtRx.dob || '').trim();
        if (rawDob) {
          var yr = 0, mo = 0, dy = 0;
          var isoM = rawDob.match(/^(\d{4})-(\d{2})-(\d{2})$/);
          var dmyM = rawDob.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
          if (isoM) { yr = Number(isoM[1]); mo = Number(isoM[2]); dy = Number(isoM[3]); }
          else if (dmyM) { dy = Number(dmyM[1]); mo = Number(dmyM[2]); yr = Number(dmyM[3]); }
          if (yr >= 1900 && mo >= 1 && mo <= 12 && dy >= 1 && dy <= 31) {
            var bd = new Date(yr, mo - 1, dy);
            var now = new Date();
            if (!Number.isNaN(bd.getTime()) && bd <= now) {
              var yrs = now.getFullYear() - bd.getFullYear();
              var md = now.getMonth() - bd.getMonth();
              if (md < 0 || (md === 0 && now.getDate() < bd.getDate())) yrs -= 1;
              return Math.max(0, yrs);
            }
          }
        }
        var attrAge = printRxBtn.getAttribute('data-patient-age');
        var rawAge = attrAge !== null && attrAge !== '' ? attrAge : curPtRx.age;
        if (rawAge !== undefined && rawAge !== null && String(rawAge).trim() !== '' && Number.isFinite(Number(rawAge))) {
          return Math.max(0, Math.floor(Number(rawAge)));
        }
        return null;
      })();
      var rawGenRx = String(printRxBtn.getAttribute('data-patient-gender') || curPtRx.gender || '').trim().toLowerCase();
      var genLabelRx = (rawGenRx === '2' || rawGenRx === 'female' || rawGenRx === 'f') ? 'Female'
        : ((rawGenRx === '3' || rawGenRx === 'other' || rawGenRx === 'o') ? 'Other'
          : ((rawGenRx === '1' || rawGenRx === 'male' || rawGenRx === 'm') ? 'Male' : ''));
      var ageGenderRx = [ageValRx !== null ? (ageValRx + ' yrs') : '', genLabelRx].filter(Boolean).join(' / ');

      var rxAlerts = [];
      var rxAlertSeen = Object.create(null);
      function pushRxAlert(item) {
        var clean = String(item || '').replace(/^(?:Medical\s*Alerts?|Allergies(?:\s*&\s*Alerts?)?|Patient\s*Medical\s*\/\s*Allergy\s*Alert)\s*:\s*/i, '').trim();
        if (!clean || /^(none|nil|n\/a|na|no known allergies|none reported)$/i.test(clean)) return;
        var k = clean.toLowerCase();
        if (rxAlertSeen[k]) return;
        rxAlertSeen[k] = true;
        rxAlerts.push(clean);
      }
      function parseRxAttr(el) {
        if (!el) return;
        var raw = el.getAttribute('data-rx-allergies');
        if (!raw) return;
        try {
          var arr = JSON.parse(raw);
          if (Array.isArray(arr)) { arr.forEach(pushRxAlert); return; }
        } catch (_e) { recordUiWarning('rxPrint.allergies', _e); }
        String(raw).split(/[,;\n\u00B7|]+/).forEach(pushRxAlert);
      }
      parseRxAttr(printRxBtn);
      rxWs.querySelectorAll('[data-rx-allergies]').forEach(parseRxAttr);
      var hdrAllergyEl = document.querySelector('#pdHeaderAllergyBanner, #dcHeaderAllergyBanner');
      if (hdrAllergyEl) {
        parseRxAttr(hdrAllergyEl);
        var hdrAllergyTxt = String(hdrAllergyEl.textContent || '').trim();
        if (hdrAllergyTxt && !/no known allergies/i.test(hdrAllergyTxt)) {
          hdrAllergyTxt.split(/[,;\n\u00B7|]+/).forEach(pushRxAlert);
        }
      }
      [curPtRx.allergies, curPtRx.medicalAlerts].forEach(function (fld) {
        if (!fld) return;
        if (Array.isArray(fld)) fld.forEach(pushRxAlert);
        else String(fld).split(/[,;\n\u00B7|]+/).forEach(pushRxAlert);
      });

      var dxRx = String(printRxBtn.getAttribute('data-diagnosis') || '').trim();
      if (!dxRx) {
        var dxInput = document.getElementById('examDiagnosis') || document.getElementById('dcExamDiagnosis');
        if (dxInput && String(dxInput.value || '').trim()) dxRx = String(dxInput.value).trim();
      }
      if (!dxRx) {
        var dcDxEl = document.getElementById('dcExamDiagnosis');
        if (dcDxEl && String(dcDxEl.value || '').trim()) dxRx = String(dcDxEl.value).trim();
      }
      if (!dxRx) {
        var dxNode = document.querySelector('[data-latest-diagnosis]');
        if (dxNode) dxRx = String(dxNode.getAttribute('data-latest-diagnosis') || dxNode.textContent || '').trim();
      }
      if (!dxRx) {
        var dxCell = document.querySelector('td[data-label="Diagnosis"]');
        if (dxCell) {
          var dxTxt = String(dxCell.textContent || '').trim();
          if (dxTxt && dxTxt !== '\u2014' && dxTxt !== '-') dxRx = dxTxt;
        }
      }
      var followUpRx = '';
      var fuInputRx = document.getElementById('followDate');
      if (fuInputRx && String(fuInputRx.value || '').trim()) followUpRx = String(fuInputRx.value).trim();
      var toothRx = '';
      var toothInputRx = document.getElementById('procTooth');
      if (toothInputRx && String(toothInputRx.value || '').trim()) toothRx = String(toothInputRx.value).trim();
      if (!toothRx) {
        var selTeethRx = [];
        document.querySelectorAll('.tooth.selected, [data-tooth].is-selected').forEach(function (tEl) {
          var tv = String(tEl.getAttribute('data-tooth') || '').trim();
          if (tv && selTeethRx.indexOf(tv) === -1) selTeethRx.push(tv);
        });
        if (selTeethRx.length) toothRx = selTeethRx.join(', ');
      }

      var rxLangEl = rxWs.querySelector('#rxPrintLang, .js-rx-print-lang') || document.getElementById('rxPrintLang');
      var printLang = String(printRxBtn.getAttribute('data-lang') || (rxLangEl && rxLangEl.value) || 'en').trim().toLowerCase();
      var ensureRxLangReady = (printLang && printLang !== 'en' && !window.DentagramIndiaData && typeof window.uiEnsureRxData === 'function')
        ? window.uiEnsureRxData().catch(function () { return false; })
        : Promise.resolve(true);
      var rowsHtml = '';
      var rowIdx = 0;
      function buildRxRowsHtml() {
        rowsHtml = '';
        rowIdx = 0;
        rxWs.querySelectorAll('table tbody tr').forEach(function (tr) {
          var tds = tr.querySelectorAll('td');
          if (tds.length >= 4) {
            rowIdx += 1;
            var medCellTxt = tds[0].textContent.trim();
            var doseCellTxt = tds[1].textContent.trim();
            var durCellTxt = tds[2].textContent.trim();
            var instCellTxt = tds[3].textContent.trim();
            var regionalLine = '';
            if (printLang && printLang !== 'en' && window.DentagramIndiaData && typeof window.DentagramIndiaData.formatDosageTranslation === 'function') {
              var trTxt = window.DentagramIndiaData.formatDosageTranslation({
                medicine: medCellTxt,
                dosage: doseCellTxt,
                duration: durCellTxt,
                food: instCellTxt,
                lang: printLang
              });
              if (trTxt) regionalLine = '<div class="small text-muted">' + escHtml(trTxt) + '</div>';
            }
            rowsHtml += '<tr>' +
              '<td class="tabular-nums">' + rowIdx + '</td>' +
              '<td><strong>' + escHtml(medCellTxt) + '</strong></td>' +
              '<td class="tabular-nums">' + escHtml(doseCellTxt) + '</td>' +
              '<td class="tabular-nums">' + escHtml(durCellTxt) + '</td>' +
              '<td>' + escHtml(instCellTxt) + regionalLine + '</td>' +
            '</tr>';
          }
        });
      }
      buildRxRowsHtml();
      if (!rowsHtml) { showToast('Add at least one prescription before printing.', 'error'); return; }

      var docNameRx = docRx.name ? formatDoctorDisplayName(docRx.name) : 'Attending Dentist';
      var docMetaRx = [docRx.qualification || '', docRx.registrationNo ? ('Reg. No: ' + docRx.registrationNo) : ''].filter(Boolean).join(' \u00B7 ');
      var allergyLineHtml = rxAlerts.length
        ? '<div class="ui-rx-allergy-line"><strong>Allergies / Medical Alerts:</strong> ' + escHtml(rxAlerts.join(', ')) + '</div>'
        : '<div class="ui-rx-allergy-clear"><strong>Allergies:</strong> None reported</div>';
      function buildAndOpenRxSheet(resolvedDx) {
        var dxLineHtml = resolvedDx
          ? '<div class="ui-rx-diagnosis-line"><span class="ui-invoice-meta-label">Diagnosis:</span> <strong>' + escHtml(resolvedDx) + '</strong></div>'
          : '';
        var rxSheetHtml = '<div class="ui-invoice-sheet ui-rx-sheet">' +
          buildPrintLetterheadHtml() +
          '<div class="ui-invoice-badge-bar">PRESCRIPTION</div>' +
          '<div class="ui-invoice-meta-grid">' +
            '<div class="ui-invoice-meta-col">' +
              '<div><span class="ui-invoice-meta-label">Patient:</span> <strong>' + escHtml(pNameRx) + '</strong></div>' +
              (ageGenderRx ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Age / Gender:</span> ' + escHtml(ageGenderRx) + '</div>' : '') +
              (pMobRx ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Mobile:</span> ' + escHtml(pMobRx) + '</div>' : '') +
              (pFileRx ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">File #:</span> ' + escHtml(pFileRx) + '</div>' : '') +
            '</div>' +
            '<div class="ui-invoice-meta-col ui-invoice-meta-col-right">' +
              '<div class="tabular-nums"><span class="ui-invoice-meta-label">Date:</span> ' + escHtml(new Date().toLocaleDateString('en-IN')) + '</div>' +
              '<div><span class="ui-invoice-meta-label">Doctor:</span> <strong>' + escHtml(docNameRx) + '</strong></div>' +
              (followUpRx ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Follow-Up Date:</span> <strong>' + escHtml(followUpRx) + '</strong></div>' : '') +
              (toothRx ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">Tooth:</span> ' + escHtml(toothRx) + '</div>' : '') +
            '</div>' +
          '</div>' +
          allergyLineHtml +
          dxLineHtml +
          '<div class="ui-rx-symbol" aria-label="Prescription">&#8478;</div>' +
          '<div class="table-responsive"><table class="table table-sm ui-invoice-table ui-rx-print-table">' +
            '<thead><tr><th class="ui-w-36">#</th><th>Medicine</th><th>Dosage</th><th>Duration</th><th>Instructions</th></tr></thead>' +
            '<tbody>' + rowsHtml + '</tbody>' +
          '</table></div>' +
          '<div class="ui-invoice-footer">' +
            '<div class="small text-muted">Take medicines strictly as directed. Contact clinic if symptoms persist.</div>' +
            buildDoctorSignatureHtml(docRx, docNameRx, docMetaRx) +
          '</div>' +
        '</div>';
        openPrintWindow('Prescription \u2014 ' + pNameRx, rxSheetHtml, { rawSheet: true });
      }
      var rxPid = String(printRxBtn.getAttribute('data-patient-id') || resolveChartPatientId() || '').trim();
      ensureRxLangReady.then(function () {
        buildRxRowsHtml();
        if (!dxRx && rxPid && typeof window.fetch === 'function') {
          return window.fetch('/patient/getclinicalexamination?patientID=' + encodeURIComponent(rxPid) + '&format=json&_ts=' + Date.now(), {
            headers: { 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store'
          }).then(function (r) {
            return r.ok ? r.json().catch(function () { return null; }) : null;
          }).then(function (d) {
            var latestDx = '';
            var items = (d && Array.isArray(d.items)) ? d.items : [];
            for (var i = 0; i < items.length; i += 1) {
              var cand = String((items[i] && items[i].diagnosis) || '').trim();
              if (cand) { latestDx = cand; break; }
            }
            buildAndOpenRxSheet(latestDx);
          }).catch(function () {
            buildAndOpenRxSheet('');
          });
        }
        buildAndOpenRxSheet(dxRx);
      });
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
        edP.classList.remove('ui-d-none');
        uiSwapHtml(edP, 
          '<div class="p-2 rounded border ui-bg-subtle"><div class="small font-weight-bold mb-2">Edit Payment</div>' +
          '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Amount</label><input type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-ep-amt" value="' + escHtml(cbEditPay.getAttribute('data-amount') || '0') + '"></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Mode</label><select class="form-control form-control-sm js-ep-mode">' + mOpts + '</select></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Date</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-date" value="' + escHtml(cbEditPay.getAttribute('data-date') || '') + '"></div></div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-ep-save">Save Payment</button></div></div>');
        edP.querySelector('.js-ed-cancel').addEventListener('click', function () { edP.classList.add('ui-d-none'); uiSwapHtml(edP, ''); });
        edP.querySelector('.js-ep-save').addEventListener('click', function (ev2) {
          var amt = parseMoneyInputUi(edP.querySelector('.js-ep-amt').value);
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
        edB.classList.remove('ui-d-none');
        uiSwapHtml(edB, 
          '<div class="p-2 rounded border ui-bg-subtle"><div class="small font-weight-bold mb-2">Edit Invoice</div>' +
          '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Description</label><input type="text" class="form-control form-control-sm js-eb-title" value="' + escHtml(cbEdit.getAttribute('data-bill-title') || '') + '"></div>' +
          '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Total</label><input type="text" inputmode="decimal" autocomplete="off" class="form-control form-control-sm tabular-nums js-eb-amt" value="' + escHtml(cbEdit.getAttribute('data-bill-amount') || '0') + '"></div>' +
          '<div class="col-12 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-eb-notes" value="' + escHtml(cbEdit.getAttribute('data-bill-notes') || '') + '"></div></div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-eb-save">Save Invoice</button></div></div>');
        edB.querySelector('.js-ed-cancel').addEventListener('click', function () { edB.classList.add('ui-d-none'); uiSwapHtml(edB, ''); });
        edB.querySelector('.js-eb-save').addEventListener('click', function (ev2) {
          var amt = parseMoneyInputUi(edB.querySelector('.js-eb-amt').value);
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
        edHost.classList.remove('ui-d-none');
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
        edHost.querySelector('.js-erx-cancel').addEventListener('click', function () { edHost.classList.add('ui-d-none'); uiSwapHtml(edHost, ''); });
        edHost.querySelector('.js-erx-save').addEventListener('click', function (ev2) {
          var sb = ev2.currentTarget;
          var medInp = edHost.querySelector('.js-erx-med');
          var med = medInp ? medInp.value.trim() : '';
          if (!med) { showToast('Medicine name is required.', 'error'); return; }
          var runSaveRx = function () {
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
          };
          var safetyDetail = (typeof window.uiEvaluateRxAllergyDetailed === 'function' && medInp)
            ? window.uiEvaluateRxAllergyDetailed(medInp)
            : { hits: (typeof window.uiEvaluateRxAllergy === 'function' && medInp ? (window.uiEvaluateRxAllergy(medInp) || []) : []), kinds: [] };
          var hits = (safetyDetail && Array.isArray(safetyDetail.hits)) ? safetyDetail.hits : [];
          if (hits.length) {
            var warnKinds = (safetyDetail && Array.isArray(safetyDetail.kinds)) ? safetyDetail.kinds : [];
            var warnTitle = (warnKinds.length === 1 && warnKinds[0] === 'pregnancy')
              ? 'Pregnancy Contraindication'
              : ((warnKinds.length === 1 && warnKinds[0] === 'allergy')
                ? 'Drug Allergy Warning'
                : ((warnKinds.length === 1 && warnKinds[0] === 'interaction') ? 'Drug Interaction Warning' : 'Clinical Drug Safety Warning'));
            openConfirmModal({
              title: warnTitle,
              message: 'Potential conflict for "' + med + '": ' + hits.join(' \u00B7 ') + '. Are you sure you want to save this prescription?',
              confirmLabel: 'Prescribe Anyway',
              cancelLabel: 'Cancel Prescription',
              danger: true
            }).then(function (ok) {
              if (ok) runSaveRx();
            });
            return;
          }
          runSaveRx();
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
      var pNameVal = procEditBtn.getAttribute('data-name') || procEditBtn.getAttribute('data-proc-name') || '';
      var pTeethVal = procEditBtn.getAttribute('data-teeth') || procEditBtn.getAttribute('data-proc-teeth') || '';
      var pCostVal = procEditBtn.getAttribute('data-cost') || procEditBtn.getAttribute('data-proc-cost') || '0';
      var pDiscVal = procEditBtn.getAttribute('data-discount') || procEditBtn.getAttribute('data-proc-discount') || '0';
      var pNotesVal = procEditBtn.getAttribute('data-notes') || procEditBtn.getAttribute('data-proc-notes') || '';
      var dcWsEl = document.getElementById('dcWorkspace');
      var canEditPrice = !(dcWsEl && dcWsEl.getAttribute('data-can-edit-price') === '0');
      var pHost = procRoot.querySelector('.js-proc-inline-editor');
      if (!pHost) {
        pHost = document.createElement('div');
        pHost.className = 'js-proc-inline-editor mb-2';
        var pTbl = procRoot.querySelector('.table-responsive');
        if (pTbl && pTbl.parentNode) pTbl.parentNode.insertBefore(pHost, pTbl);
        else procRoot.appendChild(pHost);
      }
      pHost.classList.remove('ui-d-none');
      uiSwapHtml(pHost, 
        '<div class="p-2 rounded border ui-bg-subtle">' +
          '<div class="small font-weight-bold mb-2">Edit Procedure</div>' +
          '<div class="form-row">' +
            '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Procedure *</label><input type="text" list="dcProcCatalog" class="form-control form-control-sm js-ep-name" value="' + escHtml(pNameVal) + '" required></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Tooth #</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-teeth" value="' + escHtml(pTeethVal) + '"></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Cost</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-cost" value="' + escHtml(pCostVal) + '"' + (canEditPrice ? '' : ' readonly') + '></div>' +
            '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Discount</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-disc" value="' + escHtml(pDiscVal) + '"></div>' +
            '<div class="col-6 col-md-9 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-ep-notes" value="' + escHtml(pNotesVal) + '"></div>' +
          '</div>' +
          '<div class="d-flex justify-content-end ui-gap-1-5">' +
            '<button type="button" class="btn btn-xs btn-outline-secondary js-ep-cancel">Cancel</button>' +
            '<button type="button" class="btn btn-xs btn-primary js-ep-save">Save Procedure</button>' +
          '</div>' +
        '</div>');
      pHost.querySelector('.js-ep-cancel').addEventListener('click', function () { pHost.classList.add('ui-d-none'); uiSwapHtml(pHost, ''); });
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
          if (typeof window.dcRefreshAfterProcedure === 'function') {
            window.dcRefreshAfterProcedure();
          } else {
            if (typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab2');
            if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
          }
          showToast('Procedure updated.', 'success');
        }).catch(function (err) {
          sb.disabled = false;
          showToast(formatFriendlyError(err, 'Could not update procedure.'), 'error');
        });
      });
      return;
    }

    var procDelBtn = e.target && e.target.closest ? e.target.closest('.js-proc-delete') : null;
    if (procDelBtn && !procDelBtn.hasAttribute('hx-post') && !procDelBtn.disabled) {
      e.preventDefault();
      var dpId = procDelBtn.getAttribute('data-proc-id') || '';
      var dpName = procDelBtn.getAttribute('data-name') || procDelBtn.getAttribute('data-proc-name') || 'this procedure';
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
          if (typeof window.dcRefreshAfterProcedure === 'function') {
            window.dcRefreshAfterProcedure();
          } else {
            if (typeof window.dcActivateTabById === 'function') window.dcActivateTabById('tab2');
            if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
          }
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
    if (ev && ev.target) {
      wireBillingPaymentModeSync(ev.target);
      hydrateQrContainers(ev.target);
    }
  });
  hydrateQrContainers(document);

  var _pLow = String((window.location && window.location.pathname) || '').toLowerCase();
  if (_pLow.indexOf('/dental/consultation') === 0 || _pLow.indexOf('/patientconnect') === 0) {
    if (typeof window.uiEnsureRxData === 'function') window.uiEnsureRxData().catch(function () {});
  }
  if (_pLow.indexOf('/report/') === 0 || _pLow.indexOf('/home/profileview') === 0) {
    if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf().catch(function () {});
  }
  if (_pLow.indexOf('/patient/detail') === 0) {
    if (typeof window.uiEnsureRxData === 'function') window.uiEnsureRxData().catch(function () {});
    if (typeof window.uiEnsureQrPdf === 'function') window.uiEnsureQrPdf().catch(function () {});
  }
  var _docInitSig = window.__DENTAGRAM_DOCTOR__;
  if (_docInitSig && typeof window.__HAS_CLINIC_SIGNATURE__ !== 'boolean' && typeof _docInitSig.hasClinicSignature === 'boolean') {
    window.__HAS_CLINIC_SIGNATURE__ = _docInitSig.hasClinicSignature;
  }

  window.uiBuildPostOpSheetHtml = function (key, lang, patient) {
    var dataApi = window.DentagramIndiaData;
    var enGuide = (dataApi && typeof dataApi.getPostOpGuide === 'function')
      ? dataApi.getPostOpGuide(key, 'en')
      : { title: 'Post-Care Instructions', items: ['Follow your dentist\'s instructions and contact the clinic if symptoms worsen.'] };
    var langCode = String(lang || 'en').toLowerCase();
    var regGuide = (langCode !== 'en' && dataApi && typeof dataApi.getPostOpGuide === 'function')
      ? dataApi.getPostOpGuide(key, langCode)
      : null;
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var p = patient || window.__DC_CURRENT_PATIENT__ || window.__PD_CURRENT_PATIENT__ || {};
    var pName = p.fullName || 'Patient';
    var pFile = p.fileNumber || '';
    var enHtml = '<section class="ui-postop-section"><h2 class="ui-postop-heading">' + escHtml(enGuide.title) + '</h2>' +
      '<ul class="ui-postop-list">' + enGuide.items.map(function (it) { return '<li>' + escHtml(it) + '</li>'; }).join('') + '</ul></section>';
    var regHtml = (regGuide && regGuide !== enGuide)
      ? '<section class="ui-postop-section"><h2 class="ui-postop-heading">' + escHtml(regGuide.title) + '</h2>' +
        '<ul class="ui-postop-list">' + regGuide.items.map(function (it) { return '<li>' + escHtml(it) + '</li>'; }).join('') + '</ul></section>'
      : '';
    return '<div class="ui-invoice-sheet">' +
      buildPrintLetterheadHtml() +
      '<div class="ui-invoice-badge-bar">POST-OP CARE INSTRUCTIONS</div>' +
      '<div class="ui-invoice-meta-grid">' +
        '<div class="ui-invoice-meta-col"><div><span class="ui-invoice-meta-label">Patient:</span> <strong>' + escHtml(pName) + '</strong></div>' +
        (pFile ? '<div class="tabular-nums"><span class="ui-invoice-meta-label">File #:</span> ' + escHtml(pFile) + '</div>' : '') + '</div>' +
        '<div class="ui-invoice-meta-col ui-invoice-meta-col-right"><div class="tabular-nums"><span class="ui-invoice-meta-label">Date:</span> ' + escHtml(new Date().toLocaleDateString('en-IN')) + '</div></div>' +
      '</div>' +
      enHtml + regHtml +
      '<div class="ui-invoice-footer">' +
        '<div class="small text-muted">Contact ' + escHtml(doc.clinicName || 'our clinic') + (doc.phone ? (' at ' + escHtml(doc.phone)) : '') + ' for any urgent concern.</div>' +
        buildDoctorSignatureHtml(doc, doc.name ? formatDoctorDisplayName(doc.name) : '', '') +
      '</div>' +
    '</div>';
  };

  window.uiFormatWhatsAppPostOp = function (opts) {
    var cfg = opts || {};
    var dataApi = window.DentagramIndiaData;
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var clinicName = cfg.clinicName || doc.clinicName || 'our clinic';
    var pName = cfg.patientName || 'Patient';
    var langCode = String(cfg.lang || 'en').toLowerCase();
    var enGuide = (dataApi && typeof dataApi.getPostOpGuide === 'function')
      ? dataApi.getPostOpGuide(cfg.key || 'extraction', 'en')
      : { title: 'Post-Care Instructions', items: [] };
    var regGuide = (langCode !== 'en' && dataApi && typeof dataApi.getPostOpGuide === 'function')
      ? dataApi.getPostOpGuide(cfg.key || 'extraction', langCode)
      : null;
    var lines = ['Hi ' + pName + ', here are your ' + enGuide.title + ' from ' + clinicName + ':'];
    enGuide.items.forEach(function (it, i) { lines.push((i + 1) + '. ' + it); });
    if (regGuide && regGuide !== enGuide) {
      lines.push('');
      lines.push(regGuide.title + ':');
      regGuide.items.forEach(function (it, i) { lines.push((i + 1) + '. ' + it); });
    }
    var phone = cfg.phone || doc.phone || '';
    if (phone) lines.push('', 'Clinic Contact: ' + phone);
    var msg = lines.join('\n');
    var waUrl = cfg.mobile ? uiBuildWaUrl(cfg.mobile, msg) : '';
    return { text: msg, url: waUrl };
  };

  window.uiShareRxPdf = function (opts) {
    var cfg = opts || {};
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var ensurePdf = typeof window.uiEnsureQrPdf === 'function' ? window.uiEnsureQrPdf() : Promise.resolve(true);
    var langCode = String(cfg.lang || 'en').toLowerCase();
    var ensureRx = (langCode !== 'en' && typeof window.uiEnsureRxData === 'function') ? window.uiEnsureRxData().catch(function () { return false; }) : Promise.resolve(true);
    return Promise.all([ensurePdf, ensureRx]).then(function () {
      if (typeof window.uiBuildDocumentPdfBlob !== 'function' || typeof window.uiShareOrDownloadPdf !== 'function') {
        showToast('PDF sharing is still loading. Please try again in a moment.', 'error');
        return false;
      }
      var pName = cfg.patientName || 'Patient';
      var rows = Array.isArray(cfg.rows) ? cfg.rows : [];
      var lines = [
        'Patient: ' + pName + (cfg.fileNumber ? ('  |  File #: ' + cfg.fileNumber) : ''),
        'Date: ' + (cfg.date || new Date().toLocaleDateString('en-IN'))
      ];
      if (cfg.diagnosis) lines.push('Diagnosis: ' + cfg.diagnosis);
      if (cfg.followUpDate) lines.push('Follow-Up Date: ' + cfg.followUpDate);
      lines.push('');
      rows.forEach(function (r, idx) {
        var med = r.medicine || r.drugName || '';
        var dose = r.dosage || '';
        var dur = r.duration || '';
        var inst = r.instruction || r.instructions || '';
        lines.push((idx + 1) + '. ' + med + ' — ' + [dose, dur, inst].filter(Boolean).join(' · '));
        if (langCode !== 'en' && window.DentagramIndiaData && typeof window.DentagramIndiaData.formatDosageTranslation === 'function') {
          var tr = window.DentagramIndiaData.formatDosageTranslation({ medicine: med, dosage: dose, duration: dur, food: inst, lang: langCode });
          if (tr) lines.push('   ' + tr);
        }
      });
      var safeName = String(pName).replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'patient';
      var sigUrl = resolveDoctorSignatureUrl(doc);
      return window.uiBuildDocumentPdfBlob({
        title: 'PRESCRIPTION',
        subtitle: pName,
        clinic: doc,
        lines: lines,
        logoUrl: String(doc.clinicLogoUrl || '').trim(),
        signatureUrl: sigUrl
      }).then(function (blob) {
        return window.uiShareOrDownloadPdf(blob, 'Prescription_' + safeName + '.pdf', 'Prescription from ' + (doc.clinicName || 'our clinic') + ' for ' + pName);
      });
    }).catch(function (err) {
      showToast(formatFriendlyError(err, 'Could not generate prescription PDF.'), 'error');
      return false;
    });
  };

  window.uiShareInvoicePdf = function (opts) {
    var cfg = opts || {};
    var inv = cfg.invoice || cfg;
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var ensurePdf = typeof window.uiEnsureQrPdf === 'function' ? window.uiEnsureQrPdf() : Promise.resolve(true);
    return ensurePdf.then(function () {
      if (typeof window.uiBuildDocumentPdfBlob !== 'function' || typeof window.uiShareOrDownloadPdf !== 'function') {
        showToast('PDF sharing is still loading. Please try again in a moment.', 'error');
        return false;
      }
      var pName = inv.patientName || 'Patient';
      var totalAmt = Number(inv.amount || 0);
      var paidAmt = inv.paid !== undefined && inv.paid !== null && inv.paid !== '' ? Number(inv.paid || 0) : 0;
      var balAmt = (inv.balance !== undefined && inv.balance !== null && inv.balance !== '') ? Number(inv.balance || 0) : Math.max(0, totalAmt - paidAmt);
      var lines = [
        'Patient: ' + pName + (inv.patientFile ? ('  |  File #: ' + inv.patientFile) : ''),
        'Invoice #: ' + (inv.billNo || '—') + '  |  Date: ' + (inv.date || new Date().toLocaleDateString('en-IN'))
      ];
      if (inv.gstin) lines.push('GSTIN: ' + inv.gstin);
      lines.push('');
      var items = Array.isArray(inv.items) ? inv.items : [];
      if (items.length) {
        items.forEach(function (it, idx) {
          var net = Number(it.total != null ? it.total : Math.max(0, Number(it.cost || 0) - Number(it.discount || 0)));
          lines.push((idx + 1) + '. ' + (it.name || 'Procedure') + (it.teeth ? (' (#' + it.teeth + ')') : '') + ' — ' + formatMoney(net));
        });
      } else {
        lines.push('1. ' + (inv.title || 'Dental Treatment') + ' — ' + formatMoney(totalAmt));
      }
      lines.push('', 'Total: ' + formatMoney(totalAmt), 'Paid: ' + formatMoney(paidAmt), 'Balance Due: ' + formatMoney(balAmt));
      var upiId = String(inv.upiId || '').trim();
      var qrAmt = balAmt > 0 ? balAmt : (totalAmt > 0 ? totalAmt : 0);
      var qrText = (upiId && qrAmt > 0 && typeof window.uiBuildUpiUrl === 'function')
        ? window.uiBuildUpiUrl({ pa: upiId, pn: doc.clinicName || 'Dental Clinic', am: qrAmt, tn: inv.billNo || 'Dental Bill' })
        : '';
      if (upiId) lines.push('UPI ID: ' + upiId);
      var safeNo = String(inv.billNo || pName).replace(/[^a-z0-9]+/gi, '_').replace(/^_|_$/g, '') || 'invoice';
      var sigUrl = resolveDoctorSignatureUrl(doc);
      return window.uiBuildDocumentPdfBlob({
        title: inv.docType || 'CLINIC INVOICE',
        subtitle: (inv.billNo ? ('#' + inv.billNo + ' · ') : '') + pName,
        clinic: doc,
        lines: lines,
        qrText: qrText,
        logoUrl: String(doc.clinicLogoUrl || '').trim(),
        signatureUrl: sigUrl
      }).then(function (blob) {
        return window.uiShareOrDownloadPdf(blob, 'Invoice_' + safeNo + '.pdf', 'Invoice from ' + (doc.clinicName || 'our clinic') + ' for ' + pName);
      });
    }).catch(function (err) {
      showToast(formatFriendlyError(err, 'Could not generate invoice PDF.'), 'error');
      return false;
    });
  };
}

