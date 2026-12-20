(function () {
  try {
    var v = window.localStorage && window.localStorage.getItem('pulse.sidebarExpanded');
    if (v === '1' || (v !== '0' && window.innerWidth >= 1200)) {
      document.documentElement.classList.add('ui-sidebar-expanded');
    }
  } catch (e) {}
})();
