/* ui/flows/10-sync.js — Dashboard KPIs, schedule badges, 14-currency converter/popover & cross-tab data-changed sync */

import { SYNC_PULSE_KEY, coreState, formatFriendlyError, getCurrentTenantId, isPublicAuthPage, parseJsonResponse, recordUiWarning, showToast } from './00-core.js';
import { refreshActiveScheduleViews } from './40-quick-book.js';
import { closeAccountMenu, closeAlertsMenu } from './80-shell.js';

export function applyKpisFromResponse(resp) {
  if (!resp || !resp.headers || typeof resp.headers.get !== 'function') return false;
  try {
    var curHdr = resp.headers.get('X-Dentagram-Currency');
    if (curHdr) setActiveCurrencyCode(curHdr);
    var raw = resp.headers.get('X-Dentagram-Kpis');
    if (raw) {
      var parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        if (parsed.currencyCode) setActiveCurrencyCode(parsed.currencyCode);
        coreState.lastKpiHeaderAppliedAt = Date.now();
        applyDashboardKpisToDom(parsed);
        return true;
      }
    }
  } catch (e) { recordUiWarning('applyKpisFromResponse', e); }
  return false;
}

export function syncDashboardScheduleBadges() {
  var chkHost = document.querySelector('#todayCheckin [data-checkin-count]');
  if (chkHost) {
    var cVal = chkHost.getAttribute('data-checkin-count');
    if (cVal !== null) {
      document.querySelectorAll('.todayCheckInCount').forEach(function (el) { el.textContent = String(cVal); });
    }
  }
  var schHost = document.querySelector('#todayAppointment [data-schedule-count]');
  if (schHost) {
    var sVal = schHost.getAttribute('data-schedule-count');
    if (sVal !== null) {
      document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = String(sVal); });
    }
  }
}

export var SUPPORTED_CURRENCIES = [
  { code: 'USD', symbol: '$', name: 'US Dollar', locale: 'en-US', decimals: 2, ratePerUsd: 1 },
  { code: 'EUR', symbol: '\u20AC', name: 'Euro', locale: 'en-US', decimals: 2, ratePerUsd: 0.92 },
  { code: 'GBP', symbol: '\u00A3', name: 'British Pound', locale: 'en-GB', decimals: 2, ratePerUsd: 0.79 },
  { code: 'INR', symbol: '\u20B9', name: 'Indian Rupee', locale: 'en-IN', decimals: 2, ratePerUsd: 84.0 },
  { code: 'AED', symbol: '\u062F.\u0625', name: 'UAE Dirham', locale: 'en-US', decimals: 2, ratePerUsd: 3.6725 },
  { code: 'SAR', symbol: '\uFDFC', name: 'Saudi Riyal', locale: 'en-US', decimals: 2, ratePerUsd: 3.75 },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar', locale: 'en-AU', decimals: 2, ratePerUsd: 1.53 },
  { code: 'CAD', symbol: 'C$', name: 'Canadian Dollar', locale: 'en-CA', decimals: 2, ratePerUsd: 1.39 },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar', locale: 'en-SG', decimals: 2, ratePerUsd: 1.34 },
  { code: 'JPY', symbol: '\u00A5', name: 'Japanese Yen', locale: 'ja-JP', decimals: 0, ratePerUsd: 153.0 },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc', locale: 'en-US', decimals: 2, ratePerUsd: 0.88 },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar', locale: 'en-NZ', decimals: 2, ratePerUsd: 1.68 },
  { code: 'MYR', symbol: 'RM', name: 'Malaysian Ringgit', locale: 'en-MY', decimals: 2, ratePerUsd: 4.42 },
  { code: 'ZAR', symbol: 'R', name: 'South African Rand', locale: 'en-ZA', decimals: 2, ratePerUsd: 18.1 }
];
var CURRENCY_MAP = Object.create(null);
SUPPORTED_CURRENCIES.forEach(function (c) { CURRENCY_MAP[c.code] = c; });
var DEFAULT_CURRENCY_CODE = 'INR';

function normalizeCurrencyCode(code, fallback) {
  var up = String(code || '').trim().toUpperCase();
  if (CURRENCY_MAP[up]) return up;
  var fb = String(fallback || DEFAULT_CURRENCY_CODE).trim().toUpperCase();
  return CURRENCY_MAP[fb] ? fb : DEFAULT_CURRENCY_CODE;
}

