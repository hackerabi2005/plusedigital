/* ui/flows/index.js — Single bundle entry point for Dentagram clinical UX flows (bundled via esbuild --bundle --format=iife into public/ui/ui-flows.js) */

import { clearAllPatientData, clearErrorBanner, clearFieldError, clearStaleTenantSnapshots, exportLocalBackup, flushPendingCommits, formatDisplayDateShort, formatFriendlyError, getClinicDialCode, getLocalStoreSnapshot, importLocalBackup, isSingleKeyShortcutsEnabled, parseFlexibleDate, recordUiWarning, setFieldError, showErrorBanner, showToast, syncLocalStoreSnapshot, triggerActiveUndo, uiBuildWaUrl, uiFetch, uiSwapHtml, uiTrack } from './00-core.js';
import { SUPPORTED_CURRENCIES, applyClinicCurrency, applyKpisFromResponse, convertMoney, emitRefreshEvent, formatINR, formatMoney, getActiveCurrencyCode, getCurrencyMeta, notifyDataChanged, refreshDashboardKpis, setActiveCurrencyCode, wireCurrencyPopover } from './10-sync.js';
import { wireGlobalSearchDropdown, wireScrollMotion, wireSearchPage, wireShortcutsAndSync } from './20-cmd-palette.js';
import { openUnifiedAddPatientModal, printCasePaper, wirePatientDetailActions, wireUnifiedAddPatientModal } from './30-patients.js';
import { buildClinicSlotsForDateClient, filterSlotPeriod, formatTime12hClient, openQuickBookModal, openQuickBookPopover, selectDayCard, wireBookedSlotPopovers } from './40-quick-book.js';
import { openQuickCollectModal } from './50-billing.js';
import { hydrateDoctorContext, wireClinicalFormValidations, wireRxAllergyCheck, wireUnifiedClinicalWorkspaces } from './60-clinical.js';
import { closeXrayViewer, formatFileSize, generateImageThumbnail, initAllUploaders, initUploaderContainer, openXrayViewer, validateUploadFile, viewerResetTransforms, viewerStep, wireXrayAndFileDelegation, xrayLightboxEl } from './70-darkroom.js';
import { closeAccountMenu, closeDrawer, openConfirmModal, openDrawer, toggleAccountMenu, toggleDrawer, wireAccountDropdown, wireAlertsDropdown, wireDatePickers, wireDelegatedActions, wireDestructiveConfirmations, wireGlobalQuickTriggers, wireMobileDrawer, wireMobileSearch, wireOfflineAndPwa, wireSelectCarets, wireSidebarExpandToggle } from './80-shell.js';

var _lazyChunkPromises = Object.create(null);
function getUiAssetVersionQuery() {
  try {
    var scripts = document.querySelectorAll('script[src*="/ui/ui-flows.js"]');
    for (var i = 0; i < scripts.length; i += 1) {
      var src = String(scripts[i].getAttribute('src') || '');
      var m = src.match(/\?v=([A-Za-z0-9._-]+)/);
      if (m) return '?v=' + encodeURIComponent(m[1]);
    }
    var meta = document.querySelector('meta[name="ui-asset-hash"]');
    if (meta && meta.content) return '?v=' + encodeURIComponent(meta.content);
  } catch (e) { recordUiWarning('lazy.ver', e); }
  return '';
}
function loadLazyUiChunk(filename, globalCheck) {
  try {
    if (typeof globalCheck === 'function' && globalCheck()) return Promise.resolve(true);
  } catch (_e) { /* fall through */ }
  if (_lazyChunkPromises[filename]) return _lazyChunkPromises[filename];
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    try { showToast('You appear to be offline — this tool needs an internet connection the first time it opens.', 'warning'); } catch (_e) { /* noop */ }
    return Promise.reject(new Error('Offline — could not load ' + filename));
  }
  _lazyChunkPromises[filename] = new Promise(function (resolve, reject) {
    var script = document.createElement('script');
    script.src = '/ui/' + filename + getUiAssetVersionQuery();
    script.async = true;
    var timer = setTimeout(function () {
      delete _lazyChunkPromises[filename];
      try { showToast('Could not load ' + filename + ' — check your clinic Wi-Fi and try again.', 'warning'); } catch (_e) { /* noop */ }
      reject(new Error('Timed out loading ' + filename));
    }, 15000);
    script.addEventListener('load', function () {
      clearTimeout(timer);
      resolve(true);
    });
    script.addEventListener('error', function () {
      clearTimeout(timer);
      delete _lazyChunkPromises[filename];
      try { showToast('Could not load ' + filename + ' — check your clinic Wi-Fi and try again.', 'warning'); } catch (_e) { /* noop */ }
      reject(new Error('Could not load ' + filename));
    });
    (document.head || document.documentElement).appendChild(script);
  });
  return _lazyChunkPromises[filename];
}
window.uiEnsureQrPdf = function () {
  return loadLazyUiChunk('qr-pdf-lite.js', function () {
    return typeof window.uiRenderQrSvg === 'function' && typeof window.uiBuildDocumentPdfBlob === 'function';
  });
};
window.uiEnsureRxData = function () {
  return loadLazyUiChunk('rx-india-data.js', function () {
    return Boolean(window.DentagramIndiaData);
  });
};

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


window.openUnifiedAddPatientModal = openUnifiedAddPatientModal;
window.uiOpenNewPatientModal = openUnifiedAddPatientModal;
window.uiOpenQuickAddPatient = openUnifiedAddPatientModal;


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


window.uiPrintCasePaper = printCasePaper;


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
  wireAccountDropdown();
  wireAlertsDropdown();
  wireMobileSearch();
  wireUnifiedClinicalWorkspaces();
  // Yield non-critical secondary wiring across micro-slices to reduce 4x-CPU main-thread TBT
  var deferredTasks = [
    [wireDatePickers, wireSelectCarets, wireCurrencyPopover],
    [wireDestructiveConfirmations, wireGlobalSearchDropdown, wireShortcutsAndSync],
    [wireSearchPage, wireScrollMotion, wireBookedSlotPopovers],
    [wireRxAllergyCheck, wireClinicalFormValidations, wirePatientDetailActions],
    [wireXrayAndFileDelegation, wireOfflineAndPwa]
  ];
  var runSlice = function (idx) {
    if (idx >= deferredTasks.length) return;
    var batch = deferredTasks[idx];
    for (var i = 0; i < batch.length; i += 1) {
      try { batch[i](); } catch (e) { recordUiWarning('boot.slice', e); }
    }
    setTimeout(function () { runSlice(idx + 1); }, 0);
  };
  setTimeout(function () { runSlice(0); }, 0);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
else boot();
