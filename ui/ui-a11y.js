/* ui/ui-a11y.js - Accessible clinical runtime: unified modal focus trap & scroll lock, drawer trap, tablist roving nav, scrollable regions & ARIA */
(function (window, document) {
  'use strict';

  function debugIgnore(ctx, err) {
    if (window.__UI_DEBUG__ && window.console && typeof window.console.debug === 'function') {
      window.console.debug('[ui-a11y]', ctx, err);
    }
  }

  var FOCUSABLE = [
    'a[href]:not([tabindex="-1"])',
    'button:not([disabled]):not([tabindex="-1"])',
    'input:not([disabled]):not([type="hidden"]):not([tabindex="-1"])',
    'select:not([disabled]):not([tabindex="-1"])',
    'textarea:not([disabled]):not([tabindex="-1"])',
    '[tabindex]:not([tabindex="-1"])'
  ].join(', ');

  var CUSTOM_MODAL_SELECTOR = [
    '.ui-modal-backdrop[data-ui-modal="open"]',
    '.ui-modal-backdrop.is-open',
    '.ui-drawer-backdrop.is-open',
    '.ui-drawer.is-open',
    '.lab-modal-backdrop.is-open',
    '.vid-modal-backdrop.is-open',
    '.profile-modal-backdrop.is-open',
    '.local-modal-backdrop.is-open'
  ].join(', ');

  var DIALOG_INNER_SELECTOR = [
    '[role="dialog"]',
    '[role="alertdialog"]',
    '.ui-confirm-dialog',
    '.ui-drawer',
    '.lab-modal',
    '.vid-modal',
    '.profile-modal',
    '.local-modal'
  ].join(', ');

  var modalStack = [];
  var lastModalTrigger = null;
  var currentOpenBsModal = null;
  var savedBodyOverflow = null;
  var savedHtmlOverflow = null;
  var scrollLocked = false;
  var tooltipEl = null;

  function isVisible(el) {
    if (!el || el.nodeType !== 1) return false;
    var style = window.getComputedStyle(el);
    if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') return false;
    return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
  }

  function resolveElement(elOrSelector) {
    if (!elOrSelector) return null;
    if (typeof elOrSelector === 'string') return document.querySelector(elOrSelector);
    return elOrSelector.nodeType === 1 ? elOrSelector : null;
  }

  function visibleFocusables(root) {
    if (!root) return [];
    return Array.prototype.slice.call(root.querySelectorAll(FOCUSABLE)).filter(function (el) {
      return isVisible(el) && !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true';
    });
  }

  function focusInto(container) {
    if (!container || !isVisible(container)) return;
    if (container.contains(document.activeElement) && document.activeElement !== container) return;
    var auto = container.querySelector('[autofocus]');
    if (auto && isVisible(auto) && !auto.hasAttribute('disabled')) {
      try { auto.focus(); return; } catch (e) { debugIgnore('focusInto.auto', e); }
    }
    var list = visibleFocusables(container);
    var primary = list.filter(function (el) {
      return !el.hasAttribute('data-ui-modal-close') && !el.classList.contains('ui-modal-close') && !el.classList.contains('local-modal-close');
    });
    var firstInput = primary.find(function (el) {
      return /^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName);
    });
    var target = firstInput || primary[0] || list[0] || container;
    if (target === container && !container.hasAttribute('tabindex')) {
      container.setAttribute('tabindex', '-1');
    }
    try { target.focus(); } catch (e) { debugIgnore('focusInto.target', e); }
  }

  function trapFocus(container, e) {
    if (!container) return;
    var list = visibleFocusables(container);
    if (!list.length) {
      e.preventDefault();
      if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
      try { container.focus(); } catch (err) { debugIgnore('trapFocus.container', err); }
      return;
    }
    var first = list[0];
    var last = list[list.length - 1];
    var active = document.activeElement;
    if (e.shiftKey) {
      if (active === first || !container.contains(active)) {
        e.preventDefault();
        last.focus();
      }
    } else if (active === last || !container.contains(active)) {
      e.preventDefault();
      first.focus();
    }
  }

  function lockBodyScroll() {
    if (scrollLocked || !document.body) return;
    savedBodyOverflow = document.body.style.overflow;
    savedHtmlOverflow = document.documentElement ? document.documentElement.style.overflow : '';
    document.body.classList.add('ui-modal-open');
    document.body.style.overflow = 'hidden';
    if (document.documentElement) document.documentElement.style.overflow = 'hidden';
    scrollLocked = true;
  }

  function unlockBodyScrollIfNoneOpen() {
    if (!scrollLocked) return;
    if (modalStack.length > 0 || getActiveCustomModal() || getActiveBootstrapModal()) return;
    if (document.body) {
      document.body.classList.remove('ui-modal-open');
      document.body.style.overflow = savedBodyOverflow !== null ? savedBodyOverflow : '';
    }
    if (document.documentElement) {
      document.documentElement.style.overflow = savedHtmlOverflow !== null ? savedHtmlOverflow : '';
    }
    savedBodyOverflow = null;
    savedHtmlOverflow = null;
    scrollLocked = false;
  }

  function getModalDialogContainer(backdrop) {
    if (!backdrop) return null;
    return backdrop.querySelector(DIALOG_INNER_SELECTOR) || backdrop;
  }

  function getActiveCustomModal() {
    for (var s = modalStack.length - 1; s >= 0; s--) {
      var stEl = modalStack[s] && modalStack[s].el;
      if (stEl && document.contains(stEl) && isVisible(stEl)) {
        return getModalDialogContainer(stEl);
      }
    }
    var backdrops = document.querySelectorAll(CUSTOM_MODAL_SELECTOR);
    for (var i = backdrops.length - 1; i >= 0; i--) {
      if (isVisible(backdrops[i])) {
        return getModalDialogContainer(backdrops[i]);
      }
    }
    return null;
  }

  function getActiveBootstrapModal() {
    var modals = document.querySelectorAll('.modal.show, .modal.in, .modal[style*="display: block"]');
    for (var i = modals.length - 1; i >= 0; i--) {
      if (isVisible(modals[i])) return modals[i];
    }
    return null;
  }

  function getActiveDrawer() {
    if (window.innerWidth > 991) return null;
    var drawer = document.getElementById('dekstopmenu') || document.querySelector('aside.main-sidebar');
    if (!drawer) return null;
    var open = document.body.classList.contains('sidebar-open') ||
      document.body.classList.contains('ui-drawer-open') ||
      drawer.classList.contains('is-open');
    return open ? drawer : null;
  }

  function bindModalBackdropOnce(backdrop) {
    if (!backdrop || backdrop.dataset.uiModalControllerBound === '1') return;
    backdrop.dataset.uiModalControllerBound = '1';
    backdrop.addEventListener('click', function (e) {
      if (e.target === backdrop) {
        if (backdrop.getAttribute('data-ui-modal-static') === '1') return;
        closeModal(backdrop);
        return;
      }
      var closeHit = e.target && e.target.closest ? e.target.closest('[data-ui-modal-close]') : null;
      if (closeHit && backdrop.contains(closeHit)) {
        closeModal(backdrop);
      }
    });
  }

  var autoModalTitleSeq = 0;

  function ensureModalDialogA11y(backdrop) {
    if (!backdrop) return null;
    var dialog = getModalDialogContainer(backdrop);
    if (!dialog) return null;
    if (!dialog.getAttribute('role')) dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    if (!dialog.getAttribute('aria-labelledby') && !dialog.getAttribute('aria-label')) {
      var titleEl = dialog.querySelector('[id$="Title"], .ui-confirm-dialog-header, .modal-title, h1, h2, h3, h4');
      if (titleEl) {
        if (!titleEl.id) {
          autoModalTitleSeq += 1;
          titleEl.id = 'uiModalTitle_' + autoModalTitleSeq;
        }
        dialog.setAttribute('aria-labelledby', titleEl.id);
      }
    }
    return dialog;
  }

  function syncModalStackLayers() {
    modalStack = modalStack.filter(function (entry) {
      return entry && entry.el && document.contains(entry.el) && isVisible(entry.el);
    });
    var visibleBackdrops = document.querySelectorAll(CUSTOM_MODAL_SELECTOR);
    var newlyTracked = [];
    for (var i = 0; i < visibleBackdrops.length; i++) {
      var bd = visibleBackdrops[i];
      if (!isVisible(bd)) continue;
      var tracked = modalStack.some(function (m) { return m.el === bd; });
      if (!tracked) {
        var opener = document.activeElement && document.activeElement !== document.body && !bd.contains(document.activeElement)
          ? document.activeElement
          : null;
        modalStack.push({ el: bd, opener: opener });
        bindModalBackdropOnce(bd);
        var dlg = ensureModalDialogA11y(bd);
        lockBodyScroll();
        newlyTracked.push({ bd: bd, dlg: dlg });
      }
    }
    var topIdx = modalStack.length - 1;
    for (var s = 0; s < modalStack.length; s++) {
      var el = modalStack[s].el;
      var isUnderlay = s < topIdx;
      el.style.zIndex = String(2060 + (s + 1) * 20);
      el.classList.toggle('ui-modal-underlay', isUnderlay);
      if ('inert' in el) el.inert = isUnderlay;
    }
    if (newlyTracked.length) {
      var topNew = newlyTracked[newlyTracked.length - 1];
      setTimeout(function () {
        if (topNew && isVisible(topNew.bd) && modalStack.length && modalStack[modalStack.length - 1].el === topNew.bd) {
          var targetDlg = topNew.dlg || topNew.bd;
          if (!targetDlg.contains(document.activeElement)) {
            focusInto(targetDlg);
          }
        }
      }, 25);
    }
  }

  function isReducedMotion() {
    return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  function applyModalOrigin(dialog, trigger) {
    if (!dialog || dialog.nodeType !== 1) return;
    var ox = '50%';
    var oy = '50%';
    if (trigger && typeof trigger.getBoundingClientRect === 'function') {
      var tr = trigger.getBoundingClientRect();
      var dr = dialog.getBoundingClientRect();
      var tx = tr.left + tr.width / 2;
      var ty = tr.top + tr.height / 2;
      var vw = window.innerWidth || document.documentElement.clientWidth || 0;
      var vh = window.innerHeight || document.documentElement.clientHeight || 0;
      var onScreen = (tr.width > 0 || tr.height > 0) && tx >= 0 && tx <= vw && ty >= 0 && ty <= vh;
      if (onScreen && dr.width > 0 && dr.height > 0) {
        ox = Math.round(tx - dr.left) + 'px';
        oy = Math.round(ty - dr.top) + 'px';
      }
    }
    dialog.style.setProperty('--origin-x', ox);
    dialog.style.setProperty('--origin-y', oy);
  }

  function openModal(elOrSelector, openerEl) {
    var backdrop = resolveElement(elOrSelector);
    if (!backdrop) return null;

    if (typeof backdrop._uiCancelClose === 'function') backdrop._uiCancelClose();

    var trigger = resolveElement(openerEl) ||
      (document.activeElement && document.activeElement !== document.body && !backdrop.contains(document.activeElement)
        ? document.activeElement
        : null);

    // Prune detached or hidden entries, then move existing entry to top of stack or push new entry
    modalStack = modalStack.filter(function (entry) {
      return entry && entry.el && document.contains(entry.el) && isVisible(entry.el) && entry.el !== backdrop;
    });
    modalStack.push({ el: backdrop, opener: trigger });

    bindModalBackdropOnce(backdrop);

    if (backdrop.classList.contains('ui-modal-backdrop') || !/-(modal-backdrop)/.test(backdrop.className)) {
      backdrop.setAttribute('data-ui-modal', 'open');
    }
    backdrop.classList.add('is-open');
    backdrop.classList.remove('ui-modal-underlay', 'ui-modal-origin-closing', 'ui-modal-origin-open');
    backdrop.style.pointerEvents = '';
    if ('inert' in backdrop) backdrop.inert = false;
    backdrop.setAttribute('aria-hidden', 'false');
    if (window.getComputedStyle(backdrop).display === 'none' || backdrop.style.display === 'none') {
      backdrop.style.display = 'flex';
    }

    var dialog = ensureModalDialogA11y(backdrop);
    if (dialog && dialog !== backdrop) {
      dialog.classList.remove('ui-modal-origin-closing', 'ui-modal-origin-open');
      applyModalOrigin(dialog, trigger);
      if (isReducedMotion()) {
        dialog.classList.add('ui-modal-origin-open');
        backdrop.classList.add('ui-modal-origin-open');
      } else {
        window.requestAnimationFrame(function () {
          if (!backdrop._uiClosePending && isVisible(backdrop)) {
            dialog.classList.add('ui-modal-origin-open');
            backdrop.classList.add('ui-modal-origin-open');
          }
        });
      }
    }
    syncModalStackLayers();

    lockBodyScroll();
    hideTooltip();

    setTimeout(function () {
      if (!backdrop._uiClosePending && isVisible(backdrop) && modalStack.length && modalStack[modalStack.length - 1].el === backdrop) {
        focusInto(dialog || backdrop);
      }
    }, 20);
    return backdrop;
  }

  function closeModal(elOrSelector, opts) {
    var cfg = opts || {};
    var backdrop = resolveElement(elOrSelector);
    if (!backdrop && modalStack.length) {
      backdrop = modalStack[modalStack.length - 1].el;
    }
    if (!backdrop) {
      var activeDialog = getActiveCustomModal();
      backdrop = activeDialog ? (activeDialog.closest('.ui-modal-backdrop, .lab-modal-backdrop, .vid-modal-backdrop, .profile-modal-backdrop, .local-modal-backdrop') || activeDialog) : null;
    }
    if (!backdrop) return false;
    if (backdrop._uiClosePending) return true;

    var entry = null;
    for (var i = modalStack.length - 1; i >= 0; i--) {
      if (modalStack[i].el === backdrop) {
        entry = modalStack[i];
        modalStack.splice(i, 1);
        break;
      }
    }

    var dialog = getModalDialogContainer(backdrop);
    var restoreTarget = resolveElement(cfg.openerEl) || (entry && entry.opener);
    var finalized = false;
    var closeTimer = 0;

    function onEnd(e) {
      if (e && e.target !== dialog) return;
      finalizeClose();
    }

    function clearCloseHooks() {
      if (closeTimer) { clearTimeout(closeTimer); closeTimer = 0; }
      if (dialog) dialog.removeEventListener('transitionend', onEnd);
      backdrop._uiClosePending = false;
      backdrop._uiCancelClose = null;
    }

    function finalizeClose() {
      if (finalized) return;
      finalized = true;
      clearCloseHooks();

      if (dialog && dialog !== backdrop) {
        dialog.classList.remove('ui-modal-origin-closing', 'ui-modal-origin-open');
      }
      backdrop.classList.remove('ui-modal-origin-closing', 'ui-modal-origin-open');
      backdrop.style.pointerEvents = '';

      if (backdrop.getAttribute('data-ui-modal') === 'open') {
        backdrop.setAttribute('data-ui-modal', 'closed');
      }
      backdrop.classList.remove('is-open');
      backdrop.classList.remove('ui-modal-underlay');
      if ('inert' in backdrop) backdrop.inert = false;
      backdrop.setAttribute('aria-hidden', 'true');
      backdrop.style.display = 'none';
      backdrop.style.zIndex = '';

      syncModalStackLayers();
      unlockBodyScrollIfNoneOpen();

      try {
        backdrop.dispatchEvent(new CustomEvent('ui:modal-close', { bubbles: true }));
      } catch (e) { debugIgnore('closeModal.event', e); }

      var parentEntry = modalStack.length ? modalStack[modalStack.length - 1] : null;
      if (cfg.restoreFocus !== false) {
        if (parentEntry && parentEntry.el && document.contains(parentEntry.el) && isVisible(parentEntry.el)) {
          var parentDialog = getModalDialogContainer(parentEntry.el);
          setTimeout(function () {
            if (
              restoreTarget &&
              document.contains(restoreTarget) &&
              parentEntry.el.contains(restoreTarget) &&
              isVisible(restoreTarget) &&
              !restoreTarget.hasAttribute('disabled') &&
              typeof restoreTarget.focus === 'function'
            ) {
              try { restoreTarget.focus(); return; } catch (e) { debugIgnore('closeModal.restoreParent', e); }
            }
            focusInto(parentDialog || parentEntry.el);
          }, 25);
        } else if (
          restoreTarget &&
          document.contains(restoreTarget) &&
          isVisible(restoreTarget) &&
          !restoreTarget.hasAttribute('disabled') &&
          typeof restoreTarget.focus === 'function'
        ) {
          setTimeout(function () { try { restoreTarget.focus(); } catch (e) { debugIgnore('closeModal.restore', e); } }, 25);
        }
      }

      if (typeof cfg.onClosed === 'function') {
        try { cfg.onClosed(); } catch (e) { debugIgnore('closeModal.onClosed', e); }
      }
    }

    var shouldAnimate = false;
    if (!cfg.immediate && !isReducedMotion() && dialog && dialog !== backdrop && isVisible(backdrop)) {
      var dur = window.getComputedStyle(dialog).transitionDuration || '';
      var hasTransition = dur.split(',').some(function (part) {
        var v = parseFloat(part);
        return isFinite(v) && v > 0;
      });
      shouldAnimate = hasTransition;
    }

    if (!shouldAnimate) {
      finalizeClose();
      return true;
    }

    backdrop._uiClosePending = true;
    backdrop._uiCancelClose = function () {
      if (finalized) return;
      finalized = true;
      clearCloseHooks();
      if (dialog && dialog !== backdrop) {
        dialog.classList.remove('ui-modal-origin-closing', 'ui-modal-origin-open');
      }
      backdrop.classList.remove('ui-modal-origin-closing', 'ui-modal-origin-open');
      backdrop.style.pointerEvents = '';
      if ('inert' in backdrop) backdrop.inert = false;
    };

    applyModalOrigin(dialog, restoreTarget);
    backdrop.style.pointerEvents = 'none';
    if ('inert' in backdrop) backdrop.inert = true;
    dialog.classList.remove('ui-modal-origin-open');
    backdrop.classList.remove('ui-modal-origin-open');
    void dialog.offsetWidth;
    dialog.classList.add('ui-modal-origin-closing');
    backdrop.classList.add('ui-modal-origin-closing');
    dialog.addEventListener('transitionend', onEnd);
    closeTimer = setTimeout(finalizeClose, 240);
    return true;
  }

  function closeBootstrapModal(modal) {
    if (!modal) return;
    var closeBtn = modal.querySelector('.close, [data-dismiss="modal"], .btn-close');
    if (closeBtn) {
      closeBtn.click();
    }
    if (isVisible(modal)) {
      modal.classList.remove('show', 'in');
      modal.style.display = 'none';
      modal.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      document.querySelectorAll('.modal-backdrop').forEach(function (b) { b.remove(); });
    }
    restoreModalFocus();
    unlockBodyScrollIfNoneOpen();
  }

  function restoreModalFocus() {
    var trig = lastModalTrigger;
    lastModalTrigger = null;
    currentOpenBsModal = null;
    if (trig && document.contains(trig) && typeof trig.focus === 'function') {
      setTimeout(function () { try { trig.focus(); } catch (e) { debugIgnore('restoreModalFocus', e); } }, 30);
    }
  }

  function syncModalFocusState() {
    var openBs = getActiveBootstrapModal();
    if (openBs !== currentOpenBsModal) {
      if (openBs) {
        var act = document.activeElement;
        if (act && act !== document.body && !openBs.contains(act)) {
          lastModalTrigger = act;
        }
        currentOpenBsModal = openBs;
        if (!openBs.getAttribute('role')) openBs.setAttribute('role', 'dialog');
        openBs.setAttribute('aria-modal', 'true');
        lockBodyScroll();
        setTimeout(function () { focusInto(openBs); }, 40);
      } else {
        restoreModalFocus();
        unlockBodyScrollIfNoneOpen();
      }
    }

    // Track declarative .ui-modal-backdrop[data-ui-modal="open"] or legacy .is-open modals opened outside uiOpenModal
    syncModalStackLayers();
    if (modalStack.length === 0) {
      unlockBodyScrollIfNoneOpen();
    }
  }

  function hideTooltip() {
    if (tooltipEl) tooltipEl.style.display = 'none';
  }

  function showTooltip(target, label) {
    if (!label || window.innerWidth < 992) return;
    if (document.documentElement.classList.contains('ui-sidebar-expanded') || document.body.classList.contains('ui-sidebar-expanded')) return;
    if (!tooltipEl) {
      tooltipEl = document.createElement('div');
      tooltipEl.className = 'ui-tooltip';
      tooltipEl.setAttribute('role', 'tooltip');
      tooltipEl.style.display = 'none';
      document.body.appendChild(tooltipEl);
    }
    tooltipEl.textContent = label;
    tooltipEl.style.display = 'block';
    var rect = target.getBoundingClientRect();
    tooltipEl.style.left = Math.round(rect.right + 10) + 'px';
    tooltipEl.style.top = Math.round(rect.top + (rect.height - tooltipEl.offsetHeight) / 2) + 'px';
  }

  function resolveSidebarActiveKey(pathname, search) {
    var p = (pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
    var q = (search || '').toLowerCase();
    if (p === '/' || p === '/home' || p === '/home/index') return 'dashboard';
    if (p.indexOf('/calendar') === 0) return 'calendar';
    if (p.indexOf('/home/appointmentlist') === 0) return 'appointments';
    if (p.indexOf('/home/search') === 0 || p === '/search' || p.indexOf('/patient/') === 0 || p.indexOf('/dental/') === 0) return 'patients';
    if (p.indexOf('/lab') === 0) return 'lab';
    if (p.indexOf('/patientconnect') === 0) return 'patientconnect';
    if (p.indexOf('/report') === 0) {
      if (/(?:^|[?&])module=billing(?:&|$)/.test(q)) return 'billing';
      return 'reports';
    }
    if (p.indexOf('/home/videos') === 0) return 'videos';
    if (p.indexOf('/social') === 0) return 'social';
    if (p.indexOf('/home/expenses') === 0 || p.indexOf('/expense') === 0) return 'expenses';
    if (p.indexOf('/inventory/supplier') === 0) return 'settings';
    if (p.indexOf('/inventory/index') === 0 || p.indexOf('/inventory/inventory') === 0 || p.indexOf('/home/inventory') === 0) return 'inventory';
    if (
      p === '/home/profile' || p.indexOf('/home/profileview') === 0 || p === '/profileview' ||
      p.indexOf('/home/myaccount') === 0 || p.indexOf('/home/usage') === 0 ||
      p.indexOf('/home/paymenthistory') === 0 || p.indexOf('/home/faq') === 0 || p.indexOf('/home/support') === 0
    ) {
      return 'profile';
    }
    if (p.indexOf('/account/logoff') === 0) return 'signout';
    if (
      p.indexOf('/home/settings') === 0 || p === '/settings' ||
      p.indexOf('/home/users') === 0 || p === '/users' ||
      p.indexOf('/home/locations') === 0 || p === '/locations' ||
      p.indexOf('/home/consultation') === 0 || p.indexOf('/home/clinicalnotes') === 0 ||
      p.indexOf('/home/drugs') === 0 || p.indexOf('/home/remedies') === 0 || p === '/remedies' ||
      p.indexOf('/home/packageremedies') === 0 || p === '/packageremedies' ||
      p.indexOf('/home/procedure') === 0 || p === '/procedure' ||
      p.indexOf('/home/treatmentpackages') === 0 || p === '/treatmentpackages' ||
      p.indexOf('/home/appointmenttiming') === 0 ||
      p.indexOf('/home/prescriptions') === 0 || p.indexOf('/home/lab') === 0 ||
      p.indexOf('/home/supplier') === 0 || p === '/supplier' ||
      p.indexOf('/home/expense') === 0 || p.indexOf('/home/groups') === 0 || p === '/groups' ||
      p.indexOf('/home/referr') === 0 || p === '/referral' || p.indexOf('/home/dental') === 0 ||
      p.indexOf('/home/fees') === 0 || p === '/fees' ||
      p.indexOf('/home/paymenttypes') === 0 || p.indexOf('/home/consents') === 0 || p === '/consents' ||
      p.indexOf('/home/medicalconditions') === 0 || p === '/medicalconditions' ||
      p.indexOf('/home/deactivatedpatients') === 0
    ) {
      return 'settings';
    }
    return '';
  }

  function syncSidebarToggleLabel() {
    if (document.body && document.documentElement.classList.contains('ui-sidebar-expanded') && !document.body.classList.contains('ui-sidebar-expanded')) {
      document.body.classList.add('ui-sidebar-expanded');
    }
    var btn = document.getElementById('uiSidebarToggleBtn');
    if (!btn) return;
    var expanded = document.documentElement.classList.contains('ui-sidebar-expanded') ||
      (document.body && document.body.classList.contains('ui-sidebar-expanded'));
    btn.setAttribute('aria-expanded', expanded ? 'true' : 'false');
    btn.setAttribute('aria-label', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
    btn.setAttribute('title', expanded ? 'Collapse navigation labels' : 'Expand navigation labels');
    var icon = btn.querySelector('i');
    if (icon) icon.className = expanded ? 'fas fa-angle-double-left' : 'fas fa-angle-double-right';
    var lbl = btn.querySelector('.ui-sidebar-toggle-label');
    if (lbl) lbl.textContent = expanded ? 'Collapse' : 'Expand';
  }

  function enhanceSidebarNav() {
    syncSidebarToggleLabel();
    var activeKey = resolveSidebarActiveKey(window.location.pathname || '/', window.location.search || '');
    var keyToId = {
      dashboard: 'menuDashboard',
      calendar: 'menuCalendar',
      appointments: 'menuCalendar',
      patients: 'menuSearch',
      lab: 'menuLab',
      inventory: 'menuLab',
      expenses: 'menuBilling',
      billing: 'menuBilling',
      patientconnect: 'menuSettings',
      reports: 'menuBilling',
      videos: 'menuSettings',
      social: 'menuSettings',
      settings: 'menuSettings',
      profile: 'menuSettings',
      signout: ''
    };
    var targetLiId = activeKey ? keyToId[activeKey] : '';
    var path = (window.location.pathname || '/').toLowerCase().replace(/\/+$/, '') || '/';
    var foundSidebarActive = false;

    document.querySelectorAll('#dekstopmenu .sidebar-menu a, aside.main-sidebar .sidebar-menu a').forEach(function (a) {
      var li = a.parentElement && a.parentElement.tagName === 'LI' ? a.parentElement : null;
      var hrefRaw = (a.getAttribute('href') || '').toLowerCase();
      var hrefPath = hrefRaw.split('?')[0].replace(/\/+$/, '') || '/';
      var isCurrent = false;
      if (targetLiId && li && li.id === targetLiId) {
        isCurrent = true;
      } else if (!targetLiId && hrefPath === path) {
        isCurrent = true;
      }
      if (isCurrent && foundSidebarActive) isCurrent = false;
      if (isCurrent) foundSidebarActive = true;

      if (isCurrent) {
        a.setAttribute('aria-current', 'page');
      } else {
        a.removeAttribute('aria-current');
      }
      if (li) {
        li.classList.toggle('active', isCurrent);
      }

      var label = a.getAttribute('aria-label') || a.getAttribute('title') || a.getAttribute('data-original-title') || (a.textContent || '').replace(/\s+/g, ' ').trim();
      if (label && !a.getAttribute('aria-label')) a.setAttribute('aria-label', label);

      if (label && !a.dataset.uiTooltipBound) {
        a.dataset.uiTooltipBound = '1';
        a.addEventListener('mouseenter', function () { showTooltip(a, label); });
        a.addEventListener('focus', function () { showTooltip(a, label); });
        a.addEventListener('mouseleave', hideTooltip);
        a.addEventListener('blur', hideTooltip);
      }
    });
  }

  function enhanceScrollableRegions() {
    var usedLabels = Object.create(null);
    document.querySelectorAll('.table-responsive').forEach(function (wrap, idx) {
      if (!wrap.hasAttribute('tabindex')) wrap.setAttribute('tabindex', '0');
      if (!wrap.getAttribute('role')) wrap.setAttribute('role', 'region');
      var existing = wrap.getAttribute('aria-label');
      var base = existing;
      if (!base) {
        var table = wrap.querySelector('table');
        var caption = table && table.querySelector('caption');
        var card = wrap.closest('.card, .box, section');
        var heading = card && card.querySelector('h1, h2, h3, h4, .card-title, .box-title');
        var containerId = (wrap.parentElement && wrap.parentElement.id) || (table && table.id) || '';
        var rawId = containerId.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/[_-]+/g, ' ').trim();
        base = (caption && caption.textContent.trim()) ||
          (heading && heading.textContent.trim()) ||
          (rawId ? (/\btable$/i.test(rawId) ? rawId : rawId + ' table') : 'Scrollable data table');
        base = base.slice(0, 72);
      }
      var key = base.toLowerCase();
      var unique = base;
      if (usedLabels[key]) {
        usedLabels[key]++;
        unique = base + ' ' + usedLabels[key];
      } else {
        usedLabels[key] = 1;
      }
      if (!existing || usedLabels[key] > 1) {
        wrap.setAttribute('aria-label', unique || ('Scrollable data table ' + (idx + 1)));
      }
    });
  }

  function getTabItems(tablist) {
    if (!tablist) return [];
    var seen = [];
    Array.prototype.forEach.call(tablist.querySelectorAll('[role="tab"]'), function (el) {
      if (seen.indexOf(el) === -1) seen.push(el);
    });
    Array.prototype.forEach.call(tablist.children || [], function (el) {
      if ((el.tagName === 'BUTTON' || el.tagName === 'A') && seen.indexOf(el) === -1) {
        seen.push(el);
      }
    });
    return seen.filter(function (el) {
      return !el.hasAttribute('disabled') && el.getAttribute('aria-hidden') !== 'true' && isVisible(el);
    });
  }

  function syncTablistRovingIndex(tablist) {
    var tabs = getTabItems(tablist);
    if (!tabs.length) return;
    var activeIdx = -1;
    tabs.forEach(function (tab, idx) {
      if (!tab.getAttribute('role')) tab.setAttribute('role', 'tab');
      var selected = tab.getAttribute('aria-selected') === 'true' ||
        tab.classList.contains('is-active') ||
        tab.classList.contains('active');
      if (selected && activeIdx === -1) activeIdx = idx;
    });
    if (activeIdx === -1) activeIdx = 0;
    tabs.forEach(function (tab, idx) {
      var isAct = idx === activeIdx;
      tab.setAttribute('tabindex', isAct ? '0' : '-1');
      if (!tab.hasAttribute('aria-selected')) {
        tab.setAttribute('aria-selected', isAct ? 'true' : 'false');
      }
    });
  }

  function enhanceTablists() {
    document.querySelectorAll('[role="tablist"]').forEach(function (tablist) {
      syncTablistRovingIndex(tablist);
      if (!tablist.dataset.uiTabNavBound) {
        tablist.dataset.uiTabNavBound = '1';
        tablist.addEventListener('click', function (e) {
          var hit = e.target && e.target.closest ? e.target.closest('[role="tab"], button, a') : null;
          if (!hit || !tablist.contains(hit)) return;
          setTimeout(function () { syncTablistRovingIndex(tablist); }, 0);
        });
      }
    });
  }

  function fixZingChartRegion() {
    document.querySelectorAll('#chartDiv3-text-ruler, [id$="-text-ruler"], .zc-text-ruler').forEach(function (node) {
      node.setAttribute('aria-hidden', 'true');
      node.setAttribute('role', 'presentation');
    });
  }

  function enhanceA11y() {
    var main = document.querySelector('main, .content-wrapper, .right-side, #contentPadding');
    if (main && !main.getAttribute('role')) main.setAttribute('role', 'main');

    var skipTarget = document.getElementById('main-content');
    if (skipTarget && skipTarget.tagName === 'A' && !skipTarget.hasAttribute('href')) {
      skipTarget.removeAttribute('aria-label');
    }

    document.querySelectorAll('i[class*="fa-"], span[class*="glyphicon"]').forEach(function (icon) {
      if (!icon.hasAttribute('aria-hidden')) icon.setAttribute('aria-hidden', 'true');
    });

    document.querySelectorAll('#dekstopMenuIcon, [data-toggle="offcanvas"]').forEach(function (t) {
      if (!t.getAttribute('aria-label')) t.setAttribute('aria-label', 'Toggle navigation menu');
      if (!t.hasAttribute('aria-expanded')) t.setAttribute('aria-expanded', 'false');
      if (!t.getAttribute('aria-controls') && document.getElementById('dekstopmenu')) {
        t.setAttribute('aria-controls', 'dekstopmenu');
      }
    });

    document.querySelectorAll('a, button').forEach(function (el) {
      var isAnchorWithoutHref = el.tagName === 'A' && !el.hasAttribute('href');
      if (isAnchorWithoutHref) {
        if (el.id === 'main-content') {
          el.removeAttribute('aria-label');
          return;
        }
        if (el.hasAttribute('aria-label') || el.hasAttribute('onclick') || el.hasAttribute('data-id') || el.hasAttribute('data-url') || el.hasAttribute('title')) {
          if (!el.getAttribute('role')) el.setAttribute('role', 'button');
          if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
        }
      }
      if (el.getAttribute('aria-label') || (el.textContent || '').trim()) return;
      var hint = el.getAttribute('title') || el.getAttribute('data-original-title') || el.id || '';
      if (hint) el.setAttribute('aria-label', hint.replace(/[_-]+/g, ' ').trim());
    });

    document.querySelectorAll('.fc-prev-button').forEach(function (btn) {
      if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', 'Previous period');
    });
    document.querySelectorAll('.fc-next-button').forEach(function (btn) {
      if (!btn.getAttribute('aria-label')) btn.setAttribute('aria-label', 'Next period');
    });
    document.querySelectorAll('.fc-time-grid-container').forEach(function (grid) {
      if (!grid.hasAttribute('tabindex')) grid.setAttribute('tabindex', '0');
      if (!grid.getAttribute('aria-label')) grid.setAttribute('aria-label', 'Appointment schedule grid');
    });
    document.querySelectorAll('.d-flex.flex-nowrap.text-center, #appointmentDayScroll .appointmentDays').forEach(function (strip) {
      if (!strip.hasAttribute('tabindex')) strip.setAttribute('tabindex', '0');
      if (!strip.getAttribute('aria-label')) strip.setAttribute('aria-label', 'Appointment dates');
    });
    document.querySelectorAll('th.fc-axis').forEach(function (th) {
      if (!(th.textContent || '').trim() && !th.querySelector('.sr-only')) {
        var span = document.createElement('span');
        span.className = 'sr-only';
        span.textContent = 'Time';
        th.appendChild(span);
      }
    });

    document.querySelectorAll('.ui-slider-handle').forEach(function (h, idx) {
      if (!h.getAttribute('aria-label')) {
        h.setAttribute('aria-label', idx === 0 ? 'Minimum range value' : 'Maximum range value');
      }
    });

    document.querySelectorAll('img:not([alt])').forEach(function (img) {
      img.setAttribute('alt', '');
    });

    enhanceScrollableRegions();
    enhanceTablists();
    fixZingChartRegion();
    enhanceSidebarNav();
    syncModalFocusState();
  }

  // Global keyboard handler: Tab focus trap, Escape close topmost overlay, Tablist Arrow/Home/End roving nav, Enter/Space on role="button" anchors
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      hideTooltip();
      syncModalStackLayers();
      var custom = getActiveCustomModal();
      if (custom) {
        var backdrop = custom.closest('.ui-modal-backdrop, .ui-drawer-backdrop, .ui-drawer, .lab-modal-backdrop, .vid-modal-backdrop, .profile-modal-backdrop, .local-modal-backdrop') || custom;
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        var ev = new CustomEvent('ui:escape-modal', { bubbles: true, cancelable: true });
        backdrop.dispatchEvent(ev);
        if (ev.defaultPrevented) return;
        var closeBtns = backdrop.querySelectorAll('[data-ui-modal-close]');
        var closeBtn = null;
        for (var cb = 0; cb < closeBtns.length; cb++) {
          if (!closeBtns[cb].hasAttribute('disabled') && isVisible(closeBtns[cb])) {
            closeBtn = closeBtns[cb];
            break;
          }
        }
        if (closeBtn) {
          closeBtn.click();
          if (document.contains(backdrop) && isVisible(backdrop)) closeModal(backdrop);
          return;
        }
        if (document.contains(backdrop) && isVisible(backdrop)) {
          closeModal(backdrop);
        }
        return;
      }
      var bs = getActiveBootstrapModal();
      if (bs) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        closeBootstrapModal(bs);
        return;
      }
      var activeDrw = getActiveDrawer();
      if (activeDrw) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        if (typeof window.uiCloseDrawer === 'function') {
          window.uiCloseDrawer(true);
        } else {
          document.body.classList.remove('sidebar-open', 'ui-drawer-open');
          activeDrw.classList.remove('is-open');
          var trig = document.getElementById('dekstopMenuIcon') || document.querySelector('[data-toggle="offcanvas"]');
          if (trig) { trig.setAttribute('aria-expanded', 'false'); try { trig.focus(); } catch (err) { debugIgnore('escape.drawerFocus', err); } }
        }
        return;
      }
      var openPopover = document.querySelector('#uiQuickBookPopover, #uiBookedSlotPopover, .ui-slot-popover, .ui-qb-popover');
      if (openPopover) {
        e.preventDefault();
        e.stopPropagation();
        e.stopImmediatePropagation();
        openPopover.remove();
        return;
      }
    }
  }, true);

  document.addEventListener('keydown', function (e) {
    if (e.key === 'Tab') {
      syncModalStackLayers();
      var customModal = getActiveCustomModal();
      if (customModal) { trapFocus(customModal, e); return; }
      var bsModal = getActiveBootstrapModal();
      if (bsModal) { trapFocus(bsModal, e); return; }
      var drawer = getActiveDrawer();
      if (drawer) { trapFocus(drawer, e); return; }
      return;
    }

    if (e.key === 'Escape') {
      return;
    }

    // WAI-ARIA Tablist roving keyboard navigation (ArrowLeft / ArrowRight / ArrowUp / ArrowDown / Home / End)
    var tablist = e.target && e.target.closest ? e.target.closest('[role="tablist"]') : null;
    if (tablist) {
      var tabs = getTabItems(tablist);
      var currentTab = e.target.closest('[role="tab"], button, a');
      var curIdx = currentTab ? tabs.indexOf(currentTab) : -1;
      if (curIdx >= 0 && tabs.length > 1) {
        var isVertical = tablist.getAttribute('aria-orientation') === 'vertical';
        var nextIdx = -1;
        if (e.key === 'ArrowRight' || (isVertical && e.key === 'ArrowDown')) {
          nextIdx = (curIdx + 1) % tabs.length;
        } else if (e.key === 'ArrowLeft' || (isVertical && e.key === 'ArrowUp')) {
          nextIdx = (curIdx - 1 + tabs.length) % tabs.length;
        } else if (e.key === 'Home') {
          nextIdx = 0;
        } else if (e.key === 'End') {
          nextIdx = tabs.length - 1;
        }
        if (nextIdx >= 0) {
          e.preventDefault();
          var targetTab = tabs[nextIdx];
          tabs.forEach(function (t, idx) { t.setAttribute('tabindex', idx === nextIdx ? '0' : '-1'); });
          try { targetTab.focus(); } catch (err) { debugIgnore('tablist.focus', err); }
          targetTab.click();
          syncTablistRovingIndex(tablist);
          return;
        }
      }
    }

    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.tagName === 'A' && e.target.getAttribute('role') === 'button') {
      e.preventDefault();
      e.target.click();
    }
  });

  // Track Bootstrap modal triggers & focus restoration
  document.addEventListener('click', function (e) {
    var trig = e.target && e.target.closest ? e.target.closest('[data-toggle="modal"], [data-bs-toggle="modal"], [data-ui-modal-open]') : null;
    if (trig) {
      lastModalTrigger = trig;
      var modalTarget = trig.getAttribute('data-ui-modal-open');
      if (modalTarget) {
        e.preventDefault();
        openModal(modalTarget, trig);
      }
    }
  }, true);

  function boot() {
    enhanceA11y();
    setTimeout(enhanceA11y, 180);
    setTimeout(fixZingChartRegion, 600);
    setTimeout(fixZingChartRegion, 1500);

    document.addEventListener('htmx:afterRequest', function () {
      setTimeout(enhanceA11y, 40);
    });
    document.addEventListener('dentagram:data-changed', function () {
      setTimeout(enhanceA11y, 40);
    });

    if (window.MutationObserver && document.body) {
      var raf = 0;
      var obs = new window.MutationObserver(function () {
        if (raf) return;
        raf = window.requestAnimationFrame(function () {
          raf = 0;
          fixZingChartRegion();
          enhanceScrollableRegions();
          enhanceTablists();
          syncModalFocusState();
        });
      });
      obs.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style', 'data-ui-modal'] });
    }
  }

  window.uiOpenModal = openModal;
  window.uiCloseModal = closeModal;
  window.uiA11y = {
    enhance: enhanceA11y,
    visibleFocusables: visibleFocusables,
    focusInto: focusInto,
    trapFocus: trapFocus,
    openModal: openModal,
    closeModal: closeModal,
    syncTablist: syncTablistRovingIndex
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  document.addEventListener('htmx:afterSwap', enhanceA11y);
})(window, document);
