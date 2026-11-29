/* ui/ui-a11y.js - Accessible modal focus/Escape trap, drawer keyboard close, dynamic widget labels */
(function () {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;

  var FOCUSABLE = 'a[href]:not([tabindex="-1"]), button:not([disabled]):not([tabindex="-1"]), input:not([disabled]):not([type="hidden"]):not([tabindex="-1"]), select:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]):not([tabindex="-1"]), [tabindex]:not([tabindex="-1"])';
  var lastModalTrigger = null;
  var lastDrawerTrigger = null;
  var currentOpenModal = null;

  function focusIntoModal(m) {
    if (!m || getComputedStyle(m).display === 'none') return;
    if (m.contains(document.activeElement)) return;
    var f = visibleFocusables(m);
    try { (f[0] || m).focus(); } catch (e) {}
  }

  function visibleFocusables(root) {
    return Array.prototype.slice.call(root.querySelectorAll(FOCUSABLE)).filter(function (el) {
      return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
    });
  }

  function activeModal() {
    var modals = document.querySelectorAll('.modal.show, .modal.in, .modal[style*="display: block"]');
    for (var i = modals.length - 1; i >= 0; i--) {
      if (getComputedStyle(modals[i]).display !== 'none') return modals[i];
    }
    return null;
  }

  function closeModal(m) {
    if (!m) return;
    if (window.jQuery && typeof window.jQuery(m).modal === 'function') {
      window.jQuery(m).modal('hide');
    }
    if (getComputedStyle(m).display !== 'none') {
      m.classList.remove('show', 'in');
      m.style.display = 'none';
      m.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('modal-open');
      document.querySelectorAll('.modal-backdrop').forEach(function (b) { b.remove(); });
      if (lastModalTrigger && typeof lastModalTrigger.focus === 'function') {
        try { lastModalTrigger.focus(); } catch (e) {}
      }
    }
  }

  function activeDrawer() {
    if (document.body.classList.contains('sidebar-open')) {
      return document.getElementById('dekstopmenu') || document.querySelector('.main-sidebar');
    }
    var backdrop = document.getElementById('drawershow');
    var drawer = document.querySelector('.sidedrawer');
    if (backdrop && (backdrop.classList.contains('show') || getComputedStyle(drawer || backdrop).zIndex === '999')) {
      return drawer || backdrop;
    }
    return null;
  }

  function closeDrawer() {
    if (document.body.classList.contains('sidebar-open')) {
      document.body.classList.remove('sidebar-open');
    } else {
      var closeBtn = document.getElementById('menuclose') || document.querySelector('.filtercloseclick') || document.getElementById('drawershow');
      if (closeBtn) closeBtn.click();
    }
    if (lastDrawerTrigger && typeof lastDrawerTrigger.focus === 'function') {
      var trig = lastDrawerTrigger;
      setTimeout(function () { try { trig.focus(); } catch (e) {} }, 60);
    }
  }

  function trapFocus(container, e) {
    var f = visibleFocusables(container);
    if (!f.length) {
      e.preventDefault();
      if (!container.hasAttribute('tabindex')) container.setAttribute('tabindex', '-1');
      container.focus();
      return;
    }
    var first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || !container.contains(document.activeElement))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (document.activeElement === last || !container.contains(document.activeElement))) {
      e.preventDefault();
      first.focus();
    }
  }

  function syncWidgets() {
    var openM = activeModal();
    if (openM !== currentOpenModal) {
      if (openM) {
        if (!lastModalTrigger || !document.contains(lastModalTrigger)) {
          var act = document.activeElement;
          if (act && act !== document.body && !openM.contains(act)) lastModalTrigger = act;
        }
        currentOpenModal = openM;
        setTimeout(function () { focusIntoModal(openM); }, 50);
        setTimeout(function () { focusIntoModal(openM); }, 200);
      } else {
        currentOpenModal = null;
        if (lastModalTrigger && document.contains(lastModalTrigger) && typeof lastModalTrigger.focus === 'function') {
          var trig = lastModalTrigger;
          lastModalTrigger = null;
          setTimeout(function () { try { trig.focus(); } catch (e) {} }, 30);
        }
      }
    }

    document.querySelectorAll('#dekstopMenuIcon, [data-toggle="offcanvas"]').forEach(function (t) {
      if (!t.getAttribute('aria-label')) t.setAttribute('aria-label', 'Toggle navigation menu');
    });

    document.querySelectorAll('.modal').forEach(function (m) {
      if (!m.hasAttribute('tabindex')) m.setAttribute('tabindex', '-1');
      if (!m.hasAttribute('role')) m.setAttribute('role', 'dialog');
      if (!m.hasAttribute('aria-modal')) m.setAttribute('aria-modal', 'true');
    });

    document.querySelectorAll('.fc-prev-button').forEach(function (b) {
      if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Previous period');
    });
    document.querySelectorAll('.fc-next-button').forEach(function (b) {
      if (!b.getAttribute('aria-label')) b.setAttribute('aria-label', 'Next period');
    });
    document.querySelectorAll('.fc-time-grid-container').forEach(function (g) {
      if (!g.hasAttribute('tabindex')) g.setAttribute('tabindex', '0');
      if (!g.getAttribute('aria-label')) g.setAttribute('aria-label', 'Appointment time slots grid');
    });

    document.querySelectorAll('button.define_btn, button.define-Appointment-circle').forEach(function (b) {
      if (!b.getAttribute('aria-label') && !b.textContent.trim()) {
        b.setAttribute('aria-label', 'Appointment status indicator');
      }
    });

    document.querySelectorAll('a.btnAppointment').forEach(function (a) {
      if (!a.hasAttribute('role')) a.setAttribute('role', 'button');
      if (!a.hasAttribute('tabindex')) a.setAttribute('tabindex', '0');
      if (!a.getAttribute('aria-label')) a.setAttribute('aria-label', a.getAttribute('title') || 'Cancel Appointment');
    });

    var handles = document.querySelectorAll('#slider-3 .ui-slider-handle');
    if (handles.length) {
      var labels = ['Minimum patient age', 'Maximum patient age'];
      handles.forEach(function (h, idx) {
        if (h.tagName === 'A' && h.hasAttribute('href')) {
          h.removeAttribute('href');
          if (!h.hasAttribute('tabindex')) h.setAttribute('tabindex', '0');
        }
        h.setAttribute('role', 'slider');
        h.setAttribute('aria-label', labels[idx] || 'Age bound');
        h.setAttribute('aria-valuemin', '0');
        h.setAttribute('aria-valuemax', '100');
        if (window.jQuery && window.jQuery('#slider-3').slider) {
          try {
            var vals = window.jQuery('#slider-3').slider('values');
            if (vals && vals[idx] !== undefined) h.setAttribute('aria-valuenow', String(vals[idx]));
          } catch (e) {}
        }
      });
    }

    document.querySelectorAll('.innerListviewLinkGroup .sidebar-list-item').forEach(function (el) {
      var txt = el.querySelector('.listItemtxt');
      var label = txt ? txt.textContent.trim() : (el.getAttribute('aria-label') || '');
      if (!label) {
        var img = el.querySelector('img[title]');
        if (img) label = img.getAttribute('title') || '';
      }
      if (label && !el.getAttribute('aria-label')) {
        el.setAttribute('aria-label', label);
      }
      var iconImg = el.querySelector('img');
      if (iconImg) {
        iconImg.setAttribute('alt', '');
        iconImg.setAttribute('aria-hidden', 'true');
      }
    });

    var brandLogo = document.getElementById('desktopLogo');
    if (brandLogo && !brandLogo.getAttribute('alt')) {
      brandLogo.setAttribute('alt', 'Pulse Dental Clinic');
    }
    var logoLinks = document.querySelectorAll('#PulseNavLogo > a');
    logoLinks.forEach(function (lnk, idx) {
      if (idx === 0) {
        if (!lnk.getAttribute('aria-label')) lnk.setAttribute('aria-label', 'Pulse Dental Clinic Dashboard');
      } else {
        lnk.setAttribute('aria-hidden', 'true');
        lnk.setAttribute('tabindex', '-1');
        lnk.style.display = 'none';
      }
    });

    document.querySelectorAll('nav.fixed-top').forEach(function (nav) {
      if (!nav.getAttribute('aria-label')) nav.setAttribute('aria-label', 'Primary navigation');
    });
    var tlNav = document.getElementById('mobileTimelineFilter');
    if (tlNav && !tlNav.getAttribute('aria-label')) {
      tlNav.setAttribute('aria-label', 'Timeline filters');
    }
    document.querySelectorAll('.fc thead th').forEach(function (th) {
      if (!th.textContent.trim() && !th.querySelector('.ui-sr-only')) {
        var sr = document.createElement('span');
        sr.className = 'ui-sr-only';
        sr.textContent = th.classList.contains('fc-axis') ? 'Time' : 'Day';
        th.appendChild(sr);
      }
    });
    document.querySelectorAll('.btncheckin:not([href]), .apptPay:not([href]), .btnConsultation:not([href])').forEach(function (a) {
      if (!a.getAttribute('role')) a.setAttribute('role', 'button');
      if (!a.hasAttribute('tabindex')) a.setAttribute('tabindex', '0');
    });

    document.querySelectorAll('.table-responsive').forEach(function (el) {
      if (!el.hasAttribute('tabindex')) el.setAttribute('tabindex', '0');
    });

    document.querySelectorAll('[id$="-text-ruler"]').forEach(function (el) {
      el.setAttribute('aria-hidden', 'true');
    });

    document.querySelectorAll('.form-group .form-control, .form-control').forEach(function (inp) {
      var invalid = inp.closest('.has-error') !== null;
      if (invalid) inp.setAttribute('aria-invalid', 'true');
      else if (inp.hasAttribute('aria-invalid')) inp.removeAttribute('aria-invalid');
    });
  }

  document.addEventListener('click', function (e) {
    var modalBtn = e.target.closest('[data-toggle="modal"]');
    if (modalBtn) lastModalTrigger = modalBtn;
    var drawerBtn = e.target.closest('#menu:not(#menuclose), [data-target="#drawershow"], [data-toggle="offcanvas"], .sidebar-toggle');
    if (drawerBtn) {
      lastDrawerTrigger = drawerBtn;
      setTimeout(function () {
        var dr = activeDrawer();
        if (dr) {
          var f = visibleFocusables(dr)[0];
          if (f) try { f.focus(); } catch (err) {}
        }
      }, 60);
    } else if (document.body.classList.contains('sidebar-open') && window.innerWidth <= 991) {
      var sb = document.getElementById('dekstopmenu') || document.querySelector('.main-sidebar');
      if (sb && !sb.contains(e.target) && !e.target.closest('#dekstopMenuIcon')) {
        closeDrawer();
      }
    }
  }, true);

  document.addEventListener('keydown', function (e) {
    if ((e.key === 'Enter' || e.key === ' ') && e.target.matches('a.btnAppointment, [role="button"]:not(button):not(input):not([href])')) {
      e.preventDefault();
      e.target.click();
      return;
    }
    var m = activeModal();
    if (m) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeModal(m);
        return;
      }
      if (e.key === 'Tab') trapFocus(m, e);
      return;
    }
    var dr = activeDrawer();
    if (dr) {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        closeDrawer();
      } else if (e.key === 'Tab') {
        trapFocus(dr, e);
      }
    }
  }, true);

  function bindBootstrapHooks() {
    if (!window.jQuery) return;
    window.jQuery(document)
      .on('show.bs.modal', '.modal', function () {
        var m = this;
        if (!lastModalTrigger || !document.contains(lastModalTrigger)) {
          lastModalTrigger = document.activeElement;
        }
        setTimeout(function () {
          if (getComputedStyle(m).display !== 'none' && !m.contains(document.activeElement)) {
            var f = visibleFocusables(m);
            try { (f[0] || m).focus(); } catch (e) {}
          }
        }, 60);
      })
      .on('shown.bs.modal', '.modal', function () {
        var m = this;
        var f = visibleFocusables(m);
        if (f.length && !m.contains(document.activeElement)) {
          try { f[0].focus(); } catch (e) {}
        } else if (!m.contains(document.activeElement)) {
          m.focus();
        }
      })
      .on('hidden.bs.modal', '.modal', function () {
        if (lastModalTrigger && document.contains(lastModalTrigger) && typeof lastModalTrigger.focus === 'function') {
          try { lastModalTrigger.focus(); } catch (e) {}
        }
        lastModalTrigger = null;
      })
      .on('slidechange slide', '#slider-3', function () {
        setTimeout(syncWidgets, 0);
      });
  }

  document.addEventListener('DOMContentLoaded', function () {
    syncWidgets();
    bindBootstrapHooks();
    if (typeof MutationObserver !== 'undefined') {
      new MutationObserver(syncWidgets).observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
    }
  });
})();
