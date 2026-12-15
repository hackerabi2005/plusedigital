/* ui/ui-flows.js - Clinical UX flows: drawer, account menu, mobile search, WASM Ctrl+K search, in-page Quick-Book, confirms, HTMX feedback & localStorage backup/clear */
(function (window, document) {
  'use strict';

  var LOCAL_STORE_KEY_PREFIX = 'pulse.clinicStateSnapshot';
  var SYNC_PULSE_KEY = 'dentagram.syncPulse';
  var patientsCache = null;
  var patientsCacheAt = 0;
  var patientsInFlight = null;
  var localStoreInFlight = null;
  var localStoreLastPayload = null;
  var localStoreLastAt = 0;
  var syncChannel = null;
  var syncPollTimer = null;
  var lastRefreshAt = 0;

  function getCurrentTenantId() {
    return (window.__DENTAGRAM_DOCTOR__ && String(window.__DENTAGRAM_DOCTOR__.userId || '')) || '';
  }

  function getScopedLocalStoreKey() {
    var tid = getCurrentTenantId();
    return tid ? (LOCAL_STORE_KEY_PREFIX + ':' + tid) : LOCAL_STORE_KEY_PREFIX;
  }

  function clearStaleTenantSnapshots() {
    try {
      if (!window.localStorage) return;
      var onPublicAuth = isPublicAuthPage();
      var activeKey = onPublicAuth ? '' : getScopedLocalStoreKey();
      var curTid = getCurrentTenantId();
      var toRemove = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && (k === LOCAL_STORE_KEY_PREFIX || k.indexOf(LOCAL_STORE_KEY_PREFIX + ':') === 0) && k !== activeKey) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { window.localStorage.removeItem(k); });
      if (onPublicAuth) {
        window.localStorage.removeItem(SYNC_PULSE_KEY);
      } else {
        var rawPulse = window.localStorage.getItem(SYNC_PULSE_KEY);
        if (rawPulse) {
          try {
            var parsedPulse = JSON.parse(rawPulse);
            if (!parsedPulse || (curTid && parsedPulse.tenantId && String(parsedPulse.tenantId) !== curTid)) {
              window.localStorage.removeItem(SYNC_PULSE_KEY);
            }
          } catch (_e) {
            window.localStorage.removeItem(SYNC_PULSE_KEY);
          }
        }
      }
    } catch (e) {}
  }

  function clearAllTenantStorageOnSignOut() {
    try {
      if (!window.localStorage) return;
      window.localStorage.removeItem(SYNC_PULSE_KEY);
      var toRemove = [];
      for (var i = 0; i < window.localStorage.length; i++) {
        var k = window.localStorage.key(i);
        if (k && (k === LOCAL_STORE_KEY_PREFIX || k.indexOf(LOCAL_STORE_KEY_PREFIX + ':') === 0)) {
          toRemove.push(k);
        }
      }
      toRemove.forEach(function (k) { window.localStorage.removeItem(k); });
    } catch (e) {}
  }

  function formatFriendlyError(err, fallback) {
    var msg = (err && typeof err === 'object' ? err.message : String(err || '')) || '';
    var status = (err && typeof err === 'object' && Number.isFinite(Number(err.status))) ? Number(err.status) : 0;
    if (status >= 500) {
      if (msg && !/^HTTP\s*5\d\d$/i.test(msg.trim()) && !/failed to fetch|networkerror|load failed/i.test(msg)) {
        return msg;
      }
      return fallback || ('Server error (HTTP ' + status + '). Please try again.');
    }
    if (status >= 400 && status < 500) {
      if (msg && !/^HTTP\s*4\d\d$/i.test(msg.trim())) return msg;
      return fallback || ('Request could not be completed (HTTP ' + status + ').');
    }
    var isNetworkErr = status === 0 && (
      /failed to fetch|networkerror|load failed|network request failed/i.test(msg) ||
      ((err && err.name === 'TypeError') && (typeof navigator === 'undefined' || navigator.onLine === false || /fetch|network|load/i.test(msg))) ||
      (typeof navigator !== 'undefined' && navigator.onLine === false && (!msg || (err && err.name === 'TypeError')))
    );
    if (isNetworkErr) {
      return 'You are offline \u2014 changes were not saved. Check your internet connection.';
    }
    if ((err && err.name === 'SyntaxError') || /unexpected token|not valid json|json\.parse|expected property name/i.test(msg)) {
      return fallback || 'Received an unexpected response from the server. Please try again.';
    }
    return msg || fallback || 'Could not complete request. Please try again.';
  }

  function parseJsonResponse(resp, fallbackMsg) {
    if (!resp) return Promise.reject(new Error(fallbackMsg || 'Empty server response.'));
    var ct = (resp.headers && typeof resp.headers.get === 'function' ? resp.headers.get('content-type') : '') || '';
    if (ct && !/json/i.test(ct)) {
      return Promise.reject(new Error(fallbackMsg || 'Received an unexpected response from the server. Please try again.'));
    }
    return resp.text().then(function (txt) {
      var trimmed = String(txt || '').trim();
      if (!trimmed) return {};
      try {
        return JSON.parse(trimmed);
      } catch (_e) {
        throw new Error(fallbackMsg || 'Received an unexpected response from the server. Please try again.');
      }
    });
  }

  var UI_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  var UI_MONTH_MAP = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

  function formatDisplayDateShort(raw) {
    var s = String(raw || '').trim();
    var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
    if (!m) return s;
    var mo = parseInt(m[2], 10);
    if (mo < 1 || mo > 12) return s;
    return String(parseInt(m[1], 10)).padStart(2, '0') + ' ' + UI_MONTHS[mo - 1] + ' ' + m[3];
  }

  function parseDatePartsUi(raw) {
    var s = String(raw || '').trim();
    var m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) return { d: parseInt(m[1], 10), m: parseInt(m[2], 10), y: parseInt(m[3], 10) };
    m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
    if (m) return { d: parseInt(m[3], 10), m: parseInt(m[2], 10), y: parseInt(m[1], 10) };
    m = s.match(/^(\d{1,2})[\s\-]+([A-Za-z]{3,9})[\s,\-]+(\d{4})$/);
    if (m) {
      var mo = UI_MONTH_MAP[m[2].slice(0, 3).toLowerCase()];
      if (mo) return { d: parseInt(m[1], 10), m: mo, y: parseInt(m[3], 10) };
    }
    return null;
  }

  var lastKpiHeaderAppliedAt = 0;

  function applyKpisFromResponse(resp) {
    if (!resp || !resp.headers || typeof resp.headers.get !== 'function') return false;
    try {
      var curHdr = resp.headers.get('X-Dentagram-Currency');
      if (curHdr) setActiveCurrencyCode(curHdr);
      var raw = resp.headers.get('X-Dentagram-Kpis');
      if (raw) {
        var parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          if (parsed.currencyCode) setActiveCurrencyCode(parsed.currencyCode);
          lastKpiHeaderAppliedAt = Date.now();
          applyDashboardKpisToDom(parsed);
          return true;
        }
      }
    } catch (e) {}
    return false;
  }

  function syncDashboardScheduleBadges() {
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

  var SUPPORTED_CURRENCIES = [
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

  function getActiveCurrencyCode() {
    var ds = document.documentElement && document.documentElement.dataset && document.documentElement.dataset.currency;
    if (ds && CURRENCY_MAP[String(ds).toUpperCase()]) return String(ds).toUpperCase();
    var docCode = window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyCode;
    return normalizeCurrencyCode(docCode, DEFAULT_CURRENCY_CODE);
  }

  function getCurrencyMeta(code) {
    return CURRENCY_MAP[normalizeCurrencyCode(code || getActiveCurrencyCode())] || CURRENCY_MAP[DEFAULT_CURRENCY_CODE];
  }

  function getCustomCurrencyRates() {
    var docRates = window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.currencyRates;
    return (docRates && typeof docRates === 'object') ? docRates : {};
  }

  function setActiveCurrencyCode(code, customRates) {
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

  function formatMoney(val, code) {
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

  function convertMoney(amount, fromCode, toCode, customRates) {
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

  function formatINR(val) {
    return formatMoney(val, getActiveCurrencyCode());
  }

  function isPublicAuthPage() {
    var p = String((window.location && window.location.pathname) || '').toLowerCase();
    return p === '/account/login' || p === '/account/logoff' || p.indexOf('/admin/') === 0 || p === '/admin' || p.indexOf('/onboarding/') === 0;
  }

  function escHtml(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isElementVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var st = window.getComputedStyle(el);
    if (st.display === 'none' || st.visibility === 'hidden') return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function showToast(msg, variant) {
    if (!msg) return;
    var normMsg = String(msg).replace(/\s+/g, ' ').trim();
    if (!normMsg) return;
    var normVariant = variant || 'info';
    var all = document.querySelectorAll('.ui-flow-toast');
    var el = all[0] || null;
    for (var i = 1; i < all.length; i++) {
      if (all[i] && all[i].parentNode) all[i].parentNode.removeChild(all[i]);
    }
    if (el && el.style.display === 'block' && el.dataset.toastKey === (normVariant + '::' + normMsg)) {
      clearTimeout(el._t);
      el._t = setTimeout(function () { el.style.display = 'none'; }, 3200);
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'ui-flow-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      document.body.appendChild(el);
    }
    el.dataset.variant = normVariant;
    el.dataset.toastKey = normVariant + '::' + normMsg;
    el.textContent = normMsg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.display = 'none'; }, 3200);
  }

  function clearErrorBanner() {
    var banner = document.getElementById('uiGlobalErrorBanner');
    if (banner) banner.style.display = 'none';
  }

  function showErrorBanner(msg, retryFn) {
    if (!msg) return;
    var host = document.querySelector('main, .content-wrapper, .right-side, #contentPadding') || document.body;
    var banner = document.getElementById('uiGlobalErrorBanner');
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'uiGlobalErrorBanner';
      banner.className = 'ui-error-banner';
      banner.setAttribute('role', 'alert');
      banner.style.margin = '12px 16px';
      host.insertBefore(banner, host.firstChild);
    }
    banner.innerHTML = '<div style="flex:1;">' + escHtml(msg) + '</div>' +
      (typeof retryFn === 'function' ? '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-err-retry" aria-label="Retry">Retry</button>' : '') +
      '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm ui-err-dismiss" aria-label="Dismiss error">Dismiss</button>';
    banner.style.display = 'flex';
    var retryBtn = banner.querySelector('.ui-err-retry');
    if (retryBtn && typeof retryFn === 'function') {
      retryBtn.addEventListener('click', function () {
        banner.style.display = 'none';
        retryFn();
      });
    }
    var dismissBtn = banner.querySelector('.ui-err-dismiss');
    if (dismissBtn) dismissBtn.addEventListener('click', function () { banner.style.display = 'none'; });
  }

  function syncLocalStoreSnapshot(force) {
    if (isPublicAuthPage() || !window.fetch) return Promise.resolve(null);
    if (force) {
      patientsCache = null;
      patientsCacheAt = 0;
      localStoreLastPayload = null;
      localStoreLastAt = 0;
    } else {
      if (localStoreInFlight) return localStoreInFlight;
      if (localStoreLastPayload && (Date.now() - localStoreLastAt) < 1500) {
        return Promise.resolve(localStoreLastPayload);
      }
    }
    patientsCache = null;
    patientsCacheAt = 0;
    var req = window.fetch('/api/local-store', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) {
        if (r.status === 401) {
          window.location.href = '/account/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search);
          return null;
        }
        return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null;
      })
      .then(function (p) {
        if (p && p.state) {
          localStoreLastPayload = p;
          localStoreLastAt = Date.now();
          try {
            window.localStorage.setItem(getScopedLocalStoreKey(), JSON.stringify({
              tenantId: p.tenantId || getCurrentTenantId(),
              savedAt: p.savedAt || new Date().toISOString(),
              counts: p.counts || {},
              state: p.state
            }));
          } catch (e) {}
          try {
            document.dispatchEvent(new CustomEvent('pulse:local-store-sync', { detail: p }));
          } catch (err) {}
        }
        return p;
      })
      .catch(function () { return null; })
      .then(function (res) {
        if (localStoreInFlight === req) localStoreInFlight = null;
        return res;
      });
    localStoreInFlight = req;
    return req;
  }

  function getLocalStoreSnapshot() {
    if (isPublicAuthPage()) return null;
    try {
      var parsed = JSON.parse(window.localStorage.getItem(getScopedLocalStoreKey()) || 'null');
      var tid = getCurrentTenantId();
      if (parsed && tid && parsed.tenantId && String(parsed.tenantId) !== tid) return null;
      return parsed;
    } catch (e) { return null; }
  }

  function postLocalStore(path, payload, msg) {
    return window.fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload || {})
    }).then(function (r) {
      if (!r.ok) {
        var err = new Error('HTTP ' + r.status);
        err.status = r.status;
        throw err;
      }
      return parseJsonResponse(r, 'Could not save clinic data. Please try again.');
    }).then(function (res) {
      return syncLocalStoreSnapshot(true).then(function () {
        if (msg) showToast(msg, 'success');
        return res;
      });
    });
  }

  function clearAllPatientData() {
    patientsCache = null;
    patientsCacheAt = 0;
    clearStaleTenantSnapshots();
    try { window.localStorage.removeItem(getScopedLocalStoreKey()); } catch (e) {}
    return postLocalStore('/api/local-store/clear-patients', {}, null)
      .catch(function (err) {
        if (err && err.status === 404) {
          return postLocalStore('/api/local-store/reset', {}, null);
        }
        throw err;
      })
      .then(function (res) {
        showToast('All local patient records cleared.', 'info');
        return res;
      });
  }

  function exportLocalBackup(filename) {
    if (!window.fetch) return Promise.resolve({ ok: false });
    return window.fetch('/api/local-store', { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to export local backup');
        return parseJsonResponse(r, 'Failed to export local backup.');
      })
      .then(function (data) {
        var json = JSON.stringify(data, null, 2);
        var blob = new Blob([json], { type: 'application/json' });
        var url = URL.createObjectURL(blob);
        var a = document.createElement('a');
        var stamp = new Date().toISOString().slice(0, 10);
        a.href = url;
        a.download = filename || ('pulse-clinic-backup-' + stamp + '.json');
        document.body.appendChild(a);
        a.click();
        setTimeout(function () {
          a.remove();
          URL.revokeObjectURL(url);
        }, 250);
        showToast('Local clinic backup JSON downloaded.', 'success');
        return { ok: true, counts: data.counts || {} };
      });
  }

  function importLocalBackup(jsonOrObj) {
    var payload = jsonOrObj;
    if (typeof jsonOrObj === 'string') {
      try { payload = JSON.parse(jsonOrObj); } catch (e) { return Promise.reject(new Error('Invalid JSON backup file.')); }
    }
    if (!payload || typeof payload !== 'object') {
      return Promise.reject(new Error('Backup payload must be a JSON object.'));
    }
    var statePayload = payload.state && typeof payload.state === 'object' ? payload.state : payload;
    return postLocalStore('/api/local-store/import', { state: statePayload }, 'Local clinic backup restored.');
  }

  function scorePatientWasm(query, text) {
    if (window.pulseWasm && typeof window.pulseWasm.scoreMatch === 'function') {
      return window.pulseWasm.scoreMatch(query, text);
    }
    var idx = String(text || '').toLowerCase().indexOf(String(query || '').toLowerCase());
    return idx === 0 ? 100 : (idx > 0 ? 60 : 0);
  }

  function fetchPatientsList(force) {
    if (isPublicAuthPage()) return Promise.resolve([]);
    if (!force && patientsCache && (Date.now() - patientsCacheAt) < 5000) {
      return Promise.resolve(patientsCache);
    }
    if (!force && patientsInFlight) return patientsInFlight;
    var req = window.fetch('/api/patients?active=true', { credentials: 'same-origin', cache: 'no-store' })
      .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null; })
      .then(function (data) {
        if (data && Array.isArray(data.patients)) {
          patientsCache = data.patients;
          patientsCacheAt = Date.now();
          return patientsCache;
        }
        return window.fetch('/home/patientsearch?term=', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r2) { return r2.ok ? parseJsonResponse(r2).catch(function () { return []; }) : []; })
          .then(function (arr) {
            patientsCache = (Array.isArray(arr) ? arr : []).map(function (line) {
              var parts = String(line).split(' - ');
              return { id: parts[0] || '', fullName: parts[1] || line, mobile: parts[2] || '', fileNumber: parts[3] || '' };
            });
            patientsCacheAt = Date.now();
            return patientsCache;
          });
      })
      .catch(function () { return []; })
      .then(function (list) {
        if (patientsInFlight === req) patientsInFlight = null;
        return list;
      });
    patientsInFlight = req;
    return req;
  }

  /* 1. Mobile / Tablet Off-Canvas Navigation Drawer (<= 991px) */
  var lastDrawerTrigger = null;

  function ensureSidebarBackdrop() {
    var bd = document.querySelector('.ui-sidebar-backdrop');
    if (!bd) {
      bd = document.createElement('div');
      bd.className = 'ui-sidebar-backdrop';
      bd.setAttribute('aria-hidden', 'true');
      document.body.appendChild(bd);
    }
    if (!bd.dataset.uiBdBound) {
      bd.dataset.uiBdBound = '1';
      bd.addEventListener('mousedown', function (e) { e.preventDefault(); e.stopPropagation(); });
      bd.addEventListener('click', function (e) {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer(true);
      });
    }
    return bd;
  }

  function setDrawerTriggersExpanded(val) {
    document.querySelectorAll('#dekstopMenuIcon, [data-toggle="offcanvas"]').forEach(function (el) {
      el.setAttribute('aria-expanded', val ? 'true' : 'false');
    });
  }

  var drawerAnimTimer = null;
  function pulseDrawerAnim() {
    document.body.classList.add('ui-drawer-animating');
    clearTimeout(drawerAnimTimer);
    drawerAnimTimer = setTimeout(function () {
      document.body.classList.remove('ui-drawer-animating');
    }, 240);
  }

  function openDrawer(trigger) {
    if (window.innerWidth > 991) return;
    var drawer = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
    if (!drawer) return;
    closeAccountMenu(false);
    closeAlertsMenu(false);
    closeCurrencyPopover(false);
    lastDrawerTrigger = trigger || document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
    var bd = ensureSidebarBackdrop();
    pulseDrawerAnim();
    document.body.classList.add('sidebar-open', 'ui-drawer-open');
    drawer.classList.add('is-open');
    bd.classList.add('is-open');
    setDrawerTriggersExpanded(true);
    setTimeout(function () {
      if (window.uiA11y && window.uiA11y.focusInto) {
        window.uiA11y.focusInto(drawer);
      } else {
        var firstLink = drawer.querySelector('a[href], button:not([disabled])');
        if (firstLink) try { firstLink.focus(); } catch (e) {}
      }
    }, 30);
  }

  function closeDrawer(restoreFocus) {
    var drawer = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
    var bd = document.querySelector('.ui-sidebar-backdrop');
    if (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open')) {
      pulseDrawerAnim();
    }
    document.body.classList.remove('sidebar-open', 'ui-drawer-open');
    if (drawer) drawer.classList.remove('is-open');
    if (bd) bd.classList.remove('is-open');
    setDrawerTriggersExpanded(false);
    if (restoreFocus) {
      var trig = lastDrawerTrigger || document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
      if (trig && document.contains(trig)) {
        setTimeout(function () { try { trig.focus(); } catch (e) {} }, 30);
      }
    }
  }

  function toggleDrawer(trigger) {
    if (window.innerWidth > 991) return;
    var isOpen = document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open');
    if (isOpen) closeDrawer(true);
    else openDrawer(trigger);
  }

  function wireMobileDrawer() {
    document.addEventListener('click', function (e) {
      if (window.innerWidth > 991) return;
      var trig = e.target && e.target.closest ? e.target.closest('#dekstopMenuIcon, [data-toggle="offcanvas"]') : null;
      if (trig) {
        e.preventDefault();
        e.stopImmediatePropagation();
        toggleDrawer(trig);
        return;
      }
      var bdHit = e.target && e.target.closest ? e.target.closest('.ui-sidebar-backdrop') : null;
      if (bdHit && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDrawer(true);
        return;
      }
      var closeHit = e.target && e.target.closest ? e.target.closest('#uiDrawerCloseBtn') : null;
      if (closeHit) {
        e.preventDefault();
        e.stopImmediatePropagation();
        closeDrawer(true);
        return;
      }
      var navLink = e.target && e.target.closest ? e.target.closest('#dekstopmenu a[href], aside.main-sidebar a[href]') : null;
      if (navLink && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        closeDrawer(false);
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        e.preventDefault();
        closeDrawer(true);
      }
    });

    window.addEventListener('resize', function () {
      if (window.innerWidth > 991 && (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open'))) {
        closeDrawer(false);
      }
    });
  }

  /* 1b. Canonical Account Dropdown (#UserdropdownMenuButton & Mobile variant) */
  function getAccountMenuPairs() {
    var pairs = [];
    var dBtn = document.getElementById('UserdropdownMenuButton');
    var dCard = document.getElementById('UserdropdownMenuCard');
    if (dBtn && dCard) pairs.push({ btn: dBtn, card: dCard });
    var mBtn = document.getElementById('UserdropdownMenuButtonMobile');
    var mCard = document.getElementById('UserdropdownMenuCardMobile');
    if (mBtn && mCard) pairs.push({ btn: mBtn, card: mCard });
    return pairs;
  }

  function closeAccountMenu(restoreFocus) {
    getAccountMenuPairs().forEach(function (pair) {
      var wasOpen = pair.card.style.display === 'block' || pair.card.classList.contains('is-open');
      pair.card.style.display = 'none';
      pair.card.classList.remove('is-open');
      pair.card.setAttribute('aria-hidden', 'true');
      pair.btn.setAttribute('aria-expanded', 'false');
      if (wasOpen && restoreFocus && document.contains(pair.btn)) {
        try { pair.btn.focus(); } catch (e) {}
      }
    });
  }

  function getAlertPairs() {
    var pairs = [];
    [['alertsDropdown', 'desktopAlertsMenu', 'newnotificationdata'], ['mobilealertsDropdown', 'mobileAlertsMenu', 'newmobilenotificationdata']].forEach(function (spec) {
      var btn = document.getElementById(spec[0]);
      var menu = document.getElementById(spec[1]) || (btn && btn.parentElement && btn.parentElement.querySelector('.dropdown-menu'));
      var body = document.getElementById(spec[2]);
      if (btn && menu) pairs.push({ btn: btn, menu: menu, body: body });
    });
    return pairs;
  }

  function closeAlertsMenu(restoreFocus) {
    getAlertPairs().forEach(function (pair) {
      var wasOpen = pair.menu.classList.contains('is-open') || pair.menu.style.display === 'block';
      pair.menu.style.display = 'none';
      pair.menu.classList.remove('is-open');
      pair.menu.setAttribute('aria-hidden', 'true');
      pair.btn.setAttribute('aria-expanded', 'false');
      if (wasOpen && restoreFocus && document.contains(pair.btn)) {
        try { pair.btn.focus(); } catch (e) {}
      }
    });
  }

  function toggleAccountMenu(btn, card) {
    if (!btn || !card) return;
    var isOpen = card.style.display === 'block' || card.classList.contains('is-open');
    closeAlertsMenu(false);
    closeCurrencyPopover(false);
    closeAccountMenu(false);
    if (!isOpen) {
      card.style.display = 'block';
      card.classList.add('is-open');
      card.setAttribute('aria-hidden', 'false');
      btn.setAttribute('aria-expanded', 'true');
    }
  }

  function wireAccountDropdown() {
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('#UserdropdownMenuButton, #UserdropdownMenuButtonMobile') : null;
      if (btn) {
        var cardId = btn.id === 'UserdropdownMenuButtonMobile' ? 'UserdropdownMenuCardMobile' : 'UserdropdownMenuCard';
        var card = document.getElementById(cardId) || btn.parentElement.querySelector('.accountSettingMenuCard, .accountSettingMenuCardMobile, [role="menu"]');
        if (card) {
          e.preventDefault();
          e.stopPropagation();
          e.stopImmediatePropagation();
          toggleAccountMenu(btn, card);
          return;
        }
      }

      var inCard = e.target && e.target.closest ? e.target.closest('#UserdropdownMenuCard, #UserdropdownMenuCardMobile') : null;
      if (!inCard) {
        closeAccountMenu(false);
      }
    }, true);

    document.addEventListener('keydown', function (e) {
      var activeCard = document.querySelector('#UserdropdownMenuCard[style*="display: block"], #UserdropdownMenuCardMobile[style*="display: block"], #UserdropdownMenuCard.is-open, #UserdropdownMenuCardMobile.is-open');
      if (!activeCard) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        closeAccountMenu(true);
        return;
      }
      if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && (activeCard.contains(document.activeElement) || document.activeElement.id === 'UserdropdownMenuButton' || document.activeElement.id === 'UserdropdownMenuButtonMobile')) {
        var items = Array.prototype.slice.call(activeCard.querySelectorAll('a[href], button:not([disabled]), [role="menuitem"]'));
        if (!items.length) return;
        e.preventDefault();
        var cur = items.indexOf(document.activeElement);
        var next = e.key === 'ArrowDown'
          ? (cur < 0 ? 0 : (cur + 1) % items.length)
          : (cur <= 0 ? items.length - 1 : cur - 1);
        try { items[next].focus(); } catch (err) {}
      }
    });
  }

  function wireAlertsDropdown() {
    document.addEventListener('click', function (e) {
      var trig = e.target && e.target.closest ? e.target.closest('#alertsDropdown, #mobilealertsDropdown') : null;
      if (trig) {
        var menu = trig.parentElement && trig.parentElement.querySelector('.dropdown-menu');
        if (!menu) return;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeAccountMenu(false);
        closeCurrencyPopover(false);
        var willOpen = !(menu.classList.contains('is-open') || menu.style.display === 'block');
        closeAlertsMenu(false);
        if (willOpen) {
          menu.style.display = 'block';
          menu.classList.add('is-open');
          menu.setAttribute('aria-hidden', 'false');
          trig.setAttribute('aria-expanded', 'true');
          var body = menu.querySelector('.notificationContent');
          if (body) {
            body.innerHTML = '<div class="p-3 small text-muted">Loading alerts...</div>';
            window.fetch('/home/getappointmentnotification', { credentials: 'same-origin' })
              .then(function (r) { return r.ok ? r.text() : ''; })
              .then(function (html) {
                body.innerHTML = html || '<div class="p-3 small text-muted">No upcoming appointment alerts.</div>';
              })
              .catch(function () {
                body.innerHTML = '<div class="p-3 small text-muted">Unable to load notifications.</div>';
              });
          }
        }
        return;
      }
      var inAlerts = e.target && e.target.closest ? e.target.closest('#desktopAlertsMenu, #mobileAlertsMenu, .ui-alerts-menu') : null;
      if (!inAlerts) closeAlertsMenu(false);
    }, true);

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        var openMenu = document.querySelector('.ui-alerts-menu.is-open');
        if (openMenu) {
          e.preventDefault();
          closeAlertsMenu(true);
        }
      }
    });
  }

  /* 1b-ii. Topbar Currency Switcher & Live Money Converter (#uiCurrencyMenuBtn / #uiCurrencyPopover) */
  var lastCurrencyTrigger = null;

  function closeCurrencyPopover(restoreFocus) {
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
      try { lastCurrencyTrigger.focus(); } catch (e) {}
    }
  }

  function applyClinicCurrency(nextCode, convertExisting) {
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

  function wireCurrencyPopover() {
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
        setTimeout(function () { try { convAmtEl.focus(); } catch (e) {} }, 15);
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
            window.location.reload();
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

  /* 1c. Unified Mobile Search Bar Toggle & Submit (#mobSearch / #desktopSearch) */
  function wireMobileSearch() {
    var mobBar = document.getElementById('mobSearch');
    function syncMobBarState() {
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      if (window.innerWidth <= 991) {
        mobBar.style.display = 'flex';
        mobBar.setAttribute('aria-hidden', 'false');
      } else {
        mobBar.style.display = 'none';
        mobBar.setAttribute('aria-hidden', 'true');
      }
    }
    syncMobBarState();
    window.addEventListener('resize', syncMobBarState);

    document.addEventListener('click', function (e) {
      var toggle = e.target && e.target.closest ? e.target.closest('[data-ui-mob-search-toggle], #uiMobileSearchToggle') : null;
      if (!toggle) return;
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      e.preventDefault();
      var open = window.getComputedStyle(mobBar).display === 'none';
      mobBar.style.display = open ? 'flex' : 'none';
      mobBar.setAttribute('aria-hidden', open ? 'false' : 'true');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var inp = mobBar.querySelector('input');
        if (inp) try { inp.focus(); } catch (err) {}
      }
    });

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (!form || !form.matches) return;
      if (!form.matches('#desktopSearch, #mobSearch form')) return;
      var input = form.querySelector('input[type="search"], input[type="text"]');
      var q = (input && input.value || '').trim();
      var openDropdown = form.querySelector('.ui-search-dropdown[role="listbox"]');
      if (openDropdown && openDropdown.style.display !== 'none') {
        var act = openDropdown.querySelector('.ui-search-item.is-active[role="option"]');
        var targetUrl = act && act.getAttribute('data-detail-url');
        if (targetUrl) {
          e.preventDefault();
          window.location.href = targetUrl;
          return;
        }
      }
      e.preventDefault();
      window.location.href = q ? ('/home/search?q=' + encodeURIComponent(q)) : '/home/search';
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Enter') return;
      var input = e.target;
      if (!input || !input.closest || !input.closest('#mobSearch')) return;
      if (input.form) return; // handled by submit listener
      var parent = input.parentElement;
      var dd = parent && parent.querySelector('.ui-search-dropdown');
      if (dd && dd.style.display !== 'none') {
        var act = dd.querySelector('.ui-search-item.is-active[role="option"]');
        if (act) return; // global dropdown handler handles it
      }
      e.preventDefault();
      var q = (input.value || '').trim();
      window.location.href = q ? ('/home/search?q=' + encodeURIComponent(q)) : '/home/search';
    });
  }

  /* 2. Reusable Accessible Confirmation Modal */
  var confirmModalSeq = 0;
  function openConfirmModal(opts) {
    var cfg = opts || {};
    var prevFocus = document.activeElement;
    confirmModalSeq += 1;
    var titleId = 'uiConfirmTitle_' + confirmModalSeq;
    var bodyId = 'uiConfirmBody_' + confirmModalSeq;
    return new Promise(function (resolve) {
      var backdrop = document.createElement('div');
      backdrop.className = 'ui-modal-backdrop';
      backdrop.setAttribute('data-ui-modal', 'open');

      var dialog = document.createElement('div');
      dialog.className = 'ui-confirm-dialog';
      dialog.setAttribute('role', 'alertdialog');
      dialog.setAttribute('aria-modal', 'true');
      dialog.setAttribute('aria-labelledby', titleId);
      dialog.setAttribute('aria-describedby', bodyId);

      var confirmClass = cfg.danger !== false ? 'ui-btn ui-btn-danger' : 'ui-btn ui-btn-primary';
      dialog.innerHTML =
        '<div class="ui-confirm-dialog-header" id="' + titleId + '">' + escHtml(cfg.title || 'Confirm Action') + '</div>' +
        '<div class="ui-confirm-dialog-body" id="' + bodyId + '">' + escHtml(cfg.message || 'Are you sure you want to proceed?') + '</div>' +
        '<div class="ui-confirm-dialog-actions">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">' + escHtml(cfg.cancelLabel || 'Cancel') + '</button>' +
          '<button type="button" class="' + confirmClass + '" data-ui-modal-confirm="1">' + escHtml(cfg.confirmLabel || 'Confirm') + '</button>' +
        '</div>';

      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);

      var finished = false;
      function finish(result) {
        if (finished) return;
        finished = true;
        if (typeof window.uiCloseModal === 'function') {
          window.uiCloseModal(backdrop, { openerEl: prevFocus });
        } else if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
          try { prevFocus.focus(); } catch (e) {}
        }
        backdrop.remove();
        resolve(result);
      }

      if (typeof window.uiOpenModal === 'function') {
        window.uiOpenModal(backdrop, prevFocus);
      } else {
        setTimeout(function () {
          var btn = dialog.querySelector('[data-ui-modal-close]');
          if (btn) try { btn.focus(); } catch (e) {}
        }, 20);
      }

      backdrop.addEventListener('click', function (e) {
        if (e.target === backdrop) finish(false);
      });
      backdrop.addEventListener('ui:escape-modal', function (ev) {
        ev.preventDefault();
        finish(false);
      });
      backdrop.addEventListener('ui:modal-close', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-close]').addEventListener('click', function () { finish(false); });
      dialog.querySelector('[data-ui-modal-confirm]').addEventListener('click', function () { finish(true); });
    });
  }

  function detectDestructiveControl(el) {
    if (!el || el.closest('.ui-confirm-dialog, .ui-quickbook-dialog')) return null;
    if (el.hasAttribute('data-ui-self-confirm') || el.id === 'btnDeactivatePatientAction' || el.id === 'removeConditions' || el.id === 'clearLocalPatientsBtn') return null;
    if (el.hasAttribute('data-ui-confirm')) {
      return {
        title: el.getAttribute('data-ui-confirm-title') || 'Confirm Action',
        message: el.getAttribute('data-ui-confirm') || 'Are you sure you want to continue?',
        confirmLabel: el.getAttribute('data-ui-confirm-label') || 'Confirm',
        danger: true
      };
    }
    var text = (el.textContent || el.value || el.getAttribute('aria-label') || el.getAttribute('title') || '').replace(/\s+/g, ' ').trim();
    var lower = text.toLowerCase();
    var id = (el.id || '').toLowerCase();
    var cls = String(el.className || '').toLowerCase();
    var hx = (el.getAttribute('hx-post') || el.getAttribute('hx-get') || '').toLowerCase();

    if (/patientcheckout/.test(hx) || (lower === 'out' && el.closest('#todayCheckin, #AppointmentListTable'))) {
      return { title: 'Check Out Patient', message: 'Mark this patient as checked out from the clinic?', confirmLabel: 'Check Out', danger: true };
    }
    if (/cancel appointment|cancelappt|deleteevent/.test(lower + ' ' + id + ' ' + cls + ' ' + hx)) {
      return { title: 'Cancel Appointment', message: 'Are you sure you want to cancel this appointment?', confirmLabel: 'Cancel Appointment', danger: true };
    }
    if (/\/settings\/[^/]+\/delete/.test(hx)) {
      return { title: 'Delete Setting Entry', message: 'Are you sure you want to delete this setting entry?', confirmLabel: 'Delete', danger: true };
    }
    if (/deactivate patient/.test(lower) || /patient\/deactivate/.test(hx)) {
      return { title: 'Deactivate Patient', message: 'Deactivate this patient record? You can reactivate it later from Search.', confirmLabel: 'Deactivate', danger: true };
    }
    if (/remove all conditions/.test(lower)) {
      return { title: 'Remove All Conditions', message: 'Remove all charted dental conditions for this patient?', confirmLabel: 'Remove All', danger: true };
    }
    if (/clear all patient data|clear patients|reset demo data|reset local/.test(lower) || /local-store\/(reset|clear-patients)/.test(hx)) {
      return {
        title: 'Clear All Patient Data',
        message: 'Clear all local patient records, appointments, clinical charts, and bills? Clinic settings and practitioner details remain intact.',
        confirmLabel: 'Clear All Data',
        danger: true
      };
    }
    return null;
  }

  function wireDestructiveConfirmations() {
    document.addEventListener('htmx:confirm', function (e) {
      var elt = e.detail && e.detail.elt;
      var msg = (e.detail && e.detail.question) || (elt && elt.getAttribute('data-ui-confirm'));
      if (!msg) return;
      e.preventDefault();
      openConfirmModal({
        title: (elt && elt.getAttribute('data-ui-confirm-title')) || 'Confirm Action',
        message: msg,
        confirmLabel: (elt && elt.getAttribute('data-ui-confirm-label')) || 'Confirm',
        danger: true
      }).then(function (ok) {
        if (ok && e.detail && typeof e.detail.issueRequest === 'function') {
          e.detail.issueRequest(true);
        }
      });
    });

    document.addEventListener('click', function (e) {
      var target = e.target && e.target.closest ? e.target.closest('button, a, input[type="submit"], input[type="button"], [data-ui-confirm]') : null;
      if (!target) return;
      if (target.dataset.uiConfirmed === '1') {
        delete target.dataset.uiConfirmed;
        return;
      }
      if (target.hasAttribute('hx-confirm')) return;
      var spec = detectDestructiveControl(target);
      if (!spec) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      openConfirmModal(spec).then(function (ok) {
        if (!ok) return;
        target.dataset.uiConfirmed = '1';
        target.click();
      });
    }, true);
  }

  /* 3. True In-Page Quick-Book Appointment Modal */
  function hydrateQuickBookSafety(dialog, patientId) {
    var safetyEl = dialog.querySelector('#uiQuickBookSafety');
    if (!safetyEl) return;
    if (!patientId) {
      safetyEl.style.display = 'none';
      safetyEl.textContent = '';
      return;
    }
    safetyEl.style.display = 'block';
    safetyEl.textContent = 'Checking patient safety alerts...';
    Promise.all([
      window.fetch('/patient/getmedicalconditionlist?patientid=' + encodeURIComponent(patientId), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return []; }) : []; }).catch(function () { return []; }),
      fetchPatientsList().catch(function () { return []; })
    ])
      .then(function (pair) {
        var items = Array.isArray(pair[0]) ? pair[0] : [];
        var pts = Array.isArray(pair[1]) ? pair[1] : [];
        var p = pts.find(function (x) { return String(x.id) === String(patientId); });
        var names = items.map(function (c) {
          return typeof c === 'string' ? c : (c.name || c.conditionName || c.title || '');
        }).filter(Boolean);
        if (p) {
          [p.allergies, p.medicalHistory].forEach(function (field) {
            var s = String(field || '').trim();
            if (s && !/^none$/i.test(s)) {
              s.split(/[,;]+/).forEach(function (part) {
                var clean = part.trim();
                if (clean && !/^none$/i.test(clean) && names.indexOf(clean) === -1) names.push(clean);
              });
            }
          });
        }
        if (!names.length) {
          safetyEl.className = 'ui-alert ui-alert-success mb-3';
          safetyEl.textContent = 'Safety Summary: No recorded medical allergies or alerts.';
        } else {
          safetyEl.className = 'ui-alert ui-alert-error mb-3';
          safetyEl.textContent = 'Medical Alerts: ' + names.join(', ');
        }
      })
      .catch(function () {
        safetyEl.className = 'ui-alert ui-alert-info mb-3';
        safetyEl.textContent = 'Safety Summary: Unable to load medical alerts.';
      });
  }

  function getDashboardBranchId() {
    var sel = document.getElementById('dashboardBranchFilter');
    return (sel && sel.value) ? String(sel.value) : 'all';
  }

  function applyDashboardKpisToDom(kpis) {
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

  function refreshDashboardKpis(locationId) {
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

  function emitRefreshEvent(detail) {
    var now = Date.now();
    var src = detail && detail.source;
    if ((src === 'poll' || src === 'focus' || src === 'visibility') && (now - lastRefreshAt) < 5000) return;
    lastRefreshAt = now;
    refreshDashboardKpis();
    try {
      document.dispatchEvent(new CustomEvent('dentagram:refresh', { detail: detail || {} }));
    } catch (e) {}
  }

  function notifyDataChanged(topic, opts) {
    patientsCache = null;
    patientsCacheAt = 0;
    localStoreLastPayload = null;
    localStoreLastAt = 0;
    var kpisFresh = Boolean((opts && opts.skipSelfKpiFetch) || (Date.now() - lastKpiHeaderAppliedAt) < 1000);
    var payload = { topic: String(topic || 'general'), tenantId: getCurrentTenantId(), ts: Date.now(), kpisFresh: kpisFresh };
    if (!kpisFresh) refreshDashboardKpis();
    try {
      document.dispatchEvent(new CustomEvent('dentagram:data-changed', { detail: payload }));
    } catch (e) {}
    try {
      if (syncChannel) syncChannel.postMessage(payload);
    } catch (e) {}
    try {
      if (window.localStorage) window.localStorage.setItem(SYNC_PULSE_KEY, JSON.stringify(payload));
    } catch (e) {}
  }

  function refreshActiveScheduleViews(bookedDate) {
    var loc = getDashboardBranchId();
    var locQs = loc && loc !== 'all' ? ('locationId=' + encodeURIComponent(loc)) : '';
    var todayEl = document.getElementById('todayAppointment');
    if (todayEl) {
      window.fetch('/home/todayappointments' + (locQs ? '?' + locQs : ''), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load today\'s appointments (HTTP ' + r.status + ').');
          return r.text();
        })
        .then(function (html) {
          if (html) {
            todayEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(todayEl);
            var countMatch = html.match(/Scheduled Appointments \((\d+)\)/);
            if (countMatch) {
              document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = countMatch[1]; });
            }
          }
        })
        .catch(function (err) {
          showErrorBanner(formatFriendlyError(err, 'Could not load today\'s appointments. Please try again.'), function () {
            refreshActiveScheduleViews(bookedDate);
          });
        });
    }
    var checkinEl = document.getElementById('todayCheckin');
    if (checkinEl) {
      window.fetch('/home/todaycheckins' + (locQs ? '?' + locQs : ''), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          if (!r.ok) throw new Error('Could not load today\'s check-ins (HTTP ' + r.status + ').');
          return r.text();
        })
        .then(function (html) {
          if (html) {
            checkinEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(checkinEl);
          }
        })
        .catch(function (err) {
          showErrorBanner(formatFriendlyError(err, 'Could not load today\'s check-ins. Please try again.'), function () {
            refreshActiveScheduleViews(bookedDate);
          });
        });
    }
    var timingsEl = document.getElementById('AppointmentTimingsdiv');
    if (timingsEl) {
      var activeCard = document.querySelector('#appointmentDayScroll .selectedDayScrollItem, #appointmentDayScroll .DayScrollItem.active');
      var activeDate = (activeCard && activeCard.getAttribute('data-appointmentdate')) || bookedDate || '';
      var tParams = [];
      if (activeDate) tParams.push('date=' + encodeURIComponent(activeDate));
      if (locQs) tParams.push(locQs);
      window.fetch('/home/getappointmenttimings' + (tParams.length ? '?' + tParams.join('&') : ''), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html) {
            timingsEl.innerHTML = html;
            if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(timingsEl);
          }
        })
        .catch(function () {});
    }
    var recentEl = document.getElementById('recentActivity');
    if (recentEl) {
      window.fetch('/home/getrecentactivity' + (locQs ? '?' + locQs : ''), { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) {
          var hdrCount = r.headers.get('X-Active-Patients-Count');
          return r.ok ? r.text().then(function (html) { return { html: html, hdrCount: hdrCount }; }) : null;
        })
        .then(function (res) {
          if (res && res.html) {
            recentEl.innerHTML = res.html;
            var tbl = recentEl.querySelector('#recentActivityTable');
            var exact = (tbl && tbl.getAttribute('data-active-count')) || res.hdrCount;
            var cntEl = document.getElementById('recentActivityCount');
            if (cntEl) {
              cntEl.textContent = exact != null ? String(exact) : String(recentEl.querySelectorAll('tr.dashboardPatientDetail').length);
            }
          }
        })
        .catch(function () {});
    }
    if (window.jQuery && window.jQuery('#calendar').length && typeof window.jQuery('#calendar').fullCalendar === 'function') {
      try { window.jQuery('#calendar').fullCalendar('refetchEvents'); } catch (e) {}
    }
    if (typeof window.GetTimelineView === 'function') {
      try { window.GetTimelineView(window.flagA || 1); } catch (e) {}
    }
    if (typeof window.GetBillingDetail === 'function') {
      try { window.GetBillingDetail(); } catch (e) {}
    }
    if (window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0 && typeof window.loadAppointments === 'function') {
      try { window.loadAppointments(); } catch (e) {}
    } else {
      var listContainer = document.getElementById('AppointmentListContainer') || document.getElementById('AppointmentList');
      if (listContainer && window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0) {
        window.fetch('/home/appointmentlist?partial=true', { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            if (html) {
              listContainer.innerHTML = html;
              if (window.htmx && typeof window.htmx.process === 'function') window.htmx.process(listContainer);
            }
          })
          .catch(function () {});
      }
    }
    if ((Date.now() - lastKpiHeaderAppliedAt) >= 1000) refreshDashboardKpis(loc);
  }

  function parseTime12h(raw) {
    var s = String(raw || '').trim().toUpperCase().replace(/\s+/g, ' ');
    var m12 = s.match(/^(\d{1,2}):(\d{1,2})\s*(AM|PM)$/);
    if (m12) {
      var h = parseInt(m12[1], 10);
      var min = Math.min(59, Math.max(0, parseInt(m12[2], 10)));
      if (h < 1) h = 12;
      if (h > 12) h = ((h - 1) % 12) + 1;
      return {
        hour: h,
        minute: min,
        period: m12[3],
        label: String(h).padStart(2, '0') + ':' + String(min).padStart(2, '0') + ' ' + m12[3]
      };
    }
    var m24 = s.match(/^(\d{1,2}):(\d{1,2})$/);
    if (m24) {
      var h24 = parseInt(m24[1], 10);
      var min24 = Math.min(59, Math.max(0, parseInt(m24[2], 10)));
      var per = h24 >= 12 ? 'PM' : 'AM';
      var h12 = h24 % 12 || 12;
      return {
        hour: h12,
        minute: min24,
        period: per,
        label: String(h12).padStart(2, '0') + ':' + String(min24).padStart(2, '0') + ' ' + per
      };
    }
    return { hour: 9, minute: 0, period: 'AM', label: '09:00 AM' };
  }

  function buildCustomScrollableTimePicker(hostEl, timeInput, dateInput, initialBooked, opts) {
    if (!hostEl || !timeInput) return;
    var pickerOpts = opts || {};
    var locSelect = pickerOpts.locSelect || null;
    var currentEventId = String(pickerOpts.eventId || '0');
    var conflictEl = pickerOpts.conflictEl || null;
    var isTodayDate = Boolean(pickerOpts.isToday);
    var nowMinsIST = (pickerOpts.nowMinutesIST !== undefined && pickerOpts.nowMinutesIST !== null) ? Number(pickerOpts.nowMinutesIST) : -1;
    var pastSet = new Set((Array.isArray(pickerOpts.pastTimes) ? pickerOpts.pastTimes : []).map(function (t) { return parseTime12h(t).label; }));
    var bookedDetails = Array.isArray(pickerOpts.bookedDetails) ? pickerOpts.bookedDetails.slice() : [];
    var bookedSet = new Set((Array.isArray(initialBooked) ? initialBooked : []).map(function (t) { return parseTime12h(t).label; }));
    var blockedSlots = Array.isArray(pickerOpts.blockedSlots) ? pickerOpts.blockedSlots.slice() : [];
    var blockedSet = new Set((Array.isArray(pickerOpts.blockedTimes) ? pickerOpts.blockedTimes : []).map(function (t) { return parseTime12h(t).label; }));

    function toMins24(tp) {
      var h = tp.hour % 12;
      if (tp.period === 'PM') h += 12;
      return h * 60 + tp.minute;
    }

    var initialTimeLabel = parseTime12h(timeInput.value || '09:00 AM').label;

    function isSlotPast(slotLabel) {
      if (!isTodayDate) return false;
      if (currentEventId !== '0' && slotLabel === initialTimeLabel) return false;
      if (pastSet.has(slotLabel)) return true;
      if (nowMinsIST >= 0) return toMins24(parseTime12h(slotLabel)) < nowMinsIST;
      return false;
    }

    function getBlockedSlotFor(slotLabel) {
      var activeLoc = (locSelect && locSelect.value) || '';
      var mins = toMins24(parseTime12h(slotLabel));
      for (var i = 0; i < blockedSlots.length; i++) {
        var b = blockedSlots[i];
        if (!b) continue;
        if (activeLoc && b.locationId && String(b.locationId) !== String(activeLoc)) continue;
        var hasRange = b.startMins !== undefined && b.startMins !== null && b.endMins !== undefined && b.endMins !== null && Number.isFinite(Number(b.startMins)) && Number.isFinite(Number(b.endMins));
        var inRange = hasRange
          ? (mins >= Number(b.startMins) && mins < Number(b.endMins))
          : (b.startTime ? parseTime12h(b.startTime).label === slotLabel : false);
        if (inRange) {
          return {
            reason: String(b.reason || b.title || 'Blocked slot').trim() || 'Blocked slot',
            startTime: b.startTime ? parseTime12h(b.startTime).label : '',
            endTime: b.endTime ? parseTime12h(b.endTime).label : ''
          };
        }
      }
      if (blockedSet.has(slotLabel)) {
        return { reason: 'Blocked slot', startTime: '', endTime: '' };
      }
      return null;
    }
    var current = parseTime12h(timeInput.value || '09:00 AM');
    var activePeriodTab = (current.period === 'AM' || (current.period === 'PM' && current.hour === 12)) ? 'morning'
      : (current.hour < 5 ? 'afternoon' : 'evening');

    var hours = [];
    for (var h = 1; h <= 12; h++) hours.push(h);
    var minutes = [];
    for (var m = 0; m < 60; m += 5) minutes.push(m);
    var periods = ['AM', 'PM'];

    var quickRanges = {
      morning: { startH: 9, endH: 12 },
      afternoon: { startH: 13, endH: 16 },
      evening: { startH: 17, endH: 20 }
    };

    function genSlotsFor(tabKey) {
      var r = quickRanges[tabKey] || quickRanges.morning;
      var out = [];
      for (var hh = r.startH; hh <= r.endH; hh++) {
        for (var mm = 0; mm < 60; mm += 15) {
          if (hh === 20 && mm > 30) continue;
          var mer = hh >= 12 ? 'PM' : 'AM';
          var h12 = hh % 12 || 12;
          out.push(String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' ' + mer);
        }
      }
      return out;
    }

    hostEl.innerHTML =
      '<div class="ui-time-picker">' +
        '<div class="ui-tp-wheel-box">' +
          '<div class="ui-tp-head">' +
            '<span class="ui-tp-title">Custom Time</span>' +
            '<span class="ui-tp-live tabular-nums" data-tp-live="1">' + escHtml(current.label) + '</span>' +
          '</div>' +
          '<div class="ui-tp-wheels" role="group" aria-label="Scrollable hour, minute, and AM/PM picker">' +
            '<div class="ui-tp-col">' +
              '<div class="ui-tp-col-label">Hr</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="hour" tabindex="0" aria-label="Select hour">' +
                hours.map(function (hr) {
                  var lbl = String(hr).padStart(2, '0');
                  return '<button type="button" class="ui-tp-opt tabular-nums" data-val="' + hr + '">' + lbl + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="ui-tp-col">' +
              '<div class="ui-tp-col-label">Min</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="minute" tabindex="0" aria-label="Select minute">' +
                minutes.map(function (mn) {
                  var lbl = String(mn).padStart(2, '0');
                  return '<button type="button" class="ui-tp-opt tabular-nums" data-val="' + mn + '">' + lbl + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
            '<div class="ui-tp-col ui-tp-col-mer">' +
              '<div class="ui-tp-col-label">AM/PM</div>' +
              '<div class="ui-tp-wheel" data-tp-wheel="period" tabindex="0" aria-label="Select AM or PM">' +
                periods.map(function (pr) {
                  return '<button type="button" class="ui-tp-opt" data-val="' + pr + '">' + pr + '</button>';
                }).join('') +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>' +
        '<div class="ui-tp-slots-box">' +
          '<div class="ui-tp-head">' +
            '<div class="ui-tp-tabs" role="tablist" aria-label="Quick slot period">' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="morning" role="tab">Morning</button>' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="afternoon" role="tab">Afternoon</button>' +
              '<button type="button" class="ui-tp-tab" data-tp-tab="evening" role="tab">Evening</button>' +
            '</div>' +
          '</div>' +
          '<div class="ui-tp-slots-grid" data-tp-slots="1" tabindex="0" aria-label="Scrollable quick time slots"></div>' +
        '</div>' +
      '</div>';

    var liveBadge = hostEl.querySelector('[data-tp-live]');
    var slotsGrid = hostEl.querySelector('[data-tp-slots]');

    function scrollOptionIntoView(wheel, opt, instant) {
      if (!wheel || !opt) return;
      var wRect = wheel.getBoundingClientRect();
      var oRect = opt.getBoundingClientRect();
      if (wRect.height > 0 && oRect.height > 0) {
        var nextTop = wheel.scrollTop + (oRect.top - wRect.top) - (wheel.clientHeight / 2) + (oRect.height / 2);
        wheel.scrollTo({ top: Math.max(0, nextTop), behavior: instant ? 'auto' : 'smooth' });
      } else {
        var fallbackTop = opt.offsetTop - (wheel.clientHeight / 2) + (opt.offsetHeight / 2);
        wheel.scrollTop = Math.max(0, fallbackTop);
      }
    }

    function syncConflictWarning() {
      if (!conflictEl) return;
      var activeLoc = (locSelect && locSelect.value) || '';
      var chosen = current.label;
      var blockedHit = getBlockedSlotFor(chosen);
      if (blockedHit) {
        var rangeTxt = (blockedHit.startTime && blockedHit.endTime) ? (' (' + escHtml(blockedHit.startTime) + ' &ndash; ' + escHtml(blockedHit.endTime) + ')') : '';
        conflictEl.innerHTML = '<strong>Time slot blocked:</strong> ' + escHtml(chosen) + rangeTxt + ' &mdash; ' + escHtml(blockedHit.reason) + '. Please choose another slot.';
        conflictEl.style.display = 'block';
        return;
      }
      var hit = bookedDetails.find(function (b) {
        if (!b || parseTime12h(b.time).label !== chosen) return false;
        if (currentEventId && currentEventId !== '0' && String(b.id) === currentEventId) return false;
        if (activeLoc && b.locationId && String(b.locationId) !== String(activeLoc)) return false;
        return true;
      });
      if (hit) {
        conflictEl.innerHTML = '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' is reserved for <strong>' + escHtml(hit.title || 'another patient') + '</strong> &mdash; saving will prompt before double-booking.';
        conflictEl.style.display = 'block';
      } else if (!activeLoc && bookedSet.has(chosen) && !bookedDetails.length) {
        conflictEl.innerHTML = '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' already has an appointment &mdash; saving will prompt before double-booking.';
        conflictEl.style.display = 'block';
      } else if (toMins24(current) < 9 * 60 || toMins24(current) > 20 * 60 + 30) {
        conflictEl.innerHTML = '<strong>Outside clinic hours:</strong> ' + escHtml(chosen) + ' is outside clinic working hours (09:00 AM &ndash; 08:30 PM).';
        conflictEl.style.display = 'block';
      } else {
        conflictEl.style.display = 'none';
        conflictEl.innerHTML = '';
      }
    }

    function renderQuickSlots() {
      if (!slotsGrid) return;
      hostEl.querySelectorAll('[data-tp-tab]').forEach(function (t) {
        var on = t.getAttribute('data-tp-tab') === activePeriodTab;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.setAttribute('tabindex', on ? '0' : '-1');
      });
      var activeLoc = (locSelect && locSelect.value) || '';
      var list = genSlotsFor(activePeriodTab);
      slotsGrid.innerHTML = list.map(function (slot) {
        var blockedInfo = getBlockedSlotFor(slot);
        var isBlocked = Boolean(blockedInfo);
        var isBooked = !isBlocked && (bookedDetails.length
          ? bookedDetails.some(function (b) {
              return b && parseTime12h(b.time).label === slot &&
                (!currentEventId || currentEventId === '0' || String(b.id) !== currentEventId) &&
                (!activeLoc || !b.locationId || String(b.locationId) === String(activeLoc));
            })
          : bookedSet.has(slot));
        var past = isSlotPast(slot);
        var isSel = !past && !isBlocked && slot === current.label;
        var disAttr = past
          ? ' disabled aria-disabled="true" data-past="true"'
          : (isBlocked
            ? ' disabled aria-disabled="true" data-blocked="true" data-blocked-reason="' + escHtml(blockedInfo.reason) + '" aria-label="' + escHtml(slot + ' (Blocked: ' + blockedInfo.reason + ')') + '"'
            : '');
        var ttl = past
          ? 'Past time slot (already passed IST)'
          : (isBlocked
            ? ('Blocked: ' + blockedInfo.reason + (blockedInfo.startTime && blockedInfo.endTime ? ' (' + blockedInfo.startTime + ' \u2013 ' + blockedInfo.endTime + ')' : ''))
            : (isBooked ? 'Already booked — click to select or inspect conflict' : 'Select ' + slot));
        return '<button type="button" class="ui-tp-slot tabular-nums' + (isBlocked ? ' is-blocked' : (isBooked ? ' is-booked' : '')) + (past ? ' is-past' : '') + (isSel ? ' is-selected' : '') + '"' + disAttr + ' data-tp-slot="' + escHtml(slot) + '" title="' + escHtml(ttl) + '">' +
          (isBooked ? '<span class="ui-tp-slot-dot" aria-hidden="true"></span>' : '') +
          '<span>' + escHtml(slot) + '</span>' +
        '</button>';
      }).join('');
      syncConflictWarning();
    }

    function syncVisualState(shouldScroll, instant) {
      current.label = String(current.hour).padStart(2, '0') + ':' + String(current.minute).padStart(2, '0') + ' ' + current.period;
      timeInput.value = current.label;
      if (liveBadge) liveBadge.textContent = current.label;

      var nearestMin = Math.round(current.minute / 5) * 5;
      if (nearestMin >= 60) nearestMin = 55;

      [
        { key: 'hour', val: String(current.hour) },
        { key: 'minute', val: String(nearestMin) },
        { key: 'period', val: String(current.period) }
      ].forEach(function (spec) {
        var wheel = hostEl.querySelector('[data-tp-wheel="' + spec.key + '"]');
        if (!wheel) return;
        var matched = null;
        wheel.querySelectorAll('.ui-tp-opt').forEach(function (btn) {
          var isAct = btn.getAttribute('data-val') === spec.val;
          btn.classList.toggle('is-selected', isAct);
          btn.setAttribute('aria-pressed', isAct ? 'true' : 'false');
          if (isAct) matched = btn;
        });
        if (shouldScroll && matched) scrollOptionIntoView(wheel, matched, instant);
      });

      renderQuickSlots();
    }

    hostEl.addEventListener('click', function (e) {
      var opt = e.target && e.target.closest ? e.target.closest('.ui-tp-opt') : null;
      if (opt) {
        var wheel = opt.closest('[data-tp-wheel]');
        var kind = wheel && wheel.getAttribute('data-tp-wheel');
        var v = opt.getAttribute('data-val');
        if (kind === 'hour') current.hour = parseInt(v, 10);
        else if (kind === 'minute') current.minute = parseInt(v, 10);
        else if (kind === 'period') current.period = v;
        if (current.period === 'AM' || (current.period === 'PM' && current.hour === 12)) activePeriodTab = 'morning';
        else if (current.hour < 5) activePeriodTab = 'afternoon';
        else activePeriodTab = 'evening';
        syncVisualState(true);
        return;
      }
      var tab = e.target && e.target.closest ? e.target.closest('[data-tp-tab]') : null;
      if (tab) {
        activePeriodTab = tab.getAttribute('data-tp-tab') || 'morning';
        renderQuickSlots();
        return;
      }
      var slotBtn = e.target && e.target.closest ? e.target.closest('[data-tp-slot]') : null;
      if (slotBtn) {
        if (slotBtn.disabled || slotBtn.classList.contains('is-past') || slotBtn.getAttribute('data-past') === 'true' || slotBtn.classList.contains('is-blocked') || slotBtn.getAttribute('data-blocked') === 'true') return;
        current = parseTime12h(slotBtn.getAttribute('data-tp-slot'));
        syncVisualState(true);
      }
    });

    timeInput.addEventListener('input', function () {
      var val = (timeInput.value || '').trim();
      if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(val)) {
        current = parseTime12h(val);
        syncConflictWarning();
      }
    });
    timeInput.addEventListener('change', function () {
      current = parseTime12h(timeInput.value);
      syncVisualState(true);
    });

    function refetchBookedForDateAndLoc() {
      var dVal = (dateInput && dateInput.value || '').trim();
      if (!dVal) return;
      var locQ = (locSelect && locSelect.value) ? ('&locationId=' + encodeURIComponent(locSelect.value)) : '';
      window.fetch('/api/booked-times?date=' + encodeURIComponent(dVal) + locQ, { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null; })
        .then(function (data) {
          if (data && Array.isArray(data.bookedTimes)) {
            bookedSet = new Set(data.bookedTimes.map(function (t) { return parseTime12h(t).label; }));
            if (Array.isArray(data.bookedDetails)) bookedDetails = data.bookedDetails;
            blockedSlots = Array.isArray(data.blockedSlots) ? data.blockedSlots : [];
            blockedSet = new Set((Array.isArray(data.blockedTimes) ? data.blockedTimes : []).map(function (t) { return parseTime12h(t).label; }));
            isTodayDate = Boolean(data.isToday);
            nowMinsIST = (data.nowMinutesIST !== undefined && data.nowMinutesIST !== null) ? Number(data.nowMinutesIST) : -1;
            pastSet = new Set((Array.isArray(data.pastTimes) ? data.pastTimes : []).map(function (t) { return parseTime12h(t).label; }));
            var qbWrap = hostEl.closest('.ui-quick-book-body');
            if (qbWrap) {
              qbWrap.setAttribute('data-is-today', isTodayDate ? '1' : '0');
              qbWrap.setAttribute('data-now-mins', String(nowMinsIST));
            }
            if ((isSlotPast(current.label) || getBlockedSlotFor(current.label)) && data.nextOpenSlot) {
              current = parseTime12h(data.nextOpenSlot);
              syncVisualState(false, true);
            } else {
              renderQuickSlots();
            }
          }
        })
        .catch(function () {});
    }

    if (dateInput) {
      dateInput.addEventListener('change', function () {
        var qbWrapNow = hostEl.closest('.ui-quick-book-body');
        var todayIst = qbWrapNow ? qbWrapNow.getAttribute('data-today-ist') : '';
        var pSel = parseDatePartsUi(dateInput.value);
        var pTod = parseDatePartsUi(todayIst);
        if (pSel && pTod) {
          isTodayDate = (pSel.d === pTod.d && pSel.m === pTod.m && pSel.y === pTod.y);
          if (qbWrapNow) qbWrapNow.setAttribute('data-is-today', isTodayDate ? '1' : '0');
          if (!isTodayDate) {
            nowMinsIST = -1;
            pastSet = new Set();
            if (qbWrapNow) qbWrapNow.setAttribute('data-now-mins', '-1');
          } else if (qbWrapNow && qbWrapNow.getAttribute('data-today-now-mins')) {
            nowMinsIST = Number(qbWrapNow.getAttribute('data-today-now-mins') || -1);
            qbWrapNow.setAttribute('data-now-mins', String(nowMinsIST));
          }
          renderQuickSlots();
        }
        refetchBookedForDateAndLoc();
      });
    }
    if (locSelect) {
      locSelect.addEventListener('change', refetchBookedForDateAndLoc);
    }

    syncVisualState(true, true);
    if (window.requestAnimationFrame) {
      window.requestAnimationFrame(function () { syncVisualState(true, true); });
    }
    setTimeout(function () { syncVisualState(true, true); }, 50);
  }

  function openQuickBookModal(opts, dateArg, timeArg) {
    var cfg = (opts && typeof opts === 'object') ? opts : { patientId: opts, date: dateArg, time: timeArg };
    var prevFocus = document.activeElement;
    var existing = document.getElementById('uiQuickBookBackdrop');
    if (existing) {
      if (typeof window.uiCloseModal === 'function') window.uiCloseModal(existing, { restoreFocus: false });
      existing.remove();
    }
    closeBookedSlotPopover();

    var isEdit = Boolean(cfg.eventId && String(cfg.eventId) !== '0');
    var backdrop = document.createElement('div');
    backdrop.id = 'uiQuickBookBackdrop';
    backdrop.className = 'ui-modal-backdrop';
    backdrop.setAttribute('data-ui-modal', 'open');

    var dialog = document.createElement('div');
    dialog.className = 'ui-confirm-dialog ui-quickbook-dialog';
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'uiQuickBookTitle');

    dialog.innerHTML =
      '<div class="ui-confirm-dialog-header" style="display:flex;align-items:center;justify-content:space-between;gap:12px;">' +
        '<span id="uiQuickBookTitle">' + (isEdit ? 'Edit Appointment' : 'Book Appointment') + '</span>' +
        '<button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close booking modal">&times;</button>' +
      '</div>' +
      '<div id="uiQuickBookModalBody" class="ui-confirm-dialog-body ui-qb-scroll-body">' +
        '<div class="ui-loading-skeleton" style="height:180px;border-radius:8px;" aria-label="Loading booking form"></div>' +
      '</div>' +
      '<div class="ui-confirm-dialog-actions ui-qb-footer">' +
        '<div class="ui-qb-footer-left" id="uiQbFooterLeft"></div>' +
        '<div class="ui-qb-footer-right">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">Close</button>' +
          '<button type="button" class="ui-btn ui-btn-primary" id="uiQuickBookSubmitBtn">' + (isEdit ? 'Update Appointment' : 'Save Appointment') + '</button>' +
        '</div>' +
      '</div>';

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    var closed = false;
    function closeModal() {
      if (closed) return;
      closed = true;
      if (typeof window.uiCloseModal === 'function') {
        window.uiCloseModal(backdrop, { openerEl: prevFocus });
      } else if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
        try { prevFocus.focus(); } catch (e) {}
      }
      backdrop.remove();
    }

    if (typeof window.uiOpenModal === 'function') {
      window.uiOpenModal(backdrop, prevFocus);
    }

    backdrop.addEventListener('click', function (e) { if (e.target === backdrop) closeModal(); });
    backdrop.addEventListener('ui:escape-modal', function (ev) {
      ev.preventDefault();
      closeModal();
    });
    backdrop.addEventListener('ui:modal-close', closeModal);
    dialog.querySelectorAll('[data-ui-modal-close]').forEach(function (b) {
      b.addEventListener('click', closeModal);
    });

    var qs = [];
    if (cfg.patientId) qs.push('patientid=' + encodeURIComponent(cfg.patientId));
    if (cfg.eventId) qs.push('eventID=' + encodeURIComponent(cfg.eventId));
    if (cfg.date) qs.push('date=' + encodeURIComponent(cfg.date));
    if (cfg.time) qs.push('time=' + encodeURIComponent(cfg.time));
    if (cfg.locationId) qs.push('locationId=' + encodeURIComponent(cfg.locationId));
    if (cfg.autoNext) qs.push('autoNext=' + encodeURIComponent(cfg.autoNext));

    var bodyEl = dialog.querySelector('#uiQuickBookModalBody');
    var submitBtn = dialog.querySelector('#uiQuickBookSubmitBtn');
    var footerLeft = dialog.querySelector('#uiQbFooterLeft');

    window.fetch('/calendar/bookpatientappointment' + (qs.length ? '?' + qs.join('&') : ''), { credentials: 'same-origin' })
      .then(function (r) {
        if (!r.ok) throw new Error('Failed to load appointment form');
        return r.text();
      })
      .then(function (html) {
        bodyEl.innerHTML = html;
        var wrap = bodyEl.querySelector('.ui-quick-book-body');
        var pidInput = bodyEl.querySelector('#bookPatientId');
        var isNewInput = bodyEl.querySelector('#bookIsNewPatient');
        var resolvedPid = (pidInput && pidInput.value) || cfg.patientId || '';
        hydrateQuickBookSafety(dialog, resolvedPid);

        if (isEdit && footerLeft) {
          footerLeft.innerHTML =
            '<button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="uiQbCancelApptBtn">Cancel Appointment</button>' +
            (resolvedPid ? '<a href="/dental/consultation?patientid=' + encodeURIComponent(resolvedPid) + '" class="ui-btn ui-btn-secondary ui-btn-sm">Consult</a>' : '');
          var cancelBtn = footerLeft.querySelector('#uiQbCancelApptBtn');
          if (cancelBtn) {
            cancelBtn.addEventListener('click', function () {
              openConfirmModal({
                title: 'Cancel Appointment',
                message: 'Are you sure you want to cancel this appointment?',
                cancelLabel: 'Keep Appointment',
                confirmLabel: 'Confirm Cancellation',
                danger: true
              }).then(function (ok) {
                if (!ok) return;
                window.fetch('/calendar/deleteevent', {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json' },
                  credentials: 'same-origin',
                  body: JSON.stringify({ EventID: cfg.eventId, DashboardLocationId: getDashboardBranchId() })
                }).then(function (r) {
                  applyKpisFromResponse(r);
                  closeModal();
                  refreshActiveScheduleViews(cfg.date || '');
                  notifyDataChanged('appointments');
                  showToast('Appointment cancelled.', 'info');
                });
              });
            });
          }
        }

        // Mode switcher: Existing Patient vs New Patient
        var modeTabs = bodyEl.querySelectorAll('[data-qb-mode]');
        var existingFields = bodyEl.querySelector('#uiQbExistingFields');
        var newFields = bodyEl.querySelector('#uiQbNewFields');
        modeTabs.forEach(function (tab) {
          tab.addEventListener('click', function () {
            var mode = tab.getAttribute('data-qb-mode');
            var toNew = mode === 'new';
            modeTabs.forEach(function (t) {
              var on = t === tab;
              t.classList.toggle('is-active', on);
              t.setAttribute('aria-selected', on ? 'true' : 'false');
              t.setAttribute('tabindex', on ? '0' : '-1');
            });
            if (isNewInput) isNewInput.value = toNew ? '1' : '0';
            if (existingFields) existingFields.style.display = toNew ? 'none' : '';
            if (newFields) newFields.style.display = toNew ? '' : 'none';
            var errEl = bodyEl.querySelector('#uiQuickBookError');
            if (errEl) errEl.style.display = 'none';
            if (toNew) {
              hydrateQuickBookSafety(dialog, '');
              var fnEl = bodyEl.querySelector('#qbFirstName');
              if (fnEl) try { fnEl.focus(); } catch (e) {}
            } else {
              var etEl = bodyEl.querySelector('#eventTitle');
              if (etEl) try { etEl.focus(); } catch (e) {}
            }
          });
        });

        // Live searchable existing-patient autocomplete dropdown inside modal
        var titleInput = bodyEl.querySelector('#eventTitle');
        var mobileInput = bodyEl.querySelector('#mobile');
        var locSelect = bodyEl.querySelector('#Lname');
        if (locSelect && cfg.locationId && !isEdit) {
          var hasLocOpt = Array.prototype.some.call(locSelect.options, function (o) { return String(o.value) === String(cfg.locationId); });
          if (hasLocOpt) locSelect.value = String(cfg.locationId);
        }
        var sugBox = bodyEl.querySelector('#uiQbPatientSuggestions');

        if (titleInput && !titleInput.readOnly && sugBox) {
          function hideSuggestions() { sugBox.style.display = 'none'; }
          function renderSuggestions(q) {
            fetchPatientsList().then(function (list) {
              if (!list.length) {
                sugBox.innerHTML =
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No patients registered yet &mdash; add a patient first.</span>' +
                    '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-qb-switch-new="1">+ New Patient</button>' +
                  '</div>';
                var swEmpty = sugBox.querySelector('[data-qb-switch-new]');
                if (swEmpty) {
                  swEmpty.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  swEmpty.addEventListener('click', function () {
                    hideSuggestions();
                    var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
                    if (newTab) newTab.click();
                  });
                }
                sugBox.style.display = 'block';
                return;
              }
              var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
                ? window.pulseWasm.rankPatients(q, list, 6)
                : list.filter(function (p) {
                    return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
                  }).slice(0, 6).map(function (p) { return { item: p, score: 60 }; });
              if (!ranked.length) {
                sugBox.innerHTML =
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No matching patient.</span>' +
                    '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qb-switch-new="1">+ Add as New Patient</button>' +
                  '</div>';
                var sw = sugBox.querySelector('[data-qb-switch-new]');
                if (sw) {
                  sw.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  sw.addEventListener('click', function () {
                    hideSuggestions();
                    var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
                    if (newTab) newTab.click();
                    var fn = bodyEl.querySelector('#qbFirstName');
                    if (fn && titleInput.value) fn.value = titleInput.value.trim();
                    var nm = bodyEl.querySelector('#qbNewMobile');
                    if (nm && mobileInput && mobileInput.value) nm.value = mobileInput.value.trim();
                  });
                }
                sugBox.style.display = 'block';
                return;
              }
              sugBox.innerHTML = ranked.map(function (r) {
                var p = r.item;
                var defaultLocId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.locations && window.__DENTAGRAM_DOCTOR__.locations[0] && window.__DENTAGRAM_DOCTOR__.locations[0].id) || 'loc-1';
                return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '" data-loc="' + escHtml(p.locationId || defaultLocId) + '">' +
                  '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
                  '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
                '</button>';
              }).join('');
              sugBox.querySelectorAll('.ui-qb-sug-item').forEach(function (itemBtn) {
                itemBtn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                itemBtn.addEventListener('click', function () {
                  var pid = itemBtn.getAttribute('data-pid') || '';
                  titleInput.value = itemBtn.getAttribute('data-name') || '';
                  if (pidInput) pidInput.value = pid;
                  if (mobileInput) mobileInput.value = itemBtn.getAttribute('data-mobile') || '';
                  if (locSelect && itemBtn.getAttribute('data-loc')) locSelect.value = itemBtn.getAttribute('data-loc');
                  hideSuggestions();
                  hydrateQuickBookSafety(dialog, pid);
                });
              });
              sugBox.style.display = 'block';
            });
          }

          titleInput.addEventListener('focus', function () { renderSuggestions((titleInput.value || '').trim()); });
          titleInput.addEventListener('input', function () {
            if (pidInput) pidInput.value = '';
            renderSuggestions((titleInput.value || '').trim());
          });
          titleInput.addEventListener('blur', function () { setTimeout(hideSuggestions, 160); });
        }

        // Zero-patient auto-switch to "New Patient" tab with inline notice ([D3])
        if (!resolvedPid && !isEdit) {
          fetchPatientsList().then(function (list) {
            if (!document.contains(dialog)) return;
            if (!list.length) {
              var newTab = bodyEl.querySelector('[data-qb-mode="new"]');
              if (newTab) {
                newTab.click();
                if (newFields && !bodyEl.querySelector('#uiQuickBookEmptyNotice')) {
                  var notice = document.createElement('div');
                  notice.id = 'uiQuickBookEmptyNotice';
                  notice.className = 'ui-alert ui-alert-info';
                  notice.style.gridColumn = '1 / -1';
                  notice.textContent = 'No patients registered yet — add patient details below to register & book in one step.';
                  newFields.insertBefore(notice, newFields.firstChild);
                }
              }
            }
          });
        }

        // Mount Custom Scrollable Time Picker
        var pickerHost = bodyEl.querySelector('#uiQbTimePickerHost');
        var timeInput = bodyEl.querySelector('#eventTime');
        if (timeInput && isEdit) {
          timeInput.setAttribute('data-initial-time', parseTime12h(timeInput.value || '09:00 AM').label);
        }
        var dateInput = bodyEl.querySelector('#eventDate');
        var eidInput = bodyEl.querySelector('#bookEventId');
        var conflictBanner = bodyEl.querySelector('#uiQuickBookConflict');
        var initialBooked = [];
        var initialDetails = [];
        var initialPastTimes = [];
        var initialBlockedTimes = [];
        var initialBlockedSlots = [];
        try {
          initialBooked = JSON.parse((wrap && wrap.getAttribute('data-booked-times')) || '[]');
          initialDetails = JSON.parse((wrap && wrap.getAttribute('data-booked-details')) || '[]');
          initialPastTimes = JSON.parse((wrap && wrap.getAttribute('data-past-times')) || '[]');
          initialBlockedTimes = JSON.parse((wrap && wrap.getAttribute('data-blocked-times')) || '[]');
          initialBlockedSlots = JSON.parse((wrap && wrap.getAttribute('data-blocked-slots')) || '[]');
        } catch (e) {}
        buildCustomScrollableTimePicker(pickerHost, timeInput, dateInput, initialBooked, {
          locSelect: locSelect,
          eventId: (eidInput && eidInput.value) || '0',
          conflictEl: conflictBanner,
          bookedDetails: initialDetails,
          blockedTimes: initialBlockedTimes,
          blockedSlots: initialBlockedSlots,
          isToday: Boolean(wrap && wrap.getAttribute('data-is-today') === '1'),
          nowMinutesIST: Number((wrap && wrap.getAttribute('data-now-mins')) || -1),
          pastTimes: initialPastTimes
        });

        if (window.uiA11y && window.uiA11y.enhance) window.uiA11y.enhance();
        if (window.uiA11y && window.uiA11y.focusInto) window.uiA11y.focusInto(dialog);
      })
      .catch(function (err) {
        bodyEl.innerHTML = '<div class="ui-error-banner" role="alert">' + escHtml(formatFriendlyError(err, 'Could not load booking form.')) + '</div>';
      });

    submitBtn.addEventListener('click', function () {
      var errEl = bodyEl.querySelector('#uiQuickBookError');
      var isNew = (bodyEl.querySelector('#bookIsNewPatient') && bodyEl.querySelector('#bookIsNewPatient').value === '1');
      var titleEl = bodyEl.querySelector('#eventTitle');
      var mobileEl = bodyEl.querySelector('#mobile');
      var fnEl = bodyEl.querySelector('#qbFirstName');
      var lnEl = bodyEl.querySelector('#qbLastName');
      var newMobEl = bodyEl.querySelector('#qbNewMobile');
      var genderChecked = bodyEl.querySelector('input[name="qbGender"]:checked');
      var dateEl = bodyEl.querySelector('#eventDate');
      var timeEl = bodyEl.querySelector('#eventTime');
      var durEl = bodyEl.querySelector('#eventDuration');
      var docEl = bodyEl.querySelector('#Dname');
      var locEl = bodyEl.querySelector('#Lname');
      var treatEl = bodyEl.querySelector('#treatment');
      var pidEl = bodyEl.querySelector('#bookPatientId');
      var eidEl = bodyEl.querySelector('#bookEventId');

      var dateVal = (dateEl && dateEl.value || '').trim();
      var timeVal = parseTime12h((timeEl && timeEl.value || '').trim()).label;
      if (timeEl) timeEl.value = timeVal;

      var firstNameVal = (fnEl && fnEl.value || '').trim();
      var lastNameVal = (lnEl && lnEl.value || '').trim();
      var titleVal = isNew ? (firstNameVal + (lastNameVal ? ' ' + lastNameVal : '')).trim() : (titleEl && titleEl.value || '').trim();
      var rawMob = isNew ? (newMobEl && newMobEl.value || '') : (mobileEl && mobileEl.value || '');
      var cleanMob = rawMob.replace(/\D/g, '').slice(-10);

      var missing = [];
      if (isNew) {
        if (!firstNameVal) missing.push({ el: fnEl, msg: 'First name is required.' });
        if (cleanMob.length !== 10) missing.push({ el: newMobEl, msg: 'Enter a valid 10-digit mobile number.' });
      } else {
        if (!titleVal) missing.push({ el: titleEl, msg: 'Patient name is required.' });
      }
      if (!dateVal) missing.push({ el: dateEl, msg: 'Appointment date is required.' });
      if (!timeVal) missing.push({ el: timeEl, msg: 'Appointment time is required.' });
      var qbWrapEl = bodyEl.querySelector('.ui-quick-book-body');
      var todayIstVal = (qbWrapEl && qbWrapEl.getAttribute('data-today-ist')) || '';
      var pDateSel = parseDatePartsUi(dateVal);
      var pTodayIst = parseDatePartsUi(todayIstVal);
      if (!pTodayIst) {
        try {
          var isoIst = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
          pTodayIst = parseDatePartsUi(isoIst);
        } catch (_e) {
          var nowFb = new Date();
          pTodayIst = { d: nowFb.getDate(), m: nowFb.getMonth() + 1, y: nowFb.getFullYear() };
        }
      }
      var selDateObj = null;
      if (dateVal) {
        if (!pDateSel || pDateSel.m < 1 || pDateSel.m > 12 || pDateSel.d < 1 || pDateSel.d > 31) {
          missing.push({ el: dateEl, msg: 'Enter a valid appointment date (DD/MM/YYYY or DD MMM YYYY).' });
        } else {
          var tmpDt = new Date(pDateSel.y, pDateSel.m - 1, pDateSel.d);
          if (tmpDt.getFullYear() !== pDateSel.y || tmpDt.getMonth() !== pDateSel.m - 1 || tmpDt.getDate() !== pDateSel.d) {
            missing.push({ el: dateEl, msg: 'Enter a valid calendar date.' });
          } else {
            tmpDt.setHours(0, 0, 0, 0);
            selDateObj = tmpDt;
          }
        }
      }
      var todayDateObj = pTodayIst ? new Date(pTodayIst.y, pTodayIst.m - 1, pTodayIst.d) : null;
      if (todayDateObj) todayDateObj.setHours(0, 0, 0, 0);
      var matchesTodayParts = Boolean(selDateObj && todayDateObj && selDateObj.getTime() === todayDateObj.getTime());
      var isTodayQb = (selDateObj && todayDateObj)
        ? matchesTodayParts
        : Boolean(
            qbWrapEl &&
            (qbWrapEl.getAttribute('data-is-today') === '1' ||
              (todayIstVal && (dateVal === todayIstVal || dateVal === formatDisplayDateShort(todayIstVal))))
          );
      if (selDateObj && todayDateObj) {
        if (selDateObj.getTime() < todayDateObj.getTime()) {
          missing.push({ el: dateEl, msg: 'Cannot book an appointment in the past. Choose today or a future date.' });
        } else {
          var maxFutureObj = new Date(todayDateObj.getFullYear() + 2, todayDateObj.getMonth(), todayDateObj.getDate());
          maxFutureObj.setHours(0, 0, 0, 0);
          if (selDateObj.getTime() > maxFutureObj.getTime()) {
            missing.push({ el: dateEl, msg: 'Appointment date cannot be more than 2 years in the future.' });
          }
        }
      }
      var nowMinsQb = qbWrapEl ? Number(qbWrapEl.getAttribute('data-now-mins') || -1) : -1;
      if (nowMinsQb < 0 && qbWrapEl && qbWrapEl.getAttribute('data-today-now-mins')) {
        nowMinsQb = Number(qbWrapEl.getAttribute('data-today-now-mins') || -1);
      }
      if (nowMinsQb < 0 && isTodayQb) {
        try {
          var hmParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
          if (hmParts.length >= 2) nowMinsQb = parseInt(hmParts[0], 10) * 60 + parseInt(hmParts[1], 10);
        } catch (_e2) {}
      }
      var tpSel = timeVal ? parseTime12h(timeVal) : null;
      var selMinsQb = tpSel ? (((tpSel.hour % 12) + (tpSel.period === 'PM' ? 12 : 0)) * 60 + tpSel.minute) : -1;
      var initialEditTime = (timeEl && timeEl.getAttribute('data-initial-time')) || '';
      if (timeVal && selMinsQb >= 0 && (selMinsQb < 9 * 60 || selMinsQb > 20 * 60 + 30)) {
        missing.push({ el: timeEl, msg: 'Selected time (' + timeVal + ') is outside clinic working hours (09:00 AM \u2013 08:30 PM).' });
      } else if (dateVal && timeVal && isTodayQb && nowMinsQb >= 0 && selMinsQb >= 0 && selMinsQb < nowMinsQb && (!isEdit || timeVal !== initialEditTime)) {
        missing.push({ el: timeEl, msg: 'Selected time slot has already passed today. Choose a future slot or tomorrow\'s date.' });
      }

      if (missing.length) {
        if (errEl) {
          errEl.textContent = missing.map(function (m) { return m.msg; }).join(' ');
          errEl.style.display = 'block';
        }
        if (missing[0].el) try { missing[0].el.focus(); } catch (e) {}
        return;
      }
      if (errEl) errEl.style.display = 'none';

      var origSubmitLabel = isEdit ? 'Update Appointment' : 'Save Appointment';
      function setSubmitBusy(busy) {
        if (!submitBtn) return;
        if (busy) {
          submitBtn.disabled = true;
          submitBtn.setAttribute('aria-busy', 'true');
          submitBtn.textContent = 'Saving...';
        } else {
          submitBtn.disabled = false;
          submitBtn.setAttribute('aria-busy', 'false');
          submitBtn.textContent = origSubmitLabel;
        }
      }
      setSubmitBusy(true);

      var payload = {
        EventID: (eidEl && eidEl.value) || '0',
        PatientID: isNew ? '' : ((pidEl && pidEl.value) || cfg.patientId || ''),
        IsNewPatient: isNew,
        Title: titleVal,
        NewEventTitle: titleVal,
        FirstName: isNew ? firstNameVal : '',
        LastName: isNew ? lastNameVal : '',
        Gender: (genderChecked && genderChecked.value) || '1',
        Mobile: cleanMob || rawMob.trim(),
        UserID: (docEl && docEl.value) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '',
        DoctorID: (docEl && docEl.value) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '',
        Location: (locEl && locEl.value) || ((window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.locations && window.__DENTAGRAM_DOCTOR__.locations[0] && window.__DENTAGRAM_DOCTOR__.locations[0].id) || 'loc-1'),
        DashboardLocationId: getDashboardBranchId(),
        NewEventDate: dateVal,
        NewEventTime: timeVal,
        NewEventDuration: (durEl && durEl.value) || '15',
        Treatment: (treatEl && treatEl.value || 'Consultation').trim(),
        CheckConflict: true
      };

      function submitSaveEvent(reqPayload) {
        return window.fetch('/calendar/saveevent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify(reqPayload)
        }).then(function (r) {
          applyKpisFromResponse(r);
          if (r.status === 409) {
            setSubmitBusy(false);
            return parseJsonResponse(r).catch(function () { return { conflict: true, error: 'This time slot is already booked.' }; }).then(function (conflictData) {
              var conflictMsg = (conflictData && (conflictData.error || conflictData.message)) || 'This time slot is already booked.';
              if (errEl) {
                errEl.textContent = conflictMsg;
                errEl.style.display = 'block';
              }
              var isBlockedConflict = Boolean(conflictData && (conflictData.blocked || conflictData.blockedSlot || /blocked/i.test(conflictMsg)));
              if (isBlockedConflict) {
                var blkErr = new Error(conflictMsg);
                blkErr.status = 409;
                blkErr.alreadyShown = true;
                throw blkErr;
              }
              return openConfirmModal({
                title: 'Time Slot Conflict',
                message: conflictMsg + ' Do you want to double-book this slot anyway?',
                confirmLabel: 'Double-Book Anyway',
                cancelLabel: 'Choose Another Slot',
                danger: false
              }).then(function (confirmed) {
                if (!confirmed) {
                  setSubmitBusy(false);
                  var cancelErr = new Error(conflictMsg);
                  cancelErr.cancelled = true;
                  cancelErr.alreadyShown = true;
                  throw cancelErr;
                }
                if (errEl) errEl.style.display = 'none';
                setSubmitBusy(true);
                return submitSaveEvent(Object.assign({}, reqPayload, { ForceDoubleBook: true }));
              });
            });
          }
          return r.text().then(function (txt) {
            if (!r.ok || String(txt || '').trim() !== 'True') {
              var errText = String(txt || '').trim();
              try {
                if (errText && errText.charAt(0) === '{') {
                  var jErr = JSON.parse(errText);
                  if (jErr && (jErr.error || jErr.message)) errText = String(jErr.error || jErr.message);
                }
              } catch (_pe) {}
              var httpErr = new Error(errText || (r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : ('Server returned HTTP ' + r.status)));
              httpErr.status = r.status;
              throw httpErr;
            }
            return txt;
          });
        });
      }

      submitSaveEvent(payload)
        .then(function () {
          setSubmitBusy(false);
          closeModal();
          refreshActiveScheduleViews(dateVal);
          notifyDataChanged('appointments');
          showToast((isEdit ? 'Updated appointment for ' : 'Appointment booked for ') + titleVal + ' (' + formatDisplayDateShort(dateVal) + ' · ' + timeVal + ').', 'success');
        })
        .catch(function (err) {
          setSubmitBusy(false);
          if (!err || (!err.cancelled && !err.alreadyShown)) {
            if (errEl) {
              errEl.textContent = formatFriendlyError(err, 'Could not save appointment. Please try again.');
              errEl.style.display = 'block';
            }
          }
        });
    });
  }

  /* Dashboard Slot Helpers: Day Selection, WASM Slot Period Filter & Anchored Booked Slot Popover */
  function selectDayCard(el) {
    if (!el) return;
    var root = el.closest('#appointmentDayScroll') || document;
    root.querySelectorAll('.DayScrollItem').forEach(function (item) {
      var on = item === el;
      item.classList.toggle('active', on);
      item.classList.toggle('selectedDayScrollItem', on);
      item.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function filterSlotPeriod(btn, period) {
    if (!btn) return;
    var wrap = btn.closest('.ui-slots-wrap');
    if (!wrap) return;
    wrap.querySelectorAll('.ui-slot-filter').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
    });

    if (window.pulseWasm && typeof window.pulseWasm.filterSlotMask === 'function') {
      var slotModels = [];
      wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
        var secPeriod = sec.getAttribute('data-slot-period') || 'morning';
        sec.querySelectorAll('.AppointmentTime').forEach(function (slotEl) {
          slotModels.push({
            period: secPeriod,
            booked: slotEl.getAttribute('data-booked') === 'true' || slotEl.classList.contains('HasAppointment')
          });
        });
      });
      var tally = window.pulseWasm.filterSlotMask(slotModels, period || 'all', true);
      var tallyEl = wrap.querySelector('.ui-slots-tally');
      if (tallyEl) {
        tallyEl.textContent = tally.openCount + ' open' + (tally.bookedCount ? ' · ' + tally.bookedCount + ' booked' : '');
      }
    }

    wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
      var p = sec.getAttribute('data-slot-period');
      sec.style.display = (period === 'all' || p === period) ? '' : 'none';
    });
  }

  function closeBookedSlotPopover() {
    var existing = document.getElementById('uiBookedSlotPopover');
    if (existing) existing.remove();
  }

  function wireBookedSlotPopovers() {
    document.addEventListener('click', function (e) {
      var pop = document.getElementById('uiBookedSlotPopover');
      if (pop && pop.contains(e.target)) return;
      var slot = e.target && e.target.closest ? e.target.closest('.AppointmentTime.HasAppointment, .AppointmentTime.bookedAppointment') : null;
      if (!slot) {
        closeBookedSlotPopover();
        return;
      }
      e.preventDefault();
      closeBookedSlotPopover();
      var dt = slot.getAttribute('data-appointmentdate') || '';
      var tm = slot.getAttribute('data-time') || slot.textContent.trim();
      var box = document.createElement('div');
      box.id = 'uiBookedSlotPopover';
      box.className = 'ui-slot-popover';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Booked appointment details');
      box.innerHTML = '<div style="padding:12px;font-size:13px;color:var(--ui-muted);">Loading appointment details...</div>';
      document.body.appendChild(box);

      var rect = slot.getBoundingClientRect();
      var top = rect.bottom + 8;
      var left = Math.min(window.innerWidth - 300, Math.max(12, rect.left));
      if (top + 220 > window.innerHeight) top = Math.max(64, rect.top - 220);
      box.style.top = top + 'px';
      box.style.left = left + 'px';

      window.fetch('/home/getappointmentdetailspopover?date=' + encodeURIComponent(dt) + '&time=' + encodeURIComponent(tm), { credentials: 'same-origin' })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (html) {
          if (html && document.contains(box)) box.innerHTML = html;
        })
        .catch(function () {});
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeBookedSlotPopover();
    });
  }

  function disableLegacyAutocomplete(input) {
    if (!window.jQuery || !input) return;
    try {
      var $el = window.jQuery(input);
      if ($el.data('ui-autocomplete') || $el.data('uiAutocomplete') || $el.data('autocomplete')) {
        $el.autocomplete('destroy');
      }
      $el.removeClass('ui-autocomplete-input');
    } catch (e) {}
  }

  /* 4. Live WASM-Ranked Global Patient Search Dropdown (Ctrl+K / /) */
  function wireGlobalSearchDropdown() {
    var inputs = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
    inputs.forEach(function (input, idx) {
      if (input.dataset.uiSearchBound) return;
      input.dataset.uiSearchBound = '1';
      disableLegacyAutocomplete(input);
      setTimeout(function () { disableLegacyAutocomplete(input); }, 50);
      setTimeout(function () { disableLegacyAutocomplete(input); }, 350);
      if (!input.getAttribute('placeholder') || /Search Name, Mobile Number, File Number/i.test(input.getAttribute('placeholder'))) {
        input.setAttribute('placeholder', 'Search patients, mobile, file # (Ctrl+K)');
      }

      var listboxId = 'uiGlobalSearchListbox' + (idx ? '-' + idx : '');
      input.setAttribute('role', 'combobox');
      input.setAttribute('aria-autocomplete', 'list');
      input.setAttribute('aria-expanded', 'false');
      input.setAttribute('aria-controls', listboxId);

      var parent = input.parentElement;
      if (parent && window.getComputedStyle(parent).position === 'static') {
        parent.style.position = 'relative';
      }

      var dropdown = document.createElement('div');
      dropdown.id = listboxId;
      dropdown.className = 'ui-search-dropdown';
      dropdown.setAttribute('role', 'listbox');
      dropdown.setAttribute('aria-label', 'Patient search results');
      dropdown.style.display = 'none';
      if (parent) parent.appendChild(dropdown);

      var activeIndex = -1;
      var currentMatches = [];
      var debounceTimer = null;

      function closeDropdown() {
        dropdown.style.display = 'none';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        activeIndex = -1;
      }

      function setActiveIndex(nextIdx) {
        var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
        if (!items.length) { activeIndex = -1; return; }
        activeIndex = ((nextIdx % items.length) + items.length) % items.length;
        items.forEach(function (el, i) {
          var isAct = i === activeIndex;
          el.classList.toggle('is-active', isAct);
          el.setAttribute('aria-selected', isAct ? 'true' : 'false');
          if (isAct) {
            input.setAttribute('aria-activedescendant', el.id);
            el.scrollIntoView({ block: 'nearest' });
          }
        });
      }

      function navigateToRegisterPatient() {
        closeDropdown();
        var addModalBtn = document.getElementById('btnOpenAddPatientModal');
        if (addModalBtn) {
          addModalBtn.click();
          return;
        }
        var firstName = document.getElementById('firstName2') || document.getElementById('FirstName') || document.querySelector('#quickAdd input:not([type="hidden"])');
        if (firstName) {
          firstName.scrollIntoView({ behavior: 'smooth', block: 'center' });
          firstName.focus();
        } else {
          window.location.href = '/home/index#quickAdd';
        }
      }

      function renderResults(query, patients) {
        var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
          ? window.pulseWasm.rankPatients(query, patients, 8)
          : patients.filter(function (p) {
              return !query || scorePatientWasm(query, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
            }).slice(0, 8).map(function (p) { return { item: p, score: 60 }; });

        currentMatches = ranked.map(function (r) { return r.item; });
        activeIndex = -1;

        if (!patients.length) {
          dropdown.innerHTML =
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">No patients yet</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">Register Patient</button>' +
            '</div>';
          var regBtn = dropdown.querySelector('[data-ui-quick-add]');
          if (regBtn) {
            regBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
            regBtn.addEventListener('click', navigateToRegisterPatient);
          }
          dropdown.style.display = 'block';
          input.setAttribute('aria-expanded', 'true');
          return;
        }

        if (!currentMatches.length) {
          dropdown.innerHTML =
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">No patients found for &ldquo;' + escHtml(query) + '&rdquo;</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">Register Patient</button>' +
            '</div>';
          var qaBtn = dropdown.querySelector('[data-ui-quick-add]');
          if (qaBtn) {
            qaBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
            qaBtn.addEventListener('click', navigateToRegisterPatient);
          }
          dropdown.style.display = 'block';
          input.setAttribute('aria-expanded', 'true');
          return;
        }

        dropdown.innerHTML = currentMatches.map(function (p, i) {
          var optId = listboxId + '-opt-' + i;
          var detailUrl = '/patient/detail?patientid=' + encodeURIComponent(p.id);
          var consultUrl = '/dental/consultation?patientid=' + encodeURIComponent(p.id);
          return '<div class="ui-search-item" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(detailUrl) + '" data-consult-url="' + escHtml(consultUrl) + '">' +
            '<div style="min-width:0;flex:1;">' +
              '<div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(p.fullName || 'Patient') + '</div>' +
              '<div style="font-size:12px;color:var(--ui-muted);" class="tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' &middot; #' + escHtml(p.fileNumber) : '') + '</div>' +
            '</div>' +
            '<div style="display:flex;gap:6px;flex-shrink:0;">' +
              '<a href="' + escHtml(detailUrl) + '" class="ui-btn ui-btn-secondary ui-btn-sm" tabindex="-1">EMR</a>' +
              '<a href="' + escHtml(consultUrl) + '" class="ui-btn ui-btn-primary ui-btn-sm" tabindex="-1">Consult</a>' +
            '</div>' +
          '</div>';
        }).join('');

        dropdown.querySelectorAll('.ui-search-item[role="option"]').forEach(function (row, i) {
          row.querySelectorAll('a').forEach(function (lnk) {
            lnk.addEventListener('mousedown', function (e) { e.preventDefault(); });
          });
          row.addEventListener('mousedown', function (e) {
            if (e.target && e.target.closest('a')) return;
            e.preventDefault();
            var url = row.getAttribute('data-detail-url');
            if (url) window.location.href = url;
          });
          row.addEventListener('mouseenter', function () { setActiveIndex(i); });
        });

        dropdown.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
        setActiveIndex(0);
      }

      var blurCloseTimer = null;
      var searchSeq = 0;
      function scheduleBlurClose() {
        clearTimeout(blurCloseTimer);
        blurCloseTimer = setTimeout(function () {
          var ae = document.activeElement;
          if (ae !== input && !dropdown.contains(ae)) closeDropdown();
        }, 120);
      }

      function runSearch() {
        var seq = ++searchSeq;
        var q = (input.value || '').trim();
        fetchPatientsList().then(function (list) {
          if (seq !== searchSeq) return;
          if (document.activeElement !== input && !dropdown.contains(document.activeElement)) return;
          renderResults(q, list);
        });
      }

      var advLink = parent && parent.querySelector('.btnAdvace-search');
      if (advLink) {
        advLink.addEventListener('mousedown', function () { closeDropdown(); });
        advLink.addEventListener('click', function (e) {
          var q = (input.value || '').trim();
          if (q) {
            e.preventDefault();
            window.location.href = '/home/search?q=' + encodeURIComponent(q);
          }
        });
      }

      input.addEventListener('focus', function () {
        clearTimeout(blurCloseTimer);
        disableLegacyAutocomplete(input);
        runSearch();
      });

      input.addEventListener('blur', scheduleBlurClose);
      dropdown.addEventListener('focusin', function () { clearTimeout(blurCloseTimer); });
      dropdown.addEventListener('focusout', scheduleBlurClose);

      input.addEventListener('input', function () {
        clearTimeout(debounceTimer);
        runSearch();
      });
      input.addEventListener('search', function () {
        clearTimeout(debounceTimer);
        runSearch();
      });

      input.addEventListener('keydown', function (e) {
        if (dropdown.style.display === 'none') {
          if (e.key === 'ArrowDown') { e.preventDefault(); runSearch(); }
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex(activeIndex + 1);
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex(activeIndex - 1);
        } else if (e.key === 'Enter') {
          var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
          var chosen = items[activeIndex >= 0 ? activeIndex : 0];
          if (chosen) {
            e.preventDefault();
            var targetUrl = e.shiftKey ? chosen.getAttribute('data-consult-url') : chosen.getAttribute('data-detail-url');
            if (targetUrl) window.location.href = targetUrl;
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeDropdown();
        }
      });

      document.addEventListener('click', function (e) {
        if (!dropdown.contains(e.target) && e.target !== input) closeDropdown();
      });
    });
  }

  /* 5. Search Page WASM Table Filter & DataTables Dedupe */
  function dedupeDataTablesLength() {
    var lengths = document.querySelectorAll('.dataTables_length');
    for (var i = 1; i < lengths.length; i++) lengths[i].style.display = 'none';
  }

  function wireSearchPage() {
    dedupeDataTablesLength();
    setTimeout(dedupeDataTablesLength, 150);
    if (window.jQuery) window.jQuery(document).on('init.dt draw.dt', dedupeDataTablesLength);
    // Dedicated /home/search controller manages pagination, WASM filtering, and empty state directly
    if (document.getElementById('searchTableBody')) return;
    var table = document.getElementById('searchTable') || document.getElementById('livePatientsTable');
    if (!table) return;
    var btn = document.getElementById('btnSearch');
    var fieldIds = ['firstName', 'lastName', 'fileNumber', 'cellPhone', 'email'];
    function filterRows() {
      var parts = fieldIds.map(function (id) {
        var el = document.getElementById(id);
        return (el && el.value || '').trim();
      }).filter(Boolean);
      var q = parts.join(' ').trim();
      var tbody = table.querySelector('tbody');
      if (!tbody) return;
      var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
      if (!rows.length) return;
      if (!q) {
        rows.forEach(function (tr) { tr.style.display = ''; });
        return;
      }
      var res = (window.pulseWasm && typeof window.pulseWasm.filterRecords === 'function')
        ? window.pulseWasm.filterRecords(rows, {
            query: q,
            getText: function (tr) { return tr.textContent || ''; }
          })
        : null;
      if (res) {
        var matchedSet = new Set(res.indices);
        res.items.forEach(function (tr) {
          tr.style.display = '';
          tbody.appendChild(tr);
        });
        rows.forEach(function (tr, idx) {
          if (!matchedSet.has(idx)) tr.style.display = 'none';
        });
        return;
      }
      var scored = rows.map(function (tr) {
        var text = tr.textContent || '';
        var allMatch = parts.every(function (p) { return scorePatientWasm(p, text) > 0; });
        return { tr: tr, score: allMatch ? scorePatientWasm(parts[0], text) : 0 };
      });
      scored.sort(function (a, b) { return b.score - a.score; });
      scored.forEach(function (item) {
        item.tr.style.display = item.score > 0 ? '' : 'none';
        tbody.appendChild(item.tr);
      });
    }
    fieldIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', filterRows);
    });
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); e.stopImmediatePropagation(); filterRows(); }, true);
  }

  /* 6. Scroll Motion & Back-to-Top Button */
  function wireScrollMotion() {
    var ticking = false;
    function onScroll() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      document.body.classList.toggle('ui-scrolled', y > 16);
      document.body.classList.toggle('ui-scrolled-deep', y > 320);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
    }, { passive: true });
    onScroll();

    var strip = document.querySelector('#appointmentDayScroll .appointmentDays');
    if (strip) {
      strip.addEventListener('wheel', function (e) {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.scrollWidth > strip.clientWidth) {
          e.preventDefault();
          strip.scrollBy({ left: e.deltaY, behavior: 'smooth' });
        }
      }, { passive: false });
    }

    var isLoginPage = window.location.pathname.toLowerCase().indexOf('/account/login') === 0 || (!document.getElementById('dekstopmenu') && !document.querySelector('aside.main-sidebar'));
    if (!isLoginPage && !document.querySelector('.ui-scroll-top')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-scroll-top';
      btn.setAttribute('aria-label', 'Scroll to top');
      btn.title = 'Back to top';
      btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
      btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      document.body.appendChild(btn);
    }
  }

  /* 7. Unified HTMX Feedback, Shortcuts, Quick-Book Trigger & Local Storage Sync */
  function findVisibleSearchInput() {
    var candidates = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
    for (var i = 0; i < candidates.length; i++) {
      if (isElementVisible(candidates[i])) return candidates[i];
    }
    return candidates[0] || null;
  }

  function wireShortcutsAndSync() {
    clearStaleTenantSnapshots();

    if (!isPublicAuthPage()) {
      try {
        if (typeof window.BroadcastChannel === 'function') {
          syncChannel = new window.BroadcastChannel('dentagram-sync');
          syncChannel.onmessage = function (ev) {
            var d = ev && ev.data;
            var curTid = getCurrentTenantId();
            if (d && curTid && d.tenantId && String(d.tenantId) !== curTid) return;
            patientsCache = null;
            patientsCacheAt = 0;
            emitRefreshEvent({ source: 'broadcast', topic: (d && d.topic) || 'general' });
          };
        }
      } catch (e) {}

      window.addEventListener('storage', function (ev) {
        if (!ev || ev.key !== SYNC_PULSE_KEY || !ev.newValue) return;
        try {
          var d = JSON.parse(ev.newValue);
          var curTid = getCurrentTenantId();
          if (d && curTid && d.tenantId && String(d.tenantId) !== curTid) return;
          patientsCache = null;
          patientsCacheAt = 0;
          emitRefreshEvent({ source: 'storage', topic: (d && d.topic) || 'general' });
        } catch (err) {}
      });

      document.addEventListener('visibilitychange', function () {
        if (!document.hidden && document.visibilityState === 'visible') {
          emitRefreshEvent({ source: 'visibility' });
        }
      });

      window.addEventListener('focus', function () {
        if (!document.hidden) emitRefreshEvent({ source: 'focus' });
      });

      window.addEventListener('pageshow', function (ev) {
        if (ev && ev.persisted) {
          emitRefreshEvent({ source: 'bfcache' });
        }
      });

      syncPollTimer = window.setInterval(function () {
        if (!document.hidden && document.visibilityState === 'visible') {
          emitRefreshEvent({ source: 'poll' });
        }
      }, 15000);
    }

    function handleHtmxAfterRequest(e) {
      if (!e || e._uiHtmxAfterHandled) return;
      e._uiHtmxAfterHandled = true;
      var elt = e.detail && e.detail.elt;
      var target = e.detail && e.detail.target;
      var xhr = e.detail && e.detail.xhr;
      if (elt) {
        elt.removeAttribute('aria-busy');
        elt.classList.remove('is-loading');
        var locked = elt.matches && elt.matches('[data-ui-htmx-locked="1"]')
          ? [elt]
          : Array.prototype.slice.call(elt.querySelectorAll('[data-ui-htmx-locked="1"]'));
        locked.forEach(function (b) {
          b.disabled = false;
          b.removeAttribute('data-ui-htmx-locked');
        });
      }
      if (target) { target.removeAttribute('aria-busy'); }
      if (xhr && typeof xhr.getResponseHeader === 'function') {
        try {
          var curHdr = xhr.getResponseHeader('X-Dentagram-Currency');
          if (curHdr) setActiveCurrencyCode(curHdr);
          var kpiHdr = xhr.getResponseHeader('X-Dentagram-Kpis');
          if (kpiHdr) {
            lastKpiHeaderAppliedAt = Date.now();
            applyDashboardKpisToDom(JSON.parse(kpiHdr));
          }
        } catch (err) {}
      }
      var status = (xhr && Number(xhr.status)) || 0;
      var succeeded = Boolean(e.detail && e.detail.successful) && status >= 200 && status < 300;
      var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
      var reqPath = String((e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath) || '').toLowerCase();
      var isMutationGet = /patientcheckin|patientcheckout|deleteevent|activate|deactivate|addpatientmedicalconditions/.test(reqPath);
      if (succeeded) {
        clearErrorBanner();
      }
      if (succeeded && elt) {
        if (elt.getAttribute('data-ui-reset') === '1' && typeof elt.reset === 'function') {
          try { elt.reset(); } catch (err) {}
        }
        var closeSel = elt.getAttribute('data-ui-close-modal');
        if (closeSel && typeof window.uiCloseModal === 'function') {
          try { window.uiCloseModal(closeSel); } catch (err) {}
        }
        var zeroIds = elt.getAttribute('data-ui-zero-ids');
        if (zeroIds) {
          zeroIds.split(',').forEach(function (id) {
            var n = document.getElementById(id.trim());
            if (n) n.textContent = '0';
          });
        }
        var zeroInrIds = elt.getAttribute('data-ui-zero-inr-ids');
        if (zeroInrIds) {
          zeroInrIds.split(',').forEach(function (id) {
            var n = document.getElementById(id.trim());
            if (n) n.textContent = formatMoney(0);
          });
        }
        var refUrl = elt.getAttribute('data-ui-refresh-get');
        var refTarget = elt.getAttribute('data-ui-refresh-target');
        if (refUrl && refTarget && window.htmx && typeof window.htmx.ajax === 'function') {
          try { window.htmx.ajax('GET', refUrl, refTarget); } catch (err) {}
        }
        if (elt.getAttribute('data-ui-refresh-patient') === '1') {
          if (typeof window.GetTimelineView === 'function') try { window.GetTimelineView(window.flagA || 1); } catch (err) {}
          if (typeof window.GetBillingDetail === 'function') try { window.GetBillingDetail(); } catch (err) {}
        }
      }
      if (succeeded && (method === 'POST' || isMutationGet)) {
        var syncTopic = (elt && elt.getAttribute('data-ui-sync')) || (isMutationGet ? 'schedule' : 'mutation');
        notifyDataChanged(syncTopic);
        var toastMsg = elt && elt.getAttribute('data-ui-toast');
        if (toastMsg) showToast(toastMsg, 'success');
      }
      syncDashboardScheduleBadges();
    }

    document.addEventListener('htmx:beforeRequest', function (e) {
      var elt = e.detail && e.detail.elt;
      var target = e.detail && e.detail.target;
      var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
      if (elt) {
        elt.setAttribute('aria-busy', 'true');
        elt.classList.add('is-loading');
        if (target && target !== elt && target.contains && target.contains(elt)) {
          elt.addEventListener('htmx:afterRequest', handleHtmxAfterRequest, { once: true });
        }
        if (method === 'POST') {
          var btns = elt.matches && elt.matches('button, input[type="submit"]')
            ? [elt]
            : Array.prototype.slice.call(elt.querySelectorAll('button[type="submit"], button:not([type]), input[type="submit"]'));
          btns.forEach(function (b) {
            if (!b.disabled) {
              b.disabled = true;
              b.setAttribute('data-ui-htmx-locked', '1');
            }
          });
        }
      }
      if (target) { target.setAttribute('aria-busy', 'true'); }
    });

    document.addEventListener('htmx:afterRequest', handleHtmxAfterRequest);

    document.addEventListener('htmx:beforeSwap', function (e) {
      var xhr = e.detail && e.detail.xhr;
      var status = (xhr && Number(xhr.status)) || 0;
      if (status >= 400) {
        var tgt = e.detail && e.detail.target;
        var reqPath = String((e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath) || (e.detail && e.detail.requestConfig && e.detail.requestConfig.path) || '').toLowerCase();
        var allowErrorSwap = Boolean(tgt && tgt.getAttribute && tgt.getAttribute('data-ui-allow-error-swap') === '1');
        var ct = (xhr && typeof xhr.getResponseHeader === 'function') ? (xhr.getResponseHeader('content-type') || '') : '';
        var raw = (xhr && xhr.responseText) ? String(xhr.responseText).trim() : '';
        var isJson = /json/i.test(ct) || (raw.charAt(0) === '{' || raw.charAt(0) === '[');
        var hasInlineAlert = /ui-alert-error|alert-danger|ui-error-banner/i.test(raw);
        var isSettingsInlineErr = (status === 400 || status === 422) && !isJson && raw && (reqPath.indexOf('/settings/') === 0 || (tgt && tgt.id === 'settingsTableContainer'));
        if ((status === 400 || status === 422) && !isJson && (allowErrorSwap || hasInlineAlert || isSettingsInlineErr)) {
          e.detail.shouldSwap = true;
          e.detail.isError = false;
          clearErrorBanner();
        } else if (!allowErrorSwap && (isJson || !hasInlineAlert)) {
          e.detail.shouldSwap = false;
        }
      }
    });

    document.addEventListener('htmx:afterSettle', function () {
      syncDashboardScheduleBadges();
    });

    function buildHtmxRetry(e) {
      var detail = e && e.detail;
      var cfg = detail && detail.requestConfig;
      if (window.htmx && typeof window.htmx.ajax === 'function' && cfg && cfg.path) {
        return function () {
          window.htmx.ajax(String(cfg.verb || 'GET').toUpperCase(), cfg.path, {
            target: detail.target || detail.elt || undefined,
            values: cfg.parameters || undefined
          });
        };
      }
      return null;
    }

    document.addEventListener('htmx:responseError', function (e) {
      var xhr = e.detail && e.detail.xhr;
      var status = (xhr && Number(xhr.status)) || 0;
      var msg;
      if (status === 0) {
        msg = 'You are offline \u2014 changes were not saved. Check your internet connection.';
      } else if (status === 401) {
        msg = 'Your session expired. Sign in again in a new tab (your unsaved edits remain on screen) and retry.';
      } else {
        var parsedErr = '';
        try {
          var ct = xhr && typeof xhr.getResponseHeader === 'function' ? (xhr.getResponseHeader('content-type') || '') : '';
          var rawTxt = (xhr && xhr.responseText) ? String(xhr.responseText).trim() : '';
          if (rawTxt && (!ct || /json/i.test(ct)) && (rawTxt.charAt(0) === '{' || rawTxt.charAt(0) === '[')) {
            var j = JSON.parse(rawTxt);
            if (j && j.error) parsedErr = String(j.error);
            else if (j && j.message) parsedErr = String(j.message);
          } else if (rawTxt && status >= 400 && status < 500 && !/<\s*(?:!doctype|html|head|body)\b/i.test(rawTxt) && rawTxt.length <= 320) {
            parsedErr = rawTxt.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          }
        } catch (_err) {}
        if (parsedErr) {
          msg = parsedErr;
        } else if (status >= 500) {
          msg = 'Server error (HTTP ' + status + '). Please try again.';
        } else {
          msg = 'Could not complete request (HTTP ' + status + '). Please try again.';
        }
      }
      showErrorBanner(msg, buildHtmxRetry(e));
      showToast(msg, 'error');
    });

    document.addEventListener('htmx:sendError', function (e) {
      var xhr = e.detail && e.detail.xhr;
      var status = (xhr && Number(xhr.status)) || 0;
      var msg = status > 0
        ? (status >= 500 ? ('Server error (HTTP ' + status + '). Please try again.') : ('Could not complete request (HTTP ' + status + '). Please try again.'))
        : 'You are offline \u2014 changes were not saved. Check your internet connection.';
      showErrorBanner(msg, buildHtmxRetry(e));
      showToast(msg, 'error');
    });

    document.addEventListener('click', function (e) {
      var signOutLink = e.target && e.target.closest ? e.target.closest('a[href*="/account/logoff"]') : null;
      if (signOutLink) clearAllTenantStorageOnSignOut();
    }, true);

    document.addEventListener('submit', function (e) {
      var form = e.target;
      if (form && form.getAttribute && /\/account\/logoff/i.test(String(form.getAttribute('action') || ''))) {
        clearAllTenantStorageOnSignOut();
      }
    }, true);

    if (window.jQuery) {
      window.jQuery(document).on('ajaxComplete.uiLocalStore', function (_e, _x, s) {
        var u = (s && s.url || '').toLowerCase();
        if ((s && s.type || 'GET').toUpperCase() === 'POST' || /checkin|checkout|saveevent|deleteevent|quickaddpatient|payment/.test(u)) {
          syncLocalStoreSnapshot(true);
        }
      });
    }

    document.addEventListener('click', function (e) {
      var qb = e.target && e.target.closest ? e.target.closest('[data-ui-quickbook]') : null;
      if (!qb) return;
      e.preventDefault();
      openQuickBookModal({
        patientId: qb.getAttribute('data-patient-id') || '',
        date: qb.getAttribute('data-date') || '',
        time: qb.getAttribute('data-time') || ''
      });
    });

    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !/input|textarea|select/.test(tag))) {
        var box = findVisibleSearchInput();
        if (box) {
          e.preventDefault();
          box.focus();
          if (typeof box.select === 'function') box.select();
        }
      }
    });
  }

  window.uiNotify = showToast;
  window.uiFormatMoney = formatMoney;
  window.uiFormatINR = formatINR;
  window.dentagramCurrency = {
    currencies: SUPPORTED_CURRENCIES,
    getCode: getActiveCurrencyCode,
    getSymbol: function (code) { return getCurrencyMeta(code).symbol; },
    getMeta: getCurrencyMeta,
    setCode: setActiveCurrencyCode,
    formatMoney: formatMoney,
    convertMoney: convertMoney,
    applyCurrency: applyClinicCurrency
  };
  window.uiFormatFriendlyError = formatFriendlyError;
  window.uiFormatDisplayDate = formatDisplayDateShort;
  window.uiApplyKpisFromResponse = applyKpisFromResponse;
  window.uiShowError = showErrorBanner;
  window.uiClearError = clearErrorBanner;
  window.uiRefreshDashboardKpis = refreshDashboardKpis;
  window.dentagramSync = {
    notify: notifyDataChanged,
    refresh: emitRefreshEvent,
    refreshKpis: refreshDashboardKpis,
    formatMoney: formatMoney,
    formatINR: formatINR,
    clearTenantCache: clearStaleTenantSnapshots
  };
  window.uiConfirm = openConfirmModal;
  window.uiOpenDrawer = openDrawer;
  window.uiCloseDrawer = closeDrawer;
  window.uiToggleDrawer = toggleDrawer;
  window.uiToggleAccountMenu = toggleAccountMenu;
  window.uiCloseAccountMenu = closeAccountMenu;
  window.uiOpenQuickBook = openQuickBookModal;
  window.uiSelectDayCard = selectDayCard;
  window.uiFilterSlotPeriod = filterSlotPeriod;
  window.pulseLocalStore = {
    sync: syncLocalStoreSnapshot,
    getSnapshot: getLocalStoreSnapshot,
    clearAll: clearAllPatientData,
    exportBackup: exportLocalBackup,
    importBackup: importLocalBackup,
    reset: function (opts) {
      if (opts && opts.full) {
        return postLocalStore('/api/local-store/reset', {}, 'Local clinic store reset to zero-patient state.');
      }
      return clearAllPatientData();
    },
    restoreFromBrowser: function () {
      var snap = getLocalStoreSnapshot();
      return snap && snap.state
        ? postLocalStore('/api/local-store/import', { state: snap.state }, 'Restored clinic data from browser localStorage.')
        : Promise.resolve({ ok: false, reason: 'no_snapshot' });
    }
  };

  function enhanceSelectCarets(root) {
    var scope = root && root.querySelectorAll ? root : document;
    var selects = scope.querySelectorAll('select:not([multiple]):not([size]), select[size="1"]:not([multiple])');
    selects.forEach(function (sel) {
      if (!sel || !sel.parentNode) return;
      if (sel.closest && sel.closest('.dropdownjs, .sol-container')) return;
      var p = sel.parentNode;
      if (p.classList && p.classList.contains('ui-select-wrap')) return;
      var wrap = document.createElement('span');
      wrap.className = 'ui-select-wrap';
      if (sel.style.width === 'auto' || sel.classList.contains('ui-srch-size') || sel.classList.contains('ui-dc-select-auto')) {
        wrap.classList.add('is-auto');
      }
      if (sel.style.flex) wrap.style.flex = sel.style.flex;
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
      p.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      var caret = document.createElement('span');
      caret.className = 'ui-select-caret';
      caret.setAttribute('aria-hidden', 'true');
      caret.innerHTML = '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5l3 3 3-3"/></svg>';
      wrap.appendChild(caret);
    });
  }

  function wireSelectCarets() {
    enhanceSelectCarets(document);
    if (window.MutationObserver && document.body) {
      new MutationObserver(function (mutations) {
        for (var i = 0; i < mutations.length; i++) {
          var added = mutations[i].addedNodes;
          for (var j = 0; j < added.length; j++) {
            if (added[j] && added[j].nodeType === 1) enhanceSelectCarets(added[j]);
          }
        }
      }).observe(document.body, { childList: true, subtree: true });
    }
  }

  function wireSidebarExpandToggle() {
    var btn = document.getElementById('uiSidebarToggleBtn');
    if (!btn) return;
    var STORAGE_KEY = 'pulse.sidebarExpanded';
    function applyState(expanded) {
      document.body.classList.toggle('ui-sidebar-expanded', expanded);
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.setAttribute('aria-label', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
      btn.setAttribute('title', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
      var icon = btn.querySelector('i');
      if (icon) icon.className = expanded ? 'fas fa-angle-double-left' : 'fas fa-angle-double-right';
    }
    try {
      if (window.localStorage && window.localStorage.getItem(STORAGE_KEY) === '1') {
        applyState(true);
      }
    } catch (e) {}
    btn.addEventListener('click', function () {
      var next = !document.body.classList.contains('ui-sidebar-expanded');
      applyState(next);
      try {
        if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch (e) {}
    });
  }

  function wireDatePickers() {
    document.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-ui-date-for]') : null;
      if (!btn) return;
      var targetId = btn.getAttribute('data-ui-date-for');
      var inp = targetId ? document.getElementById(targetId) : null;
      if (!inp) return;
      var np = btn._uiNativeDatePicker;
      if (!np) {
        np = document.createElement('input');
        np.type = 'date';
        np.tabIndex = -1;
        np.setAttribute('aria-hidden', 'true');
        np.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px;pointer-events:none;';
        btn.parentNode.appendChild(np);
        np.addEventListener('change', function () {
          if (!np.value) return;
          var p = np.value.split('-');
          if (p.length === 3) {
            if (inp.getAttribute('data-ui-date-format') === 'display') {
              var moIdx = parseInt(p[1], 10) - 1;
              var moName = UI_MONTHS[moIdx] || p[1];
              inp.value = String(parseInt(p[2], 10)).padStart(2, '0') + ' ' + moName + ' ' + p[0];
            } else {
              inp.value = p[2] + '/' + p[1] + '/' + p[0];
            }
            try { inp.dispatchEvent(new Event('change', { bubbles: true })); } catch (err) {}
          }
        });
        btn._uiNativeDatePicker = np;
      }
      var parsedDp = parseDatePartsUi(inp.value);
      if (parsedDp) {
        np.value = parsedDp.y + '-' + String(parsedDp.m).padStart(2, '0') + '-' + String(parsedDp.d).padStart(2, '0');
      }
      if (typeof np.showPicker === 'function') {
        try { np.showPicker(); return; } catch (err) {}
      }
      np.click();
    });
  }

  function hydrateDoctorContext(root) {
    var doc = window.__DENTAGRAM_DOCTOR__;
    if (!doc) return;
    var scope = root || document;
    var locs = Array.isArray(doc.locations) && doc.locations.length ? doc.locations : [{ id: 'loc-1', name: 'Main Clinic' }];

    scope.querySelectorAll('select[data-clinic-locations]').forEach(function (sel) {
      if (sel.getAttribute('data-loc-hydrated') === '1') return;
      var mode = sel.getAttribute('data-clinic-locations') || 'all';
      var prev = sel.value;
      sel.innerHTML = '';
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
    });

    scope.querySelectorAll('select[data-clinic-doctor]').forEach(function (sel) {
      if (sel.getAttribute('data-doc-hydrated') === '1') return;
      sel.innerHTML = '';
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

  function wireRxAllergyCheck() {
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
        } catch (e) {}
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

  function wireClinicalFormValidations() {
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
      if (badEl) try { badEl.focus(); } catch (_e) {}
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
        resEl.innerHTML = '<div class="alert alert-danger py-2 px-3 mt-2 mb-0" role="alert">' + escHtml(errMsg) + '</div>';
      }
      showToast(errMsg, 'error');
      if (paidEl) try { paidEl.focus(); } catch (_e) {}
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
      if (badEl) try { badEl.focus(); } catch (_e) {}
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
          } catch (_e) {}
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
          wrap.innerHTML = tmp.innerHTML;
          if (window.htmx) window.htmx.process(wrap);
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

  function resolveChartPatientId() {
    var params = new URLSearchParams(window.location.search || '');
    var fromUrl = (params.get('patientid') || params.get('patientID') || params.get('PatientID') || '').trim();
    if (fromUrl) return fromUrl;
    var inp = document.getElementById('patientID');
    var val = (inp && inp.value || '').trim();
    if (val && !/^0+$/.test(val)) return val;
    return '';
  }

  function printCasePaper(triggerEl) {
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
  window.uiPrintCasePaper = printCasePaper;

  function wirePatientDetailActions() {
    function syncPdAfterBillingMutation(resData) {
      if (resData && resData.pending !== undefined && resData.pending !== null) {
        var pendHdr = document.getElementById('pdHeaderPending');
        if (pendHdr) pendHdr.textContent = formatMoney(Number(resData.pending) || 0);
      }
      notifyDataChanged('billing');
      if (typeof window.GetTimelineView === 'function') {
        try { window.GetTimelineView(window.flagA || 'all'); } catch (ex) {}
      }
      if (typeof window.GetBillingDetail === 'function') {
        try { window.GetBillingDetail(); } catch (ex) {}
      }
      var bodyEl = document.getElementById('pdActionModalBody');
      var pid = resolveChartPatientId();
      if (bodyEl && pid && (bodyEl.querySelector('[data-bill-card]') || bodyEl.querySelector('[id^="uiAddBillForm_"]'))) {
        var isIndoor = Boolean(bodyEl.querySelector('#uiAddBillForm_indoor'));
        var panelUrl = (isIndoor ? '/patient/getaddindoorbill' : '/patient/getaddbill') + '?patientID=' + encodeURIComponent(pid) + '&_ts=' + Date.now();
        window.fetch(panelUrl, { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) { return r.ok ? r.text() : ''; })
          .then(function (html) {
            if (!html || !bodyEl) return;
            bodyEl.innerHTML = html;
            var fb = bodyEl.querySelector('.ui-clinical-feedback');
            if (fb && resData && resData.message) {
              fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
              fb.textContent = resData.message;
            }
          }).catch(function () {});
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
        if (bodyEl) bodyEl.innerHTML = '<div class="p-3 text-muted small">Loading case paper...</div>';
        if (typeof window.uiOpenModal === 'function') window.uiOpenModal('#pdActionModal', caseBtn);
        window.fetch('/dental/previewandprint?patientid=' + encodeURIComponent(pid), { credentials: 'same-origin', cache: 'no-store' })
          .then(function (r) {
            if (!r.ok) throw new Error('Unable to load case paper.');
            return r.text();
          })
          .then(function (html) {
            if (bodyEl) bodyEl.innerHTML = html;
          })
          .catch(function (err) {
            if (bodyEl) bodyEl.innerHTML = '<div class="alert alert-danger m-0">' + escHtml(formatFriendlyError(err, 'Unable to load case paper.')) + '</div>';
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

  function boot() {
    hydrateDoctorContext(document);
    document.body.addEventListener('htmx:afterSwap', function (ev) {
      if (ev && ev.target) hydrateDoctorContext(ev.target);
    });
    wireMobileDrawer();
    wireSidebarExpandToggle();
    wireDatePickers();
    wireAccountDropdown();
    wireAlertsDropdown();
    wireCurrencyPopover();
    wireMobileSearch();
    wireDestructiveConfirmations();
    wireGlobalSearchDropdown();
    wireShortcutsAndSync();
    wireSearchPage();
    wireScrollMotion();
    wireBookedSlotPopovers();
    wireSelectCarets();
    wireRxAllergyCheck();
    wireClinicalFormValidations();
    wirePatientDetailActions();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
