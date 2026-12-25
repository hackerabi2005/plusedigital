(function () {
  'use strict';

  var ADULT_UPPER = ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'];
  var ADULT_LOWER = ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'];
  var PED_UPPER = ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'];
  var PED_LOWER = ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75'];

  function qsa(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }

  function activeChartEl() {
    var mode = (document.getElementById('selectChart') || {}).value || 'adult';
    if (mode === 'pediatric') return document.getElementById('desktopPediatricChart');
    if (mode === 'both') return document.getElementById('desktopBothDentalChart');
    return document.getElementById('desktopDentalChart');
  }

  var TOOTH_FALLBACK_SVG = "data:image/svg+xml;utf8,%3Csvg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 40 84%22%3E%3Crect x=%226%22 y=%228%22 width=%2228%22 height=%2268%22 rx=%2212%22 fill=%22%23eef4f3%22 stroke=%22%230b6466%22 stroke-width=%222%22/%3E%3C/svg%3E";

  function swapHtml(el, html) {
    if (!el) return;
    if (typeof window.uiSwapHtml === 'function') {
      window.uiSwapHtml(el, html);
    } else {
      el.innerHTML = html;
      if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(el);
    }
  }

  function getAssetHashSuffix() {
    var m = document.querySelector('meta[name="ui-asset-hash"]');
    var h = m && m.getAttribute('content') ? String(m.getAttribute('content')).trim() : '';
    return h ? ('?v=' + encodeURIComponent(h)) : '';
  }

  function renderToothRow(teeth, arch, folder, prefix) {
    var rowCls = 'ui-dc-tooth-row' + (teeth.length <= 10 ? ' ui-dc-tooth-row-ped' : '');
    var hashQs = getAssetHashSuffix();
    return '<div class="' + rowCls + '">' +
      teeth.map(function (t, idx) {
        var midCls = idx === (Math.floor(teeth.length / 2) - 1) ? ' ui-dc-mid-left' : '';
        return '<button type="button" id="' + prefix + t + '" data-tooth="' + t + '" class="tooth' + midCls + '" aria-pressed="false" aria-label="Tooth ' + t + '">' +
          '<span class="ui-dc-tooth-art ' + arch + '"><img src="/Content/images/dental/' + folder + '/' + t + '.svg' + hashQs + '" class="' + arch + '" width="38" height="82" loading="eager" decoding="sync" alt="" aria-hidden="true" data-ui-tooth-fallback="1"></span>' +
          '<span class="ui-dc-tooth-num tabular-nums">' + t + '</span>' +
        '</button>';
      }).join('') +
    '</div>';
  }

  var lastChartedEntries = [];
  var ALL_COND_CLASSES = [
    'ui-tooth-has-condition', 'ui-tooth-caries', 'ui-tooth-fracture', 'ui-tooth-mobility',
    'ui-tooth-rootstump', 'ui-tooth-missing', 'ui-tooth-abrasion', 'ui-tooth-attrition',
    'ui-tooth-impacted', 'ui-tooth-supraerupted',
    'ui-tooth-abscess', 'ui-tooth-rct', 'ui-tooth-crown', 'ui-tooth-dentin',
    'ui-tooth-extraction', 'ui-tooth-bleeding'
  ];

  function resolveConditionCssClass(rawCls, condText) {
    var rc = String(rawCls || '').toLowerCase();
    var txt = String(condText || '').toLowerCase();
    if (rc.indexOf('ui-tooth-') === 0 && rc !== 'ui-tooth-dentin') return rc;
    if (/abscess|periapical/.test(txt) || rc === 'cond-abscess') return 'ui-tooth-abscess';
    if (/mobility/.test(txt) || rc === 'cond-mobility') return 'ui-tooth-mobility';
    if (/root\s*stump/.test(txt) || rc === 'cond-rootstump') return 'ui-tooth-rootstump';
    if (/supra/.test(txt) || rc === 'cond-supraerupted') return 'ui-tooth-supraerupted';
    if (/abrasion/.test(txt) || rc === 'ui-tooth-abrasion') return 'ui-tooth-abrasion';
    if (/attrition/.test(txt) || rc === 'ui-tooth-attrition') return 'ui-tooth-attrition';
    if (rc === 'cond-caries' || /caries|decay/.test(txt)) return 'ui-tooth-caries';
    if (rc === 'cond-fracture' || /fracture/.test(txt)) return 'ui-tooth-fracture';
    if (rc === 'cond-missing' || /missing/.test(txt)) return 'ui-tooth-missing';
    if (rc === 'cond-impacted' || /impacted/.test(txt)) return 'ui-tooth-impacted';
    if (rc === 'cond-rct' || /rct|root\s*canal/.test(txt)) return 'ui-tooth-rct';
    if (rc === 'cond-crown' || rc === 'cond-implant' || /crown|implant/.test(txt)) return 'ui-tooth-crown';
    if (rc === 'cond-filled' || /fill/.test(txt)) return 'ui-tooth-dentin';
    return 'ui-tooth-caries';
  }

  function resolveConditionKey(condCls, condText) {
    var txt = String(condText || '').toLowerCase();
    var rc = String(condCls || '').toLowerCase();
    if (/abscess|periapical/.test(txt) || rc === 'ui-tooth-abscess') return 'abscess';
    if (/root\s*stump/.test(txt) || rc === 'ui-tooth-rootstump') return 'rootstump';
    if (/supra/.test(txt) || rc === 'ui-tooth-supraerupted') return 'supraerupted';
    if (/abrasion/.test(txt) || rc === 'ui-tooth-abrasion') return 'abrasion';
    if (/attrition/.test(txt) || rc === 'ui-tooth-attrition') return 'attrition';
    if (/mobility/.test(txt) || rc === 'ui-tooth-mobility') return 'mobility';
    if (/fracture/.test(txt) || rc === 'ui-tooth-fracture') return 'fracture';
    if (/missing/.test(txt) || rc === 'ui-tooth-missing') return 'missing';
    if (/impacted/.test(txt) || rc === 'ui-tooth-impacted') return 'impacted';
    if (/caries|decay/.test(txt) || rc === 'ui-tooth-caries') return 'caries';
    return 'caries';
  }

  function buildChartForMode(mode) {
    var adultEl = document.getElementById('desktopDentalChart');
    var pedEl = document.getElementById('desktopPediatricChart');
    var bothEl = document.getElementById('desktopBothDentalChart');
    if (adultEl) adultEl.innerHTML = mode === 'adult' ? (renderToothRow(ADULT_UPPER, 'upper', 'normal', 't-') + renderToothRow(ADULT_LOWER, 'lower', 'normal', 't-')) : '';
    if (pedEl) pedEl.innerHTML = mode === 'pediatric' ? (renderToothRow(PED_UPPER, 'upper', 'normal/pediatric', 'ped-') + renderToothRow(PED_LOWER, 'lower', 'normal/pediatric', 'ped-')) : '';
    if (bothEl) {
      bothEl.innerHTML = mode === 'both'
        ? (renderToothRow(ADULT_UPPER, 'upper', 'normal', 'ba-') +
           renderToothRow(PED_UPPER, 'upper', 'normal/pediatric', 'bp-') +
           renderToothRow(PED_LOWER, 'lower', 'normal/pediatric', 'bp-') +
           renderToothRow(ADULT_LOWER, 'lower', 'normal', 'ba-'))
        : '';
    }
  }

  function resolveConditionBadgeCode(condCls, condText) {
    var txt = String(condText || '').toLowerCase();
    if (/abscess|periapical/.test(txt) || condCls === 'ui-tooth-abscess') return 'PA';
    if (/root\s*stump/.test(txt) || condCls === 'ui-tooth-rootstump') return 'RS';
    if (/supra/.test(txt) || condCls === 'ui-tooth-supraerupted') return 'SE';
    if (/abrasion/.test(txt) || condCls === 'ui-tooth-abrasion') return 'AB';
    if (/attrition/.test(txt) || condCls === 'ui-tooth-attrition') return 'AT';
    if (/mobility/.test(txt) || condCls === 'ui-tooth-mobility') return 'M';
    if (/fracture/.test(txt) || condCls === 'ui-tooth-fracture') return 'F';
    if (/missing/.test(txt) || condCls === 'ui-tooth-missing') return 'X';
    if (/impacted/.test(txt) || condCls === 'ui-tooth-impacted') return 'I';
    if (/caries|decay/.test(txt) || condCls === 'ui-tooth-caries') return 'C';
    if (/rct|root\s*canal/.test(txt) || condCls === 'ui-tooth-rct') return 'RCT';
    if (/crown/.test(txt)) return 'CR';
    if (/implant/.test(txt)) return 'IM';
    if (/fill/.test(txt) || condCls === 'ui-tooth-dentin') return 'F';
    return 'C';
  }

  function applyChartedHighlights(chartedEntries) {
    var focusWrap = document.getElementById('dcChartFocusWrap');
    qsa('.tooth', focusWrap).forEach(function (el) {
      ALL_COND_CLASSES.forEach(function (cls) { el.classList.remove(cls); });
      var oldBadge = el.querySelector('.ui-tooth-badge');
      if (oldBadge) oldBadge.remove();
      var tn = el.getAttribute('data-tooth') || '';
      if (tn) el.setAttribute('aria-label', 'Tooth ' + tn);
      el.removeAttribute('data-cond-code');
    });
    var byTooth = {};
    (chartedEntries || []).forEach(function (entry) {
      var toothNum = typeof entry === 'string' ? entry : (entry && entry.tooth);
      var condCls = typeof entry === 'string' ? '' : (entry && entry.condCls);
      var condCode = typeof entry === 'string' ? '' : (entry && entry.condCode);
      var condLabel = typeof entry === 'string' ? '' : (entry && entry.condLabel);
      var condKey = typeof entry === 'string' ? '' : (entry && entry.condKey);
      if (!toothNum) return;
      if (!byTooth[toothNum]) byTooth[toothNum] = { classes: [], codes: [], labels: [], keys: [] };
      if (condCls && byTooth[toothNum].classes.indexOf(condCls) === -1) byTooth[toothNum].classes.push(condCls);
      if (condCode && byTooth[toothNum].codes.indexOf(condCode) === -1) byTooth[toothNum].codes.push(condCode);
      if (condLabel && byTooth[toothNum].labels.indexOf(condLabel) === -1) byTooth[toothNum].labels.push(condLabel);
      if (condKey && byTooth[toothNum].keys.indexOf(condKey) === -1) byTooth[toothNum].keys.push(condKey);
    });
    Object.keys(byTooth).forEach(function (toothNum) {
      var meta = byTooth[toothNum];
      qsa('.tooth[data-tooth="' + toothNum + '"]', focusWrap).forEach(function (tile) {
        tile.classList.add('ui-tooth-has-condition');
        meta.classes.forEach(function (cls) { tile.classList.add(cls); });
        if (meta.codes.length) {
          var badgeTxt = meta.codes.slice(0, 2).join('/');
          var primaryKey = meta.keys[0] || 'caries';
          var badge = document.createElement('span');
          badge.className = 'ui-tooth-badge ui-tooth-badge--' + primaryKey;
          badge.setAttribute('data-cond', primaryKey);
          badge.setAttribute('aria-hidden', 'true');
          badge.textContent = badgeTxt;
          tile.appendChild(badge);
          tile.setAttribute('data-cond-code', badgeTxt);
        }
        if (meta.labels.length) {
          tile.setAttribute('aria-label', 'Tooth ' + toothNum + ': ' + meta.labels.join(', '));
        }
      });
    });
  }

  function emitTeethSelected() {
    var selected = getSelectedTeeth();
    document.dispatchEvent(new CustomEvent('dentagram:teeth-selected', { detail: { teeth: selected } }));
  }

  function getSelectedTeeth() {
    var host = activeChartEl();
    if (!host) return [];
    var seen = {};
    var out = [];
    qsa('.tooth.selected', host).forEach(function (el) {
      var t = el.getAttribute('data-tooth');
      if (t && !seen[t]) { seen[t] = true; out.push(t); }
    });
    return out;
  }

  function updateSelectedBadge() {
    var badge = document.getElementById('dcSelectedTeethBadge');
    var stickyCnt = document.getElementById('dcStickySelCount');
    var selected = getSelectedTeeth();
    if (stickyCnt) stickyCnt.textContent = selected.length + ' sel:';
    if (!badge) return;
    if (!selected.length) {
      badge.textContent = '0 teeth selected';
      return;
    }
    if (window.pulseWasm && typeof window.pulseWasm.summarizeTeethMask === 'function') {
      var sum = window.pulseWasm.summarizeTeethMask(selected);
      var parts = [];
      if (sum.upper) parts.push(sum.upper + ' upper');
      if (sum.lower) parts.push(sum.lower + ' lower');
      badge.textContent = selected.length + ' selected' + (parts.length ? ' (' + parts.join(', ') + ')' : '') + ': ' + selected.join(', ');
    } else {
      badge.textContent = selected.length + ' selected: ' + selected.join(', ');
    }
  }

  function updateChartedBadge() {
    var cBadge = document.getElementById('dcChartedSummaryBadge');
    if (!cBadge) return;
    var teethList = lastChartedEntries.map(function (e) { return e.tooth; });
    if (window.pulseWasm && typeof window.pulseWasm.summarizeTeethMask === 'function' && teethList.length) {
      var s = window.pulseWasm.summarizeTeethMask(teethList);
      cBadge.textContent = s.total + ' charted (' + s.upper + 'U / ' + s.lower + 'L)';
    } else {
      cBadge.textContent = teethList.length ? (teethList.length + ' entries') : '0 charted';
    }
  }

  function refreshDentalConditionsTable() {
    var pid = (document.getElementById('patientID') || {}).value || '';
    if (!pid) return;
    fetch('/dental/getdentalconditions?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (!r.ok) throw new Error('Could not load dental conditions (HTTP ' + r.status + ').');
        return r.text();
      })
      .then(function (html) {
        var wrap = document.getElementById('detailConditionsWrap');
        if (wrap) swapHtml(wrap, html);

        var chartedEntries = [];
        if (wrap) {
          qsa('tbody tr', wrap).forEach(function (tr) {
            var dataTooth = tr.getAttribute('data-tooth') || '';
            var dataCondCls = tr.getAttribute('data-cond-cls') || '';
            var cells = tr.querySelectorAll('td');
            var toothText = dataTooth || (cells[0] ? cells[0].textContent : '');
            var condText = cells[1] ? cells[1].textContent.trim() : '';
            var resolvedCls = resolveConditionCssClass(dataCondCls, condText);
            var condCode = resolveConditionBadgeCode(resolvedCls, condText);
            var condKey = resolveConditionKey(resolvedCls, condText);
            var matches = String(toothText || '').match(/\d{2}/g) || [];
            matches.forEach(function (t) {
              chartedEntries.push({ tooth: t, condCls: resolvedCls, condCode: condCode, condKey: condKey, condLabel: condText });
            });
          });
        }
        lastChartedEntries = chartedEntries;
        window.__DC_CHARTED_ENTRIES__ = chartedEntries;
        applyChartedHighlights(chartedEntries);
        updateChartedBadge();
        document.dispatchEvent(new CustomEvent('dentagram:conditions-updated', { detail: { entries: chartedEntries } }));
      }).catch(function (err) {
        if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not refresh dental conditions.', 'error');
      });
  }

  function clearChartAlert() {
    var alertEl = document.getElementById('dcChartAlert');
    var wrap = document.getElementById('dcChartFocusWrap');
    if (alertEl) { alertEl.classList.add('d-none'); alertEl.textContent = ''; }
    if (wrap) wrap.classList.remove('border-danger');
  }

  function wireOdontogram() {
    var initMode = (document.getElementById('selectChart') || {}).value || 'adult';
    buildChartForMode(initMode);
    updateSelectedBadge();
    refreshDentalConditionsTable();
    if (window.pulseWasm && window.pulseWasm.ready) {
      window.pulseWasm.ready.then(function () {
        updateSelectedBadge();
        updateChartedBadge();
      });
    }

    var selChart = document.getElementById('dcChartTypeSelect');
    if (selChart) {
      selChart.addEventListener('change', function () {
        var mode = selChart.value || 'adult';
        var hid = document.getElementById('selectChart');
        if (hid) hid.value = mode;
        buildChartForMode(mode);
        document.getElementById('desktopDentalChart').classList.toggle('d-none', mode !== 'adult');
        document.getElementById('desktopPediatricChart').classList.toggle('d-none', mode !== 'pediatric');
        document.getElementById('desktopBothDentalChart').classList.toggle('d-none', mode !== 'both');
        applyChartedHighlights(lastChartedEntries);
        updateSelectedBadge();
      });
    }

    var quadToggle = document.getElementById('dcQuadrantToggleBtn');
    var focusWrap = document.getElementById('dcChartFocusWrap');
    if (quadToggle && focusWrap) {
      quadToggle.addEventListener('click', function () {
        var isGrid = focusWrap.classList.toggle('ui-dc-quadrant-mode');
        quadToggle.setAttribute('aria-pressed', isGrid ? 'true' : 'false');
        quadToggle.innerHTML = isGrid
          ? '<i class="fas fa-th mr-1" aria-hidden="true"></i>2x8 Grid'
          : '<i class="fas fa-arrows-alt-h mr-1" aria-hidden="true"></i>Scroll Arch';
      });
    }

    var quickExamForm = document.getElementById('dcQuickExamForm');
    var examDirty = false;
    var examSaveTimer = null;
    var examSaveInFlight = null;

    function autoGrowExamTextarea(ta) {
      if (!ta) return;
      ta.style.height = 'auto';
      ta.style.height = Math.max(44, Math.min(220, ta.scrollHeight)) + 'px';
    }

    function saveExamNotesNow(opts) {
      var isManual = Boolean(opts && opts.manual);
      var pid = (document.getElementById('patientID') || {}).value || '';
      if (!pid) return Promise.resolve(false);
      if (examSaveTimer) { clearTimeout(examSaveTimer); examSaveTimer = null; }
      var sb = document.getElementById('dcSaveExamBtn');
      var fb = document.getElementById('dcExamFeedback');
      var cc = ((document.getElementById('dcExamComplaint') || {}).value || '').trim();
      var oe = ((document.getElementById('dcExamFindings') || {}).value || '').trim();
      var dx = ((document.getElementById('dcExamDiagnosis') || {}).value || '').trim();
      var tp = ((document.getElementById('dcExamPlan') || {}).value || '').trim();
      if (!cc && !oe && !dx && !tp) {
        examDirty = false;
        if (isManual && fb) { fb.className = 'small text-danger'; fb.textContent = 'Enter at least one examination field before saving.'; }
        return Promise.resolve(false);
      }
      if (fb) { fb.className = 'small text-muted'; fb.textContent = 'Saving...'; }
      if (sb) sb.disabled = true;
      examDirty = false;
      var req = fetch('/patient/getclinicalexamination', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({
          patientId: pid,
          chiefComplaint: cc,
          oralExam: oe,
          diagnosis: dx,
          treatmentPlan: tp
        })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (wrap) {
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
          throw new Error((wrap.data && wrap.data.error) || 'Could not save examination notes.');
        }
        if (fb) { fb.className = 'small text-success font-weight-bold'; fb.textContent = 'Saved'; }
        if (window.dentagramSync) window.dentagramSync.notify('clinical');
        if (isManual && window.uiNotify) window.uiNotify('Clinical exam notes saved.', 'success');
        return true;
      }).catch(function (err) {
        examDirty = true;
        if (fb) { fb.className = 'small text-danger'; fb.textContent = (err && err.message) || 'Could not save examination notes.'; }
        return false;
      }).finally(function () {
        if (sb) sb.disabled = false;
        examSaveInFlight = null;
      });
      examSaveInFlight = req;
      return req;
    }

    window.dcFlushExamIfDirty = function () {
      if (examSaveTimer) { clearTimeout(examSaveTimer); examSaveTimer = null; }
      if (examSaveInFlight) return examSaveInFlight;
      if (examDirty) return saveExamNotesNow({ manual: false });
      return Promise.resolve(true);
    };

    if (quickExamForm) {
      qsa('.ui-dc-exam-textarea', quickExamForm).forEach(function (ta) {
        autoGrowExamTextarea(ta);
        ta.addEventListener('input', function () {
          autoGrowExamTextarea(ta);
          examDirty = true;
          var fb = document.getElementById('dcExamFeedback');
          if (fb) { fb.className = 'small text-muted'; fb.textContent = 'Unsaved changes...'; }
          if (examSaveTimer) clearTimeout(examSaveTimer);
          examSaveTimer = setTimeout(function () { saveExamNotesNow({ manual: false }); }, 800);
        });
        ta.addEventListener('blur', function () {
          if (examDirty) saveExamNotesNow({ manual: false });
        });
      });
      quickExamForm.addEventListener('submit', function (e) {
        e.preventDefault();
        saveExamNotesNow({ manual: true });
      });
    }

    var condWrap = document.getElementById('detailConditionsWrap');
    if (condWrap) {
      condWrap.addEventListener('htmx:afterSwap', function (e) {
        var p = e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath;
        if (p && p.indexOf('/dental/deletecondition') !== -1) {
          refreshDentalConditionsTable();
          if (window.dentagramSync) window.dentagramSync.notify('clinical');
        }
      });
      condWrap.addEventListener('click', function (e) {
        var delBtn = e.target && e.target.closest ? e.target.closest('.js-cond-delete') : null;
        if (!delBtn || delBtn.disabled || delBtn.hasAttribute('hx-post')) return;
        var condId = delBtn.getAttribute('data-cond-id') || (delBtn.closest('tr') && delBtn.closest('tr').getAttribute('data-cond-id')) || '';
        var pid = (document.getElementById('patientID') || {}).value || '';
        if (!condId || !pid) return;
        var doDel = function () {
          delBtn.disabled = true;
          fetch('/dental/deletecondition', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: condId, patientId: pid })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              throw new Error((wrap.data && wrap.data.error) || 'Could not delete condition.');
            }
            refreshDentalConditionsTable();
            if (window.dentagramSync) window.dentagramSync.notify('clinical');
            if (window.uiNotify) window.uiNotify('Dental condition removed.', 'success');
          }).catch(function (err) {
            delBtn.disabled = false;
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not delete condition.', 'error');
          });
        };
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Delete Dental Condition',
            message: 'Remove this charted condition from the patient record?',
            confirmLabel: 'Delete',
            danger: true
          }).then(function (ok) { if (ok) doDel(); });
        } else { doDel(); }
      });
    }

    if (focusWrap) {
      focusWrap.addEventListener('click', function (e) {
        var tile = e.target && e.target.closest ? e.target.closest('.tooth') : null;
        if (!tile) return;
        clearChartAlert();
        var on = tile.classList.toggle('selected');
        tile.setAttribute('aria-pressed', on ? 'true' : 'false');
        updateSelectedBadge();
        emitTeethSelected();
      });
      focusWrap.addEventListener('keydown', function (e) {
        var host = activeChartEl();
        var teeth = qsa('.tooth', host);
        var idx = teeth.indexOf(document.activeElement);
        if (idx === -1) return;
        if (e.key === 'ArrowRight' && idx + 1 < teeth.length) { e.preventDefault(); teeth[idx + 1].focus(); }
        else if (e.key === 'ArrowLeft' && idx - 1 >= 0) { e.preventDefault(); teeth[idx - 1].focus(); }
        else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          var half = Math.floor(teeth.length / 2);
          var nextIdx = e.key === 'ArrowDown' ? idx + half : idx - half;
          if (nextIdx >= 0 && nextIdx < teeth.length) { e.preventDefault(); teeth[nextIdx].focus(); }
        }
      });
    }

    document.getElementById('selectAll').addEventListener('click', function () {
      clearChartAlert();
      qsa('.tooth', activeChartEl()).forEach(function (el) { el.classList.add('selected'); el.setAttribute('aria-pressed', 'true'); });
      updateSelectedBadge();
      emitTeethSelected();
    });

    document.getElementById('clearSelection').addEventListener('click', function () {
      qsa('.tooth', document.getElementById('dcChartFocusWrap')).forEach(function (el) { el.classList.remove('selected'); el.setAttribute('aria-pressed', 'false'); });
      updateSelectedBadge();
      emitTeethSelected();
    });

    function handleConditionActionClick(e) {
      var btn = e.target && e.target.closest ? e.target.closest('.action') : null;
      if (!btn) return;
      var cid = btn.getAttribute('data-condition-id') || '1';
      var pid = (document.getElementById('patientID') || {}).value || '';
      var selected = getSelectedTeeth();

      function submitCondition() {
        fetch('/dental/patientdentaldetailconditions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({
            CreateDateTime: (document.getElementById('consultationDate') || {}).value || '',
            consultationID: (document.getElementById('consultationID') || {}).value || '',
            patientID: pid,
            dentalConditionID: cid,
            teethNumbers: selected.join(',')
          })
        }).then(function (r) {
          if (!r.ok) throw new Error('Could not save dental condition (HTTP ' + r.status + ').');
          qsa('.tooth', document.getElementById('dcChartFocusWrap')).forEach(function (el) { el.classList.remove('selected'); el.setAttribute('aria-pressed', 'false'); });
          updateSelectedBadge();
          emitTeethSelected();
          refreshDentalConditionsTable();
          var titleEl = btn.querySelector ? btn.querySelector('.title') : null;
          var condLabel = titleEl
            ? (titleEl.textContent || '').trim()
            : ((btn.textContent || '').replace(new RegExp('^' + String(btn.getAttribute('data-cond-code') || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '').trim() || 'Condition');
          if (cid !== '0' && typeof window.showToast === 'function') {
            window.showToast(condLabel + ' applied to tooth ' + selected.join(', ') + '.', {
              variant: 'success',
              actionLabel: 'Undo',
              durationMs: 6000,
              onAction: function () {
                fetch('/dental/patientdentaldetailconditions', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({
                    CreateDateTime: (document.getElementById('consultationDate') || {}).value || '',
                    consultationID: (document.getElementById('consultationID') || {}).value || '',
                    patientID: pid,
                    dentalConditionID: '0',
                    teethNumbers: selected.join(',')
                  })
                }).then(function (ur) {
                  if (!ur.ok) throw new Error('Could not undo dental condition.');
                  refreshDentalConditionsTable();
                }).catch(function (uErr) {
                  if (window.uiNotify) window.uiNotify((uErr && uErr.message) || 'Could not undo dental condition.', 'error');
                });
              }
            });
          } else if (window.uiNotify) {
            window.uiNotify(cid === '0' ? 'Dental conditions cleared.' : 'Condition recorded on tooth ' + selected.join(', ') + '.', 'success');
          }
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not save dental condition.', 'error');
        });
      }

      if (cid === '0') {
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Remove All Dental Conditions',
            message: 'Remove all charted dental conditions for this patient? This action cannot be undone.',
            confirmLabel: 'Remove All',
            danger: true
          }).then(function (ok) { if (ok) submitCondition(); });
        } else { submitCondition(); }
        return;
      }

      if (!selected.length) {
        var alertEl = document.getElementById('dcChartAlert');
        var msg = 'Select at least one tooth on the odontogram before applying a condition.';
        if (alertEl) { alertEl.textContent = msg; alertEl.classList.remove('d-none'); }
        if (focusWrap) focusWrap.classList.add('border-danger');
        var firstTooth = activeChartEl() && activeChartEl().querySelector('.tooth');
        if (firstTooth) firstTooth.focus();
        if (window.uiNotify) window.uiNotify(msg, 'error');
        return;
      }

      clearChartAlert();
      submitCondition();
    }

    document.getElementById('diseasebutton').addEventListener('click', handleConditionActionClick);
    var stickyBar = document.getElementById('dcMobileStickyCondBar');
    if (stickyBar) stickyBar.addEventListener('click', handleConditionActionClick);

    function openArchNotes(arch, opener) {
      var pid = (document.getElementById('patientID') || {}).value || '';
      var cid = (document.getElementById('consultationID') || {}).value || '';
      var endpoint = arch === 'Lower' ? '/dental/patientdentalnoteslower' : '/dental/patientdentalnotesupper';
      if (window.dcOpenClinicalDialog) {
        window.dcOpenClinicalDialog(arch + ' Arch Teeth Notes', endpoint + '?patientID=' + encodeURIComponent(pid) + '&consultationID=' + encodeURIComponent(cid), opener, getSelectedTeeth().join(', '));
      }
    }

    document.getElementById('teethNotesUpper').addEventListener('click', function (e) { openArchNotes('Upper', e.currentTarget); });
    document.getElementById('teethNotesLower').addEventListener('click', function (e) { openArchNotes('Lower', e.currentTarget); });
    document.getElementById('dcSaveAndContinue').addEventListener('click', function () {
      Promise.resolve(typeof window.dcFlushExamIfDirty === 'function' ? window.dcFlushExamIfDirty() : null).then(function () {
        var tab2 = document.getElementById('tab2');
        if (tab2) { tab2.click(); tab2.focus(); }
        if (window.uiNotify) window.uiNotify('Proceeding to Procedures.', 'success');
      });
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireOdontogram);
  else wireOdontogram();
})();
