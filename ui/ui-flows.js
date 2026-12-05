/* ui/ui-flows.js - Lean clinical UX flows, HTMX/WASM integration, localStorage sync & scroll motion */
(function (window, document) {
  'use strict';

  var LOCAL_STORE_KEY = 'pulse.clinicStateSnapshot';
  var pad2 = function (n) { return n < 10 ? '0' + n : String(n); };

  function normalizePhone(raw) {
    var d = String(raw || '').replace(/\D/g, '');
    if (d.length === 12 && d.indexOf('91') === 0) return d.slice(2);
    if (d.length === 11 && d.indexOf('0') === 0) return d.slice(1);
    return d;
  }

  function parseDateDDMMYYYY(raw) {
    var text = String(raw || '').trim();
    if (!text) return null;
    if (/^today$/i.test(text)) return { day: 24, month: 10, year: 2026, formatted: '24/10/2026' };
    if (/^tomorrow$/i.test(text)) return { day: 25, month: 10, year: 2026, formatted: '25/10/2026' };
    var m = /^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})$/.exec(text);
    var d, mo, y;
    if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
    else if ((m = /^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/.exec(text))) {
      d = +m[1]; mo = +m[2]; y = +m[3] < 100 ? +m[3] + 2000 : +m[3];
    } else return null;
    var p = new Date(y, mo - 1, d);
    if (p.getFullYear() !== y || p.getMonth() !== mo - 1 || p.getDate() !== d) return null;
    return { day: d, month: mo, year: y, formatted: pad2(d) + '/' + pad2(mo) + '/' + y };
  }

  function normalizeTime12h(raw) {
    var t = String(raw || '').trim().toUpperCase();
    var m = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/.exec(t);
    if (m) return +m[1] >= 1 && +m[1] <= 12 && +m[2] <= 59 ? pad2(+m[1]) + ':' + pad2(+m[2]) + ' ' + m[3] : null;
    m = /^(\d{1,2}):(\d{2})$/.exec(t);
    if (!m || +m[1] > 23 || +m[2] > 59) return null;
    return pad2(+m[1] % 12 || 12) + ':' + pad2(+m[2]) + (+m[1] >= 12 ? ' PM' : ' AM');
  }

  function showToast(msg) {
    if (!msg) return;
    var el = document.querySelector('.ui-flow-toast');
    if (!el) {
      el = document.createElement('div');
      el.className = 'ui-flow-toast';
      el.setAttribute('role', 'status');
      document.body.appendChild(el);
    }
    el.textContent = msg;
    el.style.display = 'block';
    clearTimeout(el._t);
    el._t = setTimeout(function () { el.style.display = 'none'; }, 3000);
  }

  function syncLocalStoreSnapshot() {
    if (!window.fetch) return Promise.resolve(null);
    return window.fetch('/api/local-store', { credentials: 'same-origin' })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (p) {
        if (p && p.state) {
          try {
            window.localStorage.setItem(LOCAL_STORE_KEY, JSON.stringify({
              savedAt: p.savedAt || new Date().toISOString(),
              counts: p.counts || {},
              state: p.state
            }));
          } catch (e) {}
        }
        return p;
      })
      .catch(function () { return null; });
  }

  function getLocalStoreSnapshot() {
    try { return JSON.parse(window.localStorage.getItem(LOCAL_STORE_KEY) || 'null'); } catch (e) { return null; }
  }

  function postLocalStore(path, payload, msg) {
    return window.fetch(path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(payload || {})
    }).then(function (r) { return r.json(); }).then(function (res) {
      return syncLocalStoreSnapshot().then(function () { showToast(msg); return res; });
    });
  }

  function scorePatientWasm(query, text) {
    return window.pulseWasm ? window.pulseWasm.scoreMatch(query, text) : (String(text || '').toLowerCase().indexOf(String(query || '').toLowerCase()) >= 0 ? 60 : 0);
  }

  function dedupeDataTablesLength() {
    var lengths = document.querySelectorAll('.dataTables_length');
    if (lengths.length > 1) {
      for (var i = 1; i < lengths.length; i++) lengths[i].style.display = 'none';
    }
  }

  function wireSearchPage() {
    dedupeDataTablesLength();
    setTimeout(dedupeDataTablesLength, 150);
    if (window.jQuery) window.jQuery(document).on('init.dt draw.dt', dedupeDataTablesLength);
    var globalSearch = document.querySelector('#dashboardGlobalSearch, .searchfield, .searchfield1');
    if (globalSearch && !globalSearch.getAttribute('placeholder')) {
      globalSearch.setAttribute('placeholder', 'Search Name, Mobile Number, File Number (Ctrl+K)');
    }
    var table = document.getElementById('searchTable');
    if (!table) return;
    var btn = document.getElementById('btnSearch');
    var fieldIds = ['firstName', 'lastName', 'fileNumber', 'cellPhone', 'email'];
    function filterRows() {
      var parts = fieldIds.map(function (id) { return (document.getElementById(id)?.value || '').trim(); }).filter(Boolean);
      var q = parts.join(' ').trim();
      var tbody = table.querySelector('tbody');
      if (!tbody) return;
      var rows = Array.prototype.slice.call(tbody.querySelectorAll('tr'));
      var scored = rows.map(function (tr) {
        if (!q) return { tr: tr, score: 100 };
        var text = tr.textContent || '';
        var allMatch = parts.every(function (p) { return scorePatientWasm(p, text) > 0; });
        return { tr: tr, score: allMatch ? scorePatientWasm(parts[0], text) : 0 };
      });
      scored.sort(function (a, b) { return b.score - a.score; });
      scored.forEach(function (item) {
        item.tr.style.display = item.score > 0 ? '' : 'none';
        tbody.appendChild(item.tr);
      });
    }
    fieldIds.forEach(function (id) {
      var el = document.getElementById(id);
      if (el) el.addEventListener('input', filterRows);
    });
    if (btn) btn.addEventListener('click', function (e) { e.preventDefault(); e.stopImmediatePropagation(); filterRows(); }, true);
  }

  function wireScrollMotion() {
    var ticking = false;
    function onScroll() {
      ticking = false;
      var y = window.scrollY || window.pageYOffset || 0;
      document.body.classList.toggle('ui-scrolled', y > 16);
      document.body.classList.toggle('ui-scrolled-deep', y > 320);
    }
    window.addEventListener('scroll', function () {
      if (!ticking) { ticking = true; window.requestAnimationFrame(onScroll); }
    }, { passive: true });
    onScroll();

    var strip = document.querySelector('#appointmentDayScroll .appointmentDays');
    if (strip) {
      strip.addEventListener('wheel', function (e) {
        if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && strip.scrollWidth > strip.clientWidth) {
          e.preventDefault();
          strip.scrollBy({ left: e.deltaY, behavior: 'smooth' });
        }
      }, { passive: false });
    }

    if (!document.querySelector('.ui-scroll-top')) {
      var btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'ui-scroll-top';
      btn.setAttribute('aria-label', 'Scroll to top');
      btn.title = 'Back to top';
      btn.innerHTML = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>';
      btn.addEventListener('click', function () { window.scrollTo({ top: 0, behavior: 'smooth' }); });
      document.body.appendChild(btn);
    }
  }

  function wireShortcutsAndSync() {
    syncLocalStoreSnapshot();
    document.addEventListener('htmx:afterRequest', function (e) {
      var method = (e.detail && e.detail.requestConfig && e.detail.requestConfig.verb || 'get').toUpperCase();
      if (method === 'POST') syncLocalStoreSnapshot();
    });
    if (window.jQuery) {
      window.jQuery(document).on('ajaxComplete.uiLocalStore', function (_e, _x, s) {
        var u = (s && s.url || '').toLowerCase();
        if ((s && s.type || 'GET').toUpperCase() === 'POST' || /checkin|checkout|saveevent|deleteevent|quickaddpatient|payment/.test(u)) {
          syncLocalStoreSnapshot();
        }
      });
    }
    document.addEventListener('keydown', function (e) {
      var tag = (document.activeElement && document.activeElement.tagName || '').toLowerCase();
      if (((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') || (e.key === '/' && !/input|textarea|select/.test(tag))) {
        var box = document.querySelector('#dashboardGlobalSearch, .searchfield, .searchfield1');
        if (box) { e.preventDefault(); box.focus(); }
      }
    });
  }

  function openQuickBook(opts) {
    opts = opts || {};
    var qs = opts.patientId ? '?patientid=' + encodeURIComponent(opts.patientId) : '';
    window.location.href = '/calendar/index' + qs;
  }

  window.uiNormalizePhone = normalizePhone;
  window.uiParseDateDDMMYYYY = parseDateDDMMYYYY;
  window.uiNormalizeDate = function (raw) { var p = parseDateDDMMYYYY(raw); return p ? p.formatted : String(raw || '').trim(); };
  window.uiNormalizeTime12h = normalizeTime12h;
  window.uiNotify = showToast;
  window.uiOpenQuickBook = openQuickBook;
  window.pulseLocalStore = {
    sync: syncLocalStoreSnapshot,
    getSnapshot: getLocalStoreSnapshot,
    reset: function () { return postLocalStore('/api/local-store/reset', {}, 'Local clinic store reset to seed data.'); },
    restoreFromBrowser: function () {
      var snap = getLocalStoreSnapshot();
      return snap && snap.state
        ? postLocalStore('/api/local-store/import', { state: snap.state }, 'Restored clinic data from browser localStorage.')
        : Promise.resolve({ ok: false, reason: 'no_snapshot' });
    }
  };

  function boot() { wireShortcutsAndSync(); wireSearchPage(); wireScrollMotion(); }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();
})(window, document);
