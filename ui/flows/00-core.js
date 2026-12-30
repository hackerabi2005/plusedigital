/* ui/flows/00-core.js — Core helpers: uiSwapHtml, uiFetch, uiTrack, toasts, undo, validation, formatting, tenant storage & patient search cache */

import { applyKpisFromResponse, getDashboardBranchId, applyDashboardKpisToDom } from './10-sync.js';

export var coreState = {
  patientsCache: null,
  patientsCacheAt: 0,
  patientsInFlight: null,
  localStoreInFlight: null,
  localStoreLastPayload: null,
  localStoreLastAt: 0,
  syncChannel: null,
  syncPollTimer: null,
  lastRefreshAt: 0,
  lastKpiHeaderAppliedAt: 0
};

var LOCAL_STORE_KEY_PREFIX = 'pulse.clinicStateSnapshot';
export var SYNC_PULSE_KEY = 'dentagram.syncPulse';
export var LAST_PATIENT_KEY = 'pulse.lastPatient';
var SHORTCUTS_PREF_KEY = 'dentagram_single_key_shortcuts';

export function recordUiWarning(ctx, err) {
  if (window.__UI_DEBUG__ && window.console && typeof window.console.debug === 'function') {
    window.console.debug('[ui]', ctx || 'nonfatal', err);
  }
}

export function getClinicDialCode() {
  var meta = document.querySelector && document.querySelector('meta[name="clinic-dial-code"]');
  var raw = (meta && meta.getAttribute('content')) || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.dialCode) || '91';
  var digits = String(raw || '').replace(/\D/g, '');
  return digits || '91';
}

