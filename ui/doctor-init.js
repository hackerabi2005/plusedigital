(function () {
  try {
    var el = document.getElementById('dentagram-doctor-ctx');
    if (el) {
      window.__DENTAGRAM_DOCTOR__ = JSON.parse(el.textContent || '{}');
      var doc = window.__DENTAGRAM_DOCTOR__;
      var k = 'pulse.nav.density.' + (doc.userId || doc.loginId || 'default');
      if (window.localStorage && window.localStorage.getItem(k) === 'compact') {
        document.documentElement.classList.add('ui-sidebar-compact');
      }
    }
    var tel = document.getElementById('dentagram-clinic-timings');
    if (tel) window.__CLINIC_TIMINGS__ = JSON.parse(tel.textContent || '[]');
  } catch (e) {}
})();
