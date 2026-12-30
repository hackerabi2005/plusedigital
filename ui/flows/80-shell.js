/* ui/flows/80-shell.js — Mobile drawer, account/alerts dropdowns, mobile search, confirm modals, shell widgets & delegated actions */

import { UI_MONTHS, escHtml, getClinicDialCode, isPublicAuthPage, loadOfflineSchedule, parseDatePartsUi, recordUiWarning, saveOfflineSchedule, showToast, uiSwapHtml, uiTrack, wipeAllClientCachesOnSignOut } from './00-core.js';
import { applyKpisFromResponse, closeCurrencyPopover, formatINR, notifyDataChanged } from './10-sync.js';
import { openNewPatientFallback } from './20-cmd-palette.js';
import { openUnifiedAddPatientModal } from './30-patients.js';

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

function getSidebarDrawer() {
  return document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
}

export function syncDrawerInert() {
  var drawer = getSidebarDrawer();
  if (!drawer) return;
  if (window.innerWidth <= 991) {
    var open = document.body.classList.contains('sidebar-open') ||
      document.body.classList.contains('ui-drawer-open') ||
      drawer.classList.contains('is-open');
    drawer.inert = !open;
    drawer.setAttribute('aria-hidden', open ? 'false' : 'true');
  } else {
    drawer.inert = false;
    drawer.removeAttribute('aria-hidden');
  }
}

