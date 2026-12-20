(function () {
      var nav = document.getElementById('settingsTabsNav');
      var panel = document.getElementById('settingsWorkspacePanel');
      if (nav) {
        nav.addEventListener('click', function (e) {
          var tab = e.target && e.target.closest ? e.target.closest('.ui-settings-tab') : null;
          if (!tab) return;
          nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
            var active = t === tab;
            t.classList.toggle('is-active', active);
            t.setAttribute('aria-selected', active ? 'true' : 'false');
          });
          var key = tab.getAttribute('data-settings-key');
          if (key && window.history && window.history.replaceState) {
            window.history.replaceState(null, '', '/home/settings?tab=' + encodeURIComponent(key));
          }
        });
      }
      var initTab = new URLSearchParams(window.location.search).get('tab');
      if (initTab && nav && panel) {
        var target = nav.querySelector('.ui-settings-tab[data-settings-key="' + initTab.replace(/[^a-z]/gi, '') + '"]');
        if (target && initTab !== 'users') {
          panel.setAttribute('hx-get', '/settings/' + encodeURIComponent(initTab) + '/table');
          nav.querySelectorAll('.ui-settings-tab').forEach(function (t) {
            var active = t === target;
            t.classList.toggle('is-active', active);
            t.setAttribute('aria-selected', active ? 'true' : 'false');
          });
        }
      }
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