export function isSingleKeyShortcutsEnabled() {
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

export function uiSwapHtml(el, html) {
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

export function uiBuildWaUrl(rawMobile, text) {
  var digits = String(rawMobile || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  var norm = normalizePhoneDigits(digits);
  var dial = getClinicDialCode();
  var waPhone = norm.length === 10 ? (dial + norm) : digits;
  var qs = text ? ('?text=' + encodeURIComponent(String(text))) : '';
  return 'https://wa.me/' + encodeURIComponent(waPhone) + qs;
}

export function uiTrack(eventName, meta) {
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

export function uiFetch(url, options) {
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

export function getCurrentTenantId() {
  return (window.__DENTAGRAM_DOCTOR__ && String(window.__DENTAGRAM_DOCTOR__.userId || '')) || '';
}

function getScopedLocalStoreKey() {
  var tid = getCurrentTenantId();
  return tid ? (LOCAL_STORE_KEY_PREFIX + ':' + tid) : LOCAL_STORE_KEY_PREFIX;
}

export var OFFLINE_SCHED_KEY_PREFIX = 'dentagram_offline_sched_';

function getTodayIstIsoDate() {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date());
  } catch (_e) {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
}

export function getOfflineScheduleKey() {
  var tid = getCurrentTenantId();
  return tid ? (OFFLINE_SCHED_KEY_PREFIX + tid) : '';
}

export function clearOfflineSchedules(keepKey) {
  try {
    if (!window.localStorage) return;
    var toRemove = [];
    for (var i = 0; i < window.localStorage.length; i++) {
      var k = window.localStorage.key(i);
      if (k && k.indexOf(OFFLINE_SCHED_KEY_PREFIX) === 0 && k !== keepKey) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(function (k) { window.localStorage.removeItem(k); });
  } catch (e) { recordUiWarning('clearOfflineSchedules', e); }
}

export function saveOfflineSchedule(rows) {
  if (isPublicAuthPage() || !window.localStorage) return false;
  var key = getOfflineScheduleKey();
  var tid = getCurrentTenantId();
  if (!key || !tid) return false;
  var safeRows = (Array.isArray(rows) ? rows : []).slice(0, 60).map(function (r) {
    return {
      time: String((r && r.time) || '').slice(0, 24),
      patientName: String((r && (r.patientName || r.title)) || '').slice(0, 80),
      mobile: String((r && r.mobile) || '').slice(0, 24),
      status: String((r && r.status) || '').slice(0, 24),
      title: String((r && (r.treatment || r.title)) || '').slice(0, 80),
      doctorName: String((r && r.doctorName) || '').slice(0, 60)
    };
  });
  var payload = {
    tenantId: tid,
    date: getTodayIstIsoDate(),
    savedAt: new Date().toISOString(),
    appointments: safeRows
  };
  try {
    var serialized = JSON.stringify(payload);
    if (serialized.length > 48 * 1024) return false;
    clearOfflineSchedules(key);
    window.localStorage.setItem(key, serialized);
    return true;
  } catch (e) {
    recordUiWarning('saveOfflineSchedule', e);
    return false;
  }
}

export function loadOfflineSchedule() {
  if (isPublicAuthPage() || !window.localStorage) return null;
  var key = getOfflineScheduleKey();
  var tid = getCurrentTenantId();
  if (!key || !tid) return null;
  try {
    var raw = window.localStorage.getItem(key);
    if (!raw) return null;
    var parsed = JSON.parse(raw);
    if (!parsed || String(parsed.tenantId || '') !== tid || parsed.date !== getTodayIstIsoDate()) {
      window.localStorage.removeItem(key);
      return null;
    }
    return parsed;
  } catch (_e) {
    try { window.localStorage.removeItem(key); } catch (_e2) { /* noop */ }
    return null;
  }
}

export function wipeAllClientCachesOnSignOut() {
  clearAllTenantStorageOnSignOut();
  try {
    if (window.sessionStorage) window.sessionStorage.clear();
  } catch (e) { recordUiWarning('wipeSession', e); }
  try {
    if (window.caches && typeof window.caches.keys === 'function') {
      window.caches.keys().then(function (keys) {
        return Promise.all(
          keys
            .filter(function (k) { return k.indexOf('dentagram-') === 0 || k.indexOf('pulse-') === 0; })
            .map(function (k) { return window.caches.delete(k); })
        );
      }).catch(function () { /* noop */ });
    }
  } catch (e) { recordUiWarning('wipeCaches', e); }
}

export function clearStaleTenantSnapshots() {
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
    clearOfflineSchedules(onPublicAuth ? '' : getOfflineScheduleKey());
    if (onPublicAuth) {
      window.localStorage.removeItem(SYNC_PULSE_KEY);
      window.localStorage.removeItem(LAST_PATIENT_KEY);
      if (window.sessionStorage) window.sessionStorage.removeItem(LAST_PATIENT_KEY);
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

export function clearAllTenantStorageOnSignOut() {
  try {
    if (window.sessionStorage) {
      window.sessionStorage.removeItem(LAST_PATIENT_KEY);
    }
    if (!window.localStorage) return;
    window.localStorage.removeItem(SYNC_PULSE_KEY);
    window.localStorage.removeItem(LAST_PATIENT_KEY);
    var toRemove = [];
    for (var i = 0; i < window.localStorage.length; i++) {
      var k = window.localStorage.key(i);
      if (k && (k === LOCAL_STORE_KEY_PREFIX || k.indexOf(LOCAL_STORE_KEY_PREFIX + ':') === 0)) {
        toRemove.push(k);
      }
    }
    toRemove.forEach(function (k) { window.localStorage.removeItem(k); });
    clearOfflineSchedules('');
  } catch (e) { recordUiWarning('clearAllTenantStorageOnSignOut', e); }
}

export function formatFriendlyError(err, fallback) {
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

export function parseJsonResponse(resp, fallbackMsg) {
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

export var UI_MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
var UI_MONTH_MAP = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };

export function formatDisplayDateShort(raw) {
  var s = String(raw || '').trim();
  var m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return s;
  var mo = parseInt(m[2], 10);
  if (mo < 1 || mo > 12) return s;
  return String(parseInt(m[1], 10)).padStart(2, '0') + ' ' + UI_MONTHS[mo - 1] + ' ' + m[3];
}

export function parseDatePartsUi(raw) {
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


export function isPublicAuthPage() {
  var p = String((window.location && window.location.pathname) || '').toLowerCase();
  return p === '/account/login' || p === '/account/logoff' || p.indexOf('/admin/') === 0 || p === '/admin' || p.indexOf('/onboarding/') === 0;
}

export function escHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function isElementVisible(el) {
  if (!el || el.nodeType !== 1) return false;
  var st = window.getComputedStyle(el);
  if (st.display === 'none' || st.visibility === 'hidden') return false;
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

var _activeUndo = null;
var _pendingCommits = [];

export function flushPendingCommits() {
  if (!_pendingCommits.length) return;
  var list = _pendingCommits.splice(0, _pendingCommits.length);
  list.forEach(function (entry) {
    if (entry.timer) clearTimeout(entry.timer);
    entry.committed = true;
    try { if (typeof entry.onCommit === 'function') entry.onCommit(); } catch (e) { recordUiWarning('flushPendingCommits', e); }
  });
  if (_activeUndo && _activeUndo.committed) _activeUndo = null;
}

export function triggerActiveUndo() {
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

export function showToast(msg, variantOrOpts) {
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

export function setFieldError(inputEl, message) {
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

export function clearFieldError(inputEl) {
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

export function parseFlexibleDate(raw) {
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

export function normalizePhoneDigits(raw) {
  var digits = String(raw || '').replace(/\D/g, '');
  var dial = getClinicDialCode();
  if (dial && digits.length === 10 + dial.length && digits.indexOf(dial) === 0) digits = digits.slice(dial.length);
  else if (digits.length === 11 && digits.indexOf('0') === 0) digits = digits.slice(1);
  return digits;
}

export function clearErrorBanner() {
  var banner = document.getElementById('uiGlobalErrorBanner');
  if (banner) banner.style.display = 'none';
}

export function showErrorBanner(msg, retryFn) {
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
  uiSwapHtml(banner, '<div class="ui-flex-1">' + escHtml(msg) + '</div>' +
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

export function syncLocalStoreSnapshot(force) {
  if (isPublicAuthPage() || !window.fetch) return Promise.resolve(null);
  if (force) {
    coreState.patientsCache = null;
    coreState.patientsCacheAt = 0;
    coreState.localStoreLastPayload = null;
    coreState.localStoreLastAt = 0;
  } else {
    if (coreState.localStoreInFlight) return coreState.localStoreInFlight;
    if (coreState.localStoreLastPayload && (Date.now() - coreState.localStoreLastAt) < 1500) {
      return Promise.resolve(coreState.localStoreLastPayload);
    }
  }
  coreState.patientsCache = null;
  coreState.patientsCacheAt = 0;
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
        coreState.localStoreLastPayload = payload;
        coreState.localStoreLastAt = Date.now();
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
      if (coreState.localStoreInFlight === req) coreState.localStoreInFlight = null;
      return res;
    });
  coreState.localStoreInFlight = req;
  return req;
}

export function getLocalStoreSnapshot() {
  if (isPublicAuthPage()) return null;
  if (coreState.localStoreLastPayload) return coreState.localStoreLastPayload;
  return null;
}

export function clearAllPatientData() {
  return Promise.reject(new Error('Use Account & Backup (/home/profileview) to clear patient records.'));
}

export function exportLocalBackup() {
  return Promise.reject(new Error('Use Account & Backup (/home/profileview) to export a clinic backup.'));
}

export function importLocalBackup() {
  return Promise.reject(new Error('Use Account & Backup (/home/profileview) to import a clinic backup.'));
}

export function scorePatientWasm(query, text) {
  if (window.pulseWasm && typeof window.pulseWasm.scoreMatch === 'function') {
    return window.pulseWasm.scoreMatch(query, text);
  }
  var idx = String(text || '').toLowerCase().indexOf(String(query || '').toLowerCase());
  return idx === 0 ? 100 : (idx > 0 ? 60 : 0);
}

export function fetchPatientsList(force) {
  if (isPublicAuthPage()) return Promise.resolve([]);
  if (!force && coreState.patientsCache && (Date.now() - coreState.patientsCacheAt) < 5000) {
    return Promise.resolve(coreState.patientsCache);
  }
  if (!force && coreState.patientsInFlight) return coreState.patientsInFlight;
  var req = window.fetch('/api/patients?active=true', { credentials: 'same-origin', cache: 'no-store' })
    .then(function (r) { return r.ok ? parseJsonResponse(r).catch(function () { return null; }) : null; })
    .then(function (data) {
      if (data && Array.isArray(data.patients)) {
        coreState.patientsCache = data.patients;
        coreState.patientsCacheAt = Date.now();
        return coreState.patientsCache;
      }
      return window.fetch('/home/patientsearch?term=', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r2) { return r2.ok ? parseJsonResponse(r2).catch(function () { return []; }) : []; })
        .then(function (arr) {
          coreState.patientsCache = (Array.isArray(arr) ? arr : []).map(function (line) {
            var parts = String(line).split(' - ');
            return { id: parts[0] || '', fullName: parts[1] || line, mobile: parts[2] || '', fileNumber: parts[3] || '' };
          });
          coreState.patientsCacheAt = Date.now();
          return coreState.patientsCache;
        });
    })
    .catch(function () { return []; })
    .then(function (list) {
      if (coreState.patientsInFlight === req) coreState.patientsInFlight = null;
      return list;
    });
  coreState.patientsInFlight = req;
  return req;
}