export function openDrawer(trigger) {
  if (window.innerWidth > 991) return;
  var drawer = getSidebarDrawer();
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
  syncDrawerInert();
  setTimeout(function () {
    if (window.uiA11y && window.uiA11y.focusInto) {
      window.uiA11y.focusInto(drawer);
    } else {
      var firstLink = drawer.querySelector('a[href], button:not([disabled])');
      if (firstLink) try { firstLink.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
    }
  }, 30);
}

export function closeDrawer(restoreFocus) {
  var drawer = getSidebarDrawer();
  var bd = document.querySelector('.ui-sidebar-backdrop');
  if (document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open')) {
    pulseDrawerAnim();
  }
  document.body.classList.remove('sidebar-open', 'ui-drawer-open');
  if (drawer) drawer.classList.remove('is-open');
  if (bd) bd.classList.remove('is-open');
  setDrawerTriggersExpanded(false);
  syncDrawerInert();
  if (restoreFocus) {
    var trig = lastDrawerTrigger || document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
    if (trig && document.contains(trig)) {
      setTimeout(function () { try { trig.focus(); } catch (e) { recordUiWarning('nonfatal', e); } }, 30);
    }
  }
}

export function toggleDrawer(trigger) {
  if (window.innerWidth > 991) return;
  var isOpen = document.body.classList.contains('sidebar-open') || document.body.classList.contains('ui-drawer-open');
  if (isOpen) closeDrawer(true);
  else openDrawer(trigger);
}

export function wireMobileDrawer() {
  syncDrawerInert();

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
    syncDrawerInert();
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

export function closeAccountMenu(restoreFocus) {
  getAccountMenuPairs().forEach(function (pair) {
    var wasOpen = pair.card.style.display === 'block' || pair.card.classList.contains('is-open');
    pair.card.style.display = 'none';
    pair.card.classList.remove('is-open');
    pair.card.inert = true;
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

export function closeAlertsMenu(restoreFocus) {
  getAlertPairs().forEach(function (pair) {
    var wasOpen = pair.menu.classList.contains('is-open') || pair.menu.style.display === 'block';
    pair.menu.style.display = 'none';
    pair.menu.classList.remove('is-open');
    pair.menu.inert = true;
    pair.menu.setAttribute('aria-hidden', 'true');
    pair.btn.setAttribute('aria-expanded', 'false');
    if (wasOpen && restoreFocus && document.contains(pair.btn)) {
      try { pair.btn.focus(); } catch (e) { recordUiWarning('nonfatal', e); }
    }
  });
}

export function toggleAccountMenu(btn, card) {
  if (!btn || !card) return;
  var isOpen = card.style.display === 'block' || card.classList.contains('is-open');
  closeAlertsMenu(false);
  closeCurrencyPopover(false);
  closeAccountMenu(false);
  if (!isOpen) {
    card.style.display = 'block';
    card.classList.add('is-open');
    card.inert = false;
    card.setAttribute('aria-hidden', 'false');
    btn.setAttribute('aria-expanded', 'true');
  }
}

export function wireAccountDropdown() {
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

export function wireAlertsDropdown() {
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
        menu.inert = false;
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


/* 1c. Unified Mobile Search Bar Toggle & Submit (#mobSearch / #desktopSearch) */
export function wireMobileSearch() {
  var mobBar = document.getElementById('mobSearch');
  function closeMobBar() {
    mobBar = document.getElementById('mobSearch');
    if (!mobBar) return;
    mobBar.classList.remove('is-open');
    mobBar.style.display = 'none';
    mobBar.inert = true;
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
      mobBar.inert = true;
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
    mobBar.inert = !open;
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
export function openConfirmModal(opts) {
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
    var useHold = Boolean(cfg.holdToConfirm && window.uiMotion && typeof window.uiMotion.bindHoldConfirm === 'function');
    var btnLabel = useHold ? (cfg.holdLabel || 'Hold to permanently delete') : (cfg.confirmLabel || 'Confirm');
    var hasInput = Boolean(cfg.inputLabel);
    var inputId = 'uiConfirmInput_' + confirmModalSeq;
    var inputHtml = hasInput
      ? '<div class="mt-2">' +
          '<label class="small font-weight-semibold mb-1 d-block" for="' + inputId + '">' + escHtml(cfg.inputLabel) + '</label>' +
          '<input type="text" id="' + inputId + '" class="form-control form-control-sm" maxlength="' + escHtml(String(cfg.inputMaxLength || 240)) + '" placeholder="' + escHtml(cfg.inputPlaceholder || '') + '" autocomplete="off">' +
        '</div>'
      : '';
    uiSwapHtml(dialog, 
      '<div class="ui-confirm-dialog-header" id="' + titleId + '">' + escHtml(cfg.title || 'Confirm Action') + '</div>' +
      '<div class="ui-confirm-dialog-body" id="' + bodyId + '">' + escHtml(cfg.message || 'Are you sure you want to proceed?') + inputHtml + '</div>' +
      '<div class="ui-confirm-dialog-actions">' +
        '<button type="button" class="ui-btn ui-btn-secondary ui-btn-sm ui-cancel-btn-compact" data-ui-modal-close="cancel">' + escHtml(cfg.cancelLabel || 'Cancel') + '</button>' +
        '<button type="button" class="' + confirmClass + ' ui-btn-sm" data-ui-modal-confirm="1">' + escHtml(btnLabel) + '</button>' +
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
    var inputEl = hasInput ? dialog.querySelector('#' + inputId) : null;
    var confirmBtn = dialog.querySelector('[data-ui-modal-confirm]');
    if (useHold) {
      window.uiMotion.bindHoldConfirm(confirmBtn, function () { finish(true); });
    } else {
      confirmBtn.addEventListener('click', function () {
        finish(hasInput ? { confirmed: true, value: inputEl ? String(inputEl.value || '').trim() : '' } : true);
      });
    }
    if (inputEl) {
      inputEl.addEventListener('keydown', function (ev) {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          finish({ confirmed: true, value: String(inputEl.value || '').trim() });
        }
      });
    }
  });
}

function buildWaUrlWithDial(rawMobile, text, explicitDialCode) {
  var digits = String(rawMobile || '').replace(/\D/g, '');
  if (digits.length < 10) return '';
  var dc = String(explicitDialCode || '').replace(/\D/g, '') || getClinicDialCode();
  var norm = digits;
  if (norm.length === 10 + dc.length && norm.indexOf(dc) === 0) norm = norm.slice(dc.length);
  else if (norm.length === 11 && norm.indexOf('0') === 0) norm = norm.slice(1);
  else if (norm.length > 10 && norm.indexOf(dc) === 0) norm = norm.slice(dc.length);
  var waPhone = norm.length === 10 ? (dc + norm) : digits;
  var qs = text ? ('?text=' + encodeURIComponent(String(text))) : '';
  return 'https://wa.me/' + encodeURIComponent(waPhone) + qs;
}

export function showWaitlistMatchBanner(matches, slot, dialCode, opts) {
  if (!Array.isArray(matches) || !matches.length) return;
  var top = matches[0] || {};
  var slotObj = slot && typeof slot === 'object' ? slot : {};
  var options = opts && typeof opts === 'object' ? opts : {};
  var slotDesc = [slotObj.date || '', slotObj.time || '', slotObj.doctorName || ''].filter(Boolean).join(' \u00B7 ');
  var clinic = (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'our clinic';
  var waMsg = 'Hello ' + (top.patientName || 'Patient') + ', a slot just opened at ' + clinic + (slotDesc ? (' on ' + slotDesc) : '') + '. Would you like us to book it for you?';
  var waUrl = buildWaUrlWithDial(top.mobile, waMsg, dialCode);
  var moreTxt = matches.length > 1 ? (' (+' + (matches.length - 1) + ' more)') : '';
  var host = document.querySelector('#main-content .container-fluid') || document.getElementById('main-content') || document.body;
  var banner = document.getElementById('uiWaitlistMatchBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'uiWaitlistMatchBanner';
    banner.className = 'card mb-3 px-3 py-2';
    banner.setAttribute('role', 'status');
    banner.setAttribute('aria-live', 'polite');
    host.insertBefore(banner, host.firstChild);
  }
  var waBtnHtml = waUrl
    ? '<a href="' + escHtml(waUrl) + '" target="_blank" rel="noopener noreferrer" class="btn btn-xs btn-outline-success"><i class="fab fa-whatsapp mr-1" aria-hidden="true"></i>WhatsApp</a>'
    : '';
  var undoBtnHtml = typeof options.onUndo === 'function'
    ? '<button type="button" class="btn btn-xs btn-outline-secondary" id="uiWlBannerUndoBtn">Undo</button>'
    : '';
  var moreLinkHtml = matches.length > 1
    ? '<a href="/home/appointmentlist?tab=waitlist" class="small ml-1">View waitlist</a>'
    : '';
  uiSwapHtml(banner,
    '<div class="d-flex flex-wrap align-items-center justify-content-between ui-gap-2">' +
      '<div class="small">' +
        '<span class="ui-badge ui-badge-info mr-2"><i class="fas fa-calendar-check mr-1" aria-hidden="true"></i>Slot freed</span>' +
        '<strong>' + escHtml(top.patientName || 'Patient') + '</strong>' + escHtml(moreTxt) +
        (slotDesc ? ' <span class="text-muted tabular-nums">&middot; ' + escHtml(slotDesc) + '</span>' : '') +
        moreLinkHtml +
      '</div>' +
      '<div class="d-flex flex-wrap align-items-center ui-gap-1">' +
        waBtnHtml +
        '<button type="button" class="btn btn-xs btn-primary" id="uiWlBannerQuickBookBtn">Quick-Book</button>' +
        undoBtnHtml +
        '<button type="button" class="btn btn-xs btn-outline-secondary" id="uiWlBannerDismissBtn" aria-label="Dismiss waitlist match banner">&times;</button>' +
      '</div>' +
    '</div>');
  banner.classList.remove('d-none');
  var qbBtn = banner.querySelector('#uiWlBannerQuickBookBtn');
  if (qbBtn) {
    qbBtn.addEventListener('click', function () {
      banner.remove();
      if (typeof window.uiOpenQuickBook === 'function') {
        window.uiOpenQuickBook({
          patientId: top.patientId || '',
          date: slotObj.date || '',
          time: slotObj.time || '',
          locationId: slotObj.locationId || ''
        });
      }
    });
  }
  var undoBtn = banner.querySelector('#uiWlBannerUndoBtn');
  if (undoBtn && typeof options.onUndo === 'function') {
    undoBtn.addEventListener('click', function () {
      banner.remove();
      options.onUndo();
    });
  }
  var dismissBtn = banner.querySelector('#uiWlBannerDismissBtn');
  if (dismissBtn) dismissBtn.addEventListener('click', function () { banner.remove(); });
  if (typeof banner.scrollIntoView === 'function') {
    try { banner.scrollIntoView({ block: 'nearest' }); } catch (_e) { recordUiWarning('nonfatal', _e); }
  }
  showToast('Appointment cancelled — waitlist match: ' + (top.patientName || 'Patient') + moreTxt + '.', { type: 'info', durationMs: 4500 });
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
      holdLabel: 'Hold to permanently clear all data',
      holdToConfirm: true,
      danger: true
    };
  }
  return null;
}

export function wireDestructiveConfirmations() {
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

export function wireSelectCarets() {
  enhanceSelectCarets(document);
  if (window.MutationObserver && document.body) {
    new MutationObserver(function (mutations) {
      for (var i = 0; i < mutations.length; i++) {
        var added = mutations[i].addedNodes;
        for (var j = 0; j < added.length; j++) {
          var node = added[j];
          if (!node || node.nodeType !== 1) continue;
          var tag = node.tagName;
          if (tag === 'SVG' || tag === 'svg' || tag === 'PATH' || tag === 'path' || tag === 'SPAN' && !node.childElementCount) continue;
          if (node.classList && node.classList.contains('ui-flow-toast')) continue;
          if (tag === 'SELECT' || (node.querySelector && node.querySelector('select'))) {
            enhanceSelectCarets(node);
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }
}

export function wireSidebarExpandToggle() {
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

export function wireGlobalQuickTriggers() {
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
      var tgt = e.target;
      if (tgt && tgt.tagName === 'INPUT' && tgt.type === 'search' && tgt.value) {
        e.preventDefault();
        tgt.value = '';
        tgt.dispatchEvent(new Event('input', { bubbles: true }));
        return;
      }
      document.querySelectorAll('.ui-row-more.is-open').forEach(function (openWrap) {
        openWrap.classList.remove('is-open');
        var ob = openWrap.querySelector('.ui-row-more-btn, [data-ui-row-more-toggle]');
        if (ob) ob.setAttribute('aria-expanded', 'false');
      });
    }
  });
}

export function wireDatePickers() {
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
      np.className = 'ui-sr-date-proxy';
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


function parseUxFlagValue(raw) {
  if (raw === null || raw === undefined || raw === '') return null;
  var s = String(raw).trim().toLowerCase();
  if (s === '0' || s === 'false' || s === 'off' || s === 'no') return false;
  if (s === '1' || s === 'true' || s === 'on' || s === 'yes') return true;
  return null;
}

export function isUxV2Enabled(flagName) {
  try {
    var sp = new URLSearchParams(window.location.search || '');
    var qVal = parseUxFlagValue(sp.get('uxv2'));
    if (qVal !== null) return qVal;
    if (flagName) {
      var qSpecific = parseUxFlagValue(sp.get(flagName));
      if (qSpecific !== null) return qSpecific;
    }
  } catch (_e) { /* noop */ }
  try {
    if (window.localStorage) {
      if (flagName) {
        var lsSpecific = parseUxFlagValue(window.localStorage.getItem('dentagram_ux_v2_' + flagName));
        if (lsSpecific !== null) return lsSpecific;
      }
      var lsVal = parseUxFlagValue(window.localStorage.getItem('dentagram_ux_v2'));
      if (lsVal !== null) return lsVal;
    }
  } catch (_e) { /* noop */ }
  if (document.body) {
    var bodyVal = parseUxFlagValue(document.body.getAttribute('data-ux-v2'));
    if (bodyVal !== null) return bodyVal;
  }
  return true;
}

export function applyUxV2BodyClass() {
  var consultOn = isUxV2Enabled('consultationUxV2');
  var patientsOn = isUxV2Enabled('patientsUxV2');
  var enabled = consultOn || patientsOn;
  if (document.documentElement) {
    document.documentElement.classList.toggle('ui-ux-v2', enabled);
  }
  if (document.body) {
    document.body.classList.toggle('ui-ux-v2', enabled);
    document.body.setAttribute('data-ux-v2', enabled ? '1' : '0');
  }
  return enabled;
}

export function wireDelegatedActions() {
  window.isUxV2Enabled = isUxV2Enabled;
  window.dentagramUxV2 = {
    isEnabled: isUxV2Enabled,
    apply: applyUxV2BodyClass,
    consultationUxV2: function () { return isUxV2Enabled('consultationUxV2'); },
    patientsUxV2: function () { return isUxV2Enabled('patientsUxV2'); }
  };
  applyUxV2BodyClass();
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
      if (c) {
        var s = c.style.display !== 'block';
        c.style.display = s ? 'block' : 'none';
        c.inert = !s;
        c.setAttribute('aria-hidden', s ? 'false' : 'true');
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
      var exWrap = document.getElementById('uiQbExistingFields'); if (exWrap) exWrap.classList.remove('ui-d-none');
      var newWrap = document.getElementById('uiQbNewFields'); if (newWrap) newWrap.classList.add('ui-d-none');
      var l = document.querySelector('label[for=eventTitle]'); if (l) l.textContent = 'Patient *';
      var t = document.getElementById('eventTitle'); if (t) { t.placeholder = 'Search existing patient by name or mobile'; t.focus(); }
      el.classList.add('active'); el.setAttribute('aria-selected', 'true');
      var n = document.getElementById('uiQbModeNew'); if (n) { n.classList.remove('active'); n.setAttribute('aria-selected', 'false'); }
    } else if (act === 'qb-mode-new') {
      var hn = document.getElementById('bookIsNewPatient'); if (hn) hn.value = '1';
      var pidEl = document.getElementById('bookPatientId'); if (pidEl) pidEl.value = '';
      var exWrapN = document.getElementById('uiQbExistingFields');
      var newWrapN = document.getElementById('uiQbNewFields');
      var sg = document.getElementById('uiQbPatientSuggestions'); if (sg) { sg.classList.add('ui-d-none'); sg.style.display = 'none'; }
      if (newWrapN) {
        if (exWrapN) exWrapN.classList.add('ui-d-none');
        newWrapN.classList.remove('ui-d-none');
        var qFn = document.getElementById('qbFirstName');
        var qLn = document.getElementById('qbLastName');
        var qMob = document.getElementById('qbNewMobile');
        var prevTitle = document.getElementById('eventTitle');
        var prevMob = document.getElementById('mobile');
        if (qFn && !qFn.value && prevTitle && prevTitle.value.trim()) {
          var parts = prevTitle.value.trim().split(/\s+/);
          qFn.value = parts[0] || '';
          if (qLn && !qLn.value && parts.length > 1) qLn.value = parts.slice(1).join(' ');
        }
        if (qMob && !qMob.value && prevMob && prevMob.value.trim()) qMob.value = prevMob.value.trim();
        if (qFn) qFn.focus();
      } else {
        var ln = document.querySelector('label[for=eventTitle]'); if (ln) ln.textContent = 'Walk-in Full Name *';
        var tn = document.getElementById('eventTitle'); if (tn) { tn.placeholder = 'Full name (creates patient chart)'; tn.focus(); }
      }
      el.classList.add('active'); el.setAttribute('aria-selected', 'true');
      var ex = document.getElementById('uiQbModeExisting'); if (ex) { ex.classList.remove('active'); ex.setAttribute('aria-selected', 'false'); }
    } else if (act === 'cancel-appt') {
      var cid = el.getAttribute('data-appt-cancel-id') || '';
      var prev = el.getAttribute('data-prev-status') || 'Confirmed';
      if (!cid) return;
      var undoCancel = function () {
        window.fetch('/home/appointmentstatus', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ id: cid, status: prev })
        }).then(function (r2) {
          applyKpisFromResponse(r2);
          if (window.dentagramSync) window.dentagramSync.notify('appointments');
          if (typeof window.refreshDashboardSchedule === 'function') window.refreshDashboardSchedule();
          if (typeof window.GetAppointmentTimings === 'function') window.GetAppointmentTimings();
        });
      };
      openConfirmModal({
        title: 'Cancel Appointment',
        message: 'Are you sure you want to cancel this appointment?',
        cancelLabel: 'Keep',
        confirmLabel: 'Cancel Appointment',
        danger: true,
        inputLabel: 'Reason (optional)',
        inputPlaceholder: 'e.g. Patient rescheduled'
      }).then(function (res) {
        if (!res) return;
        var cancelReason = (res && typeof res === 'object' && res.value) ? String(res.value).trim() : '';
        window.fetch('/home/appointmentstatus', {
          method: 'POST', headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' }, credentials: 'same-origin',
          body: JSON.stringify({ id: cid, status: 'Cancelled', cancelReason: cancelReason })
        }).then(function (resp) {
          if (!resp.ok) throw new Error('Cancel failed');
          applyKpisFromResponse(resp);
          return resp.json().catch(function () { return {}; });
        }).then(function (data) {
          if (window.dentagramSync) window.dentagramSync.notify('appointments');
          if (typeof window.refreshDashboardSchedule === 'function') window.refreshDashboardSchedule();
          if (typeof window.GetAppointmentTimings === 'function') window.GetAppointmentTimings();
          var bookedPop = document.getElementById('uiBookedSlotPopover');
          if (bookedPop) bookedPop.remove();
          if (data && Array.isArray(data.waitlistMatches) && data.waitlistMatches.length > 0) {
            showWaitlistMatchBanner(data.waitlistMatches, data.slot || {}, data.dialCode, { onUndo: undoCancel });
          } else if (window.showToast) {
            window.showToast('Appointment cancelled', {
              type: 'info', actionLabel: 'Undo', durationMs: 7000,
              onAction: undoCancel
            });
          }
        }).catch(function () { if (window.showToast) window.showToast('Could not cancel appointment', 'error'); });
      });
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
    function cleanMoneyStr(rawVal) {
      return String(rawVal == null ? '' : rawVal).replace(/[^\d.-]/g, '').trim();
    }
    if (isBillForm) {
      var descEl = f.querySelector('#billDesc'), totEl = f.querySelector('#billTotal'), paidEl = f.querySelector('#billPaid');
      var descVal = String(descEl ? descEl.value : '').trim();
      var totRaw = cleanMoneyStr(totEl ? totEl.value : ''), tot = Number(totRaw);
      var paidRawStr = cleanMoneyStr(paidEl ? paidEl.value : '');
      var paidRaw = paidRawStr !== '' ? Number(paidRawStr) : 0;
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
      if (totEl) totEl.value = totRaw;
      if (paidEl && paidRawStr !== '') paidEl.value = paidRawStr;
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

function captureTodayScheduleFromDom() {
  var rows = document.querySelectorAll('#todayAppointment tr.PatientAppointmentRow');
  if (!rows || !rows.length) return;
  var items = [];
  rows.forEach(function (tr) {
    var timeEl = tr.querySelector('.ui-sched-time');
    var nameEl = tr.querySelector('.ui-sched-name');
    var metaEl = tr.querySelector('.ui-sched-meta');
    var stEl = tr.querySelector('.ui-status');
    var metaTxt = metaEl ? String(metaEl.textContent || '').trim() : '';
    var parts = metaTxt.split(/\u00B7|\|/);
    var mobEl = metaEl ? metaEl.querySelector('.tabular-nums') : null;
    items.push({
      time: timeEl ? String(timeEl.textContent || '').replace(/^Today\s*\u00B7\s*/i, '').trim() : '',
      patientName: nameEl ? String(nameEl.textContent || '').trim() : '',
      title: parts[0] ? parts[0].trim() : '',
      mobile: mobEl ? String(mobEl.textContent || '').trim() : '',
      status: stEl ? String(stEl.textContent || '').trim() : '',
      doctorName: (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) || ''
    });
  });
  saveOfflineSchedule(items);
}

function openOfflineScheduleModal(opener) {
  var snap = loadOfflineSchedule();
  var prev = document.getElementById('uiOfflineSchedModal');
  if (prev) prev.remove();
  var rows = (snap && Array.isArray(snap.appointments)) ? snap.appointments : [];
  var bodyHtml = rows.length
    ? '<div class="table-responsive" role="region" aria-label="Saved today schedule"><table class="table table-sm mb-0"><thead><tr><th>Time</th><th>Patient</th><th>Mobile</th><th>Status</th></tr></thead><tbody>' +
      rows.map(function (r) {
        var digits = String(r.mobile || '').replace(/[^\d+]/g, '');
        var mobHtml = digits
          ? '<a class="tabular-nums" href="tel:' + escHtml(digits) + '">' + escHtml(r.mobile) + '</a>'
          : escHtml(r.mobile || '\u2014');
        return '<tr><td class="tabular-nums">' + escHtml(r.time || '\u2014') + '</td><td><strong>' + escHtml(r.patientName || r.title || '\u2014') + '</strong></td><td>' + mobHtml + '</td><td>' + escHtml(r.status || '\u2014') + '</td></tr>';
      }).join('') +
      '</tbody></table></div>'
    : '<div class="small text-muted py-2">No saved schedule snapshot for today yet. Connect briefly to refresh Today&rsquo;s Queue.</div>';
  var backdrop = document.createElement('div');
  backdrop.id = 'uiOfflineSchedModal';
  backdrop.className = 'ui-modal-backdrop';
  backdrop.setAttribute('role', 'presentation');
  backdrop.setAttribute('data-ui-modal', 'open');
  uiSwapHtml(backdrop,
    '<div class="ui-confirm-dialog ui-dash-modal-dialog" role="dialog" aria-modal="true" aria-labelledby="uiOfflineSchedTitle">' +
      '<div class="ui-confirm-dialog-header d-flex align-items-center justify-content-between">' +
        '<span id="uiOfflineSchedTitle"><i class="fas fa-wifi mr-2" aria-hidden="true"></i>Saved Today&rsquo;s Schedule (Read-Only)</span>' +
        '<button type="button" class="ui-modal-close" data-ui-modal-close="1" aria-label="Close saved schedule">&times;</button>' +
      '</div>' +
      '<div class="ui-dash-modal-body">' + bodyHtml + '</div>' +
    '</div>');
  document.body.appendChild(backdrop);
  if (typeof window.uiOpenModal === 'function') window.uiOpenModal(backdrop, opener || null);
  backdrop.addEventListener('click', function (e) {
    if (e.target === backdrop || (e.target && e.target.closest && e.target.closest('[data-ui-modal-close]'))) {
      if (typeof window.uiCloseModal === 'function') {
        window.uiCloseModal(backdrop, { openerEl: opener || null, onClosed: function () { backdrop.remove(); } });
      } else {
        backdrop.remove();
      }
    }
  });
}

export function wireOfflineAndPwa() {
  if (typeof window === 'undefined' || !document.body) return;
  window.uiOfflineSchedule = {
    save: saveOfflineSchedule,
    load: loadOfflineSchedule,
    clear: wipeAllClientCachesOnSignOut,
    syncFromDom: captureTodayScheduleFromDom,
    openModal: openOfflineScheduleModal,
    syncFromServer: function () {
      if (isPublicAuthPage() || !window.fetch) return Promise.resolve(null);
      return window.fetch('/api/offline-schedule', { credentials: 'same-origin', cache: 'no-store' })
        .then(function (r) { return r.ok ? r.json() : null; })
        .then(function (d) {
          if (d && Array.isArray(d.appointments)) {
            saveOfflineSchedule(d.appointments);
            return d;
          }
          return null;
        }).catch(function () { return null; });
    }
  };

  // Wipe offline snapshots, SW caches, and session storage on sign-out
  document.addEventListener('submit', function (e) {
    var f = e.target;
    if (f && f.getAttribute && /^\/account\/logoff\b/i.test(String(f.getAttribute('action') || ''))) {
      wipeAllClientCachesOnSignOut();
    }
  }, true);
  document.addEventListener('click', function (e) {
    var btn = e.target && e.target.closest ? e.target.closest('.ui-menu-signout-btn') : null;
    if (btn) wipeAllClientCachesOnSignOut();
  }, true);

  if (isPublicAuthPage()) return;

  // Register static-only Service Worker safely (no inline scripts)
  if ('serviceWorker' in navigator) {
    var isSecure = window.location.protocol === 'https:' ||
      window.location.hostname === '127.0.0.1' ||
      window.location.hostname === 'localhost';
    if (isSecure) {
      navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch(function (err) {
        recordUiWarning('sw.register', err);
      });
    }
  }

  captureTodayScheduleFromDom();
  document.body.addEventListener('htmx:afterSwap', function (ev) {
    if (ev && ev.detail && ev.detail.target && ev.detail.target.id === 'todayAppointment') {
      captureTodayScheduleFromDom();
    }
  });

  // Non-blocking slim offline banner
  var banner = null;
  function syncOfflineBanner() {
    var offline = typeof navigator !== 'undefined' && navigator.onLine === false;
    if (!offline) {
      if (banner) banner.remove();
      banner = null;
      return;
    }
    if (!banner) {
      banner = document.createElement('div');
      banner.id = 'uiOfflineBanner';
      banner.className = 'ui-offline-banner';
      banner.setAttribute('role', 'status');
      banner.setAttribute('aria-live', 'polite');
      uiSwapHtml(banner,
        '<span><i class="fas fa-exclamation-triangle mr-2" aria-hidden="true"></i>Offline &mdash; showing saved read-only schedule</span>' +
        '<button type="button" class="btn btn-xs btn-outline-secondary" id="uiOfflineViewSchedBtn">View Saved Schedule</button>');
      var host = document.getElementById('main-content') || document.body;
      host.insertBefore(banner, host.firstChild);
      var viewBtn = banner.querySelector('#uiOfflineViewSchedBtn');
      if (viewBtn) viewBtn.addEventListener('click', function () { openOfflineScheduleModal(viewBtn); });
    }
  }
  syncOfflineBanner();
  window.addEventListener('offline', syncOfflineBanner);
  window.addEventListener('online', function () {
    syncOfflineBanner();
    captureTodayScheduleFromDom();
  });
}

