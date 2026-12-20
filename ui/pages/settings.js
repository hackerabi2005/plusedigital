(function () {
  var catsNav = document.getElementById('settingsCatsNav');
  var nav = document.getElementById('settingsTabsNav');
  var panel = document.getElementById('settingsWorkspacePanel');

  function setActiveCategory(cat) {
    if (catsNav) {
      catsNav.querySelectorAll('.ui-settings-cat').forEach(function (c) {
        var active = c.getAttribute('data-settings-cat') === cat;
        c.classList.toggle('is-active', active);
        c.setAttribute('aria-selected', active ? 'true' : 'false');
      });
    }
    if (nav) {
      nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
        t.hidden = t.getAttribute('data-settings-cat') !== cat;
      });
    }
  }

  function setActiveTab(tab) {
    if (!nav || !tab) return;
    nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
      var active = t === tab;
      t.classList.toggle('is-active', active);
      t.setAttribute('aria-selected', active ? 'true' : 'false');
    });
  }

  function syncTabFromUrl(triggerFetch) {
    if (!nav || !panel) return;
    var rawTab = new URLSearchParams(window.location.search).get('tab') || 'users';
    var cleanKey = rawTab.replace(/[^a-z]/gi, '').toLowerCase() || 'users';
    var target = nav.querySelector('.ui-settings-tab[data-settings-key="' + cleanKey + '"]')
      || nav.querySelector('.ui-settings-tab[data-settings-key="users"]');
    if (!target) return;
    var key = target.getAttribute('data-settings-key') || 'users';
    setActiveCategory(target.getAttribute('data-settings-cat') || 'clinic');
    setActiveTab(target);
    var url = '/settings/' + encodeURIComponent(key) + '/table';
    panel.setAttribute('hx-get', url);
    if (triggerFetch) {
      if (window.htmx && typeof window.htmx.ajax === 'function') {
        window.htmx.ajax('GET', url, { target: panel, swap: 'innerHTML' });
      }
    } else if (key !== 'users' && window.htmx && typeof window.htmx.ajax === 'function') {
      setTimeout(function () {
        if (panel.getAttribute('data-loading-url') !== url && panel.getAttribute('data-loaded-url') !== url) {
          window.htmx.ajax('GET', url, { target: panel, swap: 'innerHTML' });
        }
      }, 0);
    }
  }

  if (panel) {
    panel.addEventListener('htmx:beforeRequest', function (e) {
      var p = e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath;
      if (p && /\/settings\/[a-z]+\/table$/.test(p)) panel.setAttribute('data-loading-url', p);
    });
    panel.addEventListener('htmx:afterSwap', function (e) {
      var p = e.detail && e.detail.pathInfo && e.detail.pathInfo.requestPath;
      if (p && /\/settings\/[a-z]+\/table$/.test(p)) {
        panel.setAttribute('data-loaded-url', p);
      } else if (p && /\/settings\/[a-z]+\/row\/.+\/edit$/.test(p)) {
        var row = (e.detail.elt && e.detail.elt.matches && e.detail.elt.matches('.ui-inline-edit-row'))
          ? e.detail.elt
          : panel.querySelector('.ui-inline-edit-row');
        var firstInput = row && row.querySelector('input, select');
        if (firstInput && typeof firstInput.focus === 'function') firstInput.focus();
      }
    });
    panel.addEventListener('keydown', function (e) {
      var row = e.target && e.target.closest ? e.target.closest('.ui-inline-edit-row') : null;
      if (!row) return;
      if (e.key === 'Enter' && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
        var tag = e.target.tagName;
        if (tag === 'BUTTON' || tag === 'A' || tag === 'TEXTAREA') return;
        var saveBtn = row.querySelector('.js-settings-inline-save');
        if (saveBtn) {
          e.preventDefault();
          saveBtn.click();
        }
      } else if (e.key === 'Escape') {
        var cancelBtn = row.querySelector('.js-settings-inline-cancel');
        if (cancelBtn) {
          e.preventDefault();
          cancelBtn.click();
        }
      }
    });
  }

  if (catsNav) {
    catsNav.addEventListener('click', function (e) {
      var catBtn = e.target && e.target.closest ? e.target.closest('.ui-settings-cat') : null;
      if (!catBtn || !nav) return;
      var cat = catBtn.getAttribute('data-settings-cat');
      if (!cat) return;
      setActiveCategory(cat);
      var firstTab = nav.querySelector('.ui-settings-tab[data-settings-cat="' + cat + '"]');
      if (firstTab && !firstTab.classList.contains('is-active')) {
        firstTab.click();
      }
    });
  }

  if (nav) {
    nav.addEventListener('click', function (e) {
      var tab = e.target && e.target.closest ? e.target.closest('.ui-settings-tab') : null;
      if (!tab) return;
      setActiveCategory(tab.getAttribute('data-settings-cat') || 'clinic');
      setActiveTab(tab);
    });
  }

  syncTabFromUrl(false);
  window.addEventListener('popstate', function () {
    syncTabFromUrl(true);
  });

  fetch('/api/local-store', { credentials: 'same-origin' })
    .then(function (r) { return r.ok ? r.json() : null; })
    .then(function (s) {
      if (!s || !nav) return;
      nav.querySelectorAll('.ui-settings-tab').forEach(function (tab) {
        var k = tab.getAttribute('data-store-key');
        var dot = tab.querySelector('.settings-dot');
        if (dot && k && Array.isArray(s[k]) && s[k].length > 0) dot.classList.add('is-ready');
      });
    }).catch(function () {});
})();