export function getActiveCurrencyCode() {
  var ds = document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency;
  if (ds && CURRENCY_MAP[String(ds).toUpperCase()]) return String(ds).toUpperCase();
  var docCode = window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode;
  return normalizeCurrencyCode(docCode, DEFAULT_CURRENCY_CODE);
}

export function getCurrencyMeta(code) {
  return CURRENCY_MAP[normalizeCurrencyCode(code || getActiveCurrencyCode())] || CURRENCY_MAP[DEFAULT_CURRENCY_CODE];
}

function getCustomCurrencyRates() {
  var docRates = window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyRates;
  return (docRates && typeof docRates === 'object') ? docRates : {};
}

export function setActiveCurrencyCode(code, customRates) {
  var meta = getCurrencyMeta(code);
  if (document.documentElement) {
    document.documentElement.dataset.currency = meta.code;
    document.documentElement.dataset.currencySymbol = meta.symbol;
  }
  if (window.__DENTAGRAM_DOCTOR__) {
    window.__DENTAGRAM_DOCTOR__.currencyCode = meta.code;
    window.__DENTAGRAM_DOCTOR__.currencySymbol = meta.symbol;
    if (customRates && typeof customRates === 'object') {
      window.__DENTAGRAM_DOCTOR__.currencyRates = customRates;
    }
  }
  document.querySelectorAll('.ui-currency-trigger-sym').forEach(function (el) { el.textContent = meta.symbol; });
  document.querySelectorAll('.ui-currency-trigger-code').forEach(function (el) { el.textContent = meta.code; });
  var sel = document.getElementById('uiClinicCurrencySelect');
  if (sel && sel.value !== meta.code) sel.value = meta.code;
  return meta;
}

function roundForCurrency(val, code) {
  var meta = getCurrencyMeta(code);
  var n = Number(val);
  if (!Number.isFinite(n)) return 0;
  if (meta.decimals === 0) return Math.round(n);
  var r = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(r, -0) ? 0 : r;
}

export function formatMoney(val, code) {
  var meta = getCurrencyMeta(code);
  var sym = (meta.code === 'CHF' || meta.code === 'AED' || meta.code === 'SAR' || meta.code === 'MYR')
    ? (meta.symbol + ' ')
    : meta.symbol;
  var n = Number(val);
  if (!Number.isFinite(n)) return sym + '0';
  var rounded = roundForCurrency(n, meta.code);
  var sign = rounded < 0 ? '-' : '';
  var abs = Math.abs(rounded);
  var isWhole = meta.decimals === 0 || Math.abs(abs - Math.trunc(abs)) < 1e-9;
  try {
    return sign + sym + abs.toLocaleString(meta.locale, isWhole
      ? { maximumFractionDigits: 0 }
      : { minimumFractionDigits: meta.decimals, maximumFractionDigits: meta.decimals });
  } catch (e) {
    return sign + sym + (isWhole ? String(Math.trunc(abs)) : abs.toFixed(meta.decimals));
  }
}

export function convertMoney(amount, fromCode, toCode, customRates) {
  var fromMeta = getCurrencyMeta(fromCode);
  var toMeta = getCurrencyMeta(toCode);
  var amt = Number(amount);
  var safeAmt = Number.isFinite(amt) ? amt : 0;
  var custom = (customRates && typeof customRates === 'object') ? customRates : getCustomCurrencyRates();
  var fromRate = (Number(custom[fromMeta.code]) > 0) ? Number(custom[fromMeta.code]) : fromMeta.ratePerUsd;
  var toRate = (Number(custom[toMeta.code]) > 0) ? Number(custom[toMeta.code]) : toMeta.ratePerUsd;
  var rate = fromMeta.code === toMeta.code ? 1 : (toRate / fromRate);
  var rawConverted = fromMeta.code === toMeta.code ? safeAmt : (safeAmt * rate);
  var converted = roundForCurrency(rawConverted, toMeta.code);
  return {
    amount: safeAmt,
    from: fromMeta.code,
    to: toMeta.code,
    rate: Number(rate.toFixed(6)),
    converted: converted,
    formatted: formatMoney(converted, toMeta.code)
  };
}

export function formatINR(val) {
  return formatMoney(val, getActiveCurrencyCode());
}


/* 1b-ii. Topbar Currency Switcher & Live Money Converter (#uiCurrencyMenuBtn / #uiCurrencyPopover) */
var lastCurrencyTrigger = null;

