/* ui/ui-flows.js - Clinical UX flows: drawer, account menu, mobile search, WASM Ctrl+K search, in-page Quick-Book, Quick-Collect, confirms, HTMX feedback & telemetry */
(function (window, document) {
  'use strict';

  var LOCAL_STORE_KEY_PREFIX = 'pulse.clinicStateSnapshot';
  var SYNC_PULSE_KEY = 'dentagram.syncPulse';
  var SHORTCUTS_PREF_KEY = 'dentagram_single_key_shortcuts';
  var patientsCache = null;
  var patientsCacheAt = 0;
  var patientsInFlight = null;
  var localStoreInFlight = null;
  var localStoreLastPayload = null;
  var localStoreLastAt = 0;
  var syncChannel = null;
  var syncPollTimer = null;
  var lastRefreshAt = 0;

  function recordUiWarning(ctx, err) {
    if (window.__UI_DEBUG__ && window.console && typeof window.console.debug === 'function') {
      window.console.debug('[ui]', ctx || 'nonfatal', err);
    }
  }

  function getClinicDialCode() {
    var meta = document.querySelector && document.querySelector('meta[name="clinic-dial-code"]');
    var raw = (meta && meta.getAttribute('content')) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.dialCode) || '91';
    var digits = String(raw || '').replace(/\D/g, '');
    return digits || '91';
  }

  function isSingleKeyShortcutsEnabled() {
    try {
      if (!window.localStorage) return true;
      var raw = window.localStorage.getItem(SHORTCUTS_PREF_KEY);
      if (raw === 'false' || raw === '0' || raw === 'off') return false;
      return true;
    } catch (err) {
      recordUiWarning('shortcuts.pref', err);
      return true;
    }
  }

  function uiSwapHtml(el, html) {
    if (!el) return el;
    var markup = html == null ? '' : String(html);
    el.innerHTML = markup;
    if (markup && window.htmx && typeof window.htmx.process === 'function') {
      try {
        window.htmx.process(el);
      } catch (err) {
        recordUiWarning('uiSwapHtml.htmxProcess', err);
      }
    }
    return el;
  }

  function uiBuildWaUrl(rawMobile, text) {
    var digits = String(rawMobile || '').replace(/\D/g, '');
    if (digits.length < 10) return '';
    var norm = normalizePhoneDigits(digits);
    var dial = getClinicDialCode();
    var waPhone = norm.length === 10 ? (dial + norm) : digits;
    var qs = text ? ('?text=' + encodeURIComponent(String(text))) : '';
    return 'https://wa.me/' + encodeURIComponent(waPhone) + qs;
  }

  function uiTrack(eventName, meta) {
    try {
      if (isPublicAuthPage() || !window.fetch) return;
      var cleanEvent = String(eventName || '').trim().toLowerCase().replace(/[^a-z0-9_.:-]/g, '_').slice(0, 64);
      if (!cleanEvent) return;
      var w = Number(window.innerWidth || 1280);
      var allowedDevices = { mobile: 1, tablet: 1, desktop: 1 };
      var allowedBuckets = { xs: 1, sm: 1, md: 1, lg: 1, xl: 1 };
      var rawDevice = meta && typeof meta.device === 'string' ? meta.device.toLowerCase() : '';
      var rawBucket = meta && typeof meta.bucket === 'string' ? meta.bucket.toLowerCase() : '';
      var device = allowedDevices[rawDevice] ? rawDevice : (w < 768 ? 'mobile' : (w <= 1024 ? 'tablet' : 'desktop'));
      var bucket = allowedBuckets[rawBucket] ? rawBucket : (w < 640 ? 'sm' : (w < 1024 ? 'md' : (w < 1440 ? 'lg' : 'xl')));
      window.fetch('/api/events', {
        method: 'POST',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ event: cleanEvent, device: device, bucket: bucket })
      }).catch(function (err) {
        recordUiWarning('uiTrack', err);
      });
    } catch (err) {
      recordUiWarning('uiTrack.sync', err);
    }
  }

  function uiFetch(url, options) {
    var opts = (options && typeof options === 'object') ? options : {};
    var retryFn = typeof opts.retryFn === 'function' ? opts.retryFn : null;
    var silent = Boolean(opts.silent);
    var parseJson = Boolean(opts.parseJson);
    var fallbackMsg = opts.errorMessage || '';
    var fetchOpts = {};
    Object.keys(opts).forEach(function (k) {
      if (k !== 'retryFn' && k !== 'silent' && k !== 'parseJson' && k !== 'errorMessage') {
        fetchOpts[k] = opts[k];
      }
    });
    if (!fetchOpts.credentials) fetchOpts.credentials = 'same-origin';
    var method = String(fetchOpts.method || 'GET').toUpperCase();
    var resolvedRetry = retryFn || ((method === 'GET' || method === 'HEAD') ? function () { return uiFetch(url, opts); } : null);

    function surfaceFetchError(err) {
      if (!silent) {
        var friendly = formatFriendlyError(err, fallbackMsg || 'Request could not be completed. Please try again.');
        showToast(friendly, {
          type: 'error',
          actionLabel: resolvedRetry ? 'Retry' : '',
          onAction: resolvedRetry || undefined,
          durationMs: resolvedRetry ? 7000 : 4200
        });
      }
      throw err;
    }

    if (!window.fetch) {
      return Promise.reject(new Error('Network client unavailable.')).catch(surfaceFetchError);
    }

    return window.fetch(url, fetchOpts).then(function (res) {
      applyKpisFromResponse(res);
      if (!res.ok) {
        var ct = (res.headers && typeof res.headers.get === 'function' ? res.headers.get('content-type') : '') || '';
        return res.text().catch(function () { return ''; }).then(function (rawTxt) {
          var serverMsg = '';
          var trimmed = String(rawTxt || '').trim();
          if (trimmed && (/json/i.test(ct) || trimmed.charAt(0) === '{')) {
            try {
              var parsed = JSON.parse(trimmed);
              serverMsg = (parsed && (parsed.error || parsed.message)) ? String(parsed.error || parsed.message) : '';
            } catch (pe) {
              recordUiWarning('uiFetch.errParse', pe);
            }
          } else if (trimmed && trimmed.length <= 240 && !/<\s*(?:!doctype|html|body)/i.test(trimmed)) {
            serverMsg = trimmed.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          }
          var err = new Error(serverMsg || fallbackMsg || ('HTTP ' + res.status));
          err.status = res.status;
          err.response = res;
          throw err;
        });
      }
      if (parseJson) {
        return parseJsonResponse(res, fallbackMsg || 'Received an unexpected response from the server. Please try again.');
      }
      return res;
    }).catch(surfaceFetchError);
  }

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
    } catch (e) { recordUiWarning('clearStaleTenantSnapshots', e); }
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
    } catch (e) { recordUiWarning('clearAllTenantStorageOnSignOut', e); }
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
    } catch (e) { recordUiWarning('applyKpisFromResponse', e); }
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

  var _activeUndo = null;
  var _pendingCommits = [];

  function flushPendingCommits() {
    if (!_pendingCommits.length) return;
    var list = _pendingCommits.splice(0, _pendingCommits.length);
    list.forEach(function (entry) {
      if (entry.timer) clearTimeout(entry.timer);
      entry.committed = true;
      try { if (typeof entry.onCommit === 'function') entry.onCommit(); } catch (e) { recordUiWarning('flushPendingCommits', e); }
    });
    if (_activeUndo && _activeUndo.committed) _activeUndo = null;
  }

  function triggerActiveUndo() {
    if (!_activeUndo || _activeUndo.committed || _activeUndo.undone) return false;
    var entry = _activeUndo;
    _activeUndo = null;
    entry.undone = true;
    if (entry.timer) clearTimeout(entry.timer);
    var idx = _pendingCommits.indexOf(entry);
    if (idx !== -1) _pendingCommits.splice(idx, 1);
    var toastEl = document.querySelector('.ui-flow-toast');
    if (toastEl) {
      clearTimeout(toastEl._t);
      toastEl.classList.remove('is-visible');
      toastEl.style.display = 'none';
    }
    try { if (typeof entry.onUndo === 'function') entry.onUndo(); } catch (e) { recordUiWarning('triggerActiveUndo', e); }
    return true;
  }

  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'hidden') flushPendingCommits();
  });
  window.addEventListener('pagehide', flushPendingCommits);

  function showToast(msg, variantOrOpts) {
    if (!msg) return;
    var normMsg = String(msg).replace(/\s+/g, ' ').trim();
    if (!normMsg) return;
    var opts = (variantOrOpts && typeof variantOrOpts === 'object') ? variantOrOpts : { variant: variantOrOpts };
    var normVariant = opts.type || opts.variant || 'info';
    var actionLabel = opts.actionLabel || opts.undoLabel || '';
    var onAction = typeof opts.onAction === 'function' ? opts.onAction : (typeof opts.onUndo === 'function' ? opts.onUndo : null);
    var onCommit = typeof opts.onCommit === 'function' ? opts.onCommit : null;
    var durationMs = Number(opts.durationMs || opts.duration || (onAction ? 6500 : 3200));
    if (!isFinite(durationMs) || durationMs < 1000) durationMs = onAction ? 6500 : 3200;

    var all = document.querySelectorAll('.ui-flow-toast');
    var el = all[0] || null;
    for (var i = 1; i < all.length; i++) {
      if (all[i] && all[i].parentNode) all[i].parentNode.removeChild(all[i]);
    }
    if (!el) {
      el = document.createElement('div');
      el.className = 'ui-flow-toast';
      el.setAttribute('role', 'status');
      el.setAttribute('aria-live', 'polite');
      el.setAttribute('aria-atomic', 'true');
      document.body.appendChild(el);
    }

    if (el && !onAction && el.classList.contains('is-visible') && el.dataset.toastKey === (normVariant + '::' + normMsg)) {
      clearTimeout(el._t);
      el._t = setTimeout(function () { el.classList.remove('is-visible'); el.style.display = 'none'; }, durationMs);
      return;
    }

    if (_activeUndo && !_activeUndo.committed && !_activeUndo.undone && onCommit) {
      flushPendingCommits();
    }

    el.dataset.variant = normVariant;
    el.dataset.toastKey = normVariant + '::' + normMsg;
    uiSwapHtml(el, '');

    var textSpan = document.createElement('span');
    textSpan.className = 'ui-flow-toast-text';
    textSpan.textContent = normMsg;
    el.appendChild(textSpan);

    var extraActions = Array.isArray(opts.actions) ? opts.actions.filter(function (a) { return a && a.label; }) : [];
    var entry = null;
    var remaining = Number(opts.durationMs || opts.duration || ((onAction || extraActions.length) ? 6500 : 3200));
    if (!isFinite(remaining) || remaining < 1000) remaining = (onAction || extraActions.length) ? 6500 : 3200;
    var startedAt = Date.now();
    var paused = false;

    function finishToast() {
      el.classList.remove('is-visible');
      el.style.display = 'none';
      if (entry && !entry.undone && !entry.committed) {
        entry.committed = true;
        var idx = _pendingCommits.indexOf(entry);
        if (idx !== -1) _pendingCommits.splice(idx, 1);
        if (_activeUndo === entry) _activeUndo = null;
        if (typeof entry.onCommit === 'function') {
          try { entry.onCommit(); } catch (e) { recordUiWarning('toast.onCommit', e); }
        }
      }
    }

    function startTimer() {
      clearTimeout(el._t);
      startedAt = Date.now();
      el._t = setTimeout(finishToast, remaining);
      if (entry) entry.timer = el._t;
    }

    function pauseTimer() {
      if (paused) return;
      paused = true;
      clearTimeout(el._t);
      remaining = Math.max(800, remaining - (Date.now() - startedAt));
    }

    function resumeTimer() {
      if (!paused) return;
      paused = false;
      startTimer();
    }

    if (onAction && actionLabel) {
      entry = { onUndo: onAction, onCommit: onCommit, timer: null, undone: false, committed: false };
      _activeUndo = entry;
      if (onCommit) _pendingCommits.push(entry);

      var peakUndoEl = /^Consultation completed/i.test(normMsg) ? document.getElementById('dcPeakUndo') : null;
      var hasInlineUndo = Boolean(peakUndoEl && !peakUndoEl.classList.contains('d-none') && onCommit);

      if (hasInlineUndo) {
        var completeBtn = document.getElementById('completeConsultation');
        if (completeBtn && /Saving\.\.\./i.test(completeBtn.textContent || '')) {
          uiSwapHtml(completeBtn, '<i class="fas fa-check mr-1" aria-hidden="true"></i>Completed');
          completeBtn.classList.remove('btn-primary');
          completeBtn.classList.add('btn-success');
        }
        peakUndoEl._uiUndoHandler = function () {
          if (entry === _activeUndo) {
            triggerActiveUndo();
          } else if (!entry.undone && !entry.committed) {
            entry.undone = true;
            clearTimeout(el._t);
            el.classList.remove('is-visible');
            el.style.display = 'none';
            try { onAction(); } catch (e) { recordUiWarning('toast.inlineUndo', e); }
          }
        };
        if (!peakUndoEl.dataset.uiUndoBound) {
          peakUndoEl.dataset.uiUndoBound = '1';
          peakUndoEl.addEventListener('click', function () {
            if (typeof peakUndoEl._uiUndoHandler === 'function') peakUndoEl._uiUndoHandler();
          });
        }
      } else {
        var actBtn = document.createElement('button');
        actBtn.type = 'button';
        actBtn.className = 'ui-flow-toast-action';
        actBtn.textContent = actionLabel;
        actBtn.addEventListener('click', function () {
          if (entry === _activeUndo) {
            triggerActiveUndo();
          } else if (!entry.undone && !entry.committed) {
            entry.undone = true;
            clearTimeout(el._t);
            el.classList.remove('is-visible');
            el.style.display = 'none';
            try { onAction(); } catch (e) { recordUiWarning('toast.onAction', e); }
          }
        });
        el.appendChild(actBtn);
      }
    }

    if (extraActions.length) {
      var actWrap = document.createElement('span');
      actWrap.className = 'ui-flow-toast-actions';
      extraActions.forEach(function (act) {
        if (act.href) {
          var aEl = document.createElement('a');
          aEl.className = 'ui-flow-toast-action';
          aEl.href = String(act.href);
          if (act.target) { aEl.target = String(act.target); aEl.rel = 'noopener noreferrer'; }
          aEl.textContent = String(act.label);
          if (act.ariaLabel) aEl.setAttribute('aria-label', String(act.ariaLabel));
          aEl.addEventListener('click', function () {
            if (typeof act.onClick === 'function') {
              try { act.onClick(); } catch (err) { recordUiWarning('toast.extraLink', err); }
            }
          });
          actWrap.appendChild(aEl);
        } else {
          var bEl = document.createElement('button');
          bEl.type = 'button';
          bEl.className = 'ui-flow-toast-action';
          bEl.textContent = String(act.label);
          bEl.addEventListener('click', function () {
            clearTimeout(el._t);
            el.classList.remove('is-visible');
            el.style.display = 'none';
            if (typeof act.onClick === 'function') {
              try { act.onClick(); } catch (err) { recordUiWarning('toast.extraBtn', err); }
            }
          });
          actWrap.appendChild(bEl);
        }
      });
      el.appendChild(actWrap);
    }

    el.onmouseenter = pauseTimer;
    el.onmouseleave = resumeTimer;
    el.onfocusin = pauseTimer;
    el.onfocusout = resumeTimer;

    el.classList.add('is-visible');
    el.style.display = 'flex';
    startTimer();
    return entry;
  }

  function setFieldError(inputEl, message) {
    if (!inputEl) return;
    var errId = (inputEl.id || ('ui-fld-' + Math.random().toString(36).slice(2, 8))) + '-err';
    if (!inputEl.id) inputEl.id = errId.replace(/-err$/, '');
    inputEl.classList.add('is-invalid');
    inputEl.setAttribute('aria-invalid', 'true');
    var errEl = document.getElementById(errId);
    if (!errEl) {
      errEl = document.createElement('small');
      errEl.id = errId;
      errEl.className = 'ui-field-error';
      errEl.setAttribute('role', 'alert');
      if (inputEl.parentNode) inputEl.parentNode.appendChild(errEl);
    }
    errEl.textContent = String(message || 'Check this field.');
    errEl.style.display = 'block';
    var desc = (inputEl.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
    if (desc.indexOf(errId) === -1) { desc.push(errId); inputEl.setAttribute('aria-describedby', desc.join(' ')); }
  }

  function clearFieldError(inputEl) {
    if (!inputEl) return;
    inputEl.classList.remove('is-invalid');
    inputEl.removeAttribute('aria-invalid');
    if (!inputEl.id) return;
    var errId = inputEl.id + '-err';
    var errEl = document.getElementById(errId);
    if (errEl) errEl.remove();
    var desc = (inputEl.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(function (x) { return x && x !== errId; });
    if (desc.length) inputEl.setAttribute('aria-describedby', desc.join(' '));
    else inputEl.removeAttribute('aria-describedby');
  }

  function parseFlexibleDate(raw) {
    var s = String(raw || '').trim();
    if (!s) return null;
    var months = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, sept: 9, oct: 10, nov: 11, dec: 12 };
    var d, m, y, ambiguous = false;
    var match;
    if ((match = s.match(/^(\d{4})[-\/\.](\d{1,2})[-\/\.](\d{1,2})$/))) {
      y = Number(match[1]); m = Number(match[2]); d = Number(match[3]);
    } else if ((match = s.match(/^(\d{1,2})[-\/\.](\d{1,2})[-\/\.](\d{2,4})$/))) {
      d = Number(match[1]); m = Number(match[2]); y = Number(match[3]);
      if (y < 100) y += (y >= 30 ? 1900 : 2000);
      if (d <= 12 && m <= 12 && d !== m) ambiguous = true;
    } else if ((match = s.match(/^(\d{1,2})[-\/\.](\d{1,2})$/))) {
      d = Number(match[1]); m = Number(match[2]); y = new Date().getFullYear();
      if (d <= 12 && m <= 12 && d !== m) ambiguous = true;
    } else if ((match = s.match(/^(\d{1,2})\s+([A-Za-z]{3,9})\.?(?:,?\s*(\d{2,4}))?$/))) {
      d = Number(match[1]); m = months[match[2].toLowerCase()] || 0; y = match[3] ? Number(match[3]) : new Date().getFullYear();
      if (y < 100) y += (y >= 30 ? 1900 : 2000);
    } else if ((match = s.match(/^([A-Za-z]{3,9})\.?\s+(\d{1,2})(?:,?\s*(\d{2,4}))?$/))) {
      m = months[match[1].toLowerCase()] || 0; d = Number(match[2]); y = match[3] ? Number(match[3]) : new Date().getFullYear();
      if (y < 100) y += (y >= 30 ? 1900 : 2000);
    } else {
      return null;
    }
    if (!m || m < 1 || m > 12 || !d || d < 1 || d > 31 || !y || y < 1900 || y > 2100) return null;
    var dt = new Date(y, m - 1, d);
    if (dt.getFullYear() !== y || dt.getMonth() !== m - 1 || dt.getDate() !== d) return null;
    var mNames = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    var pad = function (n) { return n < 10 ? ('0' + n) : String(n); };
    return {
      d: d, m: m, y: y,
      ddmmyyyy: pad(d) + '/' + pad(m) + '/' + y,
      iso: y + '-' + pad(m) + '-' + pad(d),
      human: pad(d) + ' ' + mNames[m - 1] + ' ' + y,
      ambiguous: ambiguous
    };
  }

  function normalizePhoneDigits(raw) {
    var digits = String(raw || '').replace(/\D/g, '');
    var dial = getClinicDialCode();
    if (dial && digits.length === 10 + dial.length && digits.indexOf(dial) === 0) digits = digits.slice(dial.length);
    else if (digits.length === 11 && digits.indexOf('0') === 0) digits = digits.slice(1);
    return digits;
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
    uiSwapHtml(banner, '<div style="flex:1;">' + escHtml(msg) + '</div>' +
      (typeof retryFn === 'function' ? '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-err-retry" aria-label="Retry">Retry</button>' : '') +
      '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm ui-err-dismiss" aria-label="Dismiss error">Dismiss</button>');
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
    var loc = getDashboardBranchId();
    var summaryUrl = '/api/dashboard/summary' + (loc && loc !== 'all' ? ('?locationId=' + encodeURIComponent(loc)) : '');
    var req = uiFetch(summaryUrl, { cache: 'no-store', silent: true })
      .then(function (r) {
        if (r.status === 401) {
          window.location.href = '/account/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search);
          return null;
        }
        return parseJsonResponse(r).catch(function (err) { recordUiWarning('summary.parse', err); return null; });
      })
      .then(function (summary) {
        if (summary && summary.ok) {
          var k = summary.kpis || {};
          var payload = {
            ok: true,
            tenantId: (summary.doctor && summary.doctor.id) || getCurrentTenantId(),
            savedAt: new Date().toISOString(),
            counts: {
              patients: Number(k.activePatients || 0),
              appointments: Number(k.todayAppointments || 0),
              checkins: Number(k.checkinsCount || 0),
              bills: Number(k.billCount || 0),
              due: Number(summary.dueCount || 0),
              overdueLab: Number(summary.overdueLabCount || 0),
              recalls: Number(summary.recallCount || 0)
            },
            kpis: k,
            slots: summary.slots || null,
            recalls: summary.recalls || [],
            onboarding: summary.onboarding || null,
            doctor: summary.doctor || null,
            dialCode: summary.dialCode || getClinicDialCode(),
            r2Enabled: Boolean(summary.r2Enabled)
          };
          localStoreLastPayload = payload;
          localStoreLastAt = Date.now();
          if (payload.kpis) applyDashboardKpisToDom(payload.kpis);
          try {
            document.dispatchEvent(new CustomEvent('dentagram:summary-sync', { detail: payload }));
            document.dispatchEvent(new CustomEvent('pulse:local-store-sync', { detail: payload }));
          } catch (err) { recordUiWarning('summary.dispatch', err); }
          return payload;
        }
        return null;
      })
      .catch(function (err) {
        if (err && err.status === 401) {
          window.location.href = '/account/login?returnUrl=' + encodeURIComponent(window.location.pathname + window.location.search);
          return null;
        }
        recordUiWarning('syncLocalStoreSnapshot', err);
        return null;
      })
      .then(function (res) {
        if (localStoreInFlight === req) localStoreInFlight = null;
        return res;
      });
    localStoreInFlight = req;
    return req;
  }

  function getLocalStoreSnapshot() {
    if (isPublicAuthPage()) return null;
    if (localStoreLastPayload) return localStoreLastPayload;
    return null;
  }

  function clearAllPatientData() {
    return Promise.reject(new Error('Use Account & Backup (/home/profileview) to clear patient records.'));
  }

  function exportLocalBackup() {
    return Promise.reject(new Error('Use Account & Backup (/home/profileview) to export a clinic backup.'));
  }

  function importLocalBackup() {
    return Promise.reject(new Error('Use Account & Backup (/home/profileview) to import a clinic backup.'));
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
        if (firstLink) try { firstLink.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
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
        setTimeout(function () { try { trig.focus(); } catch (e) { recordUiWarning('nonfatal', e); } }, 30);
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
        try { pair.btn.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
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
        try { pair.btn.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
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
        try { items[next].focus(); } catch (err) { recordUiWarning('nonfatal', err); }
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
            uiSwapHtml(body, '<div class="p-3 small text-muted">Loading alerts...</div>');
            window.fetch('/home/getappointmentnotification', { credentials: 'same-origin' })
              .then(function (r) { return r.ok ? r.text() : ''; })
              .then(function (html) {
                uiSwapHtml(body, html || '<div class="p-3 small text-muted">No upcoming appointment alerts.</div>');
              })
              .catch(function () {
                uiSwapHtml(body, '<div class="p-3 small text-muted">Unable to load notifications.</div>');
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
      try { lastCurrencyTrigger.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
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

  /* 1c. Unified Mobile Search Bar Toggle & Submit (#mobSearch / #desktopSearch) */
  function wireMobileSearch() {
    var mobBar = document.getElementById('mobSearch');
    function closeMobBar() {
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      mobBar.classList.remove('is-open');
      mobBar.style.display = 'none';
      mobBar.setAttribute('aria-hidden', 'true');
      document.querySelectorAll('[data-ui-mob-search-toggle], #uiMobileSearchToggle').forEach(function (t) {
        t.setAttribute('aria-expanded', 'false');
      });
    }
    function syncMobBarState() {
      mobBar = document.getElementById('mobSearch');
      if (!mobBar) return;
      if (window.innerWidth > 991) {
        closeMobBar();
      } else if (!mobBar.classList.contains('is-open')) {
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
      var open = !mobBar.classList.contains('is-open') && window.getComputedStyle(mobBar).display === 'none';
      mobBar.classList.toggle('is-open', open);
      mobBar.style.display = open ? 'flex' : 'none';
      mobBar.setAttribute('aria-hidden', open ? 'false' : 'true');
      toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
      if (open) {
        var inp = mobBar.querySelector('input');
        if (inp) try { inp.focus(); } catch (err) { recordUiWarning('nonfatal', err); }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        mobBar = document.getElementById('mobSearch');
        if (mobBar && mobBar.classList.contains('is-open')) closeMobBar();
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
      uiSwapHtml(dialog, 
        '<div class="ui-confirm-dialog-header" id="' + titleId + '">' + escHtml(cfg.title || 'Confirm Action') + '</div>' +
        '<div class="ui-confirm-dialog-body" id="' + bodyId + '">' + escHtml(cfg.message || 'Are you sure you want to proceed?') + '</div>' +
        '<div class="ui-confirm-dialog-actions">' +
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">' + escHtml(cfg.cancelLabel || 'Cancel') + '</button>' +
          '<button type="button" class="' + confirmClass + '" data-ui-modal-confirm="1">' + escHtml(cfg.confirmLabel || 'Confirm') + '</button>' +
        '</div>');

      backdrop.appendChild(dialog);
      document.body.appendChild(backdrop);

      var finished = false;
      function finish(result) {
        if (finished) return;
        finished = true;
        if (typeof window.uiCloseModal === 'function') {
          window.uiCloseModal(backdrop, { openerEl: prevFocus, onClosed: function () { backdrop.remove(); } });
        } else {
          if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
            try { prevFocus.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
          }
          backdrop.remove();
        }
        resolve(result);
      }

      if (typeof window.uiOpenModal === 'function') {
        window.uiOpenModal(backdrop, prevFocus);
      } else {
        setTimeout(function () {
          var btn = dialog.querySelector('[data-ui-modal-close]');
          if (btn) try { btn.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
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
      var confirmBtn = dialog.querySelector('[data-ui-modal-confirm]');
      if (cfg.danger !== false && window.uiMotion && typeof window.uiMotion.bindHoldConfirm === 'function') {
        window.uiMotion.bindHoldConfirm(confirmBtn, function () { finish(true); });
      } else {
        confirmBtn.addEventListener('click', function () { finish(true); });
      }
    });
  }

  function detectDestructiveControl(el) {
    if (!el || el.closest('.ui-confirm-dialog, .ui-quickbook-dialog')) return null;
    if (
      el.hasAttribute('data-ui-self-confirm') ||
      el.hasAttribute('data-undo-delete') ||
      el.hasAttribute('data-file-delete') ||
      el.hasAttribute('data-xray-open') ||
      (el.classList && (el.classList.contains('js-file-delete') || el.classList.contains('js-xray-open'))) ||
      el.id === 'btnDeactivatePatientAction' ||
      el.id === 'removeConditions' ||
      el.id === 'clearLocalPatientsBtn'
    ) return null;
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
    if (/clear all patient data|clear patients|reset demo data|reset local/.test(lower) || /clear-patients|\/reset\b/.test(hx)) {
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
      var undoBtn = e.target && e.target.closest ? e.target.closest('[data-undo-delete]') : null;
      if (undoBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        var undoDelAttr = undoBtn.getAttribute('data-undo-delete') || '';
        var url = undoBtn.getAttribute('data-undo-url') || (undoDelAttr.charAt(0) === '/' ? undoDelAttr : '') || undoBtn.getAttribute('hx-post') || undoBtn.getAttribute('data-url') || '';
        if (!url) return;
        var undoId = undoBtn.getAttribute('data-undo-id') || '';
        var label = undoBtn.getAttribute('data-undo-label') || 'Item';
        var toastMsg = undoBtn.getAttribute('data-undo-toast') || (label + ' deleted.');
        var rawBody = undoBtn.getAttribute('data-undo-body') || undoBtn.getAttribute('hx-vals') || (undoId ? JSON.stringify({ id: undoId }) : '{}');
        var row = undoBtn.closest('tr');
        var prevDisplay = row ? row.style.display : '';
        if (row) row.style.display = 'none';
        var method = (undoBtn.getAttribute('data-undo-method') || 'POST').toUpperCase();
        var targetSel = undoBtn.getAttribute('hx-target') || undoBtn.getAttribute('data-undo-target') || '';
        var syncKey = undoBtn.getAttribute('data-undo-sync') || '';
        var isExpenseDel = url === '/expense/delete' || Boolean(row && row.closest && row.closest('#expenseTableWrap'));
        var expBadge = isExpenseDel ? document.getElementById('expenseTotalBadge') : null;
        var prevExpBadgeText = expBadge ? expBadge.textContent : null;
        if (expBadge && row) {
          var editBtn = row.querySelector('.js-exp-edit');
          var amtCell = row.querySelector('[data-label="Amount"]');
          var rawAmt = editBtn ? editBtn.getAttribute('data-amount') : (amtCell ? amtCell.textContent : '');
          var rowAmt = Number(String(rawAmt || '').replace(/[^0-9.-]/g, ''));
          var badgeNumMatch = String(prevExpBadgeText || '').replace(/,/g, '').match(/(-?\d+(?:\.\d+)?)/);
          var curTotal = badgeNumMatch ? Number(badgeNumMatch[1]) : NaN;
          if (isFinite(rowAmt) && isFinite(curTotal)) {
            var nextTotal = Math.max(0, Math.round((curTotal - rowAmt) * 100) / 100);
            var prefix = String(prevExpBadgeText || '').split(':')[0] || 'Total Logged Expenses';
            expBadge.textContent = prefix + ': ' + formatINR(nextTotal);
          }
        }
        var restoreExpenseBadge = function () {
          if (expBadge && prevExpBadgeText !== null) expBadge.textContent = prevExpBadgeText;
        };
        showToast(toastMsg, {
          type: 'info',
          actionLabel: 'Undo',
          durationMs: 6500,
          onUndo: function () {
            if (row) row.style.display = prevDisplay;
            restoreExpenseBadge();
            showToast('Restored.', 'success');
          },
          onCommit: function () {
            var bodyStr = rawBody;
            var headers = { 'Content-Type': 'application/json', 'Accept': 'text/html, application/json' };
            try {
              var parsed = JSON.parse(rawBody);
              if (window.htmx && targetSel) {
                window.htmx.ajax(method, url, { target: targetSel, swap: 'innerHTML', values: parsed });
                if (syncKey) notifyDataChanged(syncKey);
                return;
              }
              bodyStr = JSON.stringify(parsed);
            } catch (_e) { recordUiWarning('nonfatal', _e); }
            window.fetch(url, { method: method, headers: headers, credentials: 'same-origin', body: bodyStr, keepalive: true })
              .then(function (r) {
                applyKpisFromResponse(r);
                if (!r.ok) {
                  if (row) row.style.display = prevDisplay;
                  restoreExpenseBadge();
                } else {
                  if (row && !targetSel) row.remove();
                  if (syncKey) notifyDataChanged(syncKey);
                }
              })
              .catch(function () {
                if (row) row.style.display = prevDisplay;
                restoreExpenseBadge();
              });
          }
        });
        return;
      }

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
    } catch (e) { recordUiWarning('nonfatal', e); }
  }

  function notifyDataChanged(topic, opts) {
    patientsCache = null;
    patientsCacheAt = 0;
    localStoreLastPayload = null;
    localStoreLastAt = 0;
    var kpisFresh = Boolean((opts && (opts.skipSelfKpiFetch || opts.kpisFresh)) || (Date.now() - lastKpiHeaderAppliedAt) < 1000);
    var payload = { topic: String(topic || 'general'), tenantId: getCurrentTenantId(), ts: Date.now(), kpisFresh: kpisFresh };
    if (!kpisFresh) refreshDashboardKpis();
    try {
      document.dispatchEvent(new CustomEvent('dentagram:data-changed', { detail: payload }));
    } catch (e) { recordUiWarning('nonfatal', e); }
    try {
      if (syncChannel) syncChannel.postMessage(payload);
    } catch (e) { recordUiWarning('nonfatal', e); }
    try {
      if (window.localStorage) window.localStorage.setItem(SYNC_PULSE_KEY, JSON.stringify(payload));
    } catch (e) { recordUiWarning('nonfatal', e); }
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
            uiSwapHtml(todayEl, html);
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
            uiSwapHtml(checkinEl, html);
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
      uiFetch('/home/getappointmenttimings' + (tParams.length ? '?' + tParams.join('&') : ''), { cache: 'no-store', silent: true })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          if (html) {
            uiSwapHtml(timingsEl, html);
          }
        })
        .catch(function (err) { recordUiWarning('refreshTimings', err); });
    }
    var recentEl = document.getElementById('recentActivity');
    if (recentEl) {
      uiFetch('/home/getrecentactivity' + (locQs ? '?' + locQs : ''), { cache: 'no-store', silent: true })
        .then(function (r) {
          var hdrCount = r.headers.get('X-Active-Patients-Count');
          return r.text().then(function (html) { return { html: html, hdrCount: hdrCount }; });
        })
        .then(function (res) {
          if (res && res.html) {
            uiSwapHtml(recentEl, res.html);
            var tbl = recentEl.querySelector('#recentActivityTable');
            var exact = (tbl && tbl.getAttribute('data-active-count')) || res.hdrCount;
            var cntEl = document.getElementById('recentActivityCount');
            if (cntEl) {
              cntEl.textContent = exact != null ? String(exact) : String(recentEl.querySelectorAll('tr.dashboardPatientDetail').length);
            }
          }
        })
        .catch(function (err) { recordUiWarning('refreshRecentActivity', err); });
    }
    if (typeof window.GetTimelineView === 'function') {
      try { window.GetTimelineView(window.flagA || 1); } catch (e) { recordUiWarning('GetTimelineView', e); }
    }
    if (typeof window.GetBillingDetail === 'function') {
      try { window.GetBillingDetail(); } catch (e) { recordUiWarning('GetBillingDetail', e); }
    }
    if (window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0 && typeof window.loadAppointments === 'function') {
      try { window.loadAppointments(); } catch (e) { recordUiWarning('loadAppointments', e); }
    } else {
      var listContainer = document.getElementById('AppointmentListContainer') || document.getElementById('AppointmentList');
      if (listContainer && window.location.pathname.toLowerCase().indexOf('/home/appointmentlist') === 0) {
        uiFetch('/home/appointmentlist?partial=true', { cache: 'no-store', silent: true })
          .then(function (r) { return r.text(); })
          .then(function (html) {
            if (html) {
              uiSwapHtml(listContainer, html);
            }
          })
          .catch(function (err) { recordUiWarning('refreshAppointmentList', err); });
      }
    }
    if ((Date.now() - lastKpiHeaderAppliedAt) >= 1000) refreshDashboardKpis(loc);
  }

  var DEFAULT_CLINIC_TIMINGS = [
    { id: 1, day: 'Monday to Saturday', slot1: '09:00 AM - 01:00 PM', slot2: '04:00 PM - 08:30 PM', slotDuration: '15 Mins', status: 'Open' },
    { id: 2, day: 'Sunday', slot1: '10:00 AM - 01:00 PM (Prior Appointment Only)', slot2: 'Closed', slotDuration: '30 Mins', status: 'Half Day' }
  ];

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

  function formatTime12hClient(raw) {
    return parseTime12h(raw).label;
  }

  function parseTimeRangeMins(rangeStr) {
    var s = String(rangeStr || '').trim();
    if (!s || /^closed$/i.test(s)) return null;
    var m = s.match(/(\d{1,2}:\d{2}\s*(?:AM|PM)?)\s*[\-\u2013\u2014to]+\s*(\d{1,2}:\d{2}\s*(?:AM|PM)?)/i);
    if (!m) return null;
    var a = parseTime12h(m[1]);
    var b = parseTime12h(m[2]);
    var aMin = ((a.hour % 12) + (a.period === 'PM' ? 12 : 0)) * 60 + a.minute;
    var bMin = ((b.hour % 12) + (b.period === 'PM' ? 12 : 0)) * 60 + b.minute;
    if (bMin <= aMin) return null;
    return { start: aMin, end: bMin };
  }

  function buildClinicSlotsForDateClient(dateStr, timingsOverride) {
    var list = (Array.isArray(timingsOverride) && timingsOverride.length)
      ? timingsOverride
      : (Array.isArray(window.__CLINIC_TIMINGS__) && window.__CLINIC_TIMINGS__.length
        ? window.__CLINIC_TIMINGS__
        : DEFAULT_CLINIC_TIMINGS);
    var pDate = parseDatePartsUi(dateStr);
    var dow = 1;
    if (pDate) {
      var dt = new Date(pDate.y, pDate.m - 1, pDate.d);
      if (!isNaN(dt.getTime())) dow = dt.getDay();
    } else {
      dow = new Date().getDay();
    }
    var DOW_MAP = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };
    function timingMatchesDow(dayLabel, targetDow) {
      var raw = String(dayLabel || '').trim().toLowerCase();
      if (!raw) return false;
      if (raw.indexOf('all') !== -1 || raw.indexOf('daily') !== -1 || raw.indexOf('every') !== -1) return true;
      var rangeM = raw.match(/(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*\s*(?:-|–|—|to)\s*(sun|mon|tue|tues|wed|thu|thur|thurs|fri|sat)[a-z]*/);
      if (rangeM) {
        var s = DOW_MAP[rangeM[1]];
        var e = DOW_MAP[rangeM[2]];
        if (s !== undefined && e !== undefined) {
          return s <= e ? (targetDow >= s && targetDow <= e) : (targetDow >= s || targetDow <= e);
        }
      }
      var toks = raw.match(/\b(sun|sunday|mon|monday|tue|tues|tuesday|wed|wednesday|thu|thur|thurs|thursday|fri|friday|sat|saturday)\b/g);
      if (toks) {
        for (var ti = 0; ti < toks.length; ti++) {
          if (DOW_MAP[toks[ti]] === targetDow) return true;
        }
      }
      return false;
    }
    var matched = null;
    for (var i = 0; i < list.length; i++) {
      var row = list[i];
      if (!row) continue;
      if (timingMatchesDow(row.day, dow)) { matched = row; break; }
    }
    if (!matched) matched = list[0] || DEFAULT_CLINIC_TIMINGS[0];
    var statusTxt = String(matched.status || 'Open').toLowerCase();
    var stepMatch = String(matched.slotDuration || '15').match(/\d+/);
    var step = stepMatch ? Math.max(5, Math.min(120, parseInt(stepMatch[0], 10))) : 15;
    var morning = [];
    var afternoon = [];
    var evening = [];
    var all = [];
    var minStart = 9 * 60;
    var maxEnd = 20 * 60 + 30;
    if (statusTxt !== 'closed') {
      var ranges = [];
      var r1 = parseTimeRangeMins(matched.slot1);
      var r2 = parseTimeRangeMins(matched.slot2);
      if (r1) ranges.push(r1);
      if (r2) ranges.push(r2);
      if (!ranges.length) ranges.push({ start: 9 * 60, end: 13 * 60 }, { start: 16 * 60, end: 20 * 60 + 30 });
      minStart = ranges[0].start;
      maxEnd = ranges[ranges.length - 1].end;
      var seen = {};
      ranges.forEach(function (rg) {
        if (rg.start < minStart) minStart = rg.start;
        if (rg.end > maxEnd) maxEnd = rg.end;
        for (var m = rg.start; m < rg.end; m += step) {
          var hh = Math.floor(m / 60);
          var mm = m % 60;
          var per = hh >= 12 ? 'PM' : 'AM';
          var h12 = hh % 12 || 12;
          var lbl = String(h12).padStart(2, '0') + ':' + String(mm).padStart(2, '0') + ' ' + per;
          if (seen[lbl]) continue;
          seen[lbl] = true;
          all.push(lbl);
          if (m < 12 * 60) morning.push(lbl);
          else if (m < 17 * 60) afternoon.push(lbl);
          else evening.push(lbl);
        }
      });
    }
    return { morning: morning, afternoon: afternoon, evening: evening, all: all, step: step, minStart: minStart, maxEnd: maxEnd, closed: statusTxt === 'closed' };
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
    function periodForTime(tp) {
      var mins = toMins24(tp);
      if (mins < 12 * 60) return 'morning';
      if (mins < 17 * 60) return 'afternoon';
      return 'evening';
    }
    var activePeriodTab = periodForTime(current);

    function getSlotsModel() {
      var dVal = (dateInput && dateInput.value || '').trim();
      return buildClinicSlotsForDateClient(dVal);
    }

    uiSwapHtml(hostEl, 
      '<div class="ui-qb-slot-panel">' +
        '<div class="ui-qb-slot-head">' +
          '<div class="ui-qb-period-pills" role="tablist" aria-label="Time slot period">' +
            '<button type="button" class="ui-qb-period-pill" data-tp-tab="morning" role="tab">Morning</button>' +
            '<button type="button" class="ui-qb-period-pill" data-tp-tab="afternoon" role="tab">Afternoon</button>' +
            '<button type="button" class="ui-qb-period-pill" data-tp-tab="evening" role="tab">Evening</button>' +
          '</div>' +
          '<span class="small text-muted tabular-nums" data-tp-live="1">' + escHtml(current.label) + '</span>' +
        '</div>' +
        '<div class="ui-qb-slot-chips" data-tp-slots="1" aria-label="Available time slots"></div>' +
      '</div>');

    var liveBadge = hostEl.querySelector('[data-tp-live]');
    var slotsGrid = hostEl.querySelector('[data-tp-slots]');

    function syncConflictWarning() {
      if (!conflictEl) return;
      var activeLoc = (locSelect && locSelect.value) || '';
      var chosen = current.label;
      var blockedHit = getBlockedSlotFor(chosen);
      if (blockedHit) {
        var rangeTxt = (blockedHit.startTime && blockedHit.endTime) ? (' (' + escHtml(blockedHit.startTime) + ' &ndash; ' + escHtml(blockedHit.endTime) + ')') : '';
        uiSwapHtml(conflictEl, '<strong>Time slot blocked:</strong> ' + escHtml(chosen) + rangeTxt + ' &mdash; ' + escHtml(blockedHit.reason) + '. Please choose another slot.');
        conflictEl.style.display = 'block';
        return;
      }
      var hit = bookedDetails.find(function (b) {
        if (!b || parseTime12h(b.time).label !== chosen) return false;
        if (currentEventId && currentEventId !== '0' && String(b.id) === currentEventId) return false;
        if (activeLoc && b.locationId && String(b.locationId) !== String(activeLoc)) return false;
        return true;
      });
      var sm = getSlotsModel();
      if (hit) {
        uiSwapHtml(conflictEl, '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' is reserved for <strong>' + escHtml(hit.title || 'another patient') + '</strong> &mdash; saving will prompt before double-booking.');
        conflictEl.style.display = 'block';
      } else if (!activeLoc && bookedSet.has(chosen) && !bookedDetails.length) {
        uiSwapHtml(conflictEl, '<strong>Slot already booked:</strong> ' + escHtml(chosen) + ' already has an appointment &mdash; saving will prompt before double-booking.');
        conflictEl.style.display = 'block';
      } else if (toMins24(current) < sm.minStart || toMins24(current) > sm.maxEnd) {
        uiSwapHtml(conflictEl, '<strong>Outside clinic hours:</strong> ' + escHtml(chosen) + ' is outside configured clinic working hours.');
        conflictEl.style.display = 'block';
      } else {
        conflictEl.style.display = 'none';
        uiSwapHtml(conflictEl, '');
      }
    }

    function renderQuickSlots() {
      if (!slotsGrid) return;
      var sm = getSlotsModel();
      var list = sm[activePeriodTab] || [];
      if (!list.length) {
        if (sm.morning.length) activePeriodTab = 'morning';
        else if (sm.afternoon.length) activePeriodTab = 'afternoon';
        else if (sm.evening.length) activePeriodTab = 'evening';
        list = sm[activePeriodTab] || [];
      }
      hostEl.querySelectorAll('[data-tp-tab]').forEach(function (t) {
        var k = t.getAttribute('data-tp-tab');
        var on = k === activePeriodTab;
        var cnt = (sm[k] && sm[k].length) || 0;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.setAttribute('tabindex', on ? '0' : '-1');
        t.style.display = cnt ? '' : 'none';
      });
      var activeLoc = (locSelect && locSelect.value) || '';
      if (!list.length) {
        uiSwapHtml(slotsGrid, '<span class="small text-muted">Clinic is closed on this day. Type a custom time above if needed.</span>');
        syncConflictWarning();
        return;
      }
      uiSwapHtml(slotsGrid, list.map(function (slot) {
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
            ? ('Blocked: ' + blockedInfo.reason)
            : (isBooked ? 'Already booked — click to select or inspect conflict' : 'Select ' + slot));
        return '<button type="button" class="ui-qb-slot-chip tabular-nums' + (isBlocked ? ' is-blocked' : (isBooked ? ' is-booked' : '')) + (past ? ' is-past' : '') + (isSel ? ' is-selected' : '') + '"' + disAttr + ' data-tp-slot="' + escHtml(slot) + '" title="' + escHtml(ttl) + '">' +
          escHtml(slot) +
        '</button>';
      }).join(''));
      syncConflictWarning();
    }

    function syncVisualState() {
      current.label = String(current.hour).padStart(2, '0') + ':' + String(current.minute).padStart(2, '0') + ' ' + current.period;
      timeInput.value = current.label;
      if (liveBadge) liveBadge.textContent = current.label;
      renderQuickSlots();
    }

    hostEl.addEventListener('click', function (e) {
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
        syncVisualState();
      }
    });

    timeInput.addEventListener('input', function () {
      var val = (timeInput.value || '').trim();
      if (/^\d{1,2}:\d{2}\s*(AM|PM)$/i.test(val)) {
        current = parseTime12h(val);
        activePeriodTab = periodForTime(current);
        syncConflictWarning();
      }
    });
    timeInput.addEventListener('change', function () {
      current = parseTime12h(timeInput.value);
      activePeriodTab = periodForTime(current);
      syncVisualState();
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
              activePeriodTab = periodForTime(current);
              syncVisualState();
            } else {
              renderQuickSlots();
            }
          }
        })
        .catch(function (err) {
          recordUiWarning('quickbook.bookedTimes', err);
          showToast(formatFriendlyError(err, 'Could not refresh booked slots for this date.'), 'error');
        });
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

    syncVisualState();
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

    uiSwapHtml(dialog, 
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
          '<button type="button" class="ui-btn ui-btn-secondary" data-ui-modal-close="cancel">Cancel</button>' +
          '<button type="button" class="ui-btn ui-btn-primary ui-process-btn" id="uiQuickBookSubmitBtn" data-ui-process="1">' + (isEdit ? 'Update Appointment' : 'Save Appointment') + '</button>' +
        '</div>' +
      '</div>');

    backdrop.appendChild(dialog);
    document.body.appendChild(backdrop);

    var closed = false;
    function closeModal() {
      if (closed) return;
      closed = true;
      if (typeof window.uiCloseModal === 'function') {
        window.uiCloseModal(backdrop, { openerEl: prevFocus, onClosed: function () { backdrop.remove(); } });
      } else {
        if (prevFocus && document.contains(prevFocus) && typeof prevFocus.focus === 'function') {
          try { prevFocus.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
        }
        backdrop.remove();
      }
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
        function hydrateQuickBookBody() {
          uiSwapHtml(bodyEl, html);
          var wrap = bodyEl.querySelector('.ui-quick-book-body');
          var pidInput = bodyEl.querySelector('#bookPatientId');
          var isNewInput = bodyEl.querySelector('#bookIsNewPatient');
          var resolvedPid = (pidInput && pidInput.value) || cfg.patientId || '';
          hydrateQuickBookSafety(dialog, resolvedPid);

        if (isEdit && footerLeft) {
          uiSwapHtml(footerLeft, 
            '<button type="button" class="ui-btn ui-btn-danger ui-btn-sm" id="uiQbCancelApptBtn">Cancel Appointment</button>' +
            (resolvedPid ? '<a href="/dental/consultation?patientid=' + encodeURIComponent(resolvedPid) + '" class="ui-btn ui-btn-secondary ui-btn-sm">Consult</a>' : ''));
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

        var qbAddPatBtn = bodyEl.querySelector('[data-qb-open-new-patient], #uiQbAddPatientBtn');
        if (qbAddPatBtn) {
          qbAddPatBtn.addEventListener('click', function () {
            if (typeof window.openUnifiedAddPatientModal === 'function') {
              window.openUnifiedAddPatientModal({
                mode: 'appt',
                prefillName: titleInput ? (titleInput.value || '').trim() : '',
                prefillMobile: mobileInput ? (mobileInput.value || '').trim() : '',
                onSuccess: function (pt) {
                  if (!pt) return;
                  if (pidInput) pidInput.value = String(pt.id || pt.patientId || '');
                  if (titleInput) titleInput.value = pt.name || ((pt.firstName || '') + (pt.lastName ? ' ' + pt.lastName : '')).trim();
                  if (mobileInput) mobileInput.value = pt.mobile || '';
                  if (locSelect && pt.locationId) locSelect.value = String(pt.locationId);
                  hydrateQuickBookSafety(dialog, String(pt.id || pt.patientId || ''));
                }
              });
            }
          });
        }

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
                uiSwapHtml(sugBox, 
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No patients registered yet &mdash; add a patient first.</span>' +
                    '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-qb-switch-new="1">+ New Patient</button>' +
                  '</div>');
                var swEmpty = sugBox.querySelector('[data-qb-switch-new]');
                if (swEmpty) {
                  swEmpty.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  swEmpty.addEventListener('click', function () {
                    hideSuggestions();
                    if (typeof window.openUnifiedAddPatientModal === 'function') {
                      window.openUnifiedAddPatientModal({
                        mode: 'appt',
                        onSuccess: function (pt) {
                          if (!pt) return;
                          if (pidInput) pidInput.value = String(pt.id || pt.patientId || '');
                          if (titleInput) titleInput.value = pt.name || '';
                          if (mobileInput) mobileInput.value = pt.mobile || '';
                          hydrateQuickBookSafety(dialog, String(pt.id || pt.patientId || ''));
                        }
                      });
                      return;
                    }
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
                uiSwapHtml(sugBox, 
                  '<div class="ui-qb-sug-empty">' +
                    '<span>No matching patient.</span>' +
                    '<button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qb-switch-new="1">+ Add as New Patient</button>' +
                  '</div>');
                var sw = sugBox.querySelector('[data-qb-switch-new]');
                if (sw) {
                  sw.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
                  sw.addEventListener('click', function () {
                    hideSuggestions();
                    if (typeof window.openUnifiedAddPatientModal === 'function') {
                      window.openUnifiedAddPatientModal({
                        mode: 'appt',
                        prefillName: titleInput ? titleInput.value.trim() : '',
                        prefillMobile: mobileInput ? mobileInput.value.trim() : '',
                        onSuccess: function (pt) {
                          if (!pt) return;
                          if (pidInput) pidInput.value = String(pt.id || pt.patientId || '');
                          if (titleInput) titleInput.value = pt.name || '';
                          if (mobileInput) mobileInput.value = pt.mobile || '';
                          hydrateQuickBookSafety(dialog, String(pt.id || pt.patientId || ''));
                        }
                      });
                      return;
                    }
                  });
                }
                sugBox.style.display = 'block';
                return;
              }
              uiSwapHtml(sugBox, ranked.map(function (r) {
                var p = r.item;
                var defaultLocId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.locations && window.__DENTAGRAM_DOCTOR__.locations[0] && window.__DENTAGRAM_DOCTOR__.locations[0].id) || 'loc-1';
                return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '" data-loc="' + escHtml(p.locationId || defaultLocId) + '">' +
                  '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
                  '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
                '</button>';
              }).join(''));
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

          titleInput.addEventListener('focus', function () {
            if (isNewInput && isNewInput.value === '1') { hideSuggestions(); return; }
            renderSuggestions((titleInput.value || '').trim());
          });
          titleInput.addEventListener('input', function () {
            if (pidInput) pidInput.value = '';
            if (isNewInput && isNewInput.value === '1') { hideSuggestions(); return; }
            renderSuggestions((titleInput.value || '').trim());
          });
          titleInput.addEventListener('blur', function () { setTimeout(hideSuggestions, 160); });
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
        } catch (e) { recordUiWarning('nonfatal', e); }
        if (pickerHost) {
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
        } else if (timeInput) {
          (function () {
            var liveBooked = initialBooked.slice();
            var liveDetails = initialDetails.slice();
            var liveBlocked = initialBlockedTimes.slice();
            var livePast = initialPastTimes.slice();
            var curEid = String((eidInput && eidInput.value) || '0');
            function refreshSelectOptions() {
              if (timeInput.tagName !== 'SELECT') return;
              var pastSet = {};
              livePast.forEach(function (t) { pastSet[parseTime12h(t).label] = true; });
              var bookedSet = {};
              liveBooked.forEach(function (t) { bookedSet[parseTime12h(t).label] = true; });
              var opts = timeInput.querySelectorAll('option');
              opts.forEach(function (opt) {
                var lbl = parseTime12h(opt.value || '').label;
                if (pastSet[lbl] && !(isEdit && lbl === timeInput.getAttribute('data-initial-time'))) {
                  opt.disabled = true;
                } else {
                  opt.disabled = false;
                }
              });
            }
            function checkSelectConflict() {
              if (!conflictBanner) return;
              var selTime = parseTime12h(timeInput.value || '').label;
              var activeLoc = (locSelect && locSelect.value) || '';
              var hit = liveDetails.find(function (d) {
                if (!d || String(d.id || '') === curEid) return false;
                if (activeLoc && d.locationId && String(d.locationId) !== String(activeLoc)) return false;
                return parseTime12h(d.time || '').label === selTime;
              });
              var isBookedFallback = !hit && liveBooked.some(function (t) { return parseTime12h(t).label === selTime; });
              var isBlocked = liveBlocked.some(function (t) { return parseTime12h(t).label === selTime; });
              if (isBlocked) {
                conflictBanner.textContent = 'Warning: ' + selTime + ' is a blocked slot.';
                conflictBanner.style.display = 'block';
              } else if (hit || isBookedFallback) {
                conflictBanner.textContent = 'Warning: ' + selTime + ' is already booked' + (hit && hit.title ? ' (' + hit.title + ')' : '') + '. Choose another slot or confirm double-booking.';
                conflictBanner.style.display = 'block';
              } else {
                conflictBanner.textContent = '';
                conflictBanner.style.display = 'none';
              }
            }
            refreshSelectOptions();
            checkSelectConflict();
            timeInput.addEventListener('change', checkSelectConflict);
            if (locSelect) locSelect.addEventListener('change', checkSelectConflict);
            if (dateInput) {
              dateInput.addEventListener('change', function () {
                var dv = (dateInput.value || '').trim();
                if (!dv) return;
                var locQ = (locSelect && locSelect.value) ? '&locationId=' + encodeURIComponent(locSelect.value) : '';
                window.fetch('/api/booked-times?date=' + encodeURIComponent(dv) + locQ, { credentials: 'same-origin' })
                  .then(function (r) { return r.ok ? r.json() : null; })
                  .then(function (d) {
                    if (!d) return;
                    liveBooked = Array.isArray(d.bookedTimes) ? d.bookedTimes : [];
                    liveDetails = Array.isArray(d.bookedDetails) ? d.bookedDetails : [];
                    liveBlocked = Array.isArray(d.blockedTimes) ? d.blockedTimes : [];
                    livePast = Array.isArray(d.pastTimes) ? d.pastTimes : [];
                    if (wrap) {
                      wrap.setAttribute('data-is-today', d.isToday ? '1' : '0');
                      wrap.setAttribute('data-now-mins', String(d.nowMinutesIST !== undefined ? d.nowMinutesIST : -1));
                    }
                    refreshSelectOptions();
                    checkSelectConflict();
                  }).catch(function (err) {
                    recordUiWarning('quickbook.selectBookedTimes', err);
                    showToast(formatFriendlyError(err, 'Could not refresh slot availability.'), 'error');
                  });
              });
            }
          })();
        }

          if (window.uiA11y && window.uiA11y.enhance) window.uiA11y.enhance();
          if (window.uiA11y && window.uiA11y.focusInto) window.uiA11y.focusInto(dialog);
        }
        if (window.uiMotion && typeof window.uiMotion.handoff === 'function') {
          window.uiMotion.handoff(bodyEl, hydrateQuickBookBody);
        } else {
          hydrateQuickBookBody();
        }
      })
      .catch(function (err) {
        uiSwapHtml(bodyEl, '<div class="ui-error-banner" role="alert">' + escHtml(formatFriendlyError(err, 'Could not load booking form.')) + '</div>');
      });

    submitBtn.addEventListener('click', function () {
      if (submitBtn && submitBtn.dataset && submitBtn.dataset.uiProcessBusy === '1') return;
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
      var rawNowMinsAttr = qbWrapEl ? qbWrapEl.getAttribute('data-now-mins') : null;
      var rawTodayNowAttr = qbWrapEl ? qbWrapEl.getAttribute('data-today-now-mins') : null;
      var isDemoModeQb = rawTodayNowAttr === '-1';
      var nowMinsQb = rawNowMinsAttr !== null && rawNowMinsAttr !== '' ? Number(rawNowMinsAttr) : -1;
      if (!isDemoModeQb && nowMinsQb < 0 && rawTodayNowAttr) {
        nowMinsQb = Number(rawTodayNowAttr);
      }
      if (!isDemoModeQb && nowMinsQb < 0 && isTodayQb) {
        try {
          var hmParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':');
          if (hmParts.length >= 2) nowMinsQb = parseInt(hmParts[0], 10) * 60 + parseInt(hmParts[1], 10);
        } catch (_e2) { recordUiWarning('nonfatal', _e2); }
      }
      var tpSel = timeVal ? parseTime12h(timeVal) : null;
      var selMinsQb = tpSel ? (((tpSel.hour % 12) + (tpSel.period === 'PM' ? 12 : 0)) * 60 + tpSel.minute) : -1;
      var initialEditTime = (timeEl && timeEl.getAttribute('data-initial-time')) || '';
      var smQb = buildClinicSlotsForDateClient(dateVal);
      if (timeVal && selMinsQb >= 0 && (selMinsQb < smQb.minStart || selMinsQb > smQb.maxEnd)) {
        missing.push({ el: timeEl, msg: 'Selected time (' + timeVal + ') is outside configured clinic working hours.' });
      } else if (dateVal && timeVal && isTodayQb && nowMinsQb >= 0 && selMinsQb >= 0 && selMinsQb < nowMinsQb && (!isEdit || timeVal !== initialEditTime)) {
        missing.push({ el: timeEl, msg: 'Selected time slot has already passed today. Choose a future slot or tomorrow\'s date.' });
      }

      if (missing.length) {
        if (errEl) {
          errEl.textContent = missing.map(function (m) { return m.msg; }).join(' ');
          errEl.style.display = 'block';
        }
        if (window.uiMotion && typeof window.uiMotion.error === 'function') window.uiMotion.error(submitBtn);
        if (missing[0].el) try { missing[0].el.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
        return;
      }
      if (errEl) errEl.style.display = 'none';

      var useMotionProcess = !!(submitBtn && window.uiMotion && typeof window.uiMotion.process === 'function');
      var origSubmitLabel = isEdit ? 'Update Appointment' : 'Save Appointment';
      function setSubmitBusy(busy) {
        if (!submitBtn || useMotionProcess) return;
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
              } catch (_pe) { recordUiWarning('nonfatal', _pe); }
              var httpErr = new Error(errText || (r.status >= 500 ? ('Server error (HTTP ' + r.status + '). Please try again.') : ('Server returned HTTP ' + r.status)));
              httpErr.status = r.status;
              throw httpErr;
            }
            return txt;
          });
        });
      }

      var savePromise = submitSaveEvent(payload);
      if (useMotionProcess) {
        savePromise = window.uiMotion.process(submitBtn, savePromise, {
          successText: isEdit ? 'Appointment updated' : 'Appointment booked',
          errorText: 'Could not save appointment'
        });
      }
      savePromise
        .then(function () {
          setSubmitBusy(false);
          closeModal();
          finalizeQuickBookSuccess(payload, dateVal, timeVal, isEdit, payload.Mobile || '');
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
  var _pendingDaySwitchPeriodSync = false;

  function getClinicIstTodayDMY() {
    try {
      return new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
    } catch (e) {
      recordUiWarning('getClinicIstTodayDMY', e);
      return '';
    }
  }

  function selectDayCard(el) {
    if (!el) return;
    var root = el.closest('#appointmentDayScroll') || document;
    root.querySelectorAll('.DayScrollItem').forEach(function (item) {
      var on = item === el;
      item.classList.toggle('active', on);
      item.classList.toggle('selectedDayScrollItem', on);
      item.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    var clickedDate = (el.getAttribute('data-appointmentdate') || el.getAttribute('data-date') || '').trim();
    var todayStr = getClinicIstTodayDMY();
    _pendingDaySwitchPeriodSync = Boolean(clickedDate && todayStr && clickedDate !== todayStr);
  }

  function filterSlotPeriod(btn, period) {
    if (!btn) return;
    var wrap = btn.closest('.ui-slots-wrap');
    if (!wrap) return;
    var want = period || 'all';
    if (_pendingDaySwitchPeriodSync && wrap.closest('#AppointmentTimingsdiv')) {
      var nextPeriod = '';
      var nextChip = wrap.querySelector('.AppointmentTime[data-next-open-slot="true"]');
      if (nextChip) {
        var nextSec = nextChip.closest('.ui-slot-section');
        if (nextSec) nextPeriod = nextSec.getAttribute('data-slot-period') || '';
      }
      if (!nextPeriod) {
        var nextSlotLabel = wrap.getAttribute('data-next-open-slot') || '';
        var parsedNext = nextSlotLabel ? parseTimeLabel(nextSlotLabel) : null;
        if (parsedNext) {
          var nextMins = ((parsedNext.hour % 12) + (parsedNext.period === 'PM' ? 12 : 0)) * 60 + parsedNext.minute;
          nextPeriod = nextMins < 12 * 60 ? 'morning' : (nextMins < 17 * 60 ? 'afternoon' : 'evening');
        }
      }
      if (!nextPeriod && want === 'evening') {
        var earlierOrder = ['morning', 'afternoon'];
        for (var ei = 0; ei < earlierOrder.length; ei++) {
          var eSec = wrap.querySelector('.ui-slot-section[data-slot-period="' + earlierOrder[ei] + '"]');
          if (eSec && Number(eSec.getAttribute('data-open') || 0) > 0) {
            nextPeriod = earlierOrder[ei];
            break;
          }
        }
      }
      if (nextPeriod && nextPeriod !== want && (want === 'evening' || (want !== 'all' && !wrap.querySelector('.ui-slot-section[data-slot-period="' + want + '"] .AppointmentTime[data-next-open-slot="true"]')))) {
        var altBtn = wrap.querySelector('.ui-slot-filter[data-period="' + nextPeriod + '"]');
        if (altBtn) {
          want = nextPeriod;
          btn = altBtn;
        }
      }
      _pendingDaySwitchPeriodSync = false;
    }
    wrap.querySelectorAll('.ui-slot-filter').forEach(function (b) {
      var on = b === btn;
      b.classList.toggle('is-active', on);
      b.classList.toggle('active', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
      b.setAttribute('tabindex', on ? '0' : '-1');
    });

    var openCnt = 0, bookedCnt = 0, blockedCnt = 0, pastCnt = 0;
    wrap.querySelectorAll('.ui-slot-section').forEach(function (sec) {
      var p = sec.getAttribute('data-slot-period') || '';
      var show = (want === 'all' || p === want);
      sec.hidden = !show;
      sec.style.display = show ? '' : 'none';
      if (!show) return;
      if (sec.hasAttribute('data-booked')) {
        openCnt += Number(sec.getAttribute('data-open') || 0);
        bookedCnt += Number(sec.getAttribute('data-booked') || 0);
        blockedCnt += Number(sec.getAttribute('data-blocked') || 0);
        pastCnt += Number(sec.getAttribute('data-past') || 0);
        return;
      }
      sec.querySelectorAll('.AppointmentTime').forEach(function (slotEl) {
        if (slotEl.classList.contains('is-blocked') || slotEl.classList.contains('BlockedSlot') || slotEl.getAttribute('data-blocked') === 'true') {
          blockedCnt++;
        } else if (slotEl.getAttribute('data-booked') === 'true' || slotEl.classList.contains('HasAppointment')) {
          bookedCnt++;
        } else if (slotEl.getAttribute('data-past') === 'true' || slotEl.classList.contains('is-past')) {
          pastCnt++;
        } else {
          openCnt++;
        }
      });
    });

    var setCount = function (sel, val) {
      var el = wrap.querySelector(sel);
      if (el) el.textContent = String(val);
    };
    setCount('[data-legend-count="open"]', openCnt);
    setCount('[data-legend-count="booked"]', bookedCnt);
    setCount('[data-legend-count="blocked"]', blockedCnt);
    setCount('[data-legend-count="past"]', pastCnt);
  }

  function closeQuickBookPopover() {
    var existing = document.getElementById('uiQuickBookPopover');
    if (existing) existing.remove();
  }

  function resolvePatientMobileSync(patientId, fallbackMobile) {
    var clean = String(fallbackMobile || '').trim();
    if (clean.replace(/\D/g, '').length >= 10) return clean;
    if (patientId && Array.isArray(patientsCache)) {
      var hit = patientsCache.find(function (p) { return String(p.id) === String(patientId); });
      if (hit && hit.mobile) return String(hit.mobile);
    }
    return clean;
  }

  function finalizeQuickBookSuccess(payload, dateVal, timeVal, isEdit, rawMobile) {
    var titleVal = (payload && (payload.Title || payload.NewEventTitle || payload.FirstName)) || 'patient';
    var clinicName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
    var mobile = resolvePatientMobileSync(payload && payload.PatientID, rawMobile || (payload && payload.Mobile));
    var waMsg = 'Hi ' + titleVal + ', your appointment at ' + clinicName + ' is confirmed for ' + formatDisplayDateShort(dateVal) + ' at ' + timeVal + '.';
    var waUrl = uiBuildWaUrl(mobile, waMsg);
    refreshActiveScheduleViews(dateVal);
    notifyDataChanged('appointments');
    uiTrack(isEdit ? 'appointment_updated' : 'appointment_booked');
    var actions = waUrl ? [{ label: 'Send WhatsApp confirmation', href: waUrl, target: '_blank', ariaLabel: 'Send WhatsApp confirmation to ' + titleVal }] : [];
    showToast((isEdit ? 'Updated appointment for ' : 'Booked ') + titleVal + ' · ' + formatDisplayDateShort(dateVal) + ' ' + timeVal + '.', {
      type: 'success',
      actions: actions,
      durationMs: actions.length ? 7500 : 3500
    });
  }

  function computeNextOpenSlots(dateStr, bookedTimes, blockedTimes, isToday, nowMins, maxCount) {
    var limit = maxCount || 3;
    var model = buildClinicSlotsForDateClient(dateStr);
    if (!model || !Array.isArray(model.all) || !model.all.length) return [];
    var bookedSet = {};
    (Array.isArray(bookedTimes) ? bookedTimes : []).forEach(function (t) { bookedSet[parseTime12h(t).label] = true; });
    var blockedSet = {};
    (Array.isArray(blockedTimes) ? blockedTimes : []).forEach(function (t) { blockedSet[parseTime12h(t).label] = true; });
    var out = [];
    for (var i = 0; i < model.all.length && out.length < limit; i++) {
      var lbl = model.all[i];
      if (bookedSet[lbl] || blockedSet[lbl]) continue;
      if (isToday && Number.isFinite(nowMins) && nowMins >= 0) {
        var tp = parseTime12h(lbl);
        var mins = ((tp.hour % 12) + (tp.period === 'PM' ? 12 : 0)) * 60 + tp.minute;
        if (mins < nowMins) continue;
      }
      out.push(lbl);
    }
    return out;
  }

  function renderQuickBookOpenChips(containerEl, slots, selectedTime, onPick) {
    if (!containerEl) return;
    if (!Array.isArray(slots) || !slots.length) {
      uiSwapHtml(containerEl, '<span class="small text-muted">No open slots left today.</span>');
      return;
    }
    uiSwapHtml(containerEl, slots.map(function (slot) {
      var isSel = parseTime12h(slot).label === parseTime12h(selectedTime || '').label;
      return '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-qb-next-chip tabular-nums' + (isSel ? ' is-selected is-active' : '') + '" data-qbp-slot="' + escHtml(slot) + '">' + escHtml(slot) + '</button>';
    }).join(''));
    containerEl.querySelectorAll('[data-qbp-slot]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var val = btn.getAttribute('data-qbp-slot') || '';
        containerEl.querySelectorAll('[data-qbp-slot]').forEach(function (b) {
          var on = b === btn;
          b.classList.toggle('is-selected', on);
          b.classList.toggle('is-active', on);
        });
        if (typeof onPick === 'function') onPick(val);
      });
    });
  }

  function submitQuickBookPayload(payload, opts) {
    var cfg = opts || {};
    return uiFetch('/calendar/saveevent', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      silent: true
    }).then(function (r) {
      return r.text().then(function (txt) { return { ok: r.ok, status: r.status, txt: txt }; });
    }).then(function (res) {
      if (!res.ok || String(res.txt || '').trim() !== 'True') {
        var msg = String(res.txt || '').trim();
        try { if (msg.charAt(0) === '{') { var j = JSON.parse(msg); msg = j.error || j.message || msg; } } catch (pe) { recordUiWarning('quickbook.errParse', pe); }
        throw new Error(msg || 'Could not book this slot.');
      }
      if (typeof cfg.onSuccess === 'function') cfg.onSuccess();
      finalizeQuickBookSuccess(payload, payload.NewEventDate, payload.NewEventTime, Boolean(cfg.isEdit), cfg.mobile || payload.Mobile || '');
      return res;
    });
  }

  function openQuickBookPopover(opts) {
    var cfg = (opts && typeof opts === 'object') ? opts : {};
    if (cfg.eventId && String(cfg.eventId) !== '0') {
      openQuickBookModal(cfg);
      return;
    }
    var anchor = cfg.anchor || null;
    closeBookedSlotPopover();
    closeQuickBookPopover();

    var selDate = cfg.date || '';
    if (!selDate) {
      var activeDay = document.querySelector('#appointmentDayScroll .DayScrollItem.active, #appointmentDayScroll .DayScrollItem.selectedDayScrollItem');
      if (activeDay) selDate = activeDay.getAttribute('data-date') || activeDay.getAttribute('data-appointmentdate') || '';
    }
    if (!selDate) {
      try {
        selDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
      } catch (e) { recordUiWarning('qbp.dateFmt', e); selDate = ''; }
    }
    var selTime = cfg.time || '';
    if (!selTime) {
      var nextChip = document.querySelector('#AppointmentTimingsdiv .AppointmentTime[data-next-open-slot="true"]')
        || document.querySelector('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([aria-disabled="true"])');
      if (nextChip) selTime = nextChip.getAttribute('data-time') || nextChip.textContent.replace(/·\s*Next/i, '').trim();
    }
    if (!selTime) {
      try {
        var nowParts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date());
        var hh = Number((nowParts.find(function (p) { return p.type === 'hour'; }) || {}).value || 10);
        var mm = Number((nowParts.find(function (p) { return p.type === 'minute'; }) || {}).value || 0);
        var rounded = Math.ceil((hh * 60 + mm + 1) / 15) * 15;
        if (rounded >= 24 * 60) {
          var tmr = new Date(Date.now() + 86400000);
          selDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', day: '2-digit', month: '2-digit', year: 'numeric' }).format(tmr);
          selTime = '09:00 AM';
        } else {
          var rh = Math.floor(rounded / 60);
          var rm = rounded % 60;
          var ampm = rh >= 12 ? 'PM' : 'AM';
          var h12 = rh % 12 || 12;
          selTime = (h12 < 10 ? '0' : '') + h12 + ':' + (rm < 10 ? '0' : '') + rm + ' ' + ampm;
        }
      } catch (_e) { recordUiWarning('qbp.timeFmt', _e); selTime = '04:00 PM'; }
    }
    var activeLoc = cfg.locationId || getDashboardBranchId() || '';
    var docs = (window.__DENTAGRAM_DOCTOR__ && Array.isArray(window.__DENTAGRAM_DOCTOR__.locations)) ? window.__DENTAGRAM_DOCTOR__.locations : [];
    if ((!activeLoc || activeLoc === 'all') && docs[0] && docs[0].id) activeLoc = String(docs[0].id);
    if (!activeLoc || activeLoc === 'all') activeLoc = 'loc-1';
    var doctorId = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.userId) || '';
    var doctorName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) || 'Doctor';
    var hideBranch = docs.length <= 1;
    var dialHint = '+' + getClinicDialCode();

    var pop = document.createElement('div');
    pop.id = 'uiQuickBookPopover';
    pop.className = 'ui-qb-popover';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', 'Quick book appointment');
    var locOptions = (docs.length ? docs : [{ id: 'loc-1', name: 'Main Clinic' }]).map(function (l) {
      return '<option value="' + escHtml(l.id) + '"' + (String(l.id) === String(activeLoc) ? ' selected' : '') + '>' + escHtml(l.name || 'Main Clinic') + '</option>';
    }).join('');
    var headerTime = selTime ? (formatDisplayDateShort(selDate) + ' · ' + selTime) : formatDisplayDateShort(selDate);

    uiSwapHtml(pop,
      '<div class="ui-qb-popover-head">' +
        '<div>' +
          '<div class="ui-qb-popover-title" id="qbpHeaderTitle">' + (selTime ? ('Book Next · ' + escHtml(selTime)) : 'Quick Book Slot') + '</div>' +
          '<div class="ui-qb-popover-meta" id="qbpHeaderMeta">' + escHtml(headerTime) + '</div>' +
        '</div>' +
        '<button type="button" class="ui-modal-close" data-qbp-close="1" aria-label="Close quick book">&times;</button>' +
      '</div>' +
      '<div class="ui-qb-popover-tabs" role="tablist" aria-label="Booking mode">' +
        '<button type="button" class="ui-qb-popover-tab is-active" role="tab" aria-selected="true" data-qbp-mode="existing">Existing Patient</button>' +
        '<button type="button" class="ui-qb-popover-tab" role="tab" aria-selected="false" data-qbp-mode="walkin">Walk-in / New</button>' +
      '</div>' +
      '<form id="qbpForm" novalidate>' +
        '<input type="hidden" id="qbpPatientId" value="' + escHtml(cfg.patientId || '') + '">' +
        '<input type="hidden" id="qbpPatientMobile" value="' + escHtml(cfg.mobile || '') + '">' +
        '<div id="qbpExistingWrap" style="position:relative;">' +
          '<label class="ui-qb-label" for="qbpSearch">Patient</label>' +
          '<input class="form-control form-control-sm" id="qbpSearch" type="text" autocomplete="off" placeholder="Type name or 10-digit phone..." value="' + escHtml(cfg.patientName || '') + '">' +
          '<div id="qbpSuggestions" class="ui-qb-suggestions" role="listbox" style="display:none;"></div>' +
        '</div>' +
        '<div id="qbpWalkinWrap" style="display:none;">' +
          '<div class="mb-2">' +
            '<label class="ui-qb-label" for="qbpWalkinName">Full Name *</label>' +
            '<input class="form-control form-control-sm" id="qbpWalkinName" type="text" placeholder="e.g. Ravi Kumar">' +
          '</div>' +
          '<div>' +
            '<label class="ui-qb-label" for="qbpWalkinMobile">Mobile *</label>' +
            '<input class="form-control form-control-sm tabular-nums" id="qbpWalkinMobile" type="tel" placeholder="10-digit mobile (' + escHtml(dialHint) + ' auto-stripped)">' +
          '</div>' +
        '</div>' +
        '<div class="mt-2">' +
          '<label class="ui-qb-label" for="qbpTreatment">Visit</label>' +
          '<select class="form-control form-control-sm" id="qbpTreatment">' +
            '<option value="Consultation|15" selected>Consultation (15m)</option>' +
            '<option value="Scaling & Polishing|30">Scaling &amp; Polishing (30m)</option>' +
            '<option value="Follow-up|15">Follow-up (15m)</option>' +
            '<option value="RCT Sitting|45">RCT Sitting (45m)</option>' +
            '<option value="Extraction|30">Extraction (30m)</option>' +
          '</select>' +
        '</div>' +
        '<div class="mt-2">' +
          '<label class="ui-qb-label" for="qbpTime">Time &middot; Next open</label>' +
          '<div class="d-flex flex-wrap align-items-center" style="gap:6px;">' +
            '<input class="form-control form-control-sm tabular-nums" id="qbpTime" style="width:112px;flex:0 0 auto;" value="' + escHtml(selTime || '10:00 AM') + '">' +
            '<div id="qbpNextSlots" class="d-flex flex-wrap" style="gap:4px;flex:1 1 auto;"></div>' +
          '</div>' +
        '</div>' +
        '<details class="ui-qb-popover-more">' +
          '<summary>More (Doctor' + (hideBranch ? '' : ', Branch') + ', Date, Notes)</summary>' +
          '<div class="pt-2" style="display:grid;gap:8px;">' +
            '<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px;">' +
              '<div><label class="ui-qb-label" for="qbpDate">Date</label><input class="form-control form-control-sm tabular-nums" id="qbpDate" value="' + escHtml(selDate) + '"></div>' +
              '<div><label class="ui-qb-label" for="qbpDoctor">Doctor</label><select class="form-control form-control-sm" id="qbpDoctor"><option value="' + escHtml(doctorId) + '">' + escHtml(doctorName) + '</option></select></div>' +
            '</div>' +
            '<div class="' + (hideBranch ? 'd-none' : '') + '"' + (hideBranch ? ' hidden' : '') + '><label class="ui-qb-label" for="qbpBranch">Branch</label><select class="form-control form-control-sm" id="qbpBranch">' + locOptions + '</select></div>' +
            '<div><label class="ui-qb-label" for="qbpNotes">Notes</label><input class="form-control form-control-sm" id="qbpNotes" placeholder="Optional chief complaint"></div>' +
          '</div>' +
        '</details>' +
        '<div id="qbpError" class="ui-field-error" role="alert" style="display:none;margin-top:8px;"></div>' +
        '<div class="ui-qb-popover-actions">' +
          '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-qbp-close="1">Cancel</button>' +
          '<button type="submit" class="ui-btn ui-btn-primary ui-btn-sm ui-process-btn" id="qbpSubmitBtn" data-ui-process="1">Book Slot</button>' +
        '</div>' +
      '</form>');

    document.body.appendChild(pop);

    if (anchor && anchor.getBoundingClientRect && window.innerWidth > 640) {
      var rect = anchor.getBoundingClientRect();
      var left = rect.left;
      if (left + 390 > window.innerWidth) left = Math.max(12, window.innerWidth - 396);
      var top = rect.bottom + 8;
      if (top + 380 > window.innerHeight) top = Math.max(64, rect.top - 360);
      pop.style.left = left + 'px';
      pop.style.top = top + 'px';
    } else if (window.innerWidth > 640) {
      pop.style.left = Math.max(12, Math.round((window.innerWidth - 380) / 2)) + 'px';
      pop.style.top = '96px';
    }

    var mode = 'existing';
    var searchEl = pop.querySelector('#qbpSearch');
    var pidEl = pop.querySelector('#qbpPatientId');
    var pmobEl = pop.querySelector('#qbpPatientMobile');
    var sugEl = pop.querySelector('#qbpSuggestions');
    var walkinWrap = pop.querySelector('#qbpWalkinWrap');
    var existWrap = pop.querySelector('#qbpExistingWrap');
    var walkinNameEl = pop.querySelector('#qbpWalkinName');
    var walkinMobEl = pop.querySelector('#qbpWalkinMobile');
    var dateEl = pop.querySelector('#qbpDate');
    var timeEl = pop.querySelector('#qbpTime');
    var nextSlotsEl = pop.querySelector('#qbpNextSlots');
    var branchEl = pop.querySelector('#qbpBranch');
    var errEl = pop.querySelector('#qbpError');
    var submitBtn = pop.querySelector('#qbpSubmitBtn');
    var hdrTitle = pop.querySelector('#qbpHeaderTitle');
    var hdrMeta = pop.querySelector('#qbpHeaderMeta');

    function syncHeaderTime() {
      var dv = (dateEl && dateEl.value) || selDate;
      var tv = parseTime12h((timeEl && timeEl.value) || selTime || '10:00 AM').label;
      if (hdrTitle) hdrTitle.textContent = 'Book Next · ' + tv;
      if (hdrMeta) hdrMeta.textContent = formatDisplayDateShort(dv) + ' · ' + tv;
    }

    function refreshNextOpenChips() {
      if (!nextSlotsEl) return;
      var dv = (dateEl && dateEl.value) || selDate;
      var locVal = (branchEl && branchEl.value) || activeLoc;
      var qs = '?date=' + encodeURIComponent(dv) + (locVal && locVal !== 'all' ? ('&locationId=' + encodeURIComponent(locVal)) : '');
      uiFetch('/api/booked-times' + qs, { cache: 'no-store', silent: true, parseJson: true })
        .then(function (data) {
          if (!document.contains(pop)) return;
          var chips = computeNextOpenSlots(
            dv,
            data && data.bookedTimes,
            data && data.blockedTimes,
            Boolean(data && data.isToday),
            Number(data && data.nowMinutesIST != null ? data.nowMinutesIST : -1),
            3
          );
          renderQuickBookOpenChips(nextSlotsEl, chips, timeEl ? timeEl.value : selTime, function (picked) {
            if (timeEl) timeEl.value = picked;
            selTime = picked;
            syncHeaderTime();
          });
        })
        .catch(function (err) {
          recordUiWarning('qbp.nextSlots', err);
          var fallbackChips = computeNextOpenSlots(dv, [], [], false, -1, 3);
          renderQuickBookOpenChips(nextSlotsEl, fallbackChips, timeEl ? timeEl.value : selTime, function (picked) {
            if (timeEl) timeEl.value = picked;
            selTime = picked;
            syncHeaderTime();
          });
        });
    }
    refreshNextOpenChips();
    if (dateEl) dateEl.addEventListener('change', function () { syncHeaderTime(); refreshNextOpenChips(); });
    if (branchEl) branchEl.addEventListener('change', refreshNextOpenChips);
    if (timeEl) timeEl.addEventListener('change', syncHeaderTime);

    pop.querySelectorAll('[data-qbp-close]').forEach(function (b) {
      b.addEventListener('click', closeQuickBookPopover);
    });

    function setMode(nextMode) {
      mode = nextMode;
      pop.querySelectorAll('[data-qbp-mode]').forEach(function (t) {
        var on = t.getAttribute('data-qbp-mode') === mode;
        t.classList.toggle('is-active', on);
        t.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      existWrap.style.display = mode === 'existing' ? '' : 'none';
      walkinWrap.style.display = mode === 'walkin' ? '' : 'none';
      errEl.style.display = 'none';
      if (mode === 'walkin') {
        if (!walkinNameEl.value && searchEl.value) walkinNameEl.value = searchEl.value.trim();
        try { walkinNameEl.focus(); } catch (e) { recordUiWarning('qbp.focusWalkin', e); }
      } else {
        try { searchEl.focus(); } catch (e) { recordUiWarning('qbp.focusSearch', e); }
      }
    }

    pop.querySelectorAll('[data-qbp-mode]').forEach(function (t) {
      t.addEventListener('click', function () { setMode(t.getAttribute('data-qbp-mode')); });
    });

    function renderSug(q) {
      fetchPatientsList().then(function (list) {
        if (!document.contains(pop)) return;
        var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
          ? window.pulseWasm.rankPatients(q, list, 6)
          : list.filter(function (p) {
              return !q || scorePatientWasm(q, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
            }).slice(0, 6).map(function (p) { return { item: p }; });
        if (!ranked.length) {
          uiSwapHtml(sugEl, '<div class="ui-qb-sug-empty"><span>No match found.</span><button type="button" class="ui-btn ui-btn-ghost ui-btn-sm" data-qbp-to-walkin="1">Walk-in / New</button></div>');
          var btnW = sugEl.querySelector('[data-qbp-to-walkin]');
          if (btnW) {
            btnW.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
            btnW.addEventListener('click', function () { sugEl.style.display = 'none'; setMode('walkin'); });
          }
          sugEl.style.display = 'block';
          return;
        }
        uiSwapHtml(sugEl, ranked.map(function (r) {
          var p = r.item;
          return '<button type="button" class="ui-qb-sug-item" role="option" data-pid="' + escHtml(p.id || '') + '" data-name="' + escHtml(p.fullName || '') + '" data-mobile="' + escHtml(p.mobile || '') + '">' +
            '<span class="ui-qb-sug-name">' + escHtml(p.fullName || 'Patient') + '</span>' +
            '<span class="ui-qb-sug-meta tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' · #' + escHtml(p.fileNumber) : '') + '</span>' +
          '</button>';
        }).join(''));
        sugEl.querySelectorAll('.ui-qb-sug-item').forEach(function (btn) {
          btn.addEventListener('mousedown', function (ev) { ev.preventDefault(); });
          btn.addEventListener('click', function () {
            pidEl.value = btn.getAttribute('data-pid') || '';
            if (pmobEl) pmobEl.value = btn.getAttribute('data-mobile') || '';
            searchEl.value = btn.getAttribute('data-name') || '';
            sugEl.style.display = 'none';
            clearFieldError(searchEl);
          });
        });
        sugEl.style.display = 'block';
      });
    }

    searchEl.addEventListener('focus', function () { renderSug(searchEl.value.trim()); });
    searchEl.addEventListener('input', function () { pidEl.value = ''; if (pmobEl) pmobEl.value = ''; renderSug(searchEl.value.trim()); });
    searchEl.addEventListener('blur', function () { setTimeout(function () { if (sugEl) sugEl.style.display = 'none'; }, 160); });

    pop.querySelector('#qbpForm').addEventListener('submit', function (ev) {
      ev.preventDefault();
      errEl.style.display = 'none';
      clearFieldError(searchEl);
      clearFieldError(walkinNameEl);
      clearFieldError(walkinMobEl);
      var parsedDate = parseFlexibleDate(dateEl.value);
      var dVal = parsedDate ? parsedDate.ddmmyyyy : (dateEl.value || selDate).trim();
      var tVal = parseTime12h(timeEl.value || selTime || '10:00 AM').label;
      var visitRaw = (pop.querySelector('#qbpTreatment').value || 'Consultation|15').split('|');
      var treatment = visitRaw[0] || 'Consultation';
      var duration = visitRaw[1] || '15';
      var notes = (pop.querySelector('#qbpNotes').value || '').trim();
      var branchVal = (branchEl && branchEl.value) || activeLoc;
      var docVal = (pop.querySelector('#qbpDoctor').value || doctorId);

      var payload = {
        EventID: '0',
        Location: branchVal,
        DashboardLocationId: getDashboardBranchId(),
        UserID: docVal,
        DoctorID: docVal,
        NewEventDate: dVal,
        NewEventTime: tVal,
        NewEventDuration: duration,
        Treatment: notes ? (treatment + ' - ' + notes) : treatment,
        CheckConflict: true
      };
      var patientMobile = pmobEl ? pmobEl.value : '';

      if (mode === 'walkin') {
        var wn = (walkinNameEl.value || '').trim();
        var wm = normalizePhoneDigits(walkinMobEl.value);
        if (!wn) { setFieldError(walkinNameEl, 'Enter the patient full name.'); walkinNameEl.focus(); return; }
        if (wm.length !== 10) { setFieldError(walkinMobEl, 'Enter a valid 10-digit mobile number.'); walkinMobEl.focus(); return; }
        payload.IsNewPatient = true;
        payload.FirstName = wn;
        payload.Title = wn;
        payload.NewEventTitle = wn;
        payload.Mobile = wm;
        patientMobile = wm;
      } else {
        var nm = (searchEl.value || '').trim();
        if (!nm) { setFieldError(searchEl, 'Search and select a patient, or switch to Walk-in / New.'); searchEl.focus(); return; }
        payload.IsNewPatient = false;
        payload.PatientID = pidEl.value || '';
        payload.Title = nm;
        payload.NewEventTitle = nm;
      }

      if (submitBtn.disabled || submitBtn.getAttribute('aria-busy') === 'true') return;
      submitBtn.disabled = true;
      submitBtn.setAttribute('aria-busy', 'true');
      var useMotionQb = Boolean(window.uiMotion && typeof window.uiMotion.process === 'function');
      if (!useMotionQb) submitBtn.textContent = 'Booking...';
      var qbReq = submitQuickBookPayload(payload, {
        isEdit: false,
        mobile: patientMobile,
        onSuccess: closeQuickBookPopover
      });
      if (useMotionQb) {
        qbReq = window.uiMotion.process(submitBtn, qbReq, {
          successText: 'Appointment booked',
          errorText: 'Could not book slot'
        });
      }
      qbReq.catch(function (err) {
        submitBtn.disabled = false;
        submitBtn.removeAttribute('aria-busy');
        if (!useMotionQb) submitBtn.textContent = 'Book Slot';
        errEl.textContent = formatFriendlyError(err, 'Could not book this slot.');
        errEl.style.display = 'block';
      });
    });

    setTimeout(function () { try { searchEl.focus(); } catch (e) { recordUiWarning('qbp.initFocus', e); } }, 20);
  }

  function closeBookedSlotPopover() {
    var existing = document.getElementById('uiBookedSlotPopover');
    if (existing) existing.remove();
  }

  function openQuickCollectModal(opts) {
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
        ? ('<div class="d-flex align-items-center justify-content-between mb-3 p-2" style="background:var(--ui-surface-subtle,#f6f9f9);border-radius:8px;">' +
            '<div>' +
              '<div class="font-weight-semibold">' + escHtml(state.patientName || 'Patient') + '</div>' +
              (state.mobile ? '<div class="small text-muted tabular-nums">' + escHtml(state.mobile) + '</div>' : '') +
            '</div>' +
            '<span class="badge badge-danger tabular-nums" id="qcDueBadge">' + (state.dueAmount > 0 ? ('Due ' + escHtml(formatMoney(state.dueAmount))) : 'Checking dues...') + '</span>' +
          '</div>')
        : ('<div class="mb-3" style="position:relative;">' +
            '<label class="ui-qb-label" for="qcPatientSearch">Select Patient</label>' +
            '<input id="qcPatientSearch" class="form-control form-control-sm" type="text" autocomplete="off" placeholder="Search patient name or mobile...">' +
            '<div id="qcPatientSug" class="ui-qb-suggestions" role="listbox" style="display:none;"></div>' +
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
          '<div id="qcInvoiceStatus" class="small text-muted mb-2"' + (hasPatient ? '' : ' style="display:none;"') + '>Loading pending invoices...</div>' +
          '<div id="qcBillWrap" class="mb-2" style="display:none;">' +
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
          '<div id="qcError" class="ui-field-error" role="alert" style="display:none;"></div>' +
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
              psSug.style.display = 'block';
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
            psSug.style.display = 'block';
          });
        }
        psEl.addEventListener('focus', function () { renderPatSug(psEl.value.trim()); });
        psEl.addEventListener('input', function () { renderPatSug(psEl.value.trim()); });
        psEl.addEventListener('blur', function () { setTimeout(function () { if (psSug) psSug.style.display = 'none'; }, 160); });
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
          if (errEl) { errEl.style.display = 'none'; errEl.textContent = ''; }
          var chosenBill = (billSel && billSel.value) || state.billId;
          var amtVal = Number(amtEl && amtEl.value);
          var modeVal = (modeEl && modeEl.value) || 'UPI / GPay';
          var notesVal = String((dialog.querySelector('#qcNotes') && dialog.querySelector('#qcNotes').value) || '').trim();
          if (!chosenBill) {
            if (errEl) { errEl.textContent = 'No pending invoice found for this patient.'; errEl.style.display = 'block'; }
            return;
          }
          if (!Number.isFinite(amtVal) || amtVal <= 0) {
            if (errEl) { errEl.textContent = 'Enter a payment amount greater than zero.'; errEl.style.display = 'block'; }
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
            patientsCache = null;
            patientsCacheAt = 0;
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
                '<div class="d-flex flex-wrap" style="gap:8px;">' +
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
            if (errEl) { errEl.textContent = msg; errEl.style.display = 'block'; }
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
          if (billWrap) billWrap.style.display = bills.length > 1 ? '' : 'none';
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

  function wireBookedSlotPopovers() {
    document.addEventListener('click', function (e) {
      var qbPop = document.getElementById('uiQuickBookPopover');
      if (qbPop && qbPop.contains(e.target)) return;
      var bookNextBtn = e.target && e.target.closest ? e.target.closest('#homeBookNextSlotBtn') : null;
      if (bookNextBtn) {
        e.preventDefault();
        e.stopImmediatePropagation();
        var nextChip = document.querySelector('#AppointmentTimingsdiv .AppointmentTime[data-next-open-slot="true"]')
          || document.querySelector('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([data-past="true"]):not([aria-disabled="true"])');
        var nextDt = (nextChip && nextChip.getAttribute('data-appointmentdate')) || '';
        var nextTm = (nextChip && (nextChip.getAttribute('data-time') || nextChip.textContent.replace(/·\s*Next/i, '').trim())) || '';
        openQuickBookPopover({ anchor: bookNextBtn, date: nextDt, time: nextTm, locationId: getDashboardBranchId() });
        return;
      }
      var openSlot = e.target && e.target.closest ? e.target.closest('#AppointmentTimingsdiv .AppointmentTime.NoAppointment:not([aria-disabled="true"]):not(.is-blocked):not(.BlockedSlot)') : null;
      if (openSlot) {
        e.preventDefault();
        e.stopImmediatePropagation();
        openQuickBookPopover({
          anchor: openSlot,
          date: openSlot.getAttribute('data-appointmentdate') || '',
          time: openSlot.getAttribute('data-time') || openSlot.textContent.replace(/·\s*Next/i, '').trim(),
          locationId: openSlot.getAttribute('data-location-id') || getDashboardBranchId()
        });
        return;
      }
      if (qbPop) closeQuickBookPopover();

      var pop = document.getElementById('uiBookedSlotPopover');
      if (pop && pop.contains(e.target)) return;
      if (e.target && e.target.closest && e.target.closest('.ui-status-stepper, .ui-status-step, .ui-slot-pill')) return;
      var slot = e.target && e.target.closest ? e.target.closest('.AppointmentTime.HasAppointment, .AppointmentTime.bookedAppointment') : null;
      if (!slot) {
        closeBookedSlotPopover();
        return;
      }
      e.preventDefault();
      closeBookedSlotPopover();
      var dt = slot.getAttribute('data-appointmentdate') || '';
      var tm = slot.getAttribute('data-time') || slot.textContent.trim();
      var locId = slot.getAttribute('data-location-id') || getDashboardBranchId() || '';
      var box = document.createElement('div');
      box.id = 'uiBookedSlotPopover';
      box.className = 'ui-slot-popover';
      box.setAttribute('role', 'dialog');
      box.setAttribute('aria-label', 'Booked appointment details');
      uiSwapHtml(box, '<div style="padding:12px;font-size:13px;color:var(--ui-muted);">Loading appointment details...</div>');
      document.body.appendChild(box);

      var rect = slot.getBoundingClientRect();
      var top = rect.bottom + 8;
      var left = Math.min(window.innerWidth - 300, Math.max(12, rect.left));
      if (top + 220 > window.innerHeight) top = Math.max(64, rect.top - 220);
      box.style.top = top + 'px';
      box.style.left = left + 'px';

      var popUrl = '/home/getappointmentdetailspopover?date=' + encodeURIComponent(dt) + '&time=' + encodeURIComponent(tm);
      if (locId && locId !== 'all') popUrl += '&locationId=' + encodeURIComponent(locId);
      uiFetch(popUrl, { silent: true })
        .then(function (r) { return r.text(); })
        .then(function (html) {
          if (html && document.contains(box)) uiSwapHtml(box, html);
        })
        .catch(function (err) {
          if (document.contains(box)) {
            uiSwapHtml(box, '<div class="p-3 small text-danger" role="alert">' + escHtml(formatFriendlyError(err, 'Unable to load appointment details.')) + '</div>');
          }
        });
    }, true);

    document.addEventListener('htmx:afterRequest', function (e) {
      var detail = e && e.detail;
      var elt = detail && detail.elt;
      if (!elt) return;
      var reqPath = String((detail.pathInfo && detail.pathInfo.requestPath) || (detail.requestConfig && detail.requestConfig.path) || '').toLowerCase();
      var ok = Boolean(detail.successful);
      if (ok && (reqPath.indexOf('/home/appointmentstatus') === 0 || reqPath.indexOf('/home/patientcheckin') === 0)) {
        var stepBtn = elt.matches && elt.matches('.ui-status-step, .ui-slot-pill') ? elt : null;
        if (stepBtn) {
          var group = stepBtn.closest('.ui-status-stepper');
          if (group) {
            group.querySelectorAll('.ui-status-step, .ui-slot-pill').forEach(function (b) {
              var on = b === stepBtn;
              b.classList.toggle('is-active', on);
              b.setAttribute('aria-pressed', on ? 'true' : 'false');
              if (on) b.setAttribute('aria-current', 'step');
              else b.removeAttribute('aria-current');
            });
          }
        }
        if (elt.closest && elt.closest('#uiBookedSlotPopover')) {
          refreshActiveScheduleViews();
        }
      }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') { closeBookedSlotPopover(); closeQuickBookPopover(); }
    });
  }

  /* 4. Live WASM-Ranked Global Command + Patient Finder Dropdown (Ctrl+K / /) */
  var QUICK_COMMANDS = [
    { id: 'cmd-new-patient', label: '+ New Patient', subtitle: 'Register a new patient record (Alt+N)', icon: 'fas fa-user-plus', action: 'new-patient', keywords: 'add patient new patient register create patient', defaultShow: true },
    { id: 'cmd-book-appt', label: '+ Book Appointment', subtitle: 'Schedule an appointment slot (Alt+B)', icon: 'far fa-calendar-plus', action: 'book-appointment', keywords: 'book appointment schedule slot visit', defaultShow: true },
    { id: 'cmd-new-lab', label: '+ New Lab Order', subtitle: 'Create a dental lab order', icon: 'fas fa-flask', url: '/lab/laboratory?action=new', keywords: 'new lab order crown denture lab', defaultShow: true },
    { id: 'cmd-record-payment', label: '+ Record Payment', subtitle: 'Collect patient balance inline', icon: 'currency', action: 'record-payment', keywords: 'record payment collect balance invoice cashbook pay', defaultShow: true },
    { id: 'cmd-log-expense', label: '+ Log Expense', subtitle: 'Record a clinic operating expense', icon: 'fas fa-wallet', url: '/home/expenses?action=new', keywords: 'log expense add expense spend cost', defaultShow: false },
    { id: 'cmd-recall', label: 'Patient Connect & Recalls', subtitle: 'WhatsApp recalls & follow-up outreach', icon: 'fab fa-whatsapp', url: '/patientconnect/index', keywords: 'whatsapp recall patient connect follow up message outreach', defaultShow: false },
    { id: 'cmd-guides', label: 'Patient Guides', subtitle: 'Chairside patient education videos & guides', icon: 'fas fa-play-circle', url: '/home/videos', keywords: 'patient guides videos education chairside explain', defaultShow: false },
    { id: 'cmd-posters', label: 'Clinic Posters', subtitle: 'Branded clinic posters & awareness cards', icon: 'fas fa-image', url: '/social/index', keywords: 'clinic posters social media awareness templates share', defaultShow: false },
    { id: 'cmd-last-patient', label: 'Last Opened Patient', subtitle: 'Jump back to recent chart', icon: 'fas fa-history', action: 'last-patient', keywords: 'last opened recent patient chart back', defaultShow: false },
    { id: 'cmd-toggle-sidebar', label: 'Toggle Sidebar', subtitle: 'Switch expanded / rail sidebar', icon: 'fas fa-columns', action: 'toggle-sidebar', keywords: 'toggle sidebar collapse expand density nav', defaultShow: false },
    { id: 'cmd-billing', label: 'Billing & Financial Reports', subtitle: 'Invoices, collections & balances', icon: 'currency', url: '/report/reports?module=billing', keywords: 'bill billing invoice payment receipt revenue finance', defaultShow: true },
    { id: 'cmd-rx', label: 'Prescriptions & Drug Catalog', subtitle: 'Manage medicines & remedy packages', icon: 'fas fa-prescription-bottle-alt', url: '/home/settings?tab=remedies', keywords: 'rx prescription medicine drug remedy package', defaultShow: false },
    { id: 'cmd-lab', label: 'Lab Orders & Partners', subtitle: 'Track dental lab cases & partners', icon: 'fas fa-flask', url: '/lab/laboratory', keywords: 'lab lab order crown denture partner', defaultShow: false },
    { id: 'cmd-appts', label: 'Appointments Queue', subtitle: 'Today\'s appointments & check-ins', icon: 'fas fa-calendar-check', url: '/home/appointmentlist', keywords: 'appointments queue check in schedule list', defaultShow: false },
    { id: 'cmd-calendar', label: 'Appointment Calendar', subtitle: 'Week & day scheduling diary', icon: 'far fa-calendar-alt', url: '/calendar/index', keywords: 'calendar diary week block slot', defaultShow: false },
    { id: 'cmd-fees', label: 'Procedures & Fee Schedule', subtitle: 'Master dental procedures & pricing', icon: 'fas fa-notes-medical', url: '/home/settings?tab=procedures', keywords: 'fees fee procedure price tariff master', defaultShow: false },
    { id: 'cmd-expenses', label: 'Clinic Expenses', subtitle: 'Track clinic operating expenses', icon: 'fas fa-wallet', url: '/home/expenses', keywords: 'expense expenses ledger spend cost', defaultShow: false },
    { id: 'cmd-inventory', label: 'Inventory & Stock', subtitle: 'Dental materials & stock alerts', icon: 'fas fa-boxes', url: '/inventory/index', keywords: 'inventory stock supplies material', defaultShow: false },
    { id: 'cmd-reports', label: 'Reports & Analytics', subtitle: '8 clinic reports & CSV exports', icon: 'fas fa-chart-bar', url: '/report/reports', keywords: 'report reports analytics csv export', defaultShow: true },
    { id: 'cmd-settings', label: 'Clinic Settings', subtitle: 'Branches, currency & preferences', icon: 'fas fa-cog', url: '/home/settings', keywords: 'settings clinic branch currency profile preferences', defaultShow: false }
  ];

  function openNewPatientFallback(opener) {
    if (typeof window.uiOpenQuickAddPatient === 'function' && window.uiOpenQuickAddPatient !== openNewPatientFallback) {
      window.uiOpenQuickAddPatient(opener);
      return;
    }
    var qaModal = document.getElementById('quickAddPatientModal');
    if (qaModal) {
      if (window.uiOpenModal) window.uiOpenModal('#quickAddPatientModal', opener);
      else { qaModal.classList.add('is-open'); qaModal.style.display = 'flex'; }
      var fn = document.getElementById('firstName2');
      if (fn) setTimeout(function () { try { fn.focus(); } catch (e) { recordUiWarning('qa.focus', e); } }, 40);
      return;
    }
    window.location.href = '/home/index#quickAdd';
  }

  function wireGlobalSearchDropdown() {
    var inputs = document.querySelectorAll('#dashboardGlobalSearch, .searchfield, .searchfield1');
    inputs.forEach(function (input, idx) {
      if (input.dataset.uiSearchBound) return;
      input.dataset.uiSearchBound = '1';
      if (!input.getAttribute('placeholder') || /Search Name, Mobile Number, File Number|Search patients, mobile/i.test(input.getAttribute('placeholder'))) {
        input.setAttribute('placeholder', 'Search patients or commands (Ctrl+K)');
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
      dropdown.setAttribute('aria-label', 'Command and patient search results');
      dropdown.style.display = 'none';
      if (parent) parent.appendChild(dropdown);

      var activeIndex = -1;
      var activePillIndex = -1;
      var currentMatches = [];
      var debounceTimer = null;

      function getRowPills(row) {
        if (!row) return [];
        return Array.prototype.slice.call(row.querySelectorAll('.ui-cmd-actions a, .ui-cmd-actions button'));
      }

      function clearPillFocus() {
        activePillIndex = -1;
        dropdown.querySelectorAll('.ui-cmd-actions .is-pill-focused').forEach(function (p) {
          p.classList.remove('is-pill-focused');
        });
      }

      function focusPillAt(row, idxNext) {
        var pills = getRowPills(row);
        if (!pills.length) return false;
        activePillIndex = ((idxNext % pills.length) + pills.length) % pills.length;
        dropdown.querySelectorAll('.ui-cmd-actions .is-pill-focused').forEach(function (p) {
          p.classList.remove('is-pill-focused');
        });
        var target = pills[activePillIndex];
        target.classList.add('is-pill-focused');
        try { target.focus(); } catch (err) { recordUiWarning('cmd.pillFocus', err); }
        return true;
      }

      function closeDropdown() {
        clearPillFocus();
        dropdown.style.display = 'none';
        input.setAttribute('aria-expanded', 'false');
        input.removeAttribute('aria-activedescendant');
        activeIndex = -1;
      }

      function setActiveIndex(nextIdx) {
        var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
        if (!items.length) { activeIndex = -1; clearPillFocus(); return; }
        activeIndex = ((nextIdx % items.length) + items.length) % items.length;
        clearPillFocus();
        items.forEach(function (el, i) {
          var isAct = i === activeIndex;
          el.classList.toggle('is-active', isAct);
          el.setAttribute('aria-selected', isAct ? 'true' : 'false');
          getRowPills(el).forEach(function (pill) { pill.setAttribute('tabindex', isAct ? '0' : '-1'); });
          if (isAct) {
            input.setAttribute('aria-activedescendant', el.id);
            el.scrollIntoView({ block: 'nearest' });
          }
        });
      }

      function navigateToRegisterPatient() {
        closeDropdown();
        openNewPatientFallback(input);
      }

      function executeCommandRow(row, openConsult) {
        if (!row) return;
        var cmdAction = row.getAttribute('data-cmd-action');
        if (cmdAction) {
          closeDropdown();
          if (cmdAction === 'new-patient') {
            openNewPatientFallback(input);
          } else if (cmdAction === 'book-appointment') {
            var nextBtn = document.getElementById('homeBookNextSlotBtn');
            if (nextBtn) nextBtn.click();
            else if (window.uiOpenQuickBookPopover) window.uiOpenQuickBookPopover({});
            else if (window.uiOpenQuickBook) window.uiOpenQuickBook({});
            else window.location.href = '/calendar/index';
          } else if (cmdAction === 'record-payment') {
            openQuickCollectModal({ opener: input });
          } else if (cmdAction === 'last-patient') {
            try {
              var lp = JSON.parse(window.localStorage.getItem('pulse.lastPatient') || 'null');
              if (lp && lp.url) { window.location.href = lp.url; return; }
            } catch (_e) { recordUiWarning('cmd.lastPatient', _e); }
            showToast('No recent patient opened yet.', 'info');
          } else if (cmdAction === 'toggle-sidebar') {
            var tBtn = document.getElementById('uiSidebarToggleBtn') || document.querySelector('[data-sidebar-density-toggle]');
            if (tBtn) tBtn.click();
          }
          return;
        }
        var targetUrl = openConsult ? (row.getAttribute('data-consult-url') || row.getAttribute('data-detail-url')) : row.getAttribute('data-detail-url');
        if (targetUrl) {
          closeDropdown();
          window.location.href = targetUrl;
        }
      }

      function matchCommands(query) {
        var q = String(query || '').trim().toLowerCase();
        if (!q) {
          return QUICK_COMMANDS.filter(function (c) { return c.defaultShow; });
        }
        var tokens = q.split(/\s+/).filter(Boolean);
        return QUICK_COMMANDS.filter(function (c) {
          var hay = (c.label + ' ' + c.subtitle + ' ' + c.keywords).toLowerCase();
          return tokens.every(function (t) { return hay.indexOf(t) !== -1; });
        }).slice(0, 6);
      }

      function renderResults(query, patients) {
        var matchedCmds = matchCommands(query);
        var maxPts = query ? 6 : 4;
        var ranked = (window.pulseWasm && typeof window.pulseWasm.rankPatients === 'function')
          ? window.pulseWasm.rankPatients(query, patients, maxPts)
          : patients.filter(function (p) {
              return !query || scorePatientWasm(query, (p.fullName || '') + ' ' + (p.mobile || '') + ' ' + (p.fileNumber || '')) > 0;
            }).slice(0, maxPts).map(function (p) { return { item: p, score: 60 }; });

        currentMatches = ranked.map(function (r) { return r.item; });
        activeIndex = -1;

        var parts = [];
        var optSeq = 0;

        if (matchedCmds.length) {
          parts.push('<div class="px-3 py-1 small font-weight-bold text-uppercase text-muted" style="font-size:var(--ui-text-xs,12px);letter-spacing:.04em;background:var(--ui-surface-subtle,#f6f9f9);border-bottom:1px solid var(--ui-line,rgba(18,33,31,.08));">Quick Jump Actions</div>');
          matchedCmds.forEach(function (cmd) {
            var optId = listboxId + '-opt-' + (optSeq++);
            var attrs = cmd.action
              ? ('data-cmd-action="' + escHtml(cmd.action) + '"')
              : ('data-detail-url="' + escHtml(cmd.url) + '"');
            var iconHtml = cmd.icon === 'currency'
              ? ('<span style="font-weight:700;font-size:13px;line-height:1;">' + escHtml(getCurrencyMeta().symbol) + '</span>')
              : ('<i class="' + escHtml(cmd.icon) + '" aria-hidden="true"></i>');
            parts.push(
              '<div class="ui-search-item ui-search-cmd" role="option" id="' + optId + '" aria-selected="false" ' + attrs + '>' +
                '<div style="display:flex;align-items:center;gap:10px;min-width:0;flex:1;">' +
                  '<span style="width:26px;height:26px;border-radius:6px;background:var(--ui-mint-soft,#F0F7F6);color:var(--ui-teal,#0B6466);display:inline-flex;align-items:center;justify-content:center;flex-shrink:0;">' + iconHtml + '</span>' +
                  '<div style="min-width:0;flex:1;">' +
                    '<div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(cmd.label) + '</div>' +
                    '<div style="font-size:12px;color:var(--ui-muted);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(cmd.subtitle) + '</div>' +
                  '</div>' +
                '</div>' +
                '<span class="badge badge-light border text-muted" style="font-size:var(--ui-text-xs,12px);flex-shrink:0;">Jump</span>' +
              '</div>'
            );
          });
        }

        if (currentMatches.length) {
          parts.push('<div class="px-3 py-1 small font-weight-bold text-uppercase text-muted" style="font-size:var(--ui-text-xs,12px);letter-spacing:.04em;background:var(--ui-surface-subtle,#f6f9f9);border-bottom:1px solid var(--ui-line,rgba(18,33,31,.08));">Patients</div>');
          currentMatches.forEach(function (p) {
            var optId = listboxId + '-opt-' + (optSeq++);
            var detailUrl = '/patient/detail?patientid=' + encodeURIComponent(p.id);
            var consultUrl = '/dental/consultation?patientid=' + encodeURIComponent(p.id);
            var dueNum = Number(p.pending || 0);
            var dueHtml = dueNum > 0
              ? (' <span class="badge badge-danger ml-1 tabular-nums" style="font-size:var(--ui-text-xs,12px);">Due ' + escHtml(getCurrencyMeta().symbol + Math.round(dueNum).toLocaleString()) + '</span>')
              : '';
            var collectBtn = dueNum > 0
              ? ('<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-pay="' + escHtml(p.id) + '" data-patient-name="' + escHtml(p.fullName || 'Patient') + '" data-patient-mobile="' + escHtml(p.mobile || '') + '" data-due-amount="' + escHtml(dueNum) + '" title="Collect balance inline">Pay</button>')
              : '';
            var waHref = uiBuildWaUrl(p.mobile);
            var waBtn = waHref
              ? ('<a href="' + escHtml(waHref) + '" target="_blank" rel="noopener noreferrer" class="ui-btn ui-btn-secondary ui-btn-sm ui-cmd-wa-pill" title="Message patient on WhatsApp" aria-label="WhatsApp ' + escHtml(p.fullName || 'patient') + '">WA</a>')
              : '';
            parts.push(
              '<div class="ui-search-item" role="option" id="' + optId + '" aria-selected="false" data-detail-url="' + escHtml(detailUrl) + '" data-consult-url="' + escHtml(consultUrl) + '" data-patient-id="' + escHtml(p.id) + '">' +
                '<div style="min-width:0;flex:1;">' +
                  '<div style="font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">' + escHtml(p.fullName || 'Patient') + dueHtml + '</div>' +
                  '<div style="font-size:12px;color:var(--ui-muted);" class="tabular-nums">' + escHtml(p.mobile || '') + (p.fileNumber ? ' &middot; #' + escHtml(p.fileNumber) : '') + '</div>' +
                '</div>' +
                '<div class="ui-cmd-actions" style="display:flex;gap:4px;flex-shrink:0;flex-wrap:wrap;justify-content:flex-end;">' +
                  '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-checkin="' + escHtml(p.id) + '" title="Check in patient now (Alt+C)">Check In</button>' +
                  '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm" data-ui-cmd-book="' + escHtml(p.id) + '" title="Quick book appointment (Alt+B)">Book</button>' +
                  collectBtn +
                  waBtn +
                  '<a href="' + escHtml(detailUrl) + '" class="ui-btn ui-btn-secondary ui-btn-sm">EMR</a>' +
                  '<a href="' + escHtml(consultUrl) + '" class="ui-btn ui-btn-primary ui-btn-sm">Consult</a>' +
                '</div>' +
              '</div>'
            );
          });
        } else if (!matchedCmds.length) {
          parts.push(
            '<div class="ui-search-empty" style="padding:12px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;">' +
              '<span style="color:var(--ui-muted);font-size:13px;">' + (query ? ('No patients or commands found for &ldquo;' + escHtml(query) + '&rdquo;') : 'No patients yet') + '</span>' +
              '<button type="button" class="ui-btn ui-btn-primary ui-btn-sm" data-ui-quick-add="1">+ New Patient</button>' +
            '</div>'
          );
        }

        uiSwapHtml(dropdown, parts.join(''));

        var qaBtn = dropdown.querySelector('[data-ui-quick-add]');
        if (qaBtn) {
          qaBtn.addEventListener('mousedown', function (e) { e.preventDefault(); });
          qaBtn.addEventListener('click', navigateToRegisterPatient);
        }

        dropdown.querySelectorAll('.ui-search-item[role="option"]').forEach(function (row, i) {
          row.querySelectorAll('a, button').forEach(function (lnk) {
            lnk.addEventListener('mousedown', function (e) { e.preventDefault(); });
          });
          row.querySelectorAll('[data-ui-cmd-pay]').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
              e.preventDefault(); e.stopPropagation();
              var pid = btn.getAttribute('data-ui-cmd-pay') || '';
              var pname = btn.getAttribute('data-patient-name') || 'Patient';
              var pmob = btn.getAttribute('data-patient-mobile') || '';
              var due = Number(btn.getAttribute('data-due-amount') || 0);
              closeDropdown();
              openQuickCollectModal({ patientId: pid, patientName: pname, mobile: pmob, dueAmount: due, opener: input });
            });
          });
          row.querySelectorAll('[data-ui-cmd-checkin]').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
              e.preventDefault(); e.stopPropagation();
              var pid = btn.getAttribute('data-ui-cmd-checkin');
              btn.disabled = true;
              uiFetch('/home/patientcheckin', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
                body: JSON.stringify({ patientID: pid }),
                errorMessage: 'Could not check in patient.'
              }).then(function () {
                closeDropdown();
                showToast('Patient checked in', 'success');
                uiTrack('cmd_checkin');
                if (window.dentagramSync) window.dentagramSync.notify('checkin');
              }).catch(function () {
                btn.disabled = false;
              });
            });
          });
          row.querySelectorAll('[data-ui-cmd-book]').forEach(function (btn) {
            btn.addEventListener('click', function (e) {
              e.preventDefault(); e.stopPropagation();
              var pid = btn.getAttribute('data-ui-cmd-book');
              closeDropdown();
              if (window.uiOpenQuickBook) window.uiOpenQuickBook({ patientId: pid });
              else window.location.href = '/calendar/index';
            });
          });
          row.addEventListener('mousedown', function (e) {
            if (e.target && e.target.closest('a, button')) return;
            e.preventDefault();
            executeCommandRow(row, false);
          });
          row.addEventListener('mouseenter', function () { setActiveIndex(i); });
        });

        dropdown.style.display = 'block';
        input.setAttribute('aria-expanded', 'true');
        if (optSeq > 0) setActiveIndex(0);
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

      function handleDropdownKeyNav(e) {
        if (dropdown.style.display === 'none') {
          if (e.key === 'ArrowDown' && e.target === input) { e.preventDefault(); runSearch(); }
          return;
        }
        var items = dropdown.querySelectorAll('.ui-search-item[role="option"]');
        var activeRow = items[activeIndex >= 0 ? activeIndex : 0];
        var lk = String(e.key || '').toLowerCase();
        if (e.altKey && !e.ctrlKey && !e.metaKey && activeRow) {
          if (lk === 'c') {
            var ciBtn = activeRow.querySelector('[data-ui-cmd-checkin]');
            if (ciBtn) { e.preventDefault(); e.stopPropagation(); ciBtn.click(); return; }
          } else if (lk === 'b') {
            var bkBtn = activeRow.querySelector('[data-ui-cmd-book]');
            if (bkBtn) { e.preventDefault(); e.stopPropagation(); bkBtn.click(); return; }
          }
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setActiveIndex(activeIndex + 1);
          if (document.activeElement !== input) input.focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          setActiveIndex(activeIndex - 1);
          if (document.activeElement !== input) input.focus();
        } else if (e.key === 'ArrowRight' && activeRow) {
          if (activeRow.querySelector('.ui-cmd-actions') && (e.target !== input || input.selectionStart === input.value.length)) {
            if (focusPillAt(activeRow, activePillIndex + 1)) e.preventDefault();
          }
        } else if (e.key === 'ArrowLeft' && activeRow && activePillIndex >= 0) {
          if (activePillIndex === 0) {
            e.preventDefault();
            clearPillFocus();
            input.focus();
          } else if (focusPillAt(activeRow, activePillIndex - 1)) {
            e.preventDefault();
          }
        } else if (e.key === 'Enter') {
          if (e.target !== input && e.target.closest && e.target.closest('.ui-cmd-actions')) return;
          if (activeRow) {
            e.preventDefault();
            executeCommandRow(activeRow, !e.shiftKey);
          }
        } else if (e.key === 'Escape') {
          e.preventDefault();
          closeDropdown();
          input.focus();
        }
      }

      input.addEventListener('keydown', handleDropdownKeyNav);
      dropdown.addEventListener('keydown', handleDropdownKeyNav);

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
    document.addEventListener('htmx:afterSwap', dedupeDataTablesLength);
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
      uiSwapHtml(btn, '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>');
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
      } catch (e) { recordUiWarning('nonfatal', e); }

      window.addEventListener('storage', function (ev) {
        if (!ev || ev.key !== SYNC_PULSE_KEY || !ev.newValue) return;
        try {
          var d = JSON.parse(ev.newValue);
          var curTid = getCurrentTenantId();
          if (d && curTid && d.tenantId && String(d.tenantId) !== curTid) return;
          patientsCache = null;
          patientsCacheAt = 0;
          emitRefreshEvent({ source: 'storage', topic: (d && d.topic) || 'general' });
        } catch (err) { recordUiWarning('nonfatal', err); }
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
        } catch (err) { recordUiWarning('nonfatal', err); }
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
          try { elt.reset(); } catch (err) { recordUiWarning('nonfatal', err); }
        }
        var closeSel = elt.getAttribute('data-ui-close-modal');
        if (closeSel && typeof window.uiCloseModal === 'function') {
          try { window.uiCloseModal(closeSel); } catch (err) { recordUiWarning('nonfatal', err); }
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
          try { window.htmx.ajax('GET', refUrl, refTarget); } catch (err) { recordUiWarning('nonfatal', err); }
        }
        if (elt.getAttribute('data-ui-refresh-patient') === '1') {
          if (typeof window.GetTimelineView === 'function') try { window.GetTimelineView(window.flagA || 1); } catch (err) { recordUiWarning('nonfatal', err); }
          if (typeof window.GetBillingDetail === 'function') try { window.GetBillingDetail(); } catch (err) { recordUiWarning('nonfatal', err); }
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
        } catch (_err) { recordUiWarning('nonfatal', _err); }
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

    document.addEventListener('dentagram:data-changed', function () {
      patientsCache = null;
      patientsCacheAt = 0;
      localStoreLastPayload = null;
      localStoreLastAt = 0;
    });
    document.addEventListener('htmx:afterRequest', function (ev) {
      var detail = ev && ev.detail;
      var verb = String((detail && detail.requestConfig && detail.requestConfig.verb) || 'GET').toUpperCase();
      if (detail && detail.successful && verb === 'POST') {
        patientsCache = null;
        patientsCacheAt = 0;
        localStoreLastPayload = null;
        localStoreLastAt = 0;
      }
    });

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

    function isTypingTarget(el) {
      if (!el || el.nodeType !== 1) return false;
      var t = (el.tagName || '').toLowerCase();
      return t === 'input' || t === 'textarea' || t === 'select' || el.isContentEditable || (el.getAttribute && el.getAttribute('contenteditable') === 'true');
    }

    function openShortcutCheatSheet() {
      var prev = document.getElementById('uiShortcutHelpModal');
      if (prev) { prev.remove(); return; }
      var bd = document.createElement('div');
      bd.id = 'uiShortcutHelpModal';
      bd.className = 'ui-modal-backdrop is-open';
      bd.setAttribute('data-ui-modal', 'open');
      uiSwapHtml(bd,
        '<div class="ui-confirm-dialog" role="dialog" aria-modal="true" aria-label="Keyboard shortcuts" style="max-width:460px;">' +
          '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">' +
            '<span>Keyboard Shortcuts</span>' +
            '<button type="button" class="ui-modal-close" data-sh-close="1" aria-label="Close">&times;</button>' +
          '</div>' +
          '<div class="ui-confirm-dialog-body" style="display:grid;grid-template-columns:auto 1fr;gap:8px 16px;font-size:13px;">' +
            '<kbd>Ctrl+K</kbd><span>Search patients &amp; commands (arrows across row pills)</span>' +
            '<kbd>Alt+N</kbd><span>New patient' + (isSingleKeyShortcutsEnabled() ? ' (or N)' : '') + '</span>' +
            '<kbd>Alt+B</kbd><span>Book next open slot' + (isSingleKeyShortcutsEnabled() ? ' (or B)' : '') + '</span>' +
            '<kbd>Alt+C</kbd><span>Check in active patient row</span>' +
            '<kbd>G then D/P/C/L/R</kbd><span>Go to Dashboard / Patients / Calendar / Lab / Reports</span>' +
            '<kbd>Alt+1..7</kbd><span>Switch consultation tabs</span>' +
            '<kbd>Ctrl+Z</kbd><span>Undo latest action</span>' +
            '<kbd>?</kbd><span>Show/hide this cheat sheet</span>' +
          '</div>' +
          '<div class="px-3 pb-3 small text-muted">Single-key shortcuts (/, ?, g, n, b) are currently <strong>' + (isSingleKeyShortcutsEnabled() ? 'enabled' : 'disabled') + '</strong> in Settings.</div>' +
        '</div>');
      document.body.appendChild(bd);
      bd.addEventListener('click', function (ev) { if (ev.target === bd || (ev.target && ev.target.closest && ev.target.closest('[data-sh-close]'))) bd.remove(); });
    }

    // Track last opened patient chart for command palette
    try {
      var curPath = (window.location.pathname || '').toLowerCase();
      if (curPath === '/patient/detail' || curPath === '/dental/consultation') {
        var curTitleEl = document.querySelector('h1.ui-page-title, .ui-page-title');
        var curPid = new URLSearchParams(window.location.search).get('patientid') || '';
        if (curPid) {
          window.localStorage.setItem('pulse.lastPatient', JSON.stringify({
            id: curPid,
            name: curTitleEl ? curTitleEl.textContent.trim().slice(0, 60) : 'Patient',
            url: window.location.pathname + window.location.search
          }));
        }
      }
    } catch (_e) { recordUiWarning('nonfatal', _e); }

    var _gChordAt = 0;
    document.addEventListener('keydown', function (e) {
      var key = String(e.key || '').toLowerCase();
      if ((e.ctrlKey || e.metaKey) && key === 'k') {
        var box = findVisibleSearchInput();
        if (box) {
          e.preventDefault();
          box.focus();
          if (typeof box.select === 'function') box.select();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && key === 'z' && !isTypingTarget(e.target)) {
        if (triggerActiveUndo()) e.preventDefault();
        return;
      }
      if (e.altKey && !e.ctrlKey && !e.metaKey) {
        if (/^[1-7]$/.test(key)) {
          var idx = Number(key);
          var tab = document.querySelector('#tab' + idx + 'Btn, [data-tab-index="' + idx + '"], a[href="#tab' + idx + '"], button[data-target="#tab' + idx + '"]');
          if (!tab) {
            var tabs = document.querySelectorAll('.nav-tabs [role="tab"], .nav-tabs .nav-link');
            if (tabs[idx - 1]) tab = tabs[idx - 1];
          }
          if (tab) { e.preventDefault(); tab.click(); }
          return;
        }
        if (key === 'n') {
          e.preventDefault();
          openNewPatientFallback(document.activeElement);
          return;
        }
        if (key === 'b') {
          e.preventDefault();
          var bnAlt = document.getElementById('homeBookNextSlotBtn');
          if (bnAlt) bnAlt.click();
          else openQuickBookPopover({});
          return;
        }
        if (key === 'c') {
          var actRow = document.querySelector('.ui-search-dropdown .ui-search-item.is-active [data-ui-cmd-checkin]');
          if (actRow) { e.preventDefault(); actRow.click(); return; }
        }
      }
      if (isTypingTarget(e.target) || e.ctrlKey || e.metaKey || e.altKey) return;
      if (!isSingleKeyShortcutsEnabled()) return;
      if (key === '/') {
        var boxSlash = findVisibleSearchInput();
        if (boxSlash) { e.preventDefault(); boxSlash.focus(); if (typeof boxSlash.select === 'function') boxSlash.select(); }
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        openShortcutCheatSheet();
        return;
      }
      if (key === 'g') {
        _gChordAt = Date.now();
        return;
      }
      if (_gChordAt && (Date.now() - _gChordAt) < 1200) {
        _gChordAt = 0;
        var routes = { d: '/home/index', p: '/home/search', c: '/calendar/index', l: '/lab/laboratory', r: '/report/reports' };
        if (routes[key]) { e.preventDefault(); window.location.href = routes[key]; return; }
      }
      if (key === 'n') {
        e.preventDefault();
        openNewPatientFallback(document.activeElement);
        return;
      }
      if (key === 'b') {
        e.preventDefault();
        var bn = document.getElementById('homeBookNextSlotBtn');
        if (bn) bn.click();
        else openQuickBookPopover({});
      }
    });
  }

  window.showToast = showToast;
  window.uiNotify = showToast;
  window.uiSwapHtml = uiSwapHtml;
  window.uiFetch = uiFetch;
  window.uiTrack = uiTrack;
  window.uiBuildWaUrl = uiBuildWaUrl;
  window.uiGetDialCode = getClinicDialCode;
  window.uiSingleKeyShortcutsEnabled = isSingleKeyShortcutsEnabled;
  window.uiOpenQuickCollect = openQuickCollectModal;
  window.uiUndo = { trigger: triggerActiveUndo, flush: flushPendingCommits };
  window.uiSetFieldError = setFieldError;
  window.uiClearFieldError = clearFieldError;
  window.uiCurrencySymbol = function (code) { return getCurrencyMeta(code).symbol; };
  window.uiParseFlexibleDate = parseFlexibleDate;
  window.uiOpenQuickBookPopover = openQuickBookPopover;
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
  window.uiFormatTime12h = formatTime12hClient;
  window.uiBuildClinicSlotsForDate = buildClinicSlotsForDateClient;
  window.uiGetCurrentIstPeriod = function () {
    var hr = new Date().getHours();
    try {
      var parts = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hour12: false }).formatToParts(new Date());
      var hPart = parts.find(function (p) { return p.type === 'hour'; });
      if (hPart) hr = parseInt(hPart.value, 10) % 24;
    } catch (e) { recordUiWarning('nonfatal', e); }
    if (hr < 12) return 'morning';
    if (hr < 17) return 'afternoon';
    return 'evening';
  };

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

  function openUnifiedAddPatientModal(opts) {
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
    var mob = document.getElementById('cellPhone2');
    if (fn && unifiedAddPatientOpts.prefillName) fn.value = String(unifiedAddPatientOpts.prefillName);
    if (mob && unifiedAddPatientOpts.prefillMobile) mob.value = String(unifiedAddPatientOpts.prefillMobile);
    var saveBookBtn = document.getElementById('btnSaveAndBook');
    if (saveBookBtn) {
      saveBookBtn.style.display = (unifiedAddPatientOpts.mode === 'lab' || unifiedAddPatientOpts.mode === 'appt') ? 'none' : '';
    }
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

  window.openUnifiedAddPatientModal = openUnifiedAddPatientModal;
  window.uiOpenNewPatientModal = openUnifiedAddPatientModal;
  window.uiOpenQuickAddPatient = openUnifiedAddPatientModal;

  function wireUnifiedAddPatientModal() {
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
            var p = (res.data && res.data.patient) || res.data || {};
            var pid = String(p.id || p.patientId || res.data.patientId || res.data.id || '');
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
            patientsCache = null;
            closeUnifiedModal();
            patientObj.kpisFresh = Boolean(res && res.kpisFresh);
            notifyDataChanged('patients', { kpisFresh: patientObj.kpisFresh });
            uiTrack('patient_added');
            document.dispatchEvent(new CustomEvent('dentagram:patient-added', { detail: patientObj }));
            if (typeof unifiedAddPatientOpts.onSuccess === 'function') {
              try { unifiedAddPatientOpts.onSuccess(patientObj); } catch (e) { recordUiWarning('quickAdd.onSuccess', e); }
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
  window.pulseLocalStore = {
    sync: syncLocalStoreSnapshot,
    getSnapshot: getLocalStoreSnapshot,
    clearAll: clearAllPatientData,
    exportBackup: exportLocalBackup,
    importBackup: importLocalBackup,
    reset: function () {
      return Promise.reject(new Error('Use Account & Backup (/home/profileview) to reset clinic data.'));
    },
    restoreFromBrowser: function () {
      return Promise.resolve({ ok: false, reason: 'use_profileview_backup' });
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
      var cs = null;
      try { cs = window.getComputedStyle ? window.getComputedStyle(sel) : null; } catch (e) { recordUiWarning('nonfatal', e); }
      var parentCs = null;
      try { parentCs = window.getComputedStyle && p.nodeType === 1 ? window.getComputedStyle(p) : null; } catch (e) { recordUiWarning('nonfatal', e); }
      var isFlexChild = Boolean(parentCs && /flex/.test(parentCs.display || ''));
      var hasInlineFlex = Boolean(sel.style.flex);
      var hasComputedFlexGrow = Boolean(isFlexChild && cs && parseFloat(cs.flexGrow || '0') > 0);
      var isAutoWidth = sel.style.width === 'auto' || sel.classList.contains('ui-srch-size') || sel.classList.contains('ui-dc-select-auto') || (!hasInlineFlex && !hasComputedFlexGrow && isFlexChild && cs && cs.width !== '100%' && sel.getBoundingClientRect && sel.getBoundingClientRect().width > 0 && sel.getBoundingClientRect().width < (p.getBoundingClientRect().width - 40));
      if (hasInlineFlex || hasComputedFlexGrow) {
        wrap.classList.add('is-flex');
        wrap.style.flex = sel.style.flex || (cs ? (cs.flexGrow + ' ' + cs.flexShrink + ' ' + cs.flexBasis) : '1 1 0%');
        sel.style.width = '100%';
      } else if (isAutoWidth) {
        wrap.classList.add('is-auto');
      }
      if (sel.style.minWidth) wrap.style.minWidth = sel.style.minWidth;
      p.insertBefore(wrap, sel);
      wrap.appendChild(sel);
      var caret = document.createElement('span');
      caret.className = 'ui-select-caret';
      caret.setAttribute('aria-hidden', 'true');
      uiSwapHtml(caret, '<svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 4.5l3 3 3-3"/></svg>');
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
    var doc = window.__DENTAGRAM_DOCTOR__ || {};
    var docKey = (String(doc.userId || doc.loginId || 'anon').trim() || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
    var DENSITY_KEY = 'pulse.nav.density.' + docKey;
    function applyDensity(compact) {
      document.documentElement.classList.toggle('ui-sidebar-compact', !!compact);
      if (document.body) document.body.classList.toggle('ui-sidebar-compact', !!compact);
      document.querySelectorAll('[data-sidebar-density-toggle]').forEach(function (el) {
        el.setAttribute('aria-pressed', compact ? 'true' : 'false');
      });
    }
    try { applyDensity(window.localStorage.getItem(DENSITY_KEY) === 'compact'); } catch (_e) { recordUiWarning('nonfatal', _e); }
    document.addEventListener('click', function (e) {
      var dt = e.target && e.target.closest ? e.target.closest('[data-sidebar-density-toggle]') : null;
      if (!dt) return;
      e.preventDefault();
      var nextCompact = !document.documentElement.classList.contains('ui-sidebar-compact');
      applyDensity(nextCompact);
      try { window.localStorage.setItem(DENSITY_KEY, nextCompact ? 'compact' : 'expanded'); } catch (_e) { recordUiWarning('nonfatal', _e); }
    });

    var btn = document.getElementById('uiSidebarToggleBtn');
    if (!btn) return;
    var STORAGE_KEY = 'pulse.sidebarExpanded';
    function applyState(expanded) {
      document.documentElement.classList.toggle('ui-sidebar-expanded', expanded);
      document.body.classList.toggle('ui-sidebar-expanded', expanded);
      btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
      btn.setAttribute('aria-label', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
      btn.setAttribute('title', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
      var icon = btn.querySelector('i');
      if (icon) icon.className = expanded ? 'fas fa-angle-double-left' : 'fas fa-angle-double-right';
      var lbl = btn.querySelector('.ui-sidebar-toggle-label');
      if (lbl) lbl.textContent = expanded ? 'Collapse' : 'Expand';
    }
    try {
      var saved = window.localStorage ? window.localStorage.getItem(STORAGE_KEY) : null;
      var shouldExpand = window.innerWidth >= 1200 ? (saved !== '0') : (saved === '1');
      applyState(shouldExpand);
    } catch (e) {
      applyState(window.innerWidth >= 1200);
    }
    btn.addEventListener('click', function () {
      var next = !(document.documentElement.classList.contains('ui-sidebar-expanded') || document.body.classList.contains('ui-sidebar-expanded'));
      applyState(next);
      try {
        if (window.localStorage) window.localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
      } catch (e) { recordUiWarning('nonfatal', e); }
    });
  }

  function wireGlobalQuickTriggers() {
    document.addEventListener('click', function (e) {
      var npBtn = e.target && e.target.closest ? e.target.closest('[data-ui-new-patient], #topNewPatientBtn') : null;
      if (npBtn) {
        if (npBtn.id === 'homeNewPatientBtn') return;
        e.preventDefault();
        openNewPatientFallback(npBtn);
        return;
      }

      // Row "More ▾" overflow menu toggle (.ui-row-more)
      var moreBtn = e.target && e.target.closest ? e.target.closest('.ui-row-more-btn, [data-ui-row-more-toggle]') : null;
      if (moreBtn) {
        e.preventDefault();
        e.stopPropagation();
        var wrap = moreBtn.closest('.ui-row-more');
        var menu = wrap && wrap.querySelector('.ui-row-more-menu');
        if (!menu) return;
        var willOpen = !wrap.classList.contains('is-open');
        document.querySelectorAll('.ui-row-more.is-open').forEach(function (other) {
          if (other !== wrap) {
            other.classList.remove('is-open');
            var ob = other.querySelector('.ui-row-more-btn, [data-ui-row-more-toggle]');
            if (ob) ob.setAttribute('aria-expanded', 'false');
          }
        });
        wrap.classList.toggle('is-open', willOpen);
        moreBtn.setAttribute('aria-expanded', willOpen ? 'true' : 'false');
        return;
      }
      if (!e.target || !e.target.closest || !e.target.closest('.ui-row-more-menu')) {
        document.querySelectorAll('.ui-row-more.is-open').forEach(function (openWrap) {
          openWrap.classList.remove('is-open');
          var ob = openWrap.querySelector('.ui-row-more-btn, [data-ui-row-more-toggle]');
          if (ob) ob.setAttribute('aria-expanded', 'false');
        });
      }

      // 1-tap Rx dosage/duration/instruction chips (.ui-rx-chip / .js-rx-chip)
      var chip = e.target && e.target.closest ? e.target.closest('.ui-rx-chip[data-rx-target], .ui-rx-chip[data-target-input], .js-rx-chip[data-rx-target]') : null;
      if (chip) {
        e.preventDefault();
        var targetName = chip.getAttribute('data-rx-target') || chip.getAttribute('data-target-input') || '';
        var val = chip.getAttribute('data-rx-val') || chip.getAttribute('data-rx-value') || chip.getAttribute('data-value') || chip.textContent.trim();
        var scope = chip.closest('form') || document;
        var inp = (targetName && (scope.querySelector('#' + targetName) || scope.querySelector('[name="' + targetName + '"]'))) || null;
        if (inp) {
          inp.value = val;
          inp.dispatchEvent(new Event('input', { bubbles: true }));
          inp.dispatchEvent(new Event('change', { bubbles: true }));
        }
        var grp = chip.closest('.ui-rx-chip-group') || chip.parentElement;
        if (grp) {
          grp.querySelectorAll('.ui-rx-chip, .js-rx-chip').forEach(function (c) { c.classList.toggle('is-active', c === chip); });
        }
      }
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') {
        document.querySelectorAll('.ui-row-more.is-open').forEach(function (openWrap) {
          openWrap.classList.remove('is-open');
          var ob = openWrap.querySelector('.ui-row-more-btn, [data-ui-row-more-toggle]');
          if (ob) ob.setAttribute('aria-expanded', 'false');
        });
      }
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
            try { inp.dispatchEvent(new Event('change', { bubbles: true })); } catch (err) { recordUiWarning('nonfatal', err); }
          }
        });
        btn._uiNativeDatePicker = np;
      }
      var parsedDp = parseDatePartsUi(inp.value);
      if (parsedDp) {
        np.value = parsedDp.y + '-' + String(parsedDp.m).padStart(2, '0') + '-' + String(parsedDp.d).padStart(2, '0');
      }
      if (typeof np.showPicker === 'function') {
        try { np.showPicker(); return; } catch (err) { recordUiWarning('nonfatal', err); }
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
      var branchWrap = sel.closest && sel.closest('.ui-branch-group, .ui-cal-branch, #branchFilterWrap, .form-group');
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

  /* ==========================================================================
     15. R2 CLINICAL FILE UPLOADER, DENTAL DARKROOM VIEWER & DELEGATION
     ========================================================================== */
  var R2_MAX_BYTES = 20 * 1024 * 1024;
  var R2_MAX_THUMB_BYTES = 512 * 1024;
  var R2_ALLOWED_MIMES = {
    'image/png': 'PNG',
    'image/jpeg': 'JPEG',
    'image/webp': 'WebP',
    'application/pdf': 'PDF'
  };
  var R2_EXT_TO_MIME = {
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    pdf: 'application/pdf'
  };
  var R2_BLOCKED_EXT_RE = /\.(svg|svgz|html?|xhtml|xml|m?js|cjs|jsx|ts|tsx|php|phtml|asp|aspx|jsp|exe|dll|bat|cmd|sh|ps1|msi|vbs)$/i;

  function formatFileSize(bytes) {
    var n = Number(bytes);
    if (!Number.isFinite(n) || n <= 0) return '0 B';
    if (n < 1024) return Math.round(n) + ' B';
    if (n < 1024 * 1024) return Math.max(1, Math.round(n / 1024)) + ' KB';
    return (n / (1024 * 1024)).toFixed(1) + ' MB';
  }

  function normalizeUploadMime(file) {
    if (!file) return '';
    var name = String(file.name || '').trim();
    if (R2_BLOCKED_EXT_RE.test(name)) return '';
    var rawType = String(file.type || '').split(';')[0].trim().toLowerCase();
    if (rawType === 'image/jpg') rawType = 'image/jpeg';
    if (rawType) {
      if (/(svg|html|xml|javascript|ecmascript|script|x-msdownload|x-sh)/i.test(rawType)) return '';
      if (R2_ALLOWED_MIMES[rawType]) return rawType;
      if (rawType !== 'application/octet-stream') return '';
    }
    var m = name.toLowerCase().match(/\.([a-z0-9]+)$/);
    var ext = m ? m[1] : '';
    return R2_EXT_TO_MIME[ext] || '';
  }

  function validateUploadFile(file) {
    if (!file) {
      return { ok: false, error: 'Please select or drop a PNG, JPEG, WebP, or PDF file.' };
    }
    var mime = normalizeUploadMime(file);
    if (!mime) {
      return {
        ok: false,
        error: 'Unsupported file format. Only PNG, JPEG, WebP images and PDF documents are allowed (SVG, HTML, and unknown files are blocked).'
      };
    }
    var size = Number(file.size || 0);
    if (size <= 0) {
      return { ok: false, error: 'The selected file is empty (0 bytes).' };
    }
    if (size > R2_MAX_BYTES) {
      return {
        ok: false,
        error: 'File is too large (' + formatFileSize(size) + '). Maximum allowed size is 20 MB.'
      };
    }
    return { ok: true, mime: mime, label: R2_ALLOWED_MIMES[mime] };
  }

  function generateImageThumbnail(file, mime) {
    if (!file || !mime || mime === 'application/pdf') return Promise.resolve(null);
    if (typeof document === 'undefined' || typeof window.URL === 'undefined' || typeof window.URL.createObjectURL !== 'function') {
      return Promise.resolve(null);
    }
    return new Promise(function (resolve) {
      var done = false;
      var objectUrl = '';
      var finish = function (blob) {
        if (done) return;
        done = true;
        if (objectUrl) {
          try { window.URL.revokeObjectURL(objectUrl); } catch (_e) { recordUiWarning('nonfatal', _e); }
        }
        resolve(blob && blob.size > 0 && blob.size <= R2_MAX_THUMB_BYTES ? blob : null);
      };
      var timer = setTimeout(function () { finish(null); }, 4000);
      try {
        objectUrl = window.URL.createObjectURL(file);
        var img = new window.Image();
        img.onload = function () {
          try {
            var natW = img.naturalWidth || img.width || 0;
            var natH = img.naturalHeight || img.height || 0;
            if (!natW || !natH) {
              clearTimeout(timer);
              finish(null);
              return;
            }
            var maxW = 320;
            var maxH = 480;
            var scale = Math.min(1, maxW / natW, maxH / natH);
            var w = Math.max(1, Math.round(natW * scale));
            var h = Math.max(1, Math.round(natH * scale));
            var canvas = document.createElement('canvas');
            canvas.width = w;
            canvas.height = h;
            var ctx = canvas.getContext('2d');
            if (!ctx || typeof canvas.toBlob !== 'function') {
              clearTimeout(timer);
              finish(null);
              return;
            }
            ctx.drawImage(img, 0, 0, w, h);
            canvas.toBlob(function (webpBlob) {
              if (webpBlob && webpBlob.type === 'image/webp' && webpBlob.size > 0 && webpBlob.size <= R2_MAX_THUMB_BYTES) {
                clearTimeout(timer);
                finish(webpBlob);
                return;
              }
              try {
                canvas.toBlob(function (jpegBlob) {
                  clearTimeout(timer);
                  finish(jpegBlob);
                }, 'image/jpeg', 0.82);
              } catch (_e2) {
                clearTimeout(timer);
                finish(null);
              }
            }, 'image/webp', 0.82);
          } catch (_err) {
            clearTimeout(timer);
            finish(null);
          }
        };
        img.onerror = function () {
          clearTimeout(timer);
          finish(null);
        };
        img.src = objectUrl;
      } catch (_outer) {
        clearTimeout(timer);
        finish(null);
      }
    });
  }

  function updateR2QuotaPills(data) {
    if (!data || typeof data !== 'object') return;
    var rawUsed = data.usedBytes;
    var rawQuota = data.quotaBytes;
    var hasUsed = rawUsed !== null && rawUsed !== undefined && rawUsed !== '' && Number.isFinite(Number(rawUsed));
    var hasQuota = rawQuota !== null && rawQuota !== undefined && rawQuota !== '' && Number.isFinite(Number(rawQuota));
    if (!hasUsed && !hasQuota) return;
    var usedText = hasUsed ? formatFileSize(Number(rawUsed)) : '';
    var quotaText = hasQuota ? formatFileSize(Number(rawQuota)) : '';
    document.querySelectorAll('[data-r2-quota-pill]').forEach(function (pill) {
      if (hasUsed && hasQuota) {
        pill.textContent = 'Storage: ' + usedText + ' / ' + quotaText;
      } else if (hasUsed) {
        var cur = String(pill.textContent || '');
        var slashIdx = cur.indexOf('/');
        var suffix = slashIdx !== -1 ? cur.slice(slashIdx).trim() : '/ 250 MB';
        pill.textContent = 'Storage: ' + usedText + ' ' + suffix;
      }
    });
  }

  function renderGalleryCardHtml(f, fallbackPatientId) {
    var rawId = String(f.id || '');
    var rawPid = String(f.patientId || fallbackPatientId || resolveChartPatientId() || '');
    var id = escHtml(rawId);
    var pidEsc = escHtml(rawPid);
    var title = escHtml(f.title || f.fileName || 'Clinical File');
    var fileName = escHtml(f.fileName || '');
    var cat = escHtml(f.category || (f.mimeType === 'application/pdf' ? 'PDF' : 'X-Ray'));
    var tooth = escHtml(f.tooth || '');
    var mime = escHtml(f.mimeType || '');
    var contentUrl = escHtml(f.contentUrl || (rawId ? ('/api/files/' + encodeURIComponent(rawId) + '/content') : ''));
    var thumbUrl = escHtml(f.thumbUrl || f.contentUrl || '');
    var downloadUrl = escHtml(f.downloadUrl || (contentUrl ? (contentUrl + '?download=1') : ''));
    var date = escHtml(formatDisplayDateShort(f.date || ''));
    var notes = escHtml(f.notes || '');
    var sizeBytes = Number(f.sizeBytes || 0);
    var isPdf = /pdf/i.test(mime) || /\.pdf$/i.test(fileName);
    var hasBinary = f.hasBinary !== false && Boolean(contentUrl);
    var allotHref = rawId ? ('/lab/laboratory?patientId=' + encodeURIComponent(rawPid) + '&fileId=' + encodeURIComponent(rawId)) : '';
    var dataAttrs =
      ' data-file-id="' + id + '"' +
      ' data-content-url="' + contentUrl + '"' +
      ' data-thumb-url="' + thumbUrl + '"' +
      ' data-download-url="' + downloadUrl + '"' +
      ' data-title="' + title + '"' +
      ' data-file-name="' + fileName + '"' +
      ' data-category="' + cat + '"' +
      ' data-tooth="' + tooth + '"' +
      ' data-mime-type="' + mime + '"' +
      ' data-size-bytes="' + escHtml(String(sizeBytes)) + '"' +
      ' data-date="' + date + '"' +
      ' data-notes="' + notes + '"';

    var thumbInner = !hasBinary
      ? '<div class="ui-xray-thumb-placeholder"><i class="far fa-file-alt" aria-hidden="true"></i><span>Reference Only</span></div>'
      : (isPdf
        ? '<div class="ui-xray-thumb-placeholder ui-xray-thumb-pdf"><i class="far fa-file-pdf" aria-hidden="true"></i><span>PDF Document</span></div>'
        : '<img src="' + thumbUrl + '" alt="' + title + '" loading="lazy">');

    return '<article class="ui-xray-card" data-patient-id="' + pidEsc + '"' + dataAttrs + '>' +
      '<button type="button" class="ui-xray-thumb-box js-xray-open"' + dataAttrs + ' aria-label="View ' + title + '">' +
        thumbInner +
        '<span class="ui-xray-modality">' + cat + '</span>' +
        (tooth ? '<span class="ui-xray-tooth-badge tabular-nums">#' + tooth + '</span>' : '') +
      '</button>' +
      '<div class="ui-xray-card-body">' +
        '<div class="ui-xray-card-title">' + title + '</div>' +
        '<div class="ui-xray-card-meta tabular-nums">' +
          (date ? '<span>' + date + '</span>' : '') +
          (sizeBytes > 0 ? '<span>' + escHtml(formatFileSize(sizeBytes)) + '</span>' : '') +
        '</div>' +
        (notes ? '<div class="ui-xray-card-notes">' + notes + '</div>' : '') +
        '<div class="ui-xray-card-actions">' +
          (hasBinary ? '<button type="button" class="btn btn-xs btn-outline-primary js-xray-open"' + dataAttrs + '>View</button>' : '') +
          (downloadUrl ? '<a href="' + downloadUrl + '" class="btn btn-xs btn-outline-secondary" download>Download</a>' : '') +
          (allotHref ? '<a href="' + escHtml(allotHref) + '" class="btn btn-xs btn-outline-primary">Allot to Lab</a>' : '') +
          '<button type="button" class="btn btn-xs btn-outline-danger js-file-delete" data-ui-self-confirm="1" data-file-id="' + id + '" data-patient-id="' + pidEsc + '" data-file-title="' + title + '">Delete</button>' +
        '</div>' +
      '</div>' +
    '</article>';
  }

  function updateGalleryContainers(rootScope, items, patientId) {
    if (!Array.isArray(items)) return;
    var galleries = [];
    if (rootScope && rootScope.querySelectorAll) {
      rootScope.querySelectorAll('[data-r2-gallery]').forEach(function (g) { galleries.push(g); });
    }
    if (!galleries.length && patientId) {
      document.querySelectorAll('[data-r2-gallery][data-patient-id="' + String(patientId).replace(/"/g, '') + '"]').forEach(function (g) {
        galleries.push(g);
      });
    }
    galleries.forEach(function (gallery) {
      var galPid = patientId || gallery.getAttribute('data-patient-id') || '';
      if (!items.length) {
        uiSwapHtml(gallery, '<div class="ui-empty-state py-4"><p class="ui-empty-state-title mb-1">No files uploaded yet</p><p class="ui-empty-state-desc mb-0">Upload IOPA X-rays, OPGs, intraoral photos, or PDF lab reports above.</p></div>');
      } else {
        uiSwapHtml(gallery, items.map(function (item) {
          return renderGalleryCardHtml(item, galPid);
        }).join(''));
      }
    });
  }

  function buildUploaderErrorMsg(status, data) {
    if (data && data.error) return String(data.error);
    if (status === 401) return 'Your session has expired. Please sign in again and retry.';
    if (status === 413) return 'File exceeds the 20 MB limit or your clinic storage quota.';
    if (status === 415) return 'Unsupported or unsafe file type. Only PNG, JPEG, WebP, and PDF files are allowed.';
    if (status === 503) return 'Cloud file storage (R2) is temporarily unavailable. Please try again shortly.';
    if (status >= 500) return 'Server error (HTTP ' + status + '). Please try again.';
    return status ? ('Upload failed (HTTP ' + status + ').') : 'Network error or offline — upload failed. Your entered details were preserved.';
  }

  function initUploaderContainer(container) {
    if (!container || container.nodeType !== 1 || container.dataset.r2UploaderBound === '1') return;
    container.dataset.r2UploaderBound = '1';

    var form = container.matches('form')
      ? container
      : (container.querySelector('form[data-r2-uploader-form], form') || container.closest('form'));
    var dropzone = container.querySelector('.ui-dropzone, [data-r2-dropzone]');
    var fileInput = container.querySelector('input[type="file"]') || (form && form.querySelector('input[type="file"]'));
    var browseBtn = container.querySelector('[data-r2-browse], .ui-dropzone-browse');
    var selectedEl = container.querySelector('[data-r2-selected], .ui-dropzone-selected');
    var progressWrap = container.querySelector('.ui-upload-progress');
    var progressBar = progressWrap ? progressWrap.querySelector('.ui-upload-progress-bar') : null;
    var statusEl = container.querySelector('[data-r2-status], .ui-upload-status');
    var errorEl = container.querySelector('[data-r2-error]');
    var feedbackEl = (form && form.querySelector('.ui-clinical-feedback')) || container.querySelector('.ui-clinical-feedback');

    if (fileInput && fileInput.hasAttribute('required')) {
      fileInput.dataset.r2Required = '1';
      fileInput.removeAttribute('required');
    }

    if (form && form.hasAttribute('onsubmit')) {
      form.removeAttribute('onsubmit');
    }

    if (!progressWrap) {
      progressWrap = document.createElement('div');
      progressWrap.className = 'ui-upload-progress';
      progressWrap.setAttribute('role', 'progressbar');
      progressWrap.setAttribute('aria-valuemin', '0');
      progressWrap.setAttribute('aria-valuemax', '100');
      progressWrap.setAttribute('aria-valuenow', '0');
      progressWrap.style.display = 'none';
      progressBar = document.createElement('div');
      progressBar.className = 'ui-upload-progress-bar';
      progressWrap.appendChild(progressBar);
      (dropzone && dropzone.parentNode ? dropzone.parentNode : container).appendChild(progressWrap);
    }

    if (!statusEl) {
      statusEl = document.createElement('div');
      statusEl.className = 'ui-upload-status';
      statusEl.setAttribute('data-r2-status', '1');
      statusEl.setAttribute('aria-live', 'polite');
      (progressWrap.parentNode || container).insertBefore(statusEl, progressWrap.nextSibling);
    } else if (!statusEl.getAttribute('aria-live')) {
      statusEl.setAttribute('aria-live', 'polite');
    }

    if (!errorEl) {
      errorEl = document.createElement('div');
      errorEl.className = 'ui-error-banner mt-2';
      errorEl.setAttribute('data-r2-error', '1');
      errorEl.setAttribute('role', 'alert');
      errorEl.style.display = 'none';
      (statusEl.parentNode || container).insertBefore(errorEl, statusEl.nextSibling);
    }

    var stagedFile = null;
    var uploading = false;
    var dragDepth = 0;

    function setError(msg) {
      if (errorEl) {
        if (msg) {
          errorEl.textContent = msg;
          errorEl.style.display = 'flex';
        } else {
          errorEl.textContent = '';
          errorEl.style.display = 'none';
        }
      }
      if (msg) {
        setStatus('');
      }
      if (feedbackEl && msg) {
        feedbackEl.className = 'ui-clinical-feedback';
        feedbackEl.textContent = '';
      }
    }

    function setStatus(msg) {
      if (statusEl) statusEl.textContent = msg || '';
    }

    function setProgress(pct, active) {
      var clamped = Math.max(0, Math.min(100, Math.round(Number(pct) || 0)));
      if (progressWrap) {
        progressWrap.classList.toggle('d-none', !active);
        progressWrap.style.display = active ? 'block' : 'none';
        progressWrap.setAttribute('aria-valuenow', String(clamped));
      }
      if (progressBar) {
        progressBar.style.width = clamped + '%';
      }
    }

    function renderSelectedFileInfo(file, meta) {
      if (!selectedEl) return;
      if (!file) {
        uiSwapHtml(selectedEl, '');
        selectedEl.classList.add('d-none');
        selectedEl.style.display = 'none';
        return;
      }
      selectedEl.classList.remove('d-none');
      selectedEl.style.display = 'flex';
      uiSwapHtml(selectedEl, 
        '<span class="ui-badge ui-badge-teal">' + escHtml(meta.label) + '</span>' +
        '<span class="ui-dropzone-file-name">' + escHtml(file.name) + '</span>' +
        '<span class="ui-dropzone-file-size tabular-nums">' + escHtml(formatFileSize(file.size)) + '</span>' +
        '<button type="button" class="btn btn-xs btn-outline-secondary ui-dropzone-clear" aria-label="Clear selected file">&times;</button>');
      var clearBtn = selectedEl.querySelector('.ui-dropzone-clear');
      if (clearBtn) {
        clearBtn.addEventListener('click', function (ev) {
          ev.preventDefault();
          ev.stopPropagation();
          clearStagedFile();
        });
      }
    }

    function clearStagedFile() {
      stagedFile = null;
      if (fileInput) {
        try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
      renderSelectedFileInfo(null);
      setStatus('');
      setProgress(0, false);
    }

    function stageSelectedFile(file) {
      setError('');
      var check = validateUploadFile(file);
      if (!check.ok) {
        stagedFile = null;
        if (fileInput) {
          try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); }
        }
        renderSelectedFileInfo(null);
        setProgress(0, false);
        setError(check.error);
        return false;
      }
      stagedFile = file;
      renderSelectedFileInfo(file, check);
      setStatus('Ready to upload: ' + file.name + ' (' + formatFileSize(file.size) + ').');
      if (form) {
        var titleInput = form.querySelector('input[name="title"], #fileTitle');
        if (titleInput && !String(titleInput.value || '').trim()) {
          titleInput.value = String(file.name || '').replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        }
      }
      return true;
    }

    if (dropzone) {
      if (!dropzone.hasAttribute('tabindex') && dropzone.tagName !== 'BUTTON') {
        dropzone.setAttribute('tabindex', '0');
      }
      if (!dropzone.getAttribute('role') && dropzone.tagName !== 'BUTTON' && dropzone.tagName !== 'LABEL') {
        dropzone.setAttribute('role', 'button');
      }
      if (!dropzone.getAttribute('aria-label')) {
        dropzone.setAttribute('aria-label', 'Upload radiograph or PDF. Press Enter or Space to browse files, or drag and drop here.');
      }

      dropzone.addEventListener('click', function (ev) {
        if (uploading) return;
        if (ev.target && ev.target.closest && ev.target.closest('.ui-dropzone-clear')) return;
        if (fileInput && ev.target === fileInput) return;
        if (ev.target && ev.target.closest && ev.target.closest('label[for]')) return;
        if (fileInput) fileInput.click();
      });

      dropzone.addEventListener('keydown', function (ev) {
        if (uploading) return;
        if (ev.key === 'Enter' || ev.key === ' ') {
          if (ev.target && ev.target.closest && ev.target.closest('.ui-dropzone-clear')) return;
          ev.preventDefault();
          if (fileInput) fileInput.click();
        }
      });

      dropzone.addEventListener('dragenter', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        dragDepth += 1;
        dropzone.classList.add('is-dragover');
      });

      dropzone.addEventListener('dragover', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        if (ev.dataTransfer) ev.dataTransfer.dropEffect = 'copy';
        dropzone.classList.add('is-dragover');
      });

      dropzone.addEventListener('dragleave', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        dragDepth = Math.max(0, dragDepth - 1);
        if (dragDepth === 0 || (ev.relatedTarget && !dropzone.contains(ev.relatedTarget))) {
          dragDepth = 0;
          dropzone.classList.remove('is-dragover');
        }
      });

      dropzone.addEventListener('drop', function (ev) {
        ev.preventDefault();
        ev.stopPropagation();
        dragDepth = 0;
        dropzone.classList.remove('is-dragover');
        if (uploading) return;
        var dt = ev.dataTransfer;
        var file = dt && dt.files && dt.files[0];
        if (!file) return;
        if (fileInput && typeof window.DataTransfer === 'function') {
          try {
            var syncDt = new window.DataTransfer();
            syncDt.items.add(file);
            fileInput.files = syncDt.files;
          } catch (_e) { recordUiWarning('nonfatal', _e); }
        }
        stageSelectedFile(file);
      });
    }

    if (browseBtn && !dropzone) {
      browseBtn.addEventListener('click', function (ev) {
        ev.preventDefault();
        if (!uploading && fileInput) fileInput.click();
      });
    }

    if (fileInput) {
      fileInput.addEventListener('change', function () {
        var f = fileInput.files && fileInput.files[0];
        if (f) stageSelectedFile(f);
      });
    }

    function getFieldVal(names, fallback) {
      for (var i = 0; i < names.length; i++) {
        var nm = names[i];
        var el = form ? form.querySelector('[name="' + nm + '"]') : container.querySelector('[name="' + nm + '"]');
        if (el && el.value !== undefined) return String(el.value).trim();
      }
      return fallback !== undefined ? String(fallback) : '';
    }

    function handleUploadSubmit(ev) {
      if (ev) {
        ev.preventDefault();
        ev.stopImmediatePropagation();
      }
      if (uploading) return false;
      setError('');
      if (feedbackEl) {
        feedbackEl.className = 'ui-clinical-feedback';
        feedbackEl.textContent = '';
      }

      var file = stagedFile || (fileInput && fileInput.files && fileInput.files[0]) || null;
      var patientId = getFieldVal(['patientId', 'patientID'], container.getAttribute('data-patient-id') || resolveChartPatientId());
      var kind = getFieldVal(['kind'], container.getAttribute('data-kind') || 'file') || 'file';
      var title = getFieldVal(['title'], '');
      var category = getFieldVal(['category'], '');
      var tooth = getFieldVal(['tooth'], '');
      var notes = getFieldVal(['notes'], '');
      var legacyFileName = getFieldVal(['fileName'], '');

      // Legacy metadata-only reference fallback if no binary file selected but legacy fileName text was provided
      if (!file && legacyFileName && (!fileInput || !fileInput.hasAttribute('required'))) {
        var fallbackAction = (form && form.getAttribute('action')) || '/patient/addpatientfile';
        var sbRef = form ? form.querySelector('button[type="submit"]') : null;
        if (sbRef) { sbRef.disabled = true; sbRef.setAttribute('aria-busy', 'true'); }
        uploading = true;
        window.fetch(fallbackAction, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
          credentials: 'same-origin',
          cache: 'no-store',
          body: JSON.stringify({
            patientId: patientId,
            kind: kind,
            title: title || legacyFileName,
            fileName: legacyFileName,
            category: category,
            tooth: tooth,
            notes: notes
          })
        }).then(function (r) {
          return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, status: r.status, data: d }; });
        }).then(function (res) {
          if (!res.ok || (res.data && res.data.ok === false)) {
            throw new Error(buildUploaderErrorMsg(res.status, res.data));
          }
          var msg = (res.data && res.data.message) || 'Reference entry saved.';
          if (feedbackEl) {
            feedbackEl.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
            feedbackEl.textContent = msg;
          } else {
            showToast(msg, 'success');
          }
          if (form) {
            try { form.dispatchEvent(new CustomEvent('ui:clinical-saved', { bubbles: true, detail: { actionUrl: fallbackAction, message: msg, data: res.data } })); } catch (_e) { recordUiWarning('nonfatal', _e); }
          }
          document.dispatchEvent(new CustomEvent('dentagram:files-updated', { detail: { patientId: patientId, file: res.data && res.data.file, items: res.data && res.data.items, action: 'upload' } }));
          notifyDataChanged('patient');
        }).catch(function (err) {
          var emsg = formatFriendlyError(err, 'Could not save reference entry.');
          setError(emsg);
          showToast(emsg, 'error');
        }).finally(function () {
          uploading = false;
          if (sbRef && document.contains(sbRef)) { sbRef.disabled = false; sbRef.removeAttribute('aria-busy'); }
        });
        return false;
      }

      var check = validateUploadFile(file);
      if (!check.ok) {
        setError(check.error);
        if (dropzone) try { dropzone.focus(); } catch (_e) { recordUiWarning('nonfatal', _e); }
        return false;
      }

      var uploadUrl = container.getAttribute('data-upload-url') ||
        (form && (form.getAttribute('data-upload-url') || form.getAttribute('action'))) ||
        (patientId ? ('/api/patients/' + encodeURIComponent(patientId) + '/files') : '/patient/addpatientfile');

      var submitBtn = (form && form.querySelector('button[type="submit"]')) || container.querySelector('[data-r2-submit], button[type="submit"]');
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.setAttribute('aria-busy', 'true');
      }
      uploading = true;
      if (dropzone) dropzone.classList.add('is-disabled');
      setProgress(4, true);
      setStatus('Preparing upload…');

      generateImageThumbnail(file, check.mime).then(function (thumbBlob) {
        var fd = new window.FormData();
        fd.append('file', file, file.name);
        if (thumbBlob) {
          var thumbExt = thumbBlob.type === 'image/webp' ? 'webp' : 'jpg';
          fd.append('thumb', thumbBlob, 'thumb.' + thumbExt);
        }
        fd.append('title', title || String(file.name || '').replace(/\.[^.]+$/, ''));
        fd.append('category', category);
        fd.append('tooth', tooth);
        fd.append('notes', notes);
        fd.append('kind', kind);
        if (patientId) fd.append('patientId', patientId);

        var xhr = new window.XMLHttpRequest();
        xhr.open('POST', uploadUrl, true);
        xhr.withCredentials = true;
        xhr.setRequestHeader('Accept', 'application/json');

        xhr.upload.onprogress = function (pEv) {
          if (pEv && pEv.lengthComputable && pEv.total > 0) {
            var pct = Math.min(99, Math.max(5, Math.round((pEv.loaded / pEv.total) * 100)));
            setProgress(pct, true);
            setStatus('Uploading… ' + pct + '%');
          } else {
            setStatus('Uploading file…');
          }
        };

        xhr.onload = function () {
          uploading = false;
          if (dropzone) dropzone.classList.remove('is-disabled');
          if (submitBtn && document.contains(submitBtn)) {
            submitBtn.disabled = false;
            submitBtn.removeAttribute('aria-busy');
          }

          var data = null;
          try {
            data = xhr.responseText ? JSON.parse(xhr.responseText) : null;
          } catch (_e) { recordUiWarning('nonfatal', _e); }

          if (xhr.status >= 200 && xhr.status < 300 && (!data || data.ok !== false)) {
            setProgress(100, true);
            var okMsg = (data && data.message) || 'File uploaded successfully.';
            setStatus('Upload complete.');
            if (feedbackEl) {
              feedbackEl.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3';
              feedbackEl.textContent = okMsg;
            } else {
              showToast(okMsg, 'success');
            }
            stagedFile = null;
            if (fileInput) { try { fileInput.value = ''; } catch (_e) { recordUiWarning('nonfatal', _e); } }
            renderSelectedFileInfo(null);
            if (form) {
              ['title', 'tooth', 'notes'].forEach(function (nm) {
                var inp = form.querySelector('[name="' + nm + '"]');
                if (inp) inp.value = '';
              });
            }
            if (data) updateR2QuotaPills(data);
            if (data && Array.isArray(data.items)) {
              updateGalleryContainers(container.closest('.ui-clinical-modal-panel, .card, main') || document, data.items, patientId);
            }
            if (form) {
              try {
                form.dispatchEvent(new CustomEvent('ui:clinical-saved', {
                  bubbles: true,
                  detail: { actionUrl: uploadUrl, message: okMsg, data: data }
                }));
              } catch (_e) { recordUiWarning('nonfatal', _e); }
            }
            try {
              document.dispatchEvent(new CustomEvent('dentagram:files-updated', {
                detail: { patientId: patientId, file: data && data.file, items: data && data.items, action: 'upload' }
              }));
            } catch (_e) { recordUiWarning('nonfatal', _e); }
            notifyDataChanged('patient');
            setTimeout(function () { if (!uploading) setProgress(0, false); }, 1200);
          } else {
            setProgress(0, false);
            var errMsg = buildUploaderErrorMsg(xhr.status, data);
            setError(errMsg);
            showToast(errMsg, 'error');
          }
        };

        xhr.onerror = xhr.onabort = xhr.ontimeout = function () {
          uploading = false;
          if (dropzone) dropzone.classList.remove('is-disabled');
          if (submitBtn && document.contains(submitBtn)) {
            submitBtn.disabled = false;
            submitBtn.removeAttribute('aria-busy');
          }
          setProgress(0, false);
          var netMsg = (typeof navigator !== 'undefined' && navigator.onLine === false)
            ? 'You are offline — upload could not complete. Your entered metadata was preserved.'
            : 'Network error during upload. Your entered metadata was preserved.';
          setError(netMsg);
          showToast(netMsg, 'error');
        };

        xhr.send(fd);
      });

      return false;
    }

    if (form) {
      form.addEventListener('submit', handleUploadSubmit, true);
    } else {
      var standaloneSubmit = container.querySelector('[data-r2-submit], button[type="submit"]');
      if (standaloneSubmit) {
        standaloneSubmit.addEventListener('click', handleUploadSubmit);
      }
    }
  }

  function initAllUploaders(root) {
    var scope = root && root.querySelectorAll ? root : document;
    if (scope.matches && scope.matches('[data-r2-uploader]')) {
      initUploaderContainer(scope);
    }
    scope.querySelectorAll('[data-r2-uploader]').forEach(initUploaderContainer);
  }

  /* Dental Darkroom X-Ray / OPG / PDF Lightbox Viewer */
  var xrayViewerState = {
    items: [],
    index: 0,
    zoom: 1,
    fitZoom: 1,
    naturalWidth: 0,
    naturalHeight: 0,
    panX: 0,
    panY: 0,
    rotation: 0,
    flipH: false,
    invert: false,
    brightness: 100,
    contrast: 100,
    dragging: false,
    dragStartX: 0,
    dragStartY: 0,
    panStartX: 0,
    panStartY: 0,
    activePointerId: null
  };
  var xrayLightboxEl = null;

  function isPdfItem(item) {
    if (!item) return false;
    var mime = String(item.mimeType || '').toLowerCase();
    var fn = String(item.fileName || item.contentUrl || '').toLowerCase();
    return mime === 'application/pdf' || /\.pdf(\?|$)/i.test(fn);
  }

  function ensureXrayLightbox() {
    if (xrayLightboxEl && document.contains(xrayLightboxEl)) return xrayLightboxEl;
    var existing = document.getElementById('uiXrayLightbox');
    if (existing) {
      xrayLightboxEl = existing;
      return xrayLightboxEl;
    }

    var lb = document.createElement('div');
    lb.id = 'uiXrayLightbox';
    lb.className = 'ui-modal-backdrop ui-xray-lightbox';
    lb.setAttribute('data-ui-modal', 'closed');
    lb.setAttribute('aria-hidden', 'true');
    uiSwapHtml(lb, 
      '<div class="ui-xray-lightbox-dialog" role="dialog" aria-modal="true" aria-labelledby="uiXrayLightboxTitle">' +
        '<header class="ui-xray-toolbar">' +
          '<div class="ui-xray-toolbar-info">' +
            '<h2 id="uiXrayLightboxTitle" class="ui-xray-lb-title">Radiograph Viewer</h2>' +
            '<div class="ui-xray-lb-badges">' +
              '<span class="ui-xray-lb-cat" data-lb-cat></span>' +
              '<span class="ui-xray-lb-tooth tabular-nums" data-lb-tooth></span>' +
              '<span class="ui-xray-lb-meta tabular-nums" data-lb-meta></span>' +
              '<span class="ui-xray-lb-counter tabular-nums" data-lb-counter></span>' +
            '</div>' +
          '</div>' +
          '<div class="ui-xray-toolbar-nav">' +
            '<button type="button" class="ui-xray-btn" data-lb-action="prev" title="Previous radiograph (Left arrow)" aria-label="Previous radiograph (Left arrow)">&lsaquo; Prev</button>' +
            '<button type="button" class="ui-xray-btn" data-lb-action="next" title="Next radiograph (Right arrow)" aria-label="Next radiograph (Right arrow)">Next &rsaquo;</button>' +
            '<a class="ui-xray-btn" data-lb-open-tab href="#" target="_blank" rel="noopener noreferrer">Open in New Tab</a>' +
            '<a class="ui-xray-btn" data-lb-download href="#" download>Download</a>' +
            '<button type="button" class="ui-xray-btn ui-xray-btn-close" data-ui-modal-close title="Close radiograph viewer (Esc)" aria-label="Close radiograph viewer">&times; Close</button>' +
          '</div>' +
          '<div class="ui-xray-controls" data-lb-image-controls>' +
            '<div class="ui-xray-ctrl-group">' +
              '<button type="button" class="ui-xray-btn" data-lb-action="zoom-out" title="Zoom out (-)" aria-label="Zoom out (-)">-</button>' +
              '<span class="ui-xray-zoom-readout tabular-nums" data-lb-zoom-val>100%</span>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="zoom-fit" title="Fit image to screen" aria-label="Fit image to screen">Fit</button>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="zoom-native" title="1:1 native pixel resolution (1)" aria-label="1:1 native pixel resolution (1)">1:1</button>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="zoom-in" title="Zoom in (+)" aria-label="Zoom in (+)">+</button>' +
            '</div>' +
            '<div class="ui-xray-ctrl-group">' +
              '<button type="button" class="ui-xray-btn" data-lb-action="rotate" title="Rotate 90 degrees clockwise (R)" aria-label="Rotate 90 degrees clockwise (R)">Rotate 90&deg;</button>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="flip-h" aria-pressed="false" title="Flip horizontally (H)" aria-label="Flip radiograph horizontally (H)">Flip</button>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="invert" aria-pressed="false" title="Invert radiograph grayscale (I)" aria-label="Invert radiograph grayscale (I)">Invert</button>' +
              '<button type="button" class="ui-xray-btn" data-lb-action="reset" title="Reset view (0)" aria-label="Reset view (0)">Reset</button>' +
              '<button type="button" class="ui-xray-btn ui-xray-mobile-adjust-btn" data-lb-action="toggle-adjustments" aria-expanded="false" aria-controls="uiXraySliders" title="Toggle brightness and contrast sliders" aria-label="Toggle brightness and contrast adjustments">Adjust</button>' +
            '</div>' +
            '<div id="uiXraySliders" class="ui-xray-ctrl-group ui-xray-sliders">' +
              '<label class="ui-xray-slider-label" for="uiXrayBrightness"><span>Brightness</span><input id="uiXrayBrightness" type="range" min="50" max="200" step="5" value="100" data-lb-brightness><span class="tabular-nums" data-lb-brightness-val>100%</span></label>' +
              '<label class="ui-xray-slider-label" for="uiXrayContrast"><span>Contrast</span><input id="uiXrayContrast" type="range" min="50" max="250" step="5" value="100" data-lb-contrast><span class="tabular-nums" data-lb-contrast-val>100%</span></label>' +
            '</div>' +
          '</div>' +
        '</header>' +
        '<div class="ui-xray-pdf-bar" data-lb-pdf-bar style="display:none;">' +
          '<span class="ui-xray-pdf-hint">Clinical PDF preview</span>' +
          '<div class="ui-xray-pdf-bar-actions" style="display:none;">' +
            '<a class="ui-xray-btn ui-xray-btn-accent" data-lb-pdf-newtab href="#" target="_blank" rel="noopener noreferrer">Open in New Tab</a>' +
            '<a class="ui-xray-btn" data-lb-pdf-download href="#" download>Download PDF</a>' +
          '</div>' +
        '</div>' +
        '<div class="ui-xray-stage" data-lb-stage></div>' +
        '<div class="ui-xray-notes-bar" data-lb-notes style="display:none;"></div>' +
        '<div class="ui-xray-strip" data-lb-strip role="navigation" aria-label="Radiograph gallery thumbnails"></div>' +
        '<div class="sr-only" aria-live="polite" data-lb-live></div>' +
      '</div>');

    document.body.appendChild(lb);
    xrayLightboxEl = lb;

    var stage = lb.querySelector('[data-lb-stage]');
    var brightnessEl = lb.querySelector('[data-lb-brightness]');
    var contrastEl = lb.querySelector('[data-lb-contrast]');

    lb.addEventListener('click', function (e) {
      var actBtn = e.target && e.target.closest ? e.target.closest('[data-lb-action]') : null;
      if (actBtn) {
        var act = actBtn.getAttribute('data-lb-action');
        if (act === 'prev') viewerStep(-1);
        else if (act === 'next') viewerStep(1);
        else if (act === 'zoom-in') viewerSetZoom(xrayViewerState.zoom + (xrayViewerState.zoom < 1 ? 0.15 : 0.25));
        else if (act === 'zoom-out') viewerSetZoom(xrayViewerState.zoom - (xrayViewerState.zoom <= 1 ? 0.15 : 0.25));
        else if (act === 'zoom-fit') {
          xrayViewerState.fitZoom = computeViewerFitZoom();
          xrayViewerState.zoom = xrayViewerState.fitZoom;
          xrayViewerState.panX = 0;
          xrayViewerState.panY = 0;
          applyViewerTransform();
          announceViewerState('Fit to screen (' + Math.round(xrayViewerState.zoom * 100) + '%).');
        } else if (act === 'zoom-native') {
          xrayViewerState.zoom = 1;
          xrayViewerState.panX = 0;
          xrayViewerState.panY = 0;
          applyViewerTransform();
          announceViewerState('Native 1:1 pixel resolution (100%).');
        } else if (act === 'rotate') { xrayViewerState.rotation = (xrayViewerState.rotation + 90) % 360; applyViewerTransform(); announceViewerState('Rotated ' + xrayViewerState.rotation + ' degrees.'); }
        else if (act === 'flip-h') { xrayViewerState.flipH = !xrayViewerState.flipH; applyViewerTransform(); announceViewerState('Horizontal flip ' + (xrayViewerState.flipH ? 'on' : 'off') + '.'); }
        else if (act === 'invert') { xrayViewerState.invert = !xrayViewerState.invert; applyViewerTransform(); announceViewerState('Grayscale invert ' + (xrayViewerState.invert ? 'on' : 'off') + '.'); }
        else if (act === 'reset') viewerResetTransforms();
        else if (act === 'toggle-adjustments') {
          var slidersEl = lb.querySelector('#uiXraySliders');
          var nextOpen = slidersEl ? !slidersEl.classList.contains('is-open') : false;
          if (slidersEl) slidersEl.classList.toggle('is-open', nextOpen);
          actBtn.classList.toggle('is-active', nextOpen);
          actBtn.setAttribute('aria-expanded', nextOpen ? 'true' : 'false');
          announceViewerState('Image adjustments ' + (nextOpen ? 'shown' : 'hidden') + '.');
        }
        return;
      }

      var stripBtn = e.target && e.target.closest ? e.target.closest('[data-lb-index]') : null;
      if (stripBtn) {
        var idx = parseInt(stripBtn.getAttribute('data-lb-index') || '0', 10);
        if (Number.isFinite(idx) && idx >= 0 && idx < xrayViewerState.items.length) {
          xrayViewerState.index = idx;
          viewerResetTransforms(true);
          renderViewerCurrentItem();
        }
      }
    });

    if (brightnessEl) {
      brightnessEl.addEventListener('input', function () {
        xrayViewerState.brightness = Math.max(50, Math.min(200, Number(brightnessEl.value) || 100));
        applyViewerTransform();
      });
    }
    if (contrastEl) {
      contrastEl.addEventListener('input', function () {
        xrayViewerState.contrast = Math.max(50, Math.min(250, Number(contrastEl.value) || 100));
        applyViewerTransform();
      });
    }

    if (stage) {
      stage.addEventListener('wheel', function (e) {
        var cur = xrayViewerState.items[xrayViewerState.index];
        if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
        e.preventDefault();
        var delta = e.deltaY < 0 ? 0.2 : -0.2;
        viewerSetZoom(xrayViewerState.zoom + delta);
      }, { passive: false });

      stage.addEventListener('dblclick', function () {
        var cur = xrayViewerState.items[xrayViewerState.index];
        if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
        var fitZ = computeViewerFitZoom();
        if (Math.abs(xrayViewerState.zoom - fitZ) < 0.08) {
          viewerSetZoom(fitZ < 0.92 ? 1 : 2);
        } else {
          xrayViewerState.fitZoom = fitZ;
          xrayViewerState.zoom = fitZ;
          xrayViewerState.panX = 0;
          xrayViewerState.panY = 0;
          applyViewerTransform();
        }
      });

      stage.addEventListener('pointerdown', function (e) {
        var cur = xrayViewerState.items[xrayViewerState.index];
        if (!cur || isPdfItem(cur) || !cur.contentUrl) return;
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        xrayViewerState.dragging = true;
        xrayViewerState.activePointerId = e.pointerId;
        xrayViewerState.dragStartX = e.clientX;
        xrayViewerState.dragStartY = e.clientY;
        xrayViewerState.panStartX = xrayViewerState.panX;
        xrayViewerState.panStartY = xrayViewerState.panY;
        stage.classList.add('is-panning');
        try { stage.setPointerCapture(e.pointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
      });

      stage.addEventListener('pointermove', function (e) {
        if (!xrayViewerState.dragging) return;
        if (xrayViewerState.activePointerId !== null && e.pointerId !== xrayViewerState.activePointerId) return;
        xrayViewerState.panX = xrayViewerState.panStartX + (e.clientX - xrayViewerState.dragStartX);
        xrayViewerState.panY = xrayViewerState.panStartY + (e.clientY - xrayViewerState.dragStartY);
        applyViewerTransform();
      });

      var endPan = function (e) {
        if (!xrayViewerState.dragging) return;
        xrayViewerState.dragging = false;
        stage.classList.remove('is-panning');
        if (xrayViewerState.activePointerId !== null) {
          try { stage.releasePointerCapture(xrayViewerState.activePointerId); } catch (_e) { recordUiWarning('nonfatal', _e); }
          xrayViewerState.activePointerId = null;
        }
      };
      stage.addEventListener('pointerup', endPan);
      stage.addEventListener('pointercancel', endPan);
    }

    document.addEventListener('keydown', function (e) {
      if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
      if (xrayLightboxEl.classList.contains('ui-modal-underlay')) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      var active = document.activeElement;
      var tag = active && active.tagName ? active.tagName.toLowerCase() : '';
      var isRange = tag === 'input' && String(active.type || '').toLowerCase() === 'range';
      if (tag === 'textarea' || tag === 'select' || (tag === 'input' && !isRange)) return;

      var cur = xrayViewerState.items[xrayViewerState.index];
      var imgMode = cur && !isPdfItem(cur) && Boolean(cur.contentUrl);

      if (e.key === 'ArrowLeft' && !isRange) {
        if (xrayViewerState.items.length > 1) {
          e.preventDefault();
          viewerStep(-1);
        }
      } else if (e.key === 'ArrowRight' && !isRange) {
        if (xrayViewerState.items.length > 1) {
          e.preventDefault();
          viewerStep(1);
        }
      } else if (imgMode && (e.key === '+' || e.key === '=')) {
        e.preventDefault();
        viewerSetZoom(xrayViewerState.zoom + 0.25);
      } else if (imgMode && (e.key === '-' || e.key === '_')) {
        e.preventDefault();
        viewerSetZoom(xrayViewerState.zoom - 0.25);
      } else if (imgMode && e.key === '1') {
        e.preventDefault();
        xrayViewerState.zoom = 1;
        xrayViewerState.panX = 0;
        xrayViewerState.panY = 0;
        applyViewerTransform();
        announceViewerState('Native 1:1 pixel resolution (100%).');
      } else if (imgMode && e.key === '0') {
        e.preventDefault();
        viewerResetTransforms();
      } else if (imgMode && (e.key === 'r' || e.key === 'R')) {
        e.preventDefault();
        xrayViewerState.rotation = (xrayViewerState.rotation + 90) % 360;
        applyViewerTransform();
        announceViewerState('Rotated ' + xrayViewerState.rotation + ' degrees.');
      } else if (imgMode && (e.key === 'h' || e.key === 'H')) {
        e.preventDefault();
        xrayViewerState.flipH = !xrayViewerState.flipH;
        applyViewerTransform();
        announceViewerState('Horizontal flip ' + (xrayViewerState.flipH ? 'on' : 'off') + '.');
      } else if (imgMode && (e.key === 'i' || e.key === 'I')) {
        e.preventDefault();
        xrayViewerState.invert = !xrayViewerState.invert;
        applyViewerTransform();
        announceViewerState('Grayscale invert ' + (xrayViewerState.invert ? 'on' : 'off') + '.');
      }
    });

    var resizeTimer = 0;
    function handleViewerResize() {
      if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
      var curItem = xrayViewerState.items[xrayViewerState.index];
      if (!curItem || isPdfItem(curItem) || !curItem.contentUrl) return;
      if (!xrayViewerState.naturalWidth || !xrayViewerState.naturalHeight) return;
      var prevFit = xrayViewerState.fitZoom || 1;
      var wasAtFit = Math.abs(xrayViewerState.zoom - prevFit) < 0.02;
      var nextFit = computeViewerFitZoom();
      xrayViewerState.fitZoom = nextFit;
      if (wasAtFit) {
        xrayViewerState.zoom = nextFit;
        xrayViewerState.panX = 0;
        xrayViewerState.panY = 0;
        applyViewerTransform();
      }
    }
    window.addEventListener('resize', function () {
      if (!xrayLightboxEl || !xrayLightboxEl.classList.contains('is-open')) return;
      if (resizeTimer) clearTimeout(resizeTimer);
      resizeTimer = setTimeout(function () {
        resizeTimer = 0;
        handleViewerResize();
      }, 100);
    });

    return lb;
  }

  function announceViewerState(msg) {
    if (!xrayLightboxEl) return;
    var live = xrayLightboxEl.querySelector('[data-lb-live]');
    if (live) live.textContent = msg || '';
  }

  function computeViewerFitZoom() {
    if (!xrayLightboxEl || !xrayViewerState.naturalWidth || !xrayViewerState.naturalHeight) return 1;
    var stage = xrayLightboxEl.querySelector('[data-lb-stage]');
    if (!stage) return 1;
    var stageW = stage.clientWidth || 0;
    var stageH = stage.clientHeight || 0;
    if (!stageW || !stageH) return 1;
    var swapped = (xrayViewerState.rotation % 180) !== 0;
    var effW = swapped ? xrayViewerState.naturalHeight : xrayViewerState.naturalWidth;
    var effH = swapped ? xrayViewerState.naturalWidth : xrayViewerState.naturalHeight;
    if (!effW || !effH) return 1;
    var ratio = Math.min(1, (stageW * 0.94) / effW, (stageH * 0.94) / effH);
    return Math.max(0.1, Math.round(ratio * 1000) / 1000);
  }

  function viewerSetZoom(nextZoom) {
    var clamped = Math.max(0.1, Math.min(6.0, Math.round(Number(nextZoom || 1) * 100) / 100));
    xrayViewerState.zoom = clamped;
    applyViewerTransform();
    announceViewerState('Zoom ' + Math.round(clamped * 100) + '%.');
  }

  function viewerResetTransforms(silent) {
    xrayViewerState.panX = 0;
    xrayViewerState.panY = 0;
    xrayViewerState.rotation = 0;
    xrayViewerState.flipH = false;
    xrayViewerState.invert = false;
    xrayViewerState.brightness = 100;
    xrayViewerState.contrast = 100;
    xrayViewerState.fitZoom = computeViewerFitZoom();
    xrayViewerState.zoom = xrayViewerState.fitZoom;
    applyViewerTransform();
    if (!silent) announceViewerState('View reset.');
  }

  function viewerStep(delta) {
    var len = xrayViewerState.items.length;
    if (len <= 1) return;
    xrayViewerState.index = (xrayViewerState.index + delta + len) % len;
    viewerResetTransforms(true);
    renderViewerCurrentItem();
  }

  function applyViewerTransform() {
    if (!xrayLightboxEl) return;
    var img = xrayLightboxEl.querySelector('.ui-xray-stage-img');
    if (img) {
      img.style.transform =
        'translate(' + xrayViewerState.panX + 'px, ' + xrayViewerState.panY + 'px) ' +
        'scale(' + xrayViewerState.zoom + ') ' +
        (xrayViewerState.flipH ? 'scaleX(-1) ' : '') +
        'rotate(' + xrayViewerState.rotation + 'deg)';
      img.style.filter =
        'brightness(' + xrayViewerState.brightness + '%) ' +
        'contrast(' + xrayViewerState.contrast + '%)' +
        (xrayViewerState.invert ? ' grayscale(100%) invert(100%)' : '');
    }
    var zoomVal = xrayLightboxEl.querySelector('[data-lb-zoom-val]');
    if (zoomVal) zoomVal.textContent = Math.round(xrayViewerState.zoom * 100) + '%';
    var nativeBtn = xrayLightboxEl.querySelector('[data-lb-action="zoom-native"]');
    if (nativeBtn) {
      var isNativeZoom = Math.abs(xrayViewerState.zoom - 1) < 0.02;
      nativeBtn.classList.toggle('is-active', isNativeZoom);
      nativeBtn.setAttribute('aria-pressed', isNativeZoom ? 'true' : 'false');
    }
    var flipBtn = xrayLightboxEl.querySelector('[data-lb-action="flip-h"]');
    if (flipBtn) {
      flipBtn.setAttribute('aria-pressed', xrayViewerState.flipH ? 'true' : 'false');
      flipBtn.classList.toggle('is-active', xrayViewerState.flipH);
    }
    var invBtn = xrayLightboxEl.querySelector('[data-lb-action="invert"]');
    if (invBtn) {
      invBtn.setAttribute('aria-pressed', xrayViewerState.invert ? 'true' : 'false');
      invBtn.classList.toggle('is-active', xrayViewerState.invert);
    }
    var brEl = xrayLightboxEl.querySelector('[data-lb-brightness]');
    var brVal = xrayLightboxEl.querySelector('[data-lb-brightness-val]');
    if (brEl && Number(brEl.value) !== xrayViewerState.brightness) brEl.value = String(xrayViewerState.brightness);
    if (brVal) brVal.textContent = xrayViewerState.brightness + '%';
    var ctEl = xrayLightboxEl.querySelector('[data-lb-contrast]');
    var ctVal = xrayLightboxEl.querySelector('[data-lb-contrast-val]');
    if (ctEl && Number(ctEl.value) !== xrayViewerState.contrast) ctEl.value = String(xrayViewerState.contrast);
    if (ctVal) ctVal.textContent = xrayViewerState.contrast + '%';
  }

  function renderViewerStrip() {
    if (!xrayLightboxEl) return;
    var strip = xrayLightboxEl.querySelector('[data-lb-strip]');
    if (!strip) return;
    var items = xrayViewerState.items;
    if (!items.length) {
      uiSwapHtml(strip, '');
      strip.style.display = 'none';
      return;
    }
    strip.style.display = 'flex';
    uiSwapHtml(strip, items.map(function (it, idx) {
      var active = idx === xrayViewerState.index;
      var pdf = isPdfItem(it);
      var thumb = it.thumbUrl || (!pdf ? it.contentUrl : '');
      var label = escHtml(it.title || it.fileName || ('File ' + (idx + 1)));
      var tooth = it.tooth ? ('<span class="ui-xray-strip-tooth tabular-nums">#' + escHtml(it.tooth) + '</span>') : '';
      var mediaHtml = (thumb && !pdf)
        ? '<img src="' + escHtml(thumb) + '" alt="" class="ui-xray-strip-img">'
        : '<span class="ui-xray-strip-icon" aria-hidden="true">' + (pdf ? 'PDF' : 'REF') + '</span>';
      return '<button type="button" class="ui-xray-strip-item' + (active ? ' is-active' : '') + '" data-lb-index="' + idx + '"' + (active ? ' aria-current="true"' : '') + '>' +
        mediaHtml +
        '<span class="ui-xray-strip-meta"><span class="ui-xray-strip-title">' + label + '</span>' + tooth + '</span>' +
      '</button>';
    }).join(''));
    var activeBtn = strip.querySelector('.ui-xray-strip-item.is-active');
    if (activeBtn && typeof activeBtn.scrollIntoView === 'function') {
      try { activeBtn.scrollIntoView({ block: 'nearest', inline: 'center' }); } catch (_e) { recordUiWarning('nonfatal', _e); }
    }
  }

  function renderViewerCurrentItem() {
    var lb = ensureXrayLightbox();
    var item = xrayViewerState.items[xrayViewerState.index];
    if (!item) return;

    var title = item.title || item.fileName || 'Radiograph';
    var titleEl = lb.querySelector('#uiXrayLightboxTitle');
    if (titleEl) titleEl.textContent = title;

    var catEl = lb.querySelector('[data-lb-cat]');
    var pdf = isPdfItem(item);
    var catLabel = item.category || (pdf ? 'PDF' : 'Radiograph');
    if (catEl) {
      catEl.textContent = catLabel;
      catEl.style.display = catLabel ? 'inline-flex' : 'none';
    }

    var toothEl = lb.querySelector('[data-lb-tooth]');
    if (toothEl) {
      toothEl.textContent = item.tooth ? ('Tooth #' + item.tooth) : '';
      toothEl.style.display = item.tooth ? 'inline-flex' : 'none';
    }

    var metaEl = lb.querySelector('[data-lb-meta]');
    if (metaEl) {
      var parts = [];
      if (item.date) parts.push(formatDisplayDateShort(item.date));
      if (Number(item.sizeBytes || 0) > 0) parts.push(formatFileSize(item.sizeBytes));
      metaEl.textContent = parts.join(' \u00B7 ');
      metaEl.style.display = parts.length ? 'inline-flex' : 'none';
    }

    var counterEl = lb.querySelector('[data-lb-counter]');
    if (counterEl) {
      counterEl.textContent = (xrayViewerState.index + 1) + ' / ' + xrayViewerState.items.length;
    }

    var prevBtn = lb.querySelector('[data-lb-action="prev"]');
    var nextBtn = lb.querySelector('[data-lb-action="next"]');
    var multi = xrayViewerState.items.length > 1;
    if (prevBtn) prevBtn.disabled = !multi;
    if (nextBtn) nextBtn.disabled = !multi;

    var contentUrl = item.contentUrl || '';
    var downloadUrl = item.downloadUrl || (contentUrl ? (contentUrl + (contentUrl.indexOf('?') === -1 ? '?download=1' : '&download=1')) : '');

    var openTabEl = lb.querySelector('[data-lb-open-tab]');
    var dlEl = lb.querySelector('[data-lb-download]');
    if (openTabEl) {
      openTabEl.style.display = contentUrl ? 'inline-flex' : 'none';
      if (contentUrl) openTabEl.setAttribute('href', contentUrl);
    }
    if (dlEl) {
      dlEl.style.display = downloadUrl ? 'inline-flex' : 'none';
      if (downloadUrl) dlEl.setAttribute('href', downloadUrl);
    }

    var imgControls = lb.querySelector('[data-lb-image-controls]');
    var pdfBar = lb.querySelector('[data-lb-pdf-bar]');
    var stage = lb.querySelector('[data-lb-stage]');
    var notesEl = lb.querySelector('[data-lb-notes]');

    if (notesEl) {
      if (item.notes) {
        notesEl.textContent = 'Notes: ' + item.notes;
        notesEl.style.display = 'block';
      } else {
        notesEl.textContent = '';
        notesEl.style.display = 'none';
      }
    }

    if (!contentUrl) {
      if (imgControls) imgControls.style.display = 'none';
      if (pdfBar) pdfBar.style.display = 'none';
      if (stage) {
        uiSwapHtml(stage, '<div class="ui-xray-empty-stage"><strong>Reference Entry Only</strong><p>' +
          escHtml(item.fileName || title) + ' has no binary image or PDF attached.</p></div>');
      }
    } else if (pdf) {
      if (imgControls) imgControls.style.display = 'none';
      if (pdfBar) {
        pdfBar.style.display = 'flex';
        var pActions = pdfBar.querySelector('.ui-xray-pdf-bar-actions');
        if (pActions) pActions.style.display = 'none';
        var pNewTab = pdfBar.querySelector('[data-lb-pdf-newtab]');
        var pDl = pdfBar.querySelector('[data-lb-pdf-download]');
        if (pNewTab) pNewTab.setAttribute('href', contentUrl);
        if (pDl) pDl.setAttribute('href', downloadUrl);
      }
      if (stage) {
        uiSwapHtml(stage, '<iframe class="ui-xray-pdf-frame" src="' + escHtml(contentUrl) + '" title="' + escHtml(title) + '"></iframe>');
      }
    } else {
      if (imgControls) imgControls.style.display = 'flex';
      if (pdfBar) pdfBar.style.display = 'none';
      xrayViewerState.naturalWidth = 0;
      xrayViewerState.naturalHeight = 0;
      xrayViewerState.fitZoom = 1;
      if (stage) {
        uiSwapHtml(stage, 
          '<div class="ui-xray-loading" data-lb-loading>Loading full-resolution radiograph...</div>' +
          '<img class="ui-xray-stage-img" src="' + escHtml(contentUrl) + '" alt="' + escHtml(title) + '" draggable="false" decoding="sync">');
        var stageImg = stage.querySelector('.ui-xray-stage-img');
        var loadingEl = stage.querySelector('[data-lb-loading]');
        if (stageImg) {
          var handleLoaded = function () {
            if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl);
            var natW = stageImg.naturalWidth || 0;
            var natH = stageImg.naturalHeight || 0;
            if (natW > 0 && natH > 0) {
              xrayViewerState.naturalWidth = natW;
              xrayViewerState.naturalHeight = natH;
              stageImg.style.width = natW + 'px';
              stageImg.style.height = natH + 'px';
              stageImg.classList.add('is-native');
              var fitZ = computeViewerFitZoom();
              xrayViewerState.fitZoom = fitZ;
              xrayViewerState.zoom = fitZ;
              if (metaEl) {
                var baseParts = [];
                if (item.date) baseParts.push(formatDisplayDateShort(item.date));
                if (Number(item.sizeBytes || 0) > 0) baseParts.push(formatFileSize(item.sizeBytes));
                baseParts.push(natW + ' \u00D7 ' + natH + ' px');
                metaEl.textContent = baseParts.join(' \u00B7 ');
                metaEl.style.display = 'inline-flex';
              }
            }
            applyViewerTransform();
          };
          stageImg.addEventListener('load', handleLoaded);
          stageImg.addEventListener('error', function () {
            if (loadingEl && loadingEl.parentNode) loadingEl.parentNode.removeChild(loadingEl);
            uiSwapHtml(stage, '<div class="ui-xray-empty-stage"><strong>Unable to load image</strong><p>Use Download or Open in New Tab to inspect the file.</p></div>');
          });
          if (stageImg.complete && stageImg.naturalWidth > 0) {
            handleLoaded();
          }
        }
      }
      applyViewerTransform();
    }

    renderViewerStrip();
    announceViewerState(title + (item.tooth ? (', tooth ' + item.tooth) : '') + ', item ' + (xrayViewerState.index + 1) + ' of ' + xrayViewerState.items.length);
  }

  function openXrayViewer(items, startId, openerEl) {
    var list = Array.isArray(items) ? items.filter(Boolean) : (items ? [items] : []);
    if (!list.length) return;
    var lb = ensureXrayLightbox();
    var startIdx = 0;
    if (startId !== undefined && startId !== null && String(startId) !== '') {
      var sid = String(startId);
      for (var i = 0; i < list.length; i++) {
        if (String(list[i].id || '') === sid) {
          startIdx = i;
          break;
        }
      }
    }
    xrayViewerState.items = list;
    xrayViewerState.index = startIdx;
    var slidersEl = lb.querySelector('#uiXraySliders');
    var adjustBtn = lb.querySelector('[data-lb-action="toggle-adjustments"]');
    if (slidersEl) slidersEl.classList.remove('is-open');
    if (adjustBtn) {
      adjustBtn.classList.remove('is-active');
      adjustBtn.setAttribute('aria-expanded', 'false');
    }
    viewerResetTransforms(true);

    if (window.uiA11y && typeof window.uiA11y.openModal === 'function') {
      window.uiA11y.openModal(lb, openerEl);
    } else if (typeof window.uiOpenModal === 'function') {
      window.uiOpenModal(lb, openerEl);
    } else {
      lb.setAttribute('data-ui-modal', 'open');
      lb.classList.add('is-open');
      lb.setAttribute('aria-hidden', 'false');
      lb.style.display = 'flex';
    }
    renderViewerCurrentItem();
    if (typeof window.requestAnimationFrame === 'function') {
      window.requestAnimationFrame(function () {
        if (xrayViewerState.naturalWidth > 0) {
          var fitZ = computeViewerFitZoom();
          xrayViewerState.fitZoom = fitZ;
          xrayViewerState.zoom = fitZ;
          applyViewerTransform();
        }
      });
    }
  }

  function closeXrayViewer() {
    if (!xrayLightboxEl) return;
    if (window.uiA11y && typeof window.uiA11y.closeModal === 'function') {
      window.uiA11y.closeModal(xrayLightboxEl);
    } else if (typeof window.uiCloseModal === 'function') {
      window.uiCloseModal(xrayLightboxEl);
    } else {
      xrayLightboxEl.setAttribute('data-ui-modal', 'closed');
      xrayLightboxEl.classList.remove('is-open');
      xrayLightboxEl.setAttribute('aria-hidden', 'true');
      xrayLightboxEl.style.display = 'none';
    }
  }

  function extractFileItemFromEl(el) {
    if (!el) return null;
    var host = el.closest ? (el.closest('[data-file-id]') || el) : el;
    var getAttr = function (name) {
      return el.getAttribute(name) || (host && host.getAttribute(name)) || '';
    };
    var id = getAttr('data-file-id') || getAttr('data-id');
    var contentUrl = getAttr('data-content-url');
    if (!contentUrl && id && getAttr('data-has-binary') !== '0' && getAttr('data-is-legacy') !== '1') {
      contentUrl = '/api/files/' + encodeURIComponent(id) + '/content';
    }
    var thumbUrl = getAttr('data-thumb-url') || (id && getAttr('data-has-thumb') === '1' ? ('/api/files/' + encodeURIComponent(id) + '/thumb') : contentUrl);
    var downloadUrl = getAttr('data-download-url') || (contentUrl ? (contentUrl + (contentUrl.indexOf('?') === -1 ? '?download=1' : '&download=1')) : '');
    return {
      id: id,
      title: getAttr('data-title') || getAttr('data-file-name') || 'Clinical File',
      fileName: getAttr('data-file-name'),
      category: getAttr('data-category'),
      tooth: getAttr('data-tooth'),
      mimeType: getAttr('data-mime-type'),
      sizeBytes: Number(getAttr('data-size-bytes') || 0) || 0,
      contentUrl: contentUrl,
      thumbUrl: thumbUrl,
      downloadUrl: downloadUrl,
      date: getAttr('data-date'),
      notes: getAttr('data-notes')
    };
  }

  function wireXrayAndFileDelegation() {
    initAllUploaders(document);
    document.addEventListener('htmx:afterSwap', function (ev) {
      initAllUploaders((ev && ev.detail && ev.detail.target) || document);
    });
    if (window.MutationObserver && document.body) {
      var r2Raf = 0;
      new window.MutationObserver(function () {
        if (r2Raf) return;
        r2Raf = window.requestAnimationFrame(function () {
          r2Raf = 0;
          if (document.querySelector('[data-r2-uploader]:not([data-r2-uploader-bound="1"])')) {
            initAllUploaders(document);
          }
        });
      }).observe(document.body, { childList: true, subtree: true });
    }

    document.addEventListener('click', function (e) {
      var openHit = e.target && e.target.closest ? e.target.closest('.js-xray-open, [data-xray-open]') : null;
      if (openHit) {
        e.preventDefault();
        var clickedItem = extractFileItemFromEl(openHit);
        if (!clickedItem) return;

        var galleryScope = openHit.closest('.ui-xray-grid, [data-r2-gallery], .ui-lab-file-picker-grid, .ui-lab-allotted-files, table, #pdActionModalBody');
        var items = [];
        var seenIds = Object.create(null);
        if (galleryScope) {
          galleryScope.querySelectorAll('.js-xray-open, [data-xray-open]').forEach(function (node) {
            var it = extractFileItemFromEl(node);
            if (!it) return;
            var key = it.id ? ('id:' + it.id) : ('url:' + it.contentUrl + ':' + it.title);
            if (seenIds[key]) return;
            seenIds[key] = true;
            items.push(it);
          });
        }
        if (!items.length) items = [clickedItem];
        openXrayViewer(items, clickedItem.id, openHit);
        return;
      }

      var delHit = e.target && e.target.closest ? e.target.closest('.js-file-delete, [data-file-delete]') : null;
      if (delHit) {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (delHit.disabled) return;
        var host = delHit.closest ? (delHit.closest('[data-file-id]') || delHit) : delHit;
        var fileId = delHit.getAttribute('data-file-id') || (host && host.getAttribute('data-file-id')) || delHit.getAttribute('data-id') || '';
        if (!fileId) return;
        var fileTitle = delHit.getAttribute('data-file-title') || delHit.getAttribute('data-title') || (host && host.getAttribute('data-title')) || 'this file';
        var deleteUrl = delHit.getAttribute('data-delete-url') || ('/api/files/' + encodeURIComponent(fileId) + '/delete');
        var patientId = delHit.getAttribute('data-patient-id') || (host && host.getAttribute('data-patient-id')) || resolveChartPatientId();

        var runFileDelete = function () {
          delHit.disabled = true;
          delHit.setAttribute('aria-busy', 'true');
          window.fetch(deleteUrl, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
            credentials: 'same-origin',
            cache: 'no-store',
            body: JSON.stringify({ fileId: fileId, id: fileId })
          }).then(function (r) {
            return parseJsonResponse(r, 'Could not delete file.').catch(function () { return {}; }).then(function (d) {
              return { ok: r.ok, status: r.status, data: d };
            });
          }).then(function (res) {
            if (!res.ok || (res.data && res.data.ok === false)) {
              var err = new Error((res.data && res.data.error) || ('Could not delete file (HTTP ' + res.status + ').'));
              err.status = res.status || 400;
              throw err;
            }
            var card = delHit.closest('.ui-xray-card, [data-file-row], tr[data-file-id], .ui-lab-file-chip, tr');
            var parentGallery = card ? card.parentElement : null;
            var modalPanel = delHit.closest('.ui-clinical-modal-panel, #pdActionModalBody');
            if (card && card.parentNode) card.parentNode.removeChild(card);
            if (parentGallery && parentGallery.hasAttribute('data-r2-gallery') && !parentGallery.querySelector('.ui-xray-card')) {
              uiSwapHtml(parentGallery, '<div class="ui-empty-state py-4"><p class="ui-empty-state-title mb-1">No files uploaded yet</p><p class="ui-empty-state-desc mb-0">Upload IOPA X-rays, OPGs, intraoral photos, or PDF lab reports above.</p></div>');
            }
            var msg = (res.data && res.data.message) || 'File deleted.';
            if (res.data) updateR2QuotaPills(res.data);
            showToast(msg, 'success');
            if (modalPanel) {
              var panelForm = modalPanel.querySelector('form');
              if (panelForm) {
                try {
                  panelForm.dispatchEvent(new CustomEvent('ui:clinical-saved', { bubbles: true, detail: { actionUrl: deleteUrl, message: msg, data: res.data } }));
                } catch (_e) { recordUiWarning('nonfatal', _e); }
              }
            }
            try {
              document.dispatchEvent(new CustomEvent('dentagram:files-updated', {
                detail: { fileId: fileId, patientId: patientId, items: res.data && res.data.items, action: 'delete' }
              }));
            } catch (_e) { recordUiWarning('nonfatal', _e); }
            notifyDataChanged('patient');
          }).catch(function (err) {
            var emsg = formatFriendlyError(err, 'Could not delete file.');
            showToast(emsg, 'error');
            if (document.contains(delHit)) {
              delHit.disabled = false;
              delHit.removeAttribute('aria-busy');
            }
          });
        };

        openConfirmModal({
          title: 'Delete Clinical File',
          message: 'Permanently delete "' + fileTitle + '"? This removes the file from clinic storage and unlinks it from any lab orders.',
          confirmLabel: 'Delete File',
          cancelLabel: 'Cancel',
          danger: true
        }).then(function (ok) {
          if (ok) runFileDelete();
        });
      }
    }, true);
  }

  window.dentagramFileUploader = {
    initAll: initAllUploaders,
    initOne: initUploaderContainer,
    validateFile: validateUploadFile,
    generateThumbnail: generateImageThumbnail,
    formatFileSize: formatFileSize
  };
  window.dentagramXrayViewer = {
    open: openXrayViewer,
    close: closeXrayViewer,
    next: function () { viewerStep(1); },
    prev: function () { viewerStep(-1); },
    resetView: function () { viewerResetTransforms(false); },
    isOpen: function () { return Boolean(xrayLightboxEl && xrayLightboxEl.classList.contains('is-open')); }
  };

  function wireUnifiedClinicalWorkspaces() {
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

    function openPrintWindow(title, bodyHtml) {
      var w = window.open('', '_blank', 'width=760,height=680');
      if (!w) {
        window.print();
        return;
      }
      var docName = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'Dentagram Dental Clinic';
      w.document.open();
      w.document.write(
        '<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><title>' + escHtml(title) + '</title>' +
        '<style>body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#12211F;margin:24px;line-height:1.45;}' +
        'h1{font-size:20px;margin:0 0 4px;}h2{font-size:15px;margin:16px 0 8px;}' +
        '.meta{font-size:13px;color:#4a5c59;margin-bottom:16px;padding-bottom:10px;border-bottom:1px solid #d5e0de;}' +
        'table{width:100%;border-collapse:collapse;margin:12px 0;}th,td{border:1px solid #d5e0de;padding:8px 10px;text-align:left;font-size:13px;}' +
        'th{background:#f0f7f6;}.tot{font-weight:700;font-size:15px;}.foot{margin-top:28px;font-size:12px;color:#556663;display:flex;justify-content:space-between;}</style>' +
        '</head><body><h1>' + escHtml(docName) + '</h1>' + bodyHtml +
        '<div class="foot"><span>Generated via Dentagram</span><span>Authorized Signature</span></div>' +
        '</body></html>'
      );
      w.document.close();
      setTimeout(function () { try { w.focus(); w.print(); } catch (_e) { recordUiWarning('nonfatal', _e); } }, 180);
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
        var rowsHtml = '';
        rxWs.querySelectorAll('table tbody tr').forEach(function (tr) {
          var tds = tr.querySelectorAll('td');
          if (tds.length >= 4) {
            rowsHtml += '<tr><td>' + escHtml(tds[0].textContent.trim()) + '</td><td>' + escHtml(tds[1].textContent.trim()) + '</td><td>' + escHtml(tds[2].textContent.trim()) + '</td><td>' + escHtml(tds[3].textContent.trim()) + '</td></tr>';
          }
        });
        if (!rowsHtml) { showToast('Add at least one prescription before printing.', 'error'); return; }
        openPrintWindow('Prescription (Rx) — ' + pNameRx,
          '<div class="meta"><strong>Prescription (Rx)</strong> &middot; Date: ' + escHtml(new Date().toLocaleDateString('en-IN')) + '<br>Patient: <strong>' + escHtml(pNameRx) + '</strong></div>' +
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
            '<div class="p-2 rounded border" style="background:var(--ui-surface-subtle);"><div class="small font-weight-bold mb-2">Edit Payment</div>' +
            '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Amount</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-amt" value="' + escHtml(cbEditPay.getAttribute('data-amount') || '0') + '"></div>' +
            '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Mode</label><select class="form-control form-control-sm js-ep-mode">' + mOpts + '</select></div>' +
            '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Date</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-date" value="' + escHtml(cbEditPay.getAttribute('data-date') || '') + '"></div></div>' +
            '<div class="d-flex justify-content-end" style="gap:6px;"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-ep-save">Save Payment</button></div></div>');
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
            '<div class="p-2 rounded border" style="background:var(--ui-surface-subtle);"><div class="small font-weight-bold mb-2">Edit Invoice</div>' +
            '<div class="form-row"><div class="col-12 col-md-6 mb-2"><label class="small mb-1">Description</label><input type="text" class="form-control form-control-sm js-eb-title" value="' + escHtml(cbEdit.getAttribute('data-bill-title') || '') + '"></div>' +
            '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Total</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-eb-amt" value="' + escHtml(cbEdit.getAttribute('data-bill-amount') || '0') + '"></div>' +
            '<div class="col-12 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-eb-notes" value="' + escHtml(cbEdit.getAttribute('data-bill-notes') || '') + '"></div></div>' +
            '<div class="d-flex justify-content-end" style="gap:6px;"><button type="button" class="btn btn-xs btn-outline-secondary js-ed-cancel">Cancel</button><button type="button" class="btn btn-xs btn-primary js-eb-save">Save Invoice</button></div></div>');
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
            '<div class="p-2 rounded border" style="background:var(--ui-surface-subtle);">' +
              '<div class="small font-weight-bold mb-2">Edit Prescription</div>' +
              '<div class="form-row">' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Medicine *</label><input type="text" class="form-control form-control-sm js-erx-med" value="' + escHtml(cRxEdit.getAttribute('data-rx-medicine') || '') + '" required></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Dosage</label><input type="text" class="form-control form-control-sm tabular-nums js-erx-dose" value="' + escHtml(cRxEdit.getAttribute('data-rx-dosage') || '') + '"></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Duration</label><input type="text" class="form-control form-control-sm js-erx-dur" value="' + escHtml(cRxEdit.getAttribute('data-rx-duration') || '') + '"></div>' +
                '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Instruction</label><input type="text" class="form-control form-control-sm js-erx-inst" value="' + escHtml(cRxEdit.getAttribute('data-rx-instruction') || '') + '"></div>' +
              '</div>' +
              '<div class="d-flex justify-content-end" style="gap:6px;">' +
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
          '<div class="p-2 rounded border" style="background:var(--ui-surface-subtle);">' +
            '<div class="small font-weight-bold mb-2">Edit Procedure</div>' +
            '<div class="form-row">' +
              '<div class="col-12 col-md-6 mb-2"><label class="small mb-1">Procedure *</label><input type="text" class="form-control form-control-sm js-ep-name" value="' + escHtml(procEditBtn.getAttribute('data-proc-name') || '') + '" required></div>' +
              '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Tooth #</label><input type="text" class="form-control form-control-sm tabular-nums js-ep-teeth" value="' + escHtml(procEditBtn.getAttribute('data-proc-teeth') || '') + '"></div>' +
              '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Cost</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-cost" value="' + escHtml(procEditBtn.getAttribute('data-proc-cost') || '0') + '"></div>' +
              '<div class="col-6 col-md-3 mb-2"><label class="small mb-1">Discount</label><input type="number" min="0" step="0.01" class="form-control form-control-sm tabular-nums js-ep-disc" value="' + escHtml(procEditBtn.getAttribute('data-proc-discount') || '0') + '"></div>' +
              '<div class="col-6 col-md-9 mb-2"><label class="small mb-1">Notes</label><input type="text" class="form-control form-control-sm js-ep-notes" value="' + escHtml(procEditBtn.getAttribute('data-proc-notes') || '') + '"></div>' +
            '</div>' +
            '<div class="d-flex justify-content-end" style="gap:6px;">' +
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

  function wireDelegatedActions() {
    if (document.documentElement.dataset.uiDelegatedBound) return;
    document.documentElement.dataset.uiDelegatedBound = '1';
    document.addEventListener('click', function (e) {
      var trackedEl = e.target && e.target.closest ? e.target.closest('[data-ui-event]') : null;
      if (trackedEl) {
        var evName = trackedEl.getAttribute('data-ui-event');
        if (evName) uiTrack(evName);
      }
      var fabSheet = document.getElementById('uiFabSpeedDial');
      var fabBtn = document.getElementById('uiMobileFabBtn');
      var el = e.target && e.target.closest ? e.target.closest('[data-ui-action]') : null;
      if (!el) {
        if (fabSheet && !fabSheet.hidden && (!e.target || !fabSheet.contains(e.target))) {
          fabSheet.hidden = true;
          if (fabBtn) fabBtn.setAttribute('aria-expanded', 'false');
        }
        return;
      }
      var act = el.getAttribute('data-ui-action');
      if (act === 'mobile-fab-toggle') {
        e.preventDefault();
        if (fabSheet) {
          var show = fabSheet.hidden;
          fabSheet.hidden = !show;
          el.setAttribute('aria-expanded', show ? 'true' : 'false');
        }
      } else if (act === 'new-patient') {
        if (fabSheet) { fabSheet.hidden = true; if (fabBtn) fabBtn.setAttribute('aria-expanded', 'false'); }
        e.preventDefault();
        openUnifiedAddPatientModal(el);
      } else if (act === 'quick-book') {
        if (fabSheet) { fabSheet.hidden = true; if (fabBtn) fabBtn.setAttribute('aria-expanded', 'false'); }
        if (window.uiOpenQuickBook) {
          e.preventDefault();
          var opts = {};
          if (el.getAttribute('data-qb-event-id')) opts.eventId = el.getAttribute('data-qb-event-id');
          if (el.getAttribute('data-qb-patient-id')) opts.patientId = el.getAttribute('data-qb-patient-id');
          if (el.getAttribute('data-qb-date')) opts.date = el.getAttribute('data-qb-date');
          if (el.getAttribute('data-qb-time')) opts.time = el.getAttribute('data-qb-time');
          window.uiOpenQuickBook(opts);
        }
      } else if (act === 'toggle-mobile-avatar') {
        var c = document.getElementById('UserdropdownMenuCardMobile');
        if (c && !window.jQuery) {
          var s = c.style.display !== 'block';
          c.style.display = s ? 'block' : 'none';
          el.setAttribute('aria-expanded', s ? 'true' : 'false');
        }
      } else if (act === 'toggle-sidebar-density') {
        var r = document.documentElement;
        var compact = r.classList.toggle('ui-sidebar-compact');
        el.setAttribute('aria-pressed', compact ? 'true' : 'false');
        var lbl = el.querySelector('.ui-sidebar-density-label');
        if (lbl) lbl.textContent = compact ? 'Compact' : 'Comfortable';
        try {
          window.localStorage.setItem('pulse.nav.density.' + (el.getAttribute('data-doctor-id') || 'default'), compact ? 'compact' : 'expanded');
        } catch (_e) { recordUiWarning('nonfatal', _e); }
      } else if (act === 'open-drawer') {
        var b = document.getElementById('dekstopMenuIcon');
        if (b) b.click();
      } else if (act === 'qb-mode-existing') {
        var h = document.getElementById('bookIsNewPatient'); if (h) h.value = '0';
        var l = document.querySelector('label[for=eventTitle]'); if (l) l.textContent = 'Patient *';
        var t = document.getElementById('eventTitle'); if (t) t.placeholder = 'Search existing patient by name or mobile';
        el.classList.add('active'); el.setAttribute('aria-selected', 'true');
        var n = document.getElementById('uiQbModeNew'); if (n) { n.classList.remove('active'); n.setAttribute('aria-selected', 'false'); }
      } else if (act === 'qb-mode-new') {
        var hn = document.getElementById('bookIsNewPatient'); if (hn) hn.value = '1';
        var pidEl = document.getElementById('bookPatientId'); if (pidEl) pidEl.value = '';
        var ln = document.querySelector('label[for=eventTitle]'); if (ln) ln.textContent = 'Walk-in Full Name *';
        var tn = document.getElementById('eventTitle'); if (tn) { tn.placeholder = 'Full name (creates patient chart)'; tn.focus(); }
        var sg = document.getElementById('uiQbPatientSuggestions'); if (sg) sg.style.display = 'none';
        el.classList.add('active'); el.setAttribute('aria-selected', 'true');
        var ex = document.getElementById('uiQbModeExisting'); if (ex) { ex.classList.remove('active'); ex.setAttribute('aria-selected', 'false'); }
      } else if (act === 'cancel-appt') {
        var cid = el.getAttribute('data-appt-cancel-id') || '';
        var prev = el.getAttribute('data-prev-status') || 'Confirmed';
        if (!cid) return;
        window.fetch('/home/appointmentstatus', {
          method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ id: cid, status: 'Cancelled' })
        }).then(function (resp) {
          if (!resp.ok) throw new Error('Cancel failed');
          if (window.dentagramSync) window.dentagramSync.notify('appointment');
          if (window.showToast) {
            window.showToast('Appointment cancelled', {
              type: 'info', actionLabel: 'Undo', durationMs: 7000,
              onAction: function () {
                window.fetch('/home/appointmentstatus', {
                  method: 'POST', headers: { 'Content-Type': 'application/json' }, credentials: 'same-origin',
                  body: JSON.stringify({ id: cid, status: prev })
                }).then(function () { if (window.dentagramSync) window.dentagramSync.notify('appointment'); });
              }
            });
          }
        }).catch(function () { if (window.showToast) window.showToast('Could not cancel appointment', 'error'); });
      } else if (act === 'checkin-consult') {
        var patId = el.getAttribute('data-patient-id') || '';
        var apptId = el.getAttribute('data-appt-id') || '';
        var uid = el.getAttribute('data-user-id') || '';
        if (!patId) return;
        el.disabled = true;
        window.fetch('/home/patientcheckin', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ patientID: patId, appointmentID: apptId, userID: uid })
        }).then(function () {
          window.location.href = '/dental/consultation?patientid=' + encodeURIComponent(patId);
        }).catch(function () {
          window.location.href = '/dental/consultation?patientid=' + encodeURIComponent(patId);
        });
      } else if (act === 'select-day-card') {
        if (window.uiSelectDayCard) window.uiSelectDayCard(el);
      } else if (act === 'book-open-slot') {
        e.preventDefault();
        if (window.uiOpenQuickBook) {
          var bf = document.getElementById('dashboardBranchFilter');
          var loc = (bf && bf.value && bf.value !== 'all') ? bf.value : '';
          window.uiOpenQuickBook({ date: el.getAttribute('data-qb-date') || '', time: el.getAttribute('data-qb-time') || '', locationId: loc });
        }
      } else if (act === 'jump-next-open-day') {
        if (window.uiJumpToNextOpenDay) window.uiJumpToNextOpenDay();
        else {
          var openDays = document.querySelectorAll('.DayScrollItem:not(.is-closed):not(.selectedDayScrollItem)');
          if (openDays[0]) openDays[0].click();
        }
      } else if (act === 'filter-slot-period') {
        var per = el.getAttribute('data-period') || 'all';
        if (window.uiFilterSlotPeriod) window.uiFilterSlotPeriod(el, per);
        var panel = document.getElementById('slotBandsPanel');
        if (panel && el.id) panel.setAttribute('aria-labelledby', el.id);
      } else if (act === 'fill-rx-chip') {
        var ws = el.closest('.ui-rx-workspace');
        if (!ws) return;
        var m = ws.querySelector('#' + (el.getAttribute('data-rx-med-id') || ''));
        var d = ws.querySelector('#' + (el.getAttribute('data-rx-dose-id') || ''));
        var du = ws.querySelector('#' + (el.getAttribute('data-rx-dur-id') || ''));
        var ins = ws.querySelector('#' + (el.getAttribute('data-rx-inst-id') || ''));
        if (m) { m.value = el.getAttribute('data-rx-med') || ''; m.dispatchEvent(new Event('input', { bubbles: true })); }
        if (d) d.value = el.getAttribute('data-rx-dose') || '';
        if (du) du.value = el.getAttribute('data-rx-dur') || '';
        if (ins) ins.value = el.getAttribute('data-rx-inst') || '';
      } else if (act === 'set-pay-amt') {
        var inp = document.getElementById(el.getAttribute('data-target-id') || '');
        if (inp) { inp.value = el.getAttribute('data-amount') || ''; inp.dispatchEvent(new Event('input', { bubbles: true })); }
      } else if (act === 'print-case-paper') {
        if (window.uiPrintCasePaper) window.uiPrintCasePaper(el);
        else window.print();
      } else if (act === 'print-page') {
        window.print();
      }
    });

    document.addEventListener('change', function (e) {
      var target = e.target;
      if (target && target.classList && target.classList.contains('js-bill-pay-mode')) {
        try { window.localStorage.setItem('pulse.lastPayMode', target.value); } catch (_e) { recordUiWarning('nonfatal', _e); }
      }
    });

    document.addEventListener('error', function (e) {
      var img = e.target;
      if (!img || img.tagName !== 'IMG') return;
      if (img.getAttribute('data-ui-hide-on-error') === '1') {
        img.style.display = 'none';
        if (img.nextElementSibling) img.nextElementSibling.style.display = 'block';
      } else if (img.getAttribute('data-ui-tooth-fallback') === '1' && !img.dataset.uiFallbackUsed) {
        img.dataset.uiFallbackUsed = '1';
        img.src = "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 38 82'%3E%3Cpath d='M19 6c-7 0-12 5-12 13 0 6 2 11 4 19 2 8 2 22 4 32 1 5 4 5 5 0 1-5 1-14 3-14s2 9 3 14c1 5 4 5 5 0 2-10 2-24 4-32 2-8 4-13 4-19 0-8-5-13-12-13z' fill='%23eef4f3' stroke='%2399b1ae' stroke-width='2'/%3E%3C/svg%3E";
      }
    }, true);

    document.addEventListener('submit', function (e) {
      var f = e.target;
      if (!f || !f.getAttribute || f.getAttribute('data-ui-clinical-submit') !== '1') return;
      e.preventDefault();
      var fb = f.querySelector('.ui-clinical-feedback');
      if (fb) { fb.className = 'ui-clinical-feedback'; fb.textContent = ''; }
      var isBillForm = Boolean(f.id && f.id.indexOf('uiAddBillForm_') === 0);
      if (isBillForm) {
        var descEl = f.querySelector('#billDesc'), totEl = f.querySelector('#billTotal'), paidEl = f.querySelector('#billPaid');
        var descVal = String(descEl ? descEl.value : '').trim();
        var totRaw = String(totEl ? totEl.value : '').trim(), tot = Number(totRaw);
        var paidRaw = (paidEl && String(paidEl.value || '').trim() !== '') ? Number(paidEl.value) : 0;
        var errTxt = '';
        if (!descVal) errTxt = 'Please enter an invoice description.';
        else if (!totRaw || !Number.isFinite(tot) || tot <= 0) errTxt = 'Invoice total must be greater than zero.';
        else if (!Number.isFinite(paidRaw) || paidRaw < 0) errTxt = 'Initial paid amount cannot be negative.';
        else if (paidRaw > tot) errTxt = 'Paid amount cannot exceed invoice total.';
        if (errTxt) {
          if (fb) { fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3'; fb.textContent = errTxt; }
          else if (window.uiNotify) window.uiNotify(errTxt, 'error');
          return;
        }
      }
      var sb = f.querySelector('button[type="submit"]');
      if (sb && sb.disabled) return;
      if (sb) { sb.disabled = true; sb.setAttribute('aria-busy', 'true'); }
      var fd = new FormData(f), b = {}, multiNames = {};
      f.querySelectorAll('input[type=checkbox][data-multi-checkbox]').forEach(function (cb) {
        multiNames[cb.name] = true;
        if (!Array.isArray(b[cb.name])) b[cb.name] = [];
        if (cb.checked) b[cb.name].push(cb.value);
      });
      fd.forEach(function (v, k) {
        if (multiNames[k]) return;
        if (f.elements[k] && f.elements[k].type === 'checkbox') b[k] = f.elements[k].checked;
        else b[k] = v;
      });
      f.querySelectorAll('input[type=checkbox]').forEach(function (cb) { if (!multiNames[cb.name]) b[cb.name] = cb.checked; });
      window.fetch(f.action, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        credentials: 'same-origin', cache: 'no-store', body: JSON.stringify(b)
      }).then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (d) { return { ok: r.ok, data: d }; });
      }).then(function (res) {
        if (!res.ok || (res.data && res.data.ok === false)) throw new Error((res.data && res.data.error) || 'Could not save.');
        var d = res.data, msg = (d && d.message) || 'Saved.';
        if (isBillForm || !fb) { if (window.uiNotify) window.uiNotify(msg, 'success'); }
        else { fb.className = 'ui-clinical-feedback alert alert-success mt-2 py-2 px-3'; fb.textContent = msg; }
        if (window.dentagramSync) window.dentagramSync.notify('clinical');
        var patIdAttr = f.getAttribute('data-patient-id') || '';
        if (typeof window.GetTimelineView === 'function' && typeof window.flagA !== 'undefined') { try { window.GetTimelineView(window.flagA); } catch (_ex) { recordUiWarning('nonfatal', _ex); } }
        if (patIdAttr && typeof window.GetBillingDetail === 'function') { try { window.GetBillingDetail(patIdAttr); } catch (_ex) { recordUiWarning('nonfatal', _ex); } }
        try { f.dispatchEvent(new CustomEvent('ui:clinical-saved', { bubbles: true, detail: { actionUrl: f.action, message: msg, data: d } })); } catch (_ex) { recordUiWarning('nonfatal', _ex); }
      }).catch(function (err) {
        var emsg = window.uiFormatFriendlyError ? window.uiFormatFriendlyError(err, 'Could not save.') : ((err && err.message) || 'Could not save.');
        if (fb) { fb.className = 'ui-clinical-feedback alert alert-danger mt-2 py-2 px-3'; fb.textContent = emsg; }
        else if (window.uiNotify) window.uiNotify(emsg, 'error');
      }).finally(function () {
        if (sb) { sb.disabled = false; sb.removeAttribute('aria-busy'); }
      });
    });
  }

  function boot() {
    try {
      var tel = document.getElementById('dentagram-clinic-timings');
      if (tel && !window.__CLINIC_TIMINGS__) window.__CLINIC_TIMINGS__ = JSON.parse(tel.textContent || '[]');
    } catch (_e) { recordUiWarning('nonfatal', _e); }
    wireDelegatedActions();
    hydrateDoctorContext(document);
    document.body.addEventListener('htmx:afterSwap', function (ev) {
      if (ev && ev.target) hydrateDoctorContext(ev.target);
      if (ev && ev.target && ev.target.id === 'todayAppointment') {
        var cnt = String(ev.target.querySelectorAll('tbody tr.PatientAppointmentRow').length);
        document.querySelectorAll('.todaysSchedule').forEach(function (el) { el.textContent = cnt; });
      }
    });
    wireMobileDrawer();
    wireSidebarExpandToggle();
    wireGlobalQuickTriggers();
    wireUnifiedAddPatientModal();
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
    wireUnifiedClinicalWorkspaces();
    wireXrayAndFileDelegation();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
