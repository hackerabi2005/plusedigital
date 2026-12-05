/* ui/ui-a11y.js - Accessible clinical runtime (landmarks, ARIA roles/labels, keyboard nav) */
(function (window, document) {
  'use strict';

  function enhanceA11y() {
    var main = document.querySelector('main, .content-wrapper, .right-side, #contentPadding');
    if (main && !main.getAttribute('role')) main.setAttribute('role', 'main');

    // Remove prohibited aria-label from non-link anchor targets like #main-content
    var skipTarget = document.getElementById('main-content');
    if (skipTarget && skipTarget.tagName === 'A' && !skipTarget.hasAttribute('href')) {
      skipTarget.removeAttribute('aria-label');
    }

    document.querySelectorAll('i[class*="fa-"], span[class*="glyphicon"]').forEach(function (icon) {
      if (!icon.hasAttribute('aria-hidden')) icon.setAttribute('aria-hidden', 'true');
    });

    // Ensure icon-only links/buttons have valid ARIA role and accessible name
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

    // FullCalendar prev/next buttons, scrollable grid & empty axis header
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

    // jQuery UI range slider handles (Patient Connect) — keep native link role on <a href="#">
    var handles = document.querySelectorAll('.ui-slider-handle');
    handles.forEach(function (h, idx) {
      if (!h.getAttribute('aria-label')) {
        h.setAttribute('aria-label', idx === 0 ? 'Minimum range value' : 'Maximum range value');
      }
    });

    document.querySelectorAll('img:not([alt])').forEach(function (img) {
      img.setAttribute('alt', '');
    });
  }

  // Keyboard support: Escape closes modals, Enter/Space activates role="button" anchors
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal.show .close, .modal.in .close, [data-dismiss="modal"]').forEach(function (btn) {
        if (btn.offsetParent !== null) btn.click();
      });
      return;
    }
    if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.tagName === 'A' && e.target.getAttribute('role') === 'button') {
      e.preventDefault();
      e.target.click();
    }
  });

  function boot() {
    enhanceA11y();
    // Re-run after async FullCalendar/DataTables/AJAX initializers settle
    setTimeout(enhanceA11y, 180);
    if (window.jQuery) {
      window.jQuery(document).on('ajaxComplete.uiA11y', enhanceA11y);
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  document.addEventListener('htmx:afterSwap', enhanceA11y);
})(window, document);