export function closeCurrencyPopover(restoreFocus) {
  var pop = document.getElementById('uiCurrencyPopover');
  if (!pop) return;
  var wasOpen = pop.classList.contains('is-open') || pop.style.display === 'block';
  pop.style.display = 'none';
  pop.classList.remove('is-open');
  pop.setAttribute('aria-hidden', 'true');
  document.querySelectorAll('#uiCurrencyMenuBtn, #uiCurrencyMenuBtnMobile, .ui-currency-trigger').forEach(function (b) {
    b.setAttribute('aria-expanded', 'false');
  });
  if (wasOpen && restoreFocus && lastCurrencyTrigger && document.contains(lastCurrencyTrigger)) {
    try { lastCurrencyTrigger.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
  }
}

export function applyClinicCurrency(nextCode, convertExisting) {
  var code = normalizeCurrencyCode(nextCode);
  return window.fetch('/api/currency', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
    credentials: 'same-origin',
    cache: 'no-store',
    body: JSON.stringify({ currencyCode: code, convertExisting: Boolean(convertExisting) })
  }).then(function (r) {
    if (!r.ok) {
      return parseJsonResponse(r).catch(function () { return {}; }).then(function (d) {
        var err = new Error((d && d.error) || ('Could not update currency (HTTP ' + r.status + ').'));
        err.status = r.status;
        throw err;
      });
    }
    return parseJsonResponse(r, 'Could not update clinic currency.');
  }).then(function (data) {
    var appliedCode = (data && data.currencyCode) || code;
    setActiveCurrencyCode(appliedCode);
    if (data && data.kpis) applyDashboardKpisToDom(data.kpis);
    notifyDataChanged('currency');
    return data;
  });
}

