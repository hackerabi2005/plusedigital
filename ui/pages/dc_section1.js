(function () {
  'use strict';

  var ADULT_UPPER = ['18', '17', '16', '15', '14', '13', '12', '11', '21', '22', '23', '24', '25', '26', '27', '28'];
  var ADULT_LOWER = ['48', '47', '46', '45', '44', '43', '42', '41', '31', '32', '33', '34', '35', '36', '37', '38'];
  var PED_UPPER = ['55', '54', '53', '52', '51', '61', '62', '63', '64', '65'];
  var PED_LOWER = ['85', '84', '83', '82', '81', '71', '72', '73', '74', '75'];

  var FDI_TOOTH_NAMES = {
    '18': 'Upper Right Third Molar', '17': 'Upper Right Second Molar', '16': 'Upper Right First Molar',
    '15': 'Upper Right Second Premolar', '14': 'Upper Right First Premolar', '13': 'Upper Right Canine',
    '12': 'Upper Right Lateral Incisor', '11': 'Upper Right Central Incisor',
    '21': 'Upper Left Central Incisor', '22': 'Upper Left Lateral Incisor', '23': 'Upper Left Canine',
    '24': 'Upper Left First Premolar', '25': 'Upper Left Second Premolar', '26': 'Upper Left First Molar',
    '27': 'Upper Left Second Molar', '28': 'Upper Left Third Molar',
    '48': 'Lower Right Third Molar', '47': 'Lower Right Second Molar', '46': 'Lower Right First Molar',
    '45': 'Lower Right Second Premolar', '44': 'Lower Right First Premolar', '43': 'Lower Right Canine',
    '42': 'Lower Right Lateral Incisor', '41': 'Lower Right Central Incisor',
    '31': 'Lower Left Central Incisor', '32': 'Lower Left Lateral Incisor', '33': 'Lower Left Canine',
    '34': 'Lower Left First Premolar', '35': 'Lower Left Second Premolar', '36': 'Lower Left First Molar',
    '37': 'Lower Left Second Molar', '38': 'Lower Left Third Molar',
    '55': 'Upper Right Primary Second Molar', '54': 'Upper Right Primary First Molar', '53': 'Upper Right Primary Canine',
    '52': 'Upper Right Primary Lateral Incisor', '51': 'Upper Right Primary Central Incisor',
    '61': 'Upper Left Primary Central Incisor', '62': 'Upper Left Primary Lateral Incisor', '63': 'Upper Left Primary Canine',
    '64': 'Upper Left Primary First Molar', '65': 'Upper Left Primary Second Molar',
    '85': 'Lower Right Primary Second Molar', '84': 'Lower Right Primary First Molar', '83': 'Lower Right Primary Canine',
    '82': 'Lower Right Primary Lateral Incisor', '81': 'Lower Right Primary Central Incisor',
    '71': 'Lower Left Primary Central Incisor', '72': 'Lower Left Primary Lateral Incisor', '73': 'Lower Left Primary Canine',
    '74': 'Lower Left Primary First Molar', '75': 'Lower Left Primary Second Molar'
  };

  var COND_DEFAULT_PROCS = {
    C: ['Composite Filling', 'Root Canal Therapy'],
    F: ['Composite Build-Up', 'Zirconia Crown'],
    M: ['Scaling & Splinting', 'Extraction'],
    RS: ['Extraction'],
    AB: ['Cervical GIC Filling'],
    AT: ['Occlusal Guard', 'Composite Build-Up'],
    I: ['Surgical Extraction', 'Extraction'],
    SE: ['Occlusal Adjustment'],
    PA: ['Root Canal Therapy', 'Abscess Drainage']
  };

  var DENTAL_CONDITION_OPTIONS = [
    { id: '1', name: 'Dental Caries' },
    { id: '2', name: 'Fracture' },
    { id: '3', name: 'Mobility' },
    { id: '4', name: 'Root Stump' },
    { id: '5', name: 'Missing Tooth' },
    { id: '6', name: 'Abrasion' },
    { id: '7', name: 'Attrition' },
    { id: '8', name: 'Impacted' },
    { id: '9', name: 'Supra Erupted' },
    { id: '10', name: 'Periapical Abscess' },
    { id: '11', name: 'Filled' },
    { id: '12', name: 'RCT' },
    { id: '13', name: 'Crown' },
    { id: '14', name: 'Implant' }
  ];

  var SURFACE_ORDER = ['M', 'O', 'D', 'B', 'L', 'I'];
  var SURFACE_NAMES = { M: 'Mesial', O: 'Occlusal', D: 'Distal', B: 'Buccal', L: 'Lingual', I: 'Incisal' };

  function normalizeSurfaces(raw) {
    var s = Array.isArray(raw) ? raw.join('') : String(raw || '');
    var up = s.toUpperCase();
    return SURFACE_ORDER.filter(function (ch) { return up.indexOf(ch) !== -1; }).join('');
  }

  function buildSurfaceButtonsHtml(selectedStr, btnCls) {
    var active = normalizeSurfaces(selectedStr);
    return SURFACE_ORDER.map(function (ch) {
      var isOn = active.indexOf(ch) !== -1;
      return '<button type="button" class="btn btn-xs btn-outline-secondary ui-dc-surf-btn ' + btnCls + (isOn ? ' active' : '') + '" data-surface="' + ch + '" aria-pressed="' + (isOn ? 'true' : 'false') + '" title="' + SURFACE_NAMES[ch] + '">' + ch + '</button>';
    }).join('');
  }

  function getSelectedSurfaces() {
    var host = document.getElementById('dcSurfaceSelector');
    if (!host) return '';
    var picked = qsa('.js-dc-surf-btn.active', host).map(function (b) { return b.getAttribute('data-surface') || ''; });
    return normalizeSurfaces(picked);
  }

  function clearSelectedSurfaces() {
    var host = document.getElementById('dcSurfaceSelector');
    if (!host) return;
    qsa('.js-dc-surf-btn', host).forEach(function (b) {
      b.classList.remove('active');
      b.setAttribute('aria-pressed', 'false');
    });
  }

  function escHtml(s) {
    return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function formatToothAriaLabel(t, labels) {
    var name = FDI_TOOTH_NAMES[String(t)] || '';
    var base = 'Tooth ' + t + (name ? (' \u2014 ' + name) : '');
    if (labels && labels.length) return base + ': ' + labels.join(', ');
    return base;
  }

  function formatMoney(n) {
    if (window.dentagramCurrency && typeof window.dentagramCurrency.formatMoney === 'function') {
      return window.dentagramCurrency.formatMoney(n);
    }
    var sym = (document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currencySymbol) || '\u20B9';
    var num = Number(n);
    if (!Number.isFinite(num)) return sym + '0';
    return sym + num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
  }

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
        var label = escHtml(formatToothAriaLabel(t));
        return '<button type="button" id="' + prefix + t + '" data-tooth="' + t + '" class="tooth' + midCls + '" aria-pressed="false" aria-label="' + label + '" title="' + label + '">' +
          '<span class="ui-dc-tooth-art ' + arch + '"><img src="/Content/images/dental/' + folder + '/' + t + '.svg' + hashQs + '" class="' + arch + '" width="44" height="96" loading="eager" decoding="sync" alt="" aria-hidden="true" data-ui-tooth-fallback="1"></span>' +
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
    'ui-tooth-abscess', 'ui-tooth-rct', 'ui-tooth-crown', 'ui-tooth-implant', 'ui-tooth-dentin',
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
    if (rc === 'cond-implant' || /implant/.test(txt)) return 'ui-tooth-implant';
    if (rc === 'cond-crown' || /crown/.test(txt)) return 'ui-tooth-crown';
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
    if (/rct|root\s*canal/.test(txt) || rc === 'ui-tooth-rct') return 'rct';
    if (/implant/.test(txt) || rc === 'ui-tooth-implant') return 'implant';
    if (/crown/.test(txt) || rc === 'ui-tooth-crown') return 'crown';
    if (/fill/.test(txt) || rc === 'ui-tooth-dentin') return 'filled';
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
    if (/crown/.test(txt) || condCls === 'ui-tooth-crown') return 'CR';
    if (/implant/.test(txt) || condCls === 'ui-tooth-implant') return 'IM';
    if (/fill/.test(txt) || condCls === 'ui-tooth-dentin') return 'FL';
    return 'C';
  }

  function applyChartedHighlights(chartedEntries) {
    var focusWrap = document.getElementById('dcChartFocusWrap');
    qsa('.tooth', focusWrap).forEach(function (el) {
      ALL_COND_CLASSES.forEach(function (cls) { el.classList.remove(cls); });
      var oldBadge = el.querySelector('.ui-tooth-badge');
      if (oldBadge) oldBadge.remove();
      var tn = el.getAttribute('data-tooth') || '';
      if (tn) {
        var baseLabel = formatToothAriaLabel(tn);
        el.setAttribute('aria-label', baseLabel);
        el.setAttribute('title', baseLabel);
      }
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
          var fullLabel = formatToothAriaLabel(toothNum, meta.labels);
          tile.setAttribute('aria-label', fullLabel);
          tile.setAttribute('title', fullLabel);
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
    if (stickyCnt) stickyCnt.textContent = selected.length + ' selected';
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
            var dataSurfaces = normalizeSurfaces(tr.getAttribute('data-surfaces') || '');
            var dataCondCls = tr.getAttribute('data-cond-cls') || '';
            var cells = tr.querySelectorAll('td');
            var toothText = dataTooth || (cells[0] ? cells[0].textContent : '');
            var condText = cells[1] ? cells[1].textContent.trim() : '';
            var resolvedCls = resolveConditionCssClass(dataCondCls, condText);
            var condCode = resolveConditionBadgeCode(resolvedCls, condText);
            var condKey = resolveConditionKey(resolvedCls, condText);
            var fullCondLabel = (dataSurfaces ? (dataSurfaces + ' ') : '') + condText;
            var matches = String(toothText || '').match(/\d{2}/g) || [];
            matches.forEach(function (t) {
              chartedEntries.push({ tooth: t, surfaces: dataSurfaces, condCls: resolvedCls, condCode: condCode, condKey: condKey, condLabel: fullCondLabel });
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
          ? '<i class="fas fa-th mr-1" aria-hidden="true"></i>Wrap Arch'
          : '<i class="fas fa-arrows-alt-h mr-1" aria-hidden="true"></i>Scroll Arch';
      });
    }

    var quickExamForm = document.getElementById('dcQuickExamForm');
    var examDirty = false;
    var examSaveTimer = null;
    var examSaveInFlight = null;
    var activeExamId = ((document.getElementById('dcExamId') || {}).value || '').trim();
    var activeExamLocked = false;
    var examHydratePromise = Promise.resolve();

    function setActiveExamId(id) {
      activeExamId = String(id || '').trim();
      var hid = document.getElementById('dcExamId');
      if (hid) hid.value = activeExamId;
    }

    function renderAddendums(list) {
      var ul = document.getElementById('dcAddendumList');
      if (!ul) return;
      var arr = Array.isArray(list) ? list : [];
      var filtered = activeExamId ? arr.filter(function (a) { return !a.examId || String(a.examId) === activeExamId; }) : arr;
      ul.innerHTML = filtered.length
        ? filtered.map(function (a) {
            var ts = String(a.createdAt || '').slice(0, 16).replace('T', ' ');
            return '<li class="py-1 border-bottom"><strong>' + escHtml(a.authorName || 'Doctor') + '</strong> <span class="text-muted tabular-nums">(' + escHtml(ts) + ')</span>: ' + escHtml(a.noteText || '') + '</li>';
          }).join('')
        : '<li class="text-muted">No addendums yet.</li>';
    }

    function applyExamLockUi(isLocked, lockReason) {
      activeExamLocked = Boolean(isLocked);
      var badge = document.getElementById('dcExamLockBadge');
      var lockBtn = document.getElementById('dcLockExamBtn');
      var saveBtn = document.getElementById('dcSaveExamBtn');
      var addWrap = document.getElementById('dcAddendumWrap');
      if (badge) {
        badge.classList.toggle('d-none', !activeExamLocked);
        badge.title = lockReason === 'age_48h' ? 'Automatically locked after 48 hours' : 'Locked for medico-legal integrity';
      }
      if (lockBtn) lockBtn.classList.toggle('d-none', activeExamLocked || !activeExamId);
      if (saveBtn) saveBtn.disabled = activeExamLocked;
      if (addWrap) addWrap.classList.toggle('d-none', !activeExamId && !activeExamLocked);
      if (quickExamForm) {
        qsa('.ui-dc-exam-textarea', quickExamForm).forEach(function (ta) {
          ta.readOnly = activeExamLocked;
        });
      }
    }

    function renderSoapMacros() {
      var host = document.getElementById('dcSoapMacroChips');
      if (!host) return;
      var macros = (window.DentagramIndiaData && Array.isArray(window.DentagramIndiaData.SOAP_MACROS))
        ? window.DentagramIndiaData.SOAP_MACROS
        : [];
      if (!macros.length) {
        host.classList.remove('d-none');
        host.innerHTML = '<button type="button" class="btn btn-xs btn-outline-secondary ui-soap-macro-chip js-dc-load-macros"><i class="fas fa-magic mr-1" aria-hidden="true"></i>SOAP Templates</button>';
        if (!host.dataset.loadBound) {
          host.dataset.loadBound = '1';
          host.addEventListener('click', function (ev) {
            var btn = ev.target && ev.target.closest ? ev.target.closest('.js-dc-load-macros') : null;
            if (!btn || typeof window.uiEnsureRxData !== 'function') return;
            btn.disabled = true;
            btn.textContent = 'Loading…';
            window.uiEnsureRxData()
              .then(function () { renderSoapMacros(); })
              .catch(function () {
                btn.disabled = false;
                btn.textContent = 'SOAP Templates';
              });
          });
        }
        return;
      }
      host.classList.remove('d-none');
      host.innerHTML = '<span class="small text-muted mr-1">Templates:</span>' + macros.map(function (m, idx) {
        return '<button type="button" class="btn btn-xs btn-outline-secondary ui-soap-macro-chip js-dc-soap-macro" data-macro-idx="' + idx + '">' + escHtml(m.label || m.name || 'Template') + '</button>';
      }).join('');
      if (!host.dataset.macrosBound) {
        host.dataset.macrosBound = '1';
        host.addEventListener('click', function (ev) {
          var chip = ev.target && ev.target.closest ? ev.target.closest('.js-dc-soap-macro') : null;
          if (!chip || activeExamLocked) return;
          var list = (window.DentagramIndiaData && Array.isArray(window.DentagramIndiaData.SOAP_MACROS)) ? window.DentagramIndiaData.SOAP_MACROS : [];
          var m = list[Number(chip.getAttribute('data-macro-idx'))];
          if (!m) return;
          var teeth = getSelectedTeeth();
          var tTag = teeth.length ? (' #' + teeth.join(', #')) : '';
          var fields = [
            ['dcExamComplaint', m.chiefComplaint || m.complaint || m.s || ''],
            ['dcExamFindings', m.oralExam || m.findings || m.o || ''],
            ['dcExamDiagnosis', m.diagnosis || m.a || ''],
            ['dcExamPlan', m.treatmentPlan || m.plan || m.p || '']
          ];
          fields.forEach(function (pair) {
            var el = document.getElementById(pair[0]);
            if (!el || !pair[1]) return;
            el.value = String(pair[1]).replace(/\{tooth\}|\{teeth\}/gi, tTag.trim() || '#');
            autoGrowExamTextarea(el);
          });
          examDirty = true;
          saveExamNotesNow({ manual: true });
        });
      }
    }

    function formatSavedClock() {
      try {
        return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
      } catch (_e) {
        return '';
      }
    }

    function autoGrowExamTextarea(ta) {
      if (!ta) return;
      ta.style.height = 'auto';
      ta.style.height = Math.max(44, Math.min(220, ta.scrollHeight)) + 'px';
    }

    function hydrateCurrentExam() {
      var pid = (document.getElementById('patientID') || {}).value || '';
      if (!pid || !quickExamForm) return Promise.resolve();
      var p = fetch('/dental/clinicalexam?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), {
        headers: { 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store'
      }).then(function (r) {
        if (!r.ok) return null;
        return r.json().catch(function () { return null; });
      }).then(function (data) {
        var exam = data && data.exam;
        if (!exam || !exam.id) {
          renderAddendums((data && data.addendums) || []);
          applyExamLockUi(false, '');
          return;
        }
        if (!activeExamId) setActiveExamId(exam.id);
        renderAddendums((data && data.addendums) || []);
        applyExamLockUi(Boolean(exam.isLocked), exam.lockReason || '');
        if (examDirty) return;
        var map = [
          ['dcExamComplaint', exam.chiefComplaint],
          ['dcExamFindings', exam.oralExam],
          ['dcExamDiagnosis', exam.diagnosis],
          ['dcExamPlan', exam.treatmentPlan]
        ];
        var anyFilled = false;
        map.forEach(function (pair) {
          var el = document.getElementById(pair[0]);
          if (!el) return;
          if (!String(el.value || '').trim() && pair[1]) {
            el.value = String(pair[1]);
            autoGrowExamTextarea(el);
            anyFilled = true;
          }
        });
        var fb = document.getElementById('dcExamFeedback');
        if (fb && (anyFilled || activeExamId)) {
          fb.className = 'small text-success font-weight-bold';
          fb.textContent = exam.date ? ('Saved · ' + exam.date) : 'Saved';
        }
      }).catch(function () {});
      examHydratePromise = p;
      return p;
    }

    function saveExamNotesNow(opts) {
      var isManual = Boolean(opts && opts.manual);
      var pid = (document.getElementById('patientID') || {}).value || '';
      if (!pid || activeExamLocked) return Promise.resolve(false);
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

      var prev = examSaveInFlight || examHydratePromise || Promise.resolve();
      var req = prev.catch(function () {}).then(function () {
        var payload = {
          patientId: pid,
          chiefComplaint: ((document.getElementById('dcExamComplaint') || {}).value || '').trim(),
          oralExam: ((document.getElementById('dcExamFindings') || {}).value || '').trim(),
          diagnosis: ((document.getElementById('dcExamDiagnosis') || {}).value || '').trim(),
          treatmentPlan: ((document.getElementById('dcExamPlan') || {}).value || '').trim()
        };
        if (activeExamId) payload.examId = activeExamId;
        return fetch('/dental/clinicalexam', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify(payload)
        });
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d, hdrId: r.headers && r.headers.get ? r.headers.get('X-Exam-Id') : '' }; });
      }).then(function (wrap) {
        if (wrap.data && wrap.data.locked) {
          applyExamLockUi(true, wrap.data.lockReason || 'age_48h');
        }
        if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
          throw new Error((wrap.data && wrap.data.error) || 'Could not save examination notes.');
        }
        var returnedId = (wrap.data && (wrap.data.examId || (wrap.data.exam && wrap.data.exam.id))) || wrap.hdrId || '';
        if (returnedId) setActiveExamId(returnedId);
        applyExamLockUi(Boolean(wrap.data && wrap.data.exam && wrap.data.exam.isLocked), (wrap.data && wrap.data.exam && wrap.data.exam.lockReason) || '');
        var stamp = formatSavedClock();
        if (fb) { fb.className = 'small text-success font-weight-bold'; fb.textContent = stamp ? ('Saved · ' + stamp) : 'Saved'; }
        if (window.dentagramSync) window.dentagramSync.notify('clinical');
        if (isManual && window.uiNotify) window.uiNotify('Clinical exam notes saved.', 'success');
        return true;
      }).catch(function (err) {
        examDirty = true;
        if (fb) { fb.className = 'small text-danger'; fb.textContent = (err && err.message) || 'Could not save examination notes.'; }
        return false;
      }).finally(function () {
        if (sb) sb.disabled = false;
        if (examSaveInFlight === req) examSaveInFlight = null;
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
      renderSoapMacros();
      hydrateCurrentExam();
      var lockExamBtn = document.getElementById('dcLockExamBtn');
      if (lockExamBtn) {
        lockExamBtn.addEventListener('click', function () {
          var pid = (document.getElementById('patientID') || {}).value || '';
          if (!pid || !activeExamId) return;
          var doLock = function () {
            lockExamBtn.disabled = true;
            fetch('/dental/note/lock', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
              credentials: 'same-origin',
              body: JSON.stringify({ examId: activeExamId, patientId: pid })
            }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
              .then(function (wrap) {
                if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not lock note.');
                applyExamLockUi(true, 'manual');
                if (window.uiNotify) window.uiNotify('Clinical note locked. Future edits use addendums.', 'success');
              })
              .catch(function (err) {
                lockExamBtn.disabled = false;
                if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not lock note.', 'error');
              });
          };
          if (typeof window.uiConfirm === 'function') {
            window.uiConfirm({ title: 'Lock Clinical Note', message: 'Lock this clinical note for medico-legal integrity? Locked notes cannot be edited directly; future changes are added as timestamped addendums.', confirmLabel: 'Lock Note', danger: false }).then(function (ok) { if (ok) doLock(); });
          } else { doLock(); }
        });
      }
      var addBtn = document.getElementById('dcAddendumSaveBtn');
      if (addBtn) {
        addBtn.addEventListener('click', function () {
          var pid = (document.getElementById('patientID') || {}).value || '';
          var inp = document.getElementById('dcAddendumInput');
          var txt = String((inp && inp.value) || '').trim();
          if (!pid || !txt) { if (window.uiNotify) window.uiNotify('Enter addendum text first.', 'error'); return; }
          addBtn.disabled = true;
          fetch('/dental/addendum/save', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            body: JSON.stringify({ patientId: pid, examId: activeExamId, noteText: txt })
          }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
            .then(function (wrap) {
              if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not save addendum.');
              if (inp) inp.value = '';
              renderAddendums(wrap.data.addendums || []);
              if (window.uiNotify) window.uiNotify('Timestamped addendum added.', 'success');
            })
            .catch(function (err) {
              if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not save addendum.', 'error');
            })
            .finally(function () { addBtn.disabled = false; });
        });
      }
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

      var SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
      var voiceBtns = qsa('.js-dc-voice-btn', quickExamForm);
      if (SpeechRec && voiceBtns.length) {
        var activeRec = null;
        var activeBtn = null;

        function resetVoiceUi() {
          if (activeBtn) {
            activeBtn.classList.remove('btn-danger', 'is-listening');
            activeBtn.classList.add('btn-outline-secondary');
            activeBtn.setAttribute('aria-pressed', 'false');
            activeBtn.innerHTML = '<i class="fas fa-microphone" aria-hidden="true"></i>';
          }
          activeBtn = null;
          activeRec = null;
        }

        function stopActiveVoice() {
          if (activeRec) {
            try { activeRec.stop(); } catch (_e) {}
          }
          resetVoiceUi();
        }

        voiceBtns.forEach(function (vBtn) {
          vBtn.classList.remove('d-none');
          vBtn.addEventListener('click', function () {
            var targetId = vBtn.getAttribute('data-voice-target') || '';
            var ta = targetId ? document.getElementById(targetId) : null;
            if (!ta) return;
            if (activeBtn === vBtn) {
              stopActiveVoice();
              return;
            }
            stopActiveVoice();
            var rec;
            try {
              rec = new SpeechRec();
            } catch (_e) {
              if (window.uiNotify) window.uiNotify('Voice dictation could not be started in this browser.', 'error');
              return;
            }
            rec.lang = (document.documentElement && document.documentElement.lang) || navigator.language || 'en-IN';
            rec.continuous = true;
            rec.interimResults = true;
            var fb = document.getElementById('dcExamFeedback');
            activeRec = rec;
            activeBtn = vBtn;
            vBtn.classList.remove('btn-outline-secondary');
            vBtn.classList.add('btn-danger', 'is-listening');
            vBtn.setAttribute('aria-pressed', 'true');
            vBtn.innerHTML = '<i class="fas fa-stop" aria-hidden="true"></i>';
            if (fb) { fb.className = 'small text-danger'; fb.textContent = 'Listening...'; }
            ta.focus();

            rec.onresult = function (ev) {
              var finalTxt = '';
              var interimTxt = '';
              for (var i = ev.resultIndex; i < ev.results.length; i++) {
                var chunk = ev.results[i] && ev.results[i][0] ? String(ev.results[i][0].transcript || '') : '';
                if (ev.results[i].isFinal) finalTxt += chunk;
                else interimTxt += chunk;
              }
              if (finalTxt.trim()) {
                var cur = String(ta.value || '');
                var sep = cur && !/\s$/.test(cur) ? ' ' : '';
                ta.value = cur + sep + finalTxt.trim();
                ta.dispatchEvent(new Event('input', { bubbles: true }));
              } else if (fb && interimTxt.trim()) {
                fb.className = 'small text-muted';
                fb.textContent = interimTxt.trim().slice(0, 60) + '...';
              }
            };
            rec.onerror = function (ev) {
              var code = ev && ev.error ? String(ev.error) : 'error';
              if (code !== 'aborted' && fb) {
                fb.className = 'small text-danger';
                fb.textContent = code === 'not-allowed' ? 'Microphone access blocked' : 'Voice dictation unavailable';
              }
              resetVoiceUi();
            };
            rec.onend = function () {
              if (activeRec === rec) {
                resetVoiceUi();
                if (fb && fb.textContent === 'Listening...') {
                  fb.className = 'small text-muted';
                  fb.textContent = examDirty ? 'Unsaved changes...' : 'Auto-saves';
                }
              }
            };
            try {
              rec.start();
            } catch (_e) {
              resetVoiceUi();
              if (window.uiNotify) window.uiNotify('Could not access microphone.', 'error');
            }
          });
        });

        window.addEventListener('pagehide', stopActiveVoice);
      }
    }

    function highlightConditionRowsForTeeth(teethList) {
      var wrap = document.getElementById('detailConditionsWrap');
      if (!wrap) return;
      var set = {};
      (teethList || []).forEach(function (t) { set[String(t)] = true; });
      qsa('tbody tr[data-tooth]', wrap).forEach(function (tr) {
        var teeth = String(tr.getAttribute('data-tooth') || '').match(/\d{2}/g) || [];
        var matched = teeth.some(function (t) { return Boolean(set[t]); });
        tr.classList.toggle('ui-cond-row-highlight', matched);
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
        var editBtn = e.target && e.target.closest ? e.target.closest('.js-cond-edit') : null;
        if (editBtn) {
          var condIdE = editBtn.getAttribute('data-cond-id') || (editBtn.closest('tr') && editBtn.closest('tr').getAttribute('data-cond-id')) || '';
          var pidE = editBtn.getAttribute('data-patient-id') || (document.getElementById('patientID') || {}).value || '';
          var curTooth = editBtn.getAttribute('data-tooth') || '';
          var curSurfaces = normalizeSurfaces(editBtn.getAttribute('data-surfaces') || '');
          var curCondId = editBtn.getAttribute('data-condition-id') || '';
          var curCondName = editBtn.getAttribute('data-condition-name') || '';
          var edHost = condWrap.querySelector('.js-cond-inline-editor');
          if (!condIdE || !pidE || !edHost) return;
          var matchedOpt = DENTAL_CONDITION_OPTIONS.find(function (o) {
            return (curCondId && o.id === String(curCondId)) || (curCondName && o.name.toLowerCase() === curCondName.toLowerCase());
          });
          var selectedOptId = matchedOpt ? matchedOpt.id : '1';
          var optsHtml = DENTAL_CONDITION_OPTIONS.map(function (o) {
            return '<option value="' + escHtml(o.id) + '"' + (o.id === selectedOptId ? ' selected' : '') + '>' + escHtml(o.name) + '</option>';
          }).join('');
          edHost.classList.remove('ui-d-none');
          swapHtml(edHost,
            '<div class="p-2 rounded border ui-bg-subtle">' +
              '<div class="small font-weight-bold mb-2">Edit Recorded Tooth Condition</div>' +
              '<div class="form-row align-items-end">' +
                '<div class="col-12 col-sm-4 mb-2 mb-sm-0">' +
                  '<label class="small text-muted mb-1" for="dcEditCondTooth">Tooth # (FDI)</label>' +
                  '<input id="dcEditCondTooth" type="text" class="form-control form-control-sm tabular-nums js-ce-tooth" value="' + escHtml(curTooth) + '" placeholder="e.g. 16" maxlength="40" required>' +
                '</div>' +
                '<div class="col-12 col-sm-5 mb-2 mb-sm-0">' +
                  '<label class="small text-muted mb-1" for="dcEditCondType">Dental Condition</label>' +
                  '<select id="dcEditCondType" class="form-control form-control-sm js-ce-cond">' + optsHtml + '</select>' +
                '</div>' +
                '<div class="col-12 col-sm-3 d-flex justify-content-end ui-gap-1">' +
                  '<button type="button" class="btn btn-xs btn-outline-secondary js-ce-cancel">Cancel</button>' +
                  '<button type="button" class="btn btn-xs btn-primary js-ce-save">Save</button>' +
                '</div>' +
              '</div>' +
              '<div class="d-flex flex-wrap align-items-center ui-gap-1 mt-2" role="group" aria-label="Edit tooth surfaces">' +
                '<span class="small text-muted mr-1">Surface:</span>' +
                buildSurfaceButtonsHtml(curSurfaces, 'js-ce-surf') +
              '</div>' +
            '</div>'
          );
          var tInp = edHost.querySelector('.js-ce-tooth');
          var cSel = edHost.querySelector('.js-ce-cond');
          var cancelBtn = edHost.querySelector('.js-ce-cancel');
          var saveBtn = edHost.querySelector('.js-ce-save');
          qsa('.js-ce-surf', edHost).forEach(function (sb) {
            sb.addEventListener('click', function () {
              var next = sb.classList.toggle('active');
              sb.setAttribute('aria-pressed', next ? 'true' : 'false');
            });
          });
          if (tInp && typeof tInp.focus === 'function') tInp.focus();
          if (cancelBtn) {
            cancelBtn.addEventListener('click', function () {
              edHost.classList.add('ui-d-none');
              edHost.innerHTML = '';
            });
          }
          if (saveBtn) {
            saveBtn.addEventListener('click', function () {
              var nextTooth = String((tInp && tInp.value) || '').trim();
              if (!nextTooth) {
                if (window.uiNotify) window.uiNotify('Tooth number is required.', 'error');
                if (tInp) tInp.focus();
                return;
              }
              var nextCondId = String((cSel && cSel.value) || '1');
              var chosenOpt = DENTAL_CONDITION_OPTIONS.find(function (o) { return o.id === nextCondId; });
              var nextCondName = chosenOpt ? chosenOpt.name : 'Dental Caries';
              var nextSurfaces = normalizeSurfaces(qsa('.js-ce-surf.active', edHost).map(function (b) { return b.getAttribute('data-surface') || ''; }));
              saveBtn.disabled = true;
              fetch('/dental/updatecondition', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                cache: 'no-store',
                body: JSON.stringify({
                  id: condIdE,
                  patientId: pidE,
                  teeth: nextTooth,
                  surfaces: nextSurfaces,
                  conditionId: nextCondId,
                  conditionName: nextCondName
                })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
              }).then(function (wrap) {
                if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                  throw new Error((wrap.data && wrap.data.error) || 'Could not update condition.');
                }
                edHost.classList.add('ui-d-none');
                edHost.innerHTML = '';
                refreshDentalConditionsTable();
                if (window.dentagramSync) window.dentagramSync.notify('clinical');
                if (window.uiNotify) window.uiNotify('Dental condition updated.', 'success');
              }).catch(function (err) {
                saveBtn.disabled = false;
                if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not update condition.', 'error');
              });
            });
          }
          return;
        }

        var delBtn = e.target && e.target.closest ? e.target.closest('.js-cond-delete') : null;
        if (!delBtn || delBtn.disabled || delBtn.hasAttribute('hx-post')) return;
        var condId = delBtn.getAttribute('data-cond-id') || (delBtn.closest('tr') && delBtn.closest('tr').getAttribute('data-cond-id')) || '';
        var pid = (document.getElementById('patientID') || {}).value || '';
        if (!condId || !pid) return;
        var doDel = function (deleteLinked) {
          delBtn.disabled = true;
          fetch('/dental/deletecondition', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ id: condId, patientId: pid, deleteLinkedProcedures: Boolean(deleteLinked) })
          }).then(function (r) {
            return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
          }).then(function (wrap) {
            if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
              throw new Error((wrap.data && wrap.data.error) || 'Could not delete condition.');
            }
            refreshDentalConditionsTable();
            if (deleteLinked && typeof window.dcRefreshAfterProcedure === 'function') window.dcRefreshAfterProcedure();
            if (window.dentagramSync) window.dentagramSync.notify('clinical');
            if (window.uiNotify) window.uiNotify((wrap.data && wrap.data.message) || 'Dental condition removed.', 'success');
          }).catch(function (err) {
            delBtn.disabled = false;
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not delete condition.', 'error');
          });
        };
        var sec2 = document.getElementById('section2');
        var linkedRows = sec2 ? qsa('tbody tr[data-source-cond-id="' + condId + '"]', sec2) : [];
        if (typeof window.uiConfirm === 'function') {
          if (linkedRows.length) {
            window.uiConfirm({
              title: 'Remove Linked Procedure(s)?',
              message: 'This condition has ' + linkedRows.length + ' linked procedure(s). Delete the linked procedure(s) along with the condition? (Choose "Keep Procedures" to remove only the condition.)',
              confirmLabel: 'Delete Both',
              cancelLabel: 'Keep Procedures',
              danger: true
            }).then(function (delBoth) { doDel(Boolean(delBoth)); });
          } else {
            window.uiConfirm({
              title: 'Delete Dental Condition',
              message: 'Remove this charted condition from the patient record?',
              confirmLabel: 'Delete',
              danger: true
            }).then(function (ok) { if (ok) doDel(false); });
          }
        } else { doDel(false); }
      });
    }

    var perioDetails = document.getElementById('dcPerioDetails');
    var perioGridWrap = document.getElementById('dcPerioGridWrap');
    var perioAddBtn = document.getElementById('dcPerioAddBtn');
    var perioSaveBtn = document.getElementById('dcPerioSaveBtn');
    var perioRowsState = [];

    function renderPerioGrid() {
      if (!perioGridWrap) return;
      if (!perioRowsState.length) {
        perioGridWrap.innerHTML = '<div class="small text-muted">No teeth charted yet. Enter a tooth number above and click Add Row (e.g. 16, 11, 26, 36, 31, 46).</div>';
        return;
      }
      var trs = perioRowsState.map(function (row, idx) {
        var pd = Array.isArray(row.pd) ? row.pd : ['', '', '', '', '', ''];
        var pdInputs = ['MB', 'B', 'DB', 'ML', 'L', 'DL'].map(function (site, si) {
          return '<td><input type="number" min="0" max="15" class="form-control form-control-sm tabular-nums ui-perio-input js-perio-pd" data-idx="' + idx + '" data-site="' + si + '" value="' + escHtml(pd[si] || '') + '" aria-label="Tooth ' + escHtml(row.tooth) + ' ' + site + ' PD"></td>';
        }).join('');
        return '<tr>' +
          '<td><strong>#' + escHtml(row.tooth) + '</strong> <button type="button" class="btn btn-xs btn-link text-danger p-0 ml-1 js-perio-rm" data-idx="' + idx + '" aria-label="Remove tooth ' + escHtml(row.tooth) + '">&times;</button></td>' +
          pdInputs +
          '<td><button type="button" class="btn btn-xs ui-perio-bop js-perio-bop' + (row.bop ? ' is-bleeding' : '') + '" data-idx="' + idx + '" aria-pressed="' + (row.bop ? 'true' : 'false') + '">' + (row.bop ? 'BoP+' : 'No') + '</button></td>' +
          '<td><input type="text" class="form-control form-control-sm tabular-nums ui-perio-input js-perio-rec" data-idx="' + idx + '" value="' + escHtml(row.recession || '') + '" placeholder="mm" aria-label="Tooth ' + escHtml(row.tooth) + ' recession"></td>' +
          '<td><select class="form-control form-control-sm ui-perio-input js-perio-furc" data-idx="' + idx + '" aria-label="Tooth ' + escHtml(row.tooth) + ' furcation"><option value="">-</option><option value="I"' + (row.furcation === 'I' ? ' selected' : '') + '>I</option><option value="II"' + (row.furcation === 'II' ? ' selected' : '') + '>II</option><option value="III"' + (row.furcation === 'III' ? ' selected' : '') + '>III</option></select></td>' +
          '<td><select class="form-control form-control-sm ui-perio-input js-perio-mob" data-idx="' + idx + '" aria-label="Tooth ' + escHtml(row.tooth) + ' mobility"><option value="">-</option><option value="I"' + (row.mobility === 'I' ? ' selected' : '') + '>I</option><option value="II"' + (row.mobility === 'II' ? ' selected' : '') + '>II</option><option value="III"' + (row.mobility === 'III' ? ' selected' : '') + '>III</option></select></td>' +
        '</tr>';
      }).join('');
      perioGridWrap.innerHTML = '<table class="table table-sm table-bordered mb-0"><thead><tr><th>Tooth</th><th>MB</th><th>B</th><th>DB</th><th>ML</th><th>L</th><th>DL</th><th>BoP</th><th>Rec</th><th>Furc</th><th>Mob</th></tr></thead><tbody>' + trs + '</tbody></table>';
    }

    function loadPerioChart() {
      var pid = (document.getElementById('patientID') || {}).value || '';
      if (!pid || !perioGridWrap) return;
      fetch('/dental/perio?patientId=' + encodeURIComponent(pid) + '&_ts=' + Date.now(), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.json(); })
        .then(function (d) {
          var latest = d && d.latest;
          var dtEl = document.getElementById('dcPerioLastDate');
          if (dtEl) dtEl.textContent = latest && latest.chartDate ? ('Last: ' + latest.chartDate) : '';
          perioRowsState = (latest && latest.data && Array.isArray(latest.data.rows)) ? latest.data.rows : [];
          renderPerioGrid();
        }).catch(function () { renderPerioGrid(); });
    }

    if (perioDetails) {
      perioDetails.addEventListener('toggle', function () {
        if (perioDetails.open && !perioDetails.dataset.loaded) {
          perioDetails.dataset.loaded = '1';
          loadPerioChart();
        }
      });
    }
    if (perioGridWrap) {
      perioGridWrap.addEventListener('input', function (ev) {
        var el = ev.target;
        var idx = Number(el.getAttribute && el.getAttribute('data-idx'));
        if (!Number.isFinite(idx) || !perioRowsState[idx]) return;
        if (el.classList.contains('js-perio-pd')) {
          var si = Number(el.getAttribute('data-site'));
          if (!Array.isArray(perioRowsState[idx].pd)) perioRowsState[idx].pd = ['', '', '', '', '', ''];
          perioRowsState[idx].pd[si] = el.value;
        } else if (el.classList.contains('js-perio-rec')) {
          perioRowsState[idx].recession = el.value;
        }
      });
      perioGridWrap.addEventListener('change', function (ev) {
        var el = ev.target;
        var idx = Number(el.getAttribute && el.getAttribute('data-idx'));
        if (!Number.isFinite(idx) || !perioRowsState[idx]) return;
        if (el.classList.contains('js-perio-furc')) perioRowsState[idx].furcation = el.value;
        else if (el.classList.contains('js-perio-mob')) perioRowsState[idx].mobility = el.value;
      });
      perioGridWrap.addEventListener('click', function (ev) {
        var bop = ev.target && ev.target.closest ? ev.target.closest('.js-perio-bop') : null;
        if (bop) {
          var bi = Number(bop.getAttribute('data-idx'));
          if (perioRowsState[bi]) { perioRowsState[bi].bop = !perioRowsState[bi].bop; renderPerioGrid(); }
          return;
        }
        var rm = ev.target && ev.target.closest ? ev.target.closest('.js-perio-rm') : null;
        if (rm) {
          var ri = Number(rm.getAttribute('data-idx'));
          perioRowsState.splice(ri, 1);
          renderPerioGrid();
        }
      });
    }
    if (perioAddBtn) {
      perioAddBtn.addEventListener('click', function () {
        var inp = document.getElementById('dcPerioAddTooth');
        var t = String((inp && inp.value) || '').replace(/\D/g, '').slice(0, 2);
        if (!t) {
          var sel = getSelectedTeeth();
          if (sel.length) t = sel[0];
        }
        if (!t) { if (window.uiNotify) window.uiNotify('Enter a tooth number (e.g. 16).', 'error'); return; }
        if (!perioRowsState.some(function (r) { return String(r.tooth) === t; })) {
          perioRowsState.push({ tooth: t, pd: ['', '', '', '', '', ''], bop: false, recession: '', furcation: '', mobility: '' });
        }
        if (inp) inp.value = '';
        renderPerioGrid();
      });
    }
    if (perioSaveBtn) {
      perioSaveBtn.addEventListener('click', function () {
        var pid = (document.getElementById('patientID') || {}).value || '';
        if (!pid) return;
        perioSaveBtn.disabled = true;
        fetch('/dental/perio/save', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ patientId: pid, data: { rows: perioRowsState } })
        }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, data: d }; }); })
          .then(function (wrap) {
            if (!wrap.ok || !wrap.data || wrap.data.ok === false) throw new Error((wrap.data && wrap.data.error) || 'Could not save perio chart.');
            var dtEl = document.getElementById('dcPerioLastDate');
            if (dtEl && wrap.data.chart && wrap.data.chart.chartDate) dtEl.textContent = 'Last: ' + wrap.data.chart.chartDate;
            if (window.uiNotify) window.uiNotify('Periodontal chart saved.', 'success');
          })
          .catch(function (err) {
            if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not save perio chart.', 'error');
          })
          .finally(function () { perioSaveBtn.disabled = false; });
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
        highlightConditionRowsForTeeth(getSelectedTeeth());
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
      highlightConditionRowsForTeeth([]);
    });

    var linkToggleBtn = document.getElementById('dcLinkProcToggle');
    if (linkToggleBtn) {
      linkToggleBtn.addEventListener('click', function () {
        var next = linkToggleBtn.getAttribute('aria-pressed') !== 'true';
        linkToggleBtn.setAttribute('aria-pressed', next ? 'true' : 'false');
        linkToggleBtn.classList.toggle('active', next);
        linkToggleBtn.classList.toggle('btn-outline-primary', next);
        linkToggleBtn.classList.toggle('btn-outline-secondary', !next);
      });
    }

    function lookupCatalogMeta(procName) {
      var dl = document.getElementById('dcProcCatalog');
      if (!dl || !procName) return { cost: '', billingUnit: 'tooth', hsnSac: '999312', gstRate: '' };
      var low = String(procName).trim().toLowerCase();
      var opts = qsa('option', dl);
      var exact = opts.find(function (o) { return String(o.value || '').trim().toLowerCase() === low; });
      var fuzzy = exact || opts.find(function (o) {
        var v = String(o.value || '').trim().toLowerCase();
        return v && (v.indexOf(low) !== -1 || low.indexOf(v) !== -1);
      });
      if (!fuzzy) return { cost: '', billingUnit: 'tooth', hsnSac: '999312', gstRate: '' };
      var raw = String(fuzzy.getAttribute('data-cost') || '').replace(/[^\d.]/g, '');
      return {
        cost: raw !== '' ? raw : '',
        billingUnit: String(fuzzy.getAttribute('data-billing-unit') || 'tooth').toLowerCase(),
        hsnSac: String(fuzzy.getAttribute('data-hsn-sac') || '999312'),
        gstRate: String(fuzzy.getAttribute('data-gst-rate') || '')
      };
    }

    function lookupCatalogUnitPrice(procName) {
      return lookupCatalogMeta(procName).cost;
    }

    function getCanEditPrice() {
      var ws = document.getElementById('dcWorkspace');
      if (!ws) return false;
      return ws.getAttribute('data-can-edit-price') === '1';
    }

    function postDentalCondition(pid, cid, selected, surfaces, opts) {
      var payload = {
        CreateDateTime: (document.getElementById('consultationDate') || {}).value || '',
        consultationID: (document.getElementById('consultationID') || {}).value || '',
        patientID: pid,
        dentalConditionID: cid,
        teethNumbers: selected.join(','),
        surfaces: normalizeSurfaces(surfaces)
      };
      if (cid === '0' && opts && opts.confirmClearAll === true) {
        payload.confirmClearAll = true;
      }
      return fetch('/dental/patientdentaldetailconditions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify(payload)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok || (data && data.ok === false)) {
            throw new Error((data && data.error) || ('Could not save dental condition (HTTP ' + r.status + ').'));
          }
          return data;
        });
      });
    }

    function deleteDentalConditionById(pid, id) {
      return fetch('/dental/deletecondition', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
        body: JSON.stringify({ id: id, patientId: pid })
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (data) {
          if (!r.ok || (data && data.ok === false)) {
            throw new Error((data && data.error) || 'Could not undo dental condition.');
          }
          return data;
        });
      });
    }

    function clearSelectedTeethUi() {
      qsa('.tooth', document.getElementById('dcChartFocusWrap')).forEach(function (el) {
        el.classList.remove('selected');
        el.setAttribute('aria-pressed', 'false');
      });
      updateSelectedBadge();
      emitTeethSelected();
    }

    function openConditionProcedureModal(opts) {
      var titleEl = document.getElementById('dcClinicalModalTitle');
      var bodyEl = document.getElementById('dcClinicalModalBody');
      var modalEl = document.getElementById('dcClinicalModal');
      if (!bodyEl || !modalEl) {
        opts.onRecordOnly();
        return;
      }
      var teeth = (opts.selected || []).slice();
      var surfaces = normalizeSurfaces(opts.surfaces || '');
      var toothCount = Math.max(1, teeth.length);
      var condCode = opts.condCode || '';
      var condLabel = opts.condLabel || 'Condition';
      var condSummary = (surfaces ? (surfaces + ' ') : '') + condLabel;
      var savedConditionIds = null;
      var savedConditionKey = '';
      var isSubmitting = false;

      function currentConditionKey() {
        return [
          String(opts.pid || ''),
          String(opts.cid || ''),
          teeth.join(','),
          surfaces,
          String(opts.notes || '')
        ].join('|');
      }

      function ensureConditionSaved() {
        var key = currentConditionKey();
        if (savedConditionIds !== null && savedConditionKey === key) {
          return Promise.resolve({ ids: savedConditionIds });
        }
        return postDentalCondition(opts.pid, opts.cid, teeth, surfaces).then(function (res) {
          var ids = Array.isArray(res && res.ids) && res.ids.length
            ? res.ids.filter(Boolean)
            : (res && res.id ? [res.id] : []);
          savedConditionIds = ids;
          savedConditionKey = key;
          refreshDentalConditionsTable();
          return res;
        });
      }
      var defaultProcs = COND_DEFAULT_PROCS[condCode] || [];
      var defaultProc = defaultProcs[0] || '';
      var initialMeta = lookupCatalogMeta(defaultProc);
      var initialUnit = initialMeta.cost;
      var initialUnitType = initialMeta.billingUnit || 'tooth';
      var canEditPrice = getCanEditPrice();
      var catalogEl = document.getElementById('dcProcCatalog');
      var catalogOptionsHtml = catalogEl ? catalogEl.innerHTML : '';

      if (titleEl) titleEl.textContent = 'Link Procedure or Plan \u2014 ' + condSummary;
      var html =
        '<div class="ui-cond-proc-modal">' +
          '<div class="d-flex flex-wrap align-items-center justify-content-between p-2 mb-3 rounded border ui-bg-subtle ui-gap-2">' +
            '<div class="small"><strong>Condition:</strong> ' + escHtml(condSummary) + '</div>' +
            '<div class="small tabular-nums"><strong>Teeth (' + toothCount + '):</strong> #' + escHtml(teeth.join(', #')) + '</div>' +
          '</div>' +
          '<div class="form-row">' +
            '<div class="col-12 col-md-5 mb-2">' +
              '<label class="small text-muted mb-1" for="dcModalProcName">Procedure</label>' +
              '<input id="dcModalProcName" type="text" list="dcModalProcCatalog" class="form-control form-control-sm" value="' + escHtml(defaultProc) + '" placeholder="Choose or type procedure">' +
              '<datalist id="dcModalProcCatalog">' + catalogOptionsHtml + '</datalist>' +
            '</div>' +
            '<div class="col-6 col-md-3 mb-2">' +
              '<label class="small text-muted mb-1" for="dcModalBillingUnit">Fee Unit</label>' +
              '<select id="dcModalBillingUnit" class="form-control form-control-sm">' +
                '<option value="tooth"' + (initialUnitType === 'tooth' ? ' selected' : '') + '>Per Tooth</option>' +
                '<option value="quadrant"' + (initialUnitType === 'quadrant' ? ' selected' : '') + '>Per Quadrant</option>' +
                '<option value="arch"' + (initialUnitType === 'arch' ? ' selected' : '') + '>Per Arch</option>' +
                '<option value="visit"' + (initialUnitType === 'visit' ? ' selected' : '') + '>Per Visit</option>' +
                '<option value="package"' + (initialUnitType === 'package' ? ' selected' : '') + '>Flat Package</option>' +
              '</select>' +
            '</div>' +
            '<div class="col-6 col-md-4 mb-2">' +
              '<label class="small text-muted mb-1" for="dcModalUnitPrice">Unit Fee</label>' +
              '<input id="dcModalUnitPrice" type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums" value="' + escHtml(initialUnit) + '" placeholder="From fee catalog"' + (canEditPrice ? '' : ' readonly') + '>' +
              (!canEditPrice ? '<small class="form-text text-muted">Catalog fee (doctor/admin permission required to edit)</small>' : '') +
            '</div>' +
          '</div>' +
          '<div id="dcModalPriceMath" class="p-2 mb-3 rounded border ui-bg-subtle small tabular-nums"></div>' +
          '<div id="dcModalProcError" class="alert alert-danger py-2 px-3 small d-none" role="alert"></div>' +
          '<div class="d-flex flex-wrap justify-content-end ui-gap-1-5 mt-3">' +
            '<button type="button" id="dcModalRecordOnlyBtn" class="btn btn-sm btn-outline-secondary">Record Condition Only (Nil Cost)</button>' +
            '<button type="button" id="dcModalAddPlanBtn" class="btn btn-sm btn-outline-primary">Add to treatment plan</button>' +
            '<button type="button" id="dcModalAddProcBtn" class="btn btn-sm btn-primary">Add to Procedures</button>' +
          '</div>' +
        '</div>';

      swapHtml(bodyEl, html);
      if (window.uiOpenModal) window.uiOpenModal('#dcClinicalModal', opts.opener);

      var nameInp = bodyEl.querySelector('#dcModalProcName');
      var unitInp = bodyEl.querySelector('#dcModalUnitPrice');
      var unitSel = bodyEl.querySelector('#dcModalBillingUnit');
      var mathEl = bodyEl.querySelector('#dcModalPriceMath');
      var errEl = bodyEl.querySelector('#dcModalProcError');
      var btnOnly = bodyEl.querySelector('#dcModalRecordOnlyBtn');
      var btnPlan = bodyEl.querySelector('#dcModalAddPlanBtn');
      var btnProc = bodyEl.querySelector('#dcModalAddProcBtn');

      function updateMath() {
        var raw = String(unitInp ? unitInp.value : '').trim();
        var unit = Number(raw);
        var bUnit = (unitSel && unitSel.value) || 'tooth';
        var mult = bUnit === 'tooth' ? toothCount : 1;
        if (raw === '' || !Number.isFinite(unit) || unit < 0) {
          mathEl.textContent = 'Unit fee not in catalog \u2014 enter unit fee above to calculate total (' + (bUnit === 'tooth' ? (toothCount + (toothCount === 1 ? ' tooth)' : ' teeth)')) : ('flat per ' + bUnit + ')'));
          return null;
        }
        var total = Math.round(unit * mult * 100) / 100;
        mathEl.textContent = bUnit === 'tooth'
          ? (formatMoney(unit) + ' \u00D7 ' + toothCount + (toothCount === 1 ? ' tooth' : ' teeth') + ' = ' + formatMoney(total))
          : (formatMoney(unit) + ' (flat per ' + bUnit + ') = ' + formatMoney(total));
        return total;
      }

      if (nameInp && unitInp) {
        var syncCatalog = function () {
          var meta = lookupCatalogMeta(nameInp.value);
          if (meta.cost !== '') {
            unitInp.value = meta.cost;
            if (unitSel && meta.billingUnit) unitSel.value = meta.billingUnit;
          } else if (!canEditPrice) {
            unitInp.value = '';
          }
          updateMath();
        };
        nameInp.addEventListener('change', syncCatalog);
        nameInp.addEventListener('input', syncCatalog);
        unitInp.addEventListener('input', updateMath);
        if (unitSel) unitSel.addEventListener('change', updateMath);
      }
      updateMath();

      function setBusy(busy) {
        [btnOnly, btnPlan, btnProc].forEach(function (b) { if (b) b.disabled = busy; });
      }
      function showErr(msg) {
        if (!errEl) return;
        errEl.textContent = msg;
        errEl.classList.remove('d-none');
      }
      function closeModal() {
        if (window.uiCloseModal) window.uiCloseModal('#dcClinicalModal', { openerEl: opts.opener });
      }

      if (btnOnly) {
        btnOnly.addEventListener('click', function () {
          if (isSubmitting) return;
          isSubmitting = true;
          var closed = false;
          setBusy(true);
          var key = currentConditionKey();
          var req = (savedConditionIds !== null && savedConditionKey === key)
            ? opts.onRecordOnly({ alreadySaved: true, ids: savedConditionIds })
            : opts.onRecordOnly();
          Promise.resolve(req).then(function () {
            closed = true;
            closeModal();
          }).finally(function () {
            if (!closed) {
              isSubmitting = false;
              setBusy(false);
            }
          });
        });
      }

      if (btnPlan) {
        btnPlan.addEventListener('click', function () {
          if (isSubmitting) return;
          var procName = String((nameInp && nameInp.value) || '').trim();
          var total = updateMath();
          if (!procName) { showErr('Enter a procedure name to add to the treatment plan.'); return; }
          if (total === null || total <= 0) { showErr('Enter a valid unit fee greater than 0 to save a treatment plan estimate.'); return; }
          if (errEl) errEl.classList.add('d-none');
          isSubmitting = true;
          var closed = false;
          setBusy(true);
          ensureConditionSaved()
            .then(function () {
              return fetch('/patient/saveestimate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  patientId: opts.pid,
                  name: procName + ' (#' + teeth.join(',') + (surfaces ? (' ' + surfaces) : '') + ')',
                  total: total
                })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
              });
            })
            .then(function (wrap) {
              if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not save treatment plan estimate.');
              }
              clearSelectedTeethUi();
              clearSelectedSurfaces();
              refreshDentalConditionsTable();
              if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
              if (window.dentagramSync) window.dentagramSync.notify('clinical');
              if (window.uiNotify) window.uiNotify(condSummary + ' recorded & added to treatment plan.', 'success');
              closed = true;
              closeModal();
            })
            .catch(function (err) {
              var msg = (err && err.message) || 'Could not add to treatment plan.';
              if (savedConditionIds !== null && savedConditionKey === currentConditionKey()) {
                msg += ' Condition already saved \u2014 retry will not create a duplicate.';
              }
              showErr(msg);
            })
            .finally(function () {
              if (!closed) {
                isSubmitting = false;
                setBusy(false);
              }
            });
        });
      }

      if (btnProc) {
        btnProc.addEventListener('click', function () {
          if (isSubmitting) return;
          var procName = String((nameInp && nameInp.value) || '').trim();
          var total = updateMath();
          if (!procName) { showErr('Enter a procedure name before adding.'); return; }
          if (total === null) { showErr('Enter a valid unit fee from the clinic fee catalog.'); return; }
          if (errEl) errEl.classList.add('d-none');
          isSubmitting = true;
          var closed = false;
          setBusy(true);
          ensureConditionSaved()
            .then(function () {
              return fetch('/dental/addprocedure', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                credentials: 'same-origin',
                body: JSON.stringify({
                  patientId: opts.pid,
                  teeth: teeth.join(','),
                  toothCount: toothCount,
                  billingUnit: (unitSel && unitSel.value) || 'tooth',
                  sourceConditionId: (savedConditionIds && savedConditionIds[0]) || '',
                  name: procName,
                  cost: total,
                  notes: condSummary + ' (' + toothCount + (toothCount === 1 ? ' tooth)' : ' teeth)')
                })
              }).then(function (r) {
                return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
              });
            })
            .then(function (wrap) {
              if (!wrap.ok || (wrap.data && wrap.data.ok === false)) {
                throw new Error((wrap.data && wrap.data.error) || 'Could not add procedure.');
              }
              clearSelectedTeethUi();
              clearSelectedSurfaces();
              refreshDentalConditionsTable();
              if (typeof window.dcRefreshAfterProcedure === 'function') window.dcRefreshAfterProcedure();
              else if (typeof window.dcRefreshBillingPane === 'function') window.dcRefreshBillingPane();
              if (window.dentagramSync) window.dentagramSync.notify('clinical');
              if (window.uiNotify) window.uiNotify(procName + ' added (' + formatMoney(total) + ').', 'success');
              closed = true;
              closeModal();
            })
            .catch(function (err) {
              var msg = (err && err.message) || 'Could not add procedure.';
              if (savedConditionIds !== null && savedConditionKey === currentConditionKey()) {
                msg += ' Condition already saved \u2014 retry will not create a duplicate.';
              }
              showErr(msg);
            })
            .finally(function () {
              if (!closed) {
                isSubmitting = false;
                setBusy(false);
              }
            });
        });
      }
    }

    function handleConditionActionClick(e) {
      var surfBtn = e.target && e.target.closest ? e.target.closest('.js-dc-surf-btn') : null;
      if (surfBtn) {
        var onSurf = surfBtn.classList.toggle('active');
        surfBtn.setAttribute('aria-pressed', onSurf ? 'true' : 'false');
        return;
      }
      var btn = e.target && e.target.closest ? e.target.closest('.action') : null;
      if (!btn) return;
      var cid = btn.getAttribute('data-condition-id') || '1';
      var condCode = btn.getAttribute('data-cond-code') || '';
      var pid = (document.getElementById('patientID') || {}).value || '';
      var selected = getSelectedTeeth();
      var surfaces = cid === '0' ? '' : getSelectedSurfaces();
      var titleEl = btn.querySelector ? btn.querySelector('.title') : null;
      var condLabel = titleEl
        ? (titleEl.textContent || '').trim()
        : ((btn.textContent || '').replace(new RegExp('^' + String(condCode).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), '').trim() || 'Condition');
      var appliedText = '#' + selected.join(', #') + (surfaces ? (' ' + surfaces) : '') + ' ' + condLabel;

      function finishConditionRecorded(createdIds) {
        clearSelectedTeethUi();
        clearSelectedSurfaces();
        refreshDentalConditionsTable();
        if (cid !== '0' && typeof window.showToast === 'function') {
          window.showToast(appliedText + ' recorded' + (cid === '5' ? ' (Nil cost).' : '.'), {
            variant: 'success',
            actionLabel: 'Undo',
            durationMs: 6000,
            onAction: function () {
              if (!createdIds.length) {
                if (window.uiNotify) window.uiNotify('Could not undo dental condition: missing record ID.', 'error');
                return;
              }
              Promise.all(createdIds.map(function (rid) { return deleteDentalConditionById(pid, rid); })).then(function () {
                refreshDentalConditionsTable();
                if (window.dentagramSync) window.dentagramSync.notify('clinical');
              }).catch(function (uErr) {
                if (window.uiNotify) window.uiNotify((uErr && uErr.message) || 'Could not undo dental condition.', 'error');
              });
            }
          });
        } else if (window.uiNotify) {
          window.uiNotify(cid === '0' ? 'Dental conditions cleared.' : (appliedText + ' recorded.'), 'success');
        }
      }

      function submitCondition(confirmClearAll, existing) {
        if (cid === '0' && confirmClearAll !== true) return Promise.resolve(false);
        if (existing && existing.alreadySaved) {
          finishConditionRecorded(Array.isArray(existing.ids) ? existing.ids.filter(Boolean) : []);
          return Promise.resolve(true);
        }
        return postDentalCondition(pid, cid, selected, surfaces, { confirmClearAll: confirmClearAll === true }).then(function (res) {
          var createdIds = Array.isArray(res && res.ids) && res.ids.length
            ? res.ids.filter(Boolean)
            : (res && res.id ? [res.id] : []);
          finishConditionRecorded(createdIds);
        }).catch(function (err) {
          if (window.uiNotify) window.uiNotify((err && err.message) || 'Could not save dental condition.', 'error');
        });
      }

      if (cid === '0') {
        if (typeof window.uiConfirm === 'function') {
          window.uiConfirm({
            title: 'Remove All Tooth Conditions',
            message: 'Remove all charted tooth conditions for this patient? This action cannot be undone.',
            confirmLabel: 'Remove All',
            danger: true
          }).then(function (ok) { if (ok) submitCondition(true); });
        } else { submitCondition(true); }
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
      // Missing (5) and existing status quick-chips (11-14: Filled, RCT, Crown, Implant) record directly in 1 click
      if (cid === '5' || cid === '11' || cid === '12' || cid === '13' || cid === '14') {
        submitCondition(false);
        return;
      }

      var shouldPromptProc = linkToggleBtn && linkToggleBtn.getAttribute('aria-pressed') === 'true';
      if (shouldPromptProc) {
        openConditionProcedureModal({
          pid: pid,
          cid: cid,
          condCode: condCode,
          condLabel: condLabel,
          selected: selected,
          surfaces: surfaces,
          opener: btn,
          onRecordOnly: function (existing) { return submitCondition(false, existing); }
        });
        return;
      }

      submitCondition(false);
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
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', wireOdontogram);
  else wireOdontogram();
})();