export function wireCurrencyPopover() {
  var pop = document.getElementById('uiCurrencyPopover');
  if (!pop) return;
  var convAmtEl = document.getElementById('uiConvAmount');
  var convFromEl = document.getElementById('uiConvFrom');
  var convToEl = document.getElementById('uiConvTo');
  var convSwapBtn = document.getElementById('uiConvSwapBtn');
  var convResultEl = document.getElementById('uiConvResult');
  var convRateEl = document.getElementById('uiConvRateNote');
  var clinicSel = document.getElementById('uiClinicCurrencySelect');
  var convExistingChk = document.getElementById('uiConvertExistingChk');
  var applyBtn = document.getElementById('uiApplyCurrencyBtn');
  var statusEl = document.getElementById('uiCurrencyStatus');
  var closeBtn = document.getElementById('uiCurrencyPopoverClose');
  var userTouchedConv = false;

  function formatFxRate(rate) {
    var r = Number(rate);
    if (!Number.isFinite(r)) return '1';
    if (r >= 100) return r.toFixed(2);
    if (r >= 1) return r.toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
    return r.toFixed(4);
  }

  function updateConverter() {
    if (!convAmtEl || !convFromEl || !convToEl || !convResultEl) return;
    var rawAmt = String(convAmtEl.value || '').trim();
    var amt = rawAmt === '' ? 0 : Number(rawAmt);
    if (!Number.isFinite(amt) || amt < 0) amt = 0;
    var fromCode = normalizeCurrencyCode(convFromEl.value, 'USD');
    var toCode = normalizeCurrencyCode(convToEl.value, 'EUR');
    var res = convertMoney(amt, fromCode, toCode);
    convResultEl.textContent = res.formatted;
    if (convRateEl) {
      convRateEl.textContent = '1 ' + res.from + ' = ' + formatFxRate(res.rate) + ' ' + res.to;
    }
  }

  function openPopover(trigger) {
    closeAccountMenu(false);
    closeAlertsMenu(false);
    lastCurrencyTrigger = trigger;
    var curCode = getActiveCurrencyCode();
    if (clinicSel) clinicSel.value = curCode;
    if (!userTouchedConv && convFromEl && convToEl) {
      convFromEl.value = curCode;
      convToEl.value = curCode === 'USD' ? 'EUR' : 'USD';
    }
    if (statusEl) {
      statusEl.textContent = '';
      statusEl.className = 'ui-currency-status';
    }
    updateConverter();
    pop.style.display = 'block';
    pop.classList.add('is-open');
    pop.setAttribute('aria-hidden', 'false');
    document.querySelectorAll('#uiCurrencyMenuBtn, #uiCurrencyMenuBtnMobile, .ui-currency-trigger').forEach(function (b) {
      b.setAttribute('aria-expanded', b === trigger ? 'true' : 'false');
    });
    if (convAmtEl) {
      setTimeout(function () { try { convAmtEl.focus(); } catch (e) { recordUiWarning('nonfatal', e); } }, 15);
    }
  }

  document.addEventListener('click', function (e) {
    var trig = e.target && e.target.closest ? e.target.closest('#uiCurrencyMenuBtn, #uiCurrencyMenuBtnMobile, .ui-currency-trigger') : null;
    if (trig) {
      e.preventDefault();
      e.stopPropagation();
      e.stopImmediatePropagation();
      var isOpen = pop.classList.contains('is-open') || pop.style.display === 'block';
      if (isOpen && lastCurrencyTrigger === trig) {
        closeCurrencyPopover(true);
      } else {
        openPopover(trig);
      }
      return;
    }
    if (!pop.contains(e.target)) {
      closeCurrencyPopover(false);
    }
  }, true);

  if (closeBtn) {
    closeBtn.addEventListener('click', function (e) {
      e.preventDefault();
      closeCurrencyPopover(true);
    });
  }

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && (pop.classList.contains('is-open') || pop.style.display === 'block')) {
      e.preventDefault();
      e.stopPropagation();
      closeCurrencyPopover(true);
    }
  });

  if (convAmtEl) convAmtEl.addEventListener('input', function () { userTouchedConv = true; updateConverter(); });
  if (convFromEl) convFromEl.addEventListener('change', function () { userTouchedConv = true; updateConverter(); });
  if (convToEl) convToEl.addEventListener('change', function () { userTouchedConv = true; updateConverter(); });
  if (convSwapBtn && convFromEl && convToEl) {
    convSwapBtn.addEventListener('click', function (e) {
      e.preventDefault();
      userTouchedConv = true;
      var tmp = convFromEl.value;
      convFromEl.value = convToEl.value;
      convToEl.value = tmp;
      updateConverter();
    });
  }

  if (applyBtn && clinicSel) {
    applyBtn.addEventListener('click', function () {
      if (applyBtn.disabled) return;
      var nextCode = normalizeCurrencyCode(clinicSel.value);
      var doConvert = Boolean(convExistingChk && convExistingChk.checked);
      var prevLabel = applyBtn.textContent;
      applyBtn.disabled = true;
      applyBtn.setAttribute('aria-busy', 'true');
      applyBtn.textContent = 'Saving...';
      if (statusEl) {
        statusEl.textContent = '';
        statusEl.className = 'ui-currency-status';
      }
      applyClinicCurrency(nextCode, doConvert)
        .then(function (data) {
          var meta = getCurrencyMeta((data && data.currencyCode) || nextCode);
          var msg = 'Clinic currency set to ' + meta.code + ' (' + meta.symbol + ')' + (data && data.convertedExisting ? ' — existing amounts converted.' : '.');
          showToast(msg, 'success');
          closeCurrencyPopover(false);
          try {
            document.dispatchEvent(new CustomEvent('dentagram:currency-changed', { detail: { currencyCode: meta.code, symbol: meta.symbol, convertedExisting: Boolean(data && data.convertedExisting) } }));
          } catch (err) { recordUiWarning('currency.dispatch', err); }
          refreshDashboardKpis();
          refreshActiveScheduleViews();
          applyBtn.disabled = false;
          applyBtn.setAttribute('aria-busy', 'false');
          applyBtn.textContent = prevLabel;
        })
        .catch(function (err) {
          var errMsg = formatFriendlyError(err, 'Could not update clinic currency.');
          if (statusEl) {
            statusEl.textContent = errMsg;
            statusEl.className = 'ui-currency-status is-error';
          }
          showToast(errMsg, 'error');
          applyBtn.disabled = false;
          applyBtn.setAttribute('aria-busy', 'false');
          applyBtn.textContent = prevLabel;
        });
    });
  }

  setActiveCurrencyCode(getActiveCurrencyCode());
  updateConverter();
}


export function getDashboardBranchId() {
  var sel = document.getElementById('dashboardBranchFilter');
  return (sel && sel.value) ? String(sel.value) : 'all';
}

export function applyDashboardKpisToDom(kpis) {
  if (!kpis || typeof kpis !== 'object') return;
  if (kpis.currencyCode) setActiveCurrencyCode(kpis.currencyCode);
  var strip = document.getElementById('dentagramDashboardKpis');
  if (strip) {
    if (kpis.locationId) strip.setAttribute('data-location-id', String(kpis.locationId));
    var ap = strip.querySelector('[data-kpi="activePatients"]');
    if (ap && Number.isFinite(Number(kpis.activePatients))) ap.textContent = String(kpis.activePatients);
    var ta = strip.querySelector('[data-kpi="todayAppointments"]');
    if (ta && Number.isFinite(Number(kpis.todayAppointments))) ta.textContent = String(kpis.todayAppointments);
    var tc = strip.querySelector('[data-kpi="totalCollected"]');
    if (tc && Number.isFinite(Number(kpis.totalCollected))) tc.textContent = formatMoney(kpis.totalCollected, kpis.currencyCode);
    var td = strip.querySelector('[data-kpi="todayCollected"]');
    if (td && Number.isFinite(Number(kpis.todayCollected))) td.textContent = 'Today: ' + formatMoney(kpis.todayCollected, kpis.currencyCode);
    var tp = strip.querySelector('[data-kpi="totalPending"]');
    if (tp && Number.isFinite(Number(kpis.totalPending))) {
      var pv = Number(kpis.totalPending);
      tp.textContent = formatMoney(pv, kpis.currencyCode);
      tp.classList.toggle('ui-kpi-value-warn', pv > 0);
    }
  }
  if (Number.isFinite(Number(kpis.todayAppointments))) {
    document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = String(kpis.todayAppointments); });
  }
  if (Number.isFinite(Number(kpis.checkinsCount))) {
    document.querySelectorAll('.todayCheckInCount').forEach(function (el) { el.textContent = String(kpis.checkinsCount); });
  }
  if (Number.isFinite(Number(kpis.activePatients))) {
    var recCnt = document.getElementById('recentActivityCount');
    if (recCnt) recCnt.textContent = String(kpis.activePatients);
  }
}

export function refreshDashboardKpis(locationId) {
  if (isPublicAuthPage() || !window.fetch) return Promise.resolve(null);
  if (!document.getElementById('dentagramDashboardKpis')) return Promise.resolve(null);
  var loc = locationId !== undefined ? String(locationId) : getDashboardBranchId();
  return window.fetch('/api/dashboard/kpis?locationId=' + encodeURIComponent(loc), { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) {
      if (r.status === 401) {
        window.location.href = '/account/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search);
        return null;
      }
      return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null;
    })
    .then(function (data) {
      if (data && data.ok && data.kpis) {
        applyDashboardKpisToDom(data.kpis);
      }
      return data;
    })
    .catch(function () { return null; });
}

export function emitRefreshEvent(detail) {
  var now = Date.now();
  var src = detail && detail.source;
  if ((src === 'poll' || src === 'focus' || src === 'visibility') && (now - coreState.lastRefreshAt) < 5000) return;
  coreState.lastRefreshAt = now;
  refreshDashboardKpis();
  try {
    document.dispatchEvent(new CustomEvent('dentagram:refresh', { detail: detail || {} }));
  } catch (e) { recordUiWarning('nonfatal', e); }
}

export function notifyDataChanged(topic, opts) {
  coreState.patientsCache = null;
  coreState.patientsCacheAt = 0;
  coreState.localStoreLastPayload = null;
  coreState.localStoreLastAt = 0;
  var kpisFresh = Boolean((opts && (opts.skipSelfKpiFetch || opts.kpisFresh)) || (Date.now() - coreState.lastKpiHeaderAppliedAt) < 1000);
  var payload = { topic: String(topic || 'general'), tenantId: getCurrentTenantId(), ts: Date.now(), kpisFresh: kpisFresh };
  if (!kpisFresh) refreshDashboardKpis();
  try {
    document.dispatchEvent(new CustomEvent('dentagram:data-changed', { detail: payload }));
  } catch (e) { recordUiWarning('nonfatal', e); }
  try {
    if (coreState.syncChannel) coreState.syncChannel.postMessage(payload);
  } catch (e) { recordUiWarning('nonfatal', e); }
  try {
    if (window.localStorage) window.localStorage.setItem(SYNC_PULSE_KEY, JSON.stringify(payload));
  } catch (e) { recordUiWarning('nonfatal', e); }
}

