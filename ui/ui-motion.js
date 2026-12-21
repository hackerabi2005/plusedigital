/* ui/ui-motion.js - Micro-interactions runtime (glassmorphism-redesign) */
(function (w, d) {
  'use strict';
  var mqR = w.matchMedia ? w.matchMedia('(prefers-reduced-motion: reduce)') : null;
  var mqF = w.matchMedia ? w.matchMedia('(hover: hover) and (pointer: fine)') : null;
  var SR = 'position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0;';
  var isRM = function () { return !!(mqR && mqR.matches); };
  var isFP = function () { return mqF ? mqF.matches : false; };
  var clamp = function (v, a, b) { return v < a ? a : (v > b ? b : v); };
  var $el = function (x) { return !x ? null : (typeof x === 'string' ? d.querySelector(x) : (x.nodeType === 1 ? x : null)); };
  var onMq = function (mq, fn) { if (mq) (mq.addEventListener ? mq.addEventListener('change', fn) : mq.addListener && mq.addListener(fn)); };
  var parseMs = function (r, fb) { var s = String(r || '').trim(), n = parseFloat(s); return (!s || !isFinite(n) || n < 0) ? fb : (/ms$/i.test(s) ? n : (/s$/i.test(s) ? n * 1000 : n)); };
  var qsa = function (sel, root) { return (root || d).querySelectorAll(sel); };

  var liveT = 0;
  function srNode(id, text, attrs) {
    var el = d.getElementById(id);
    if (!el && d.body) {
      el = d.createElement('div');
      el.id = id;
      el.className = 'sr-only';
      el.style.cssText = SR;
      if (text) el.textContent = text;
      for (var k in attrs) el.setAttribute(k, attrs[k]);
      d.body.appendChild(el);
    }
    return el;
  }
  function announce(msg) {
    var t = String(msg || '').trim();
    var el = srNode('uiMotionLive', '', { 'aria-live': 'polite', 'aria-atomic': 'true' });
    if (!t || !el) return;
    el.textContent = '';
    clearTimeout(liveT);
    liveT = setTimeout(function () { el.textContent = t; }, 20);
  }

  /* a. Toggle slash */
  function syncSlash(btn) { btn.classList.toggle('is-revealed', btn.getAttribute('aria-pressed') === 'true'); }
  function bindSlashes() {
    qsa('[data-ui-slash-toggle]').forEach(function (btn) {
      syncSlash(btn);
      if (btn.dataset.uiSlashBound) return;
      btn.dataset.uiSlashBound = '1';
      btn.addEventListener('click', function () { requestAnimationFrame(function () { syncSlash(btn); }); });
      if (w.MutationObserver) new w.MutationObserver(function () { syncSlash(btn); }).observe(btn, { attributes: true, attributeFilter: ['aria-pressed'] });
    });
  }

  /* b. Hold to confirm */
  function bindHoldConfirm(target, onComplete) {
    var btn = $el(target);
    if (!btn || typeof onComplete !== 'function' || btn.dataset.uiHoldBound) return null;
    btn.dataset.uiHoldBound = '1';
    btn.classList.add('ui-hold-btn');
    if (!btn.querySelector(':scope > .ui-hold-label')) {
      var lbl = d.createElement('span');
      lbl.className = 'ui-hold-label';
      while (btn.firstChild) lbl.appendChild(btn.firstChild);
      btn.appendChild(lbl);
    }
    if (!btn.querySelector(':scope > .ui-hold-fill')) {
      var fill = d.createElement('span');
      fill.className = 'ui-hold-fill';
      fill.setAttribute('aria-hidden', 'true');
      btn.insertBefore(fill, btn.firstChild);
    }
    var hint = srNode('uiHoldConfirmHint', 'Press and hold to confirm', {});
    if (hint) {
      var desc = (btn.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
      if (desc.indexOf(hint.id) === -1) { desc.push(hint.id); btn.setAttribute('aria-describedby', desc.join(' ')); }
    }
    var holdMs = parseMs(w.getComputedStyle(btn).getPropertyValue('--ui-hold-ms'), 1200);
    if (holdMs < 200) holdMs = 1200;
    var done = false, holding = false, tmr = 0;
    function cancel() {
      if (tmr) { clearTimeout(tmr); tmr = 0; }
      if (!holding) return;
      holding = false;
      btn.classList.remove('is-holding');
      btn.removeAttribute('data-hold-progress');
    }
    function start() {
      if (done || holding || btn.disabled) return;
      holding = true;
      btn.classList.add('is-holding');
      btn.setAttribute('data-hold-progress', 'holding');
      if (isRM()) announce('Holding to confirm');
      tmr = setTimeout(function () {
        if (done) return;
        done = true; tmr = 0; holding = false;
        btn.classList.remove('is-holding');
        btn.classList.add('is-confirmed');
        btn.setAttribute('data-hold-progress', 'done');
        announce('Confirmed');
        onComplete();
      }, holdMs);
    }
    btn.addEventListener('pointerdown', function (e) { if (e.pointerType !== 'mouse' || e.button === 0) start(); });
    ['pointerup', 'pointercancel', 'pointerleave', 'blur'].forEach(function (ev) { btn.addEventListener(ev, cancel); });
    btn.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    btn.addEventListener('keydown', function (e) { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); if (!e.repeat) start(); } });
    btn.addEventListener('keyup', function (e) { if (e.key === ' ' || e.key === 'Enter') cancel(); });
    btn.addEventListener('click', function (e) { e.preventDefault(); e.stopPropagation(); if (e.stopImmediatePropagation) e.stopImmediatePropagation(); }, true);
    return { cancel: cancel };
  }

  /* c. Magnetic button */
  function resetMagnet(el) {
    el.classList.remove('is-magnet-active');
    el.style.setProperty('--mx', '0px');
    el.style.setProperty('--my', '0px');
  }
  function bindMagnets() {
    qsa('[data-ui-magnetic]').forEach(function (el) {
      if (el.dataset.uiMagnetBound) return;
      el.dataset.uiMagnetBound = '1';
      el.addEventListener('pointermove', function (e) {
        if (!isFP() || isRM() || el.disabled) { resetMagnet(el); return; }
        var r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;
        el.classList.add('is-magnet-active');
        el.style.setProperty('--mx', clamp(((e.clientX - r.left) / r.width - 0.5) * 12, -6, 6).toFixed(2) + 'px');
        el.style.setProperty('--my', clamp(((e.clientY - r.top) / r.height - 0.5) * 12, -6, 6).toFixed(2) + 'px');
      });
      ['pointerleave', 'pointercancel', 'blur'].forEach(function (ev) { el.addEventListener(ev, function () { resetMagnet(el); }); });
    });
  }

  /* d. Tab pill glide */
  var pillUpdaters = [], pillResize = false;
  function updatePills(instant) {
    pillUpdaters = pillUpdaters.filter(function (fn) { try { return fn(instant) !== false; } catch (e) { return false; } });
  }
  function bindPills() {
    qsa('[role="tablist"]').forEach(function (tl) {
      if (tl.dataset.uiPillBound) return;
      tl.dataset.uiPillBound = '1';
      tl.classList.add('ui-tablist-glide');
      var pill = tl.querySelector(':scope > .ui-tab-pill');
      if (!pill) {
        pill = d.createElement('span');
        pill.className = 'ui-tab-pill';
        pill.setAttribute('aria-hidden', 'true');
        tl.insertBefore(pill, tl.firstChild);
      }
      function pos(instant) {
        if (!d.contains(tl) || !d.contains(pill)) return false;
        var act = tl.querySelector('[role="tab"][aria-selected="true"]')
          || tl.querySelector('[role="tab"].active')
          || tl.querySelector('[role="tab"].is-active')
          || tl.querySelector('[role="tab"]');
        if (!act) { pill.style.opacity = '0'; return true; }
        var tr = tl.getBoundingClientRect(), ar = act.getBoundingClientRect();
        if (!tr.width || !ar.width || !ar.height) { pill.style.opacity = '0'; return true; }
        var noAnim = instant || isRM();
        if (noAnim) pill.style.transition = 'none';
        pill.style.opacity = '1';
        pill.style.top = '0px';
        pill.style.left = '0px';
        pill.style.width = ar.width.toFixed(1) + 'px';
        pill.style.height = ar.height.toFixed(1) + 'px';
        pill.style.transform = 'translate3d(' + (ar.left - tr.left + tl.scrollLeft).toFixed(1) + 'px,' + (ar.top - tr.top + tl.scrollTop).toFixed(1) + 'px,0)';
        if (noAnim) requestAnimationFrame(function () { pill.style.transition = ''; });
        return true;
      }
      var sched = function (ins) { requestAnimationFrame(function () { pos(ins); }); };
      ['click', 'keydown'].forEach(function (ev) { tl.addEventListener(ev, function () { sched(false); setTimeout(function () { pos(false); }, 40); }); });
      tl.addEventListener('scroll', function () { pos(true); }, { passive: true });
      if (w.MutationObserver) new w.MutationObserver(function () { pos(false); }).observe(tl, { attributes: true, subtree: true, attributeFilter: ['aria-selected', 'class'] });
      if (w.ResizeObserver) new w.ResizeObserver(function () { sched(true); }).observe(tl);
      pillUpdaters.push(pos);
      pos(true);
    });
    if (!pillResize) { pillResize = true; w.addEventListener('resize', function () { updatePills(true); }, { passive: true }); }
  }

  /* e. Skeleton handoff */
  function enterChildren(el) {
    if (!el || isRM()) return;
    var kids = el.children && el.children.length ? Array.prototype.slice.call(el.children) : [el];
    kids.forEach(function (k) { k.classList.add('ui-enter'); });
    setTimeout(function () { kids.forEach(function (k) { k.classList.remove('ui-enter'); }); }, 260);
  }
  function applyHtml(el, fn) {
    if (typeof fn === 'function') { var r = fn(el); if (typeof r === 'string') el.innerHTML = r; }
    else if (typeof fn === 'string') el.innerHTML = fn;
  }
  function handoff(target, htmlOrFn) {
    var el = $el(target);
    if (!el) return;
    var sk = el.querySelectorAll('.ui-loading-skeleton');
    if (!sk.length || isRM()) { applyHtml(el, htmlOrFn); enterChildren(el); return; }
    sk.forEach(function (s) { s.classList.add('ui-skeleton-exit'); });
    setTimeout(function () { applyHtml(el, htmlOrFn); enterChildren(el); }, 150);
  }

  /* f. Button to process */
  function restoreBtn(btn, sv) {
    btn.classList.remove('is-processing', 'is-success', 'is-error');
    if (sv) { btn.innerHTML = sv.html; btn.style.minWidth = sv.mw; btn.disabled = sv.dis; }
    else btn.disabled = false;
    btn.setAttribute('aria-busy', 'false');
    delete btn.dataset.uiProcessBusy;
  }
  function startBtn(btn) {
    var r = btn.getBoundingClientRect();
    var sv = { html: btn.innerHTML, mw: btn.style.minWidth || '', dis: !!btn.disabled };
    if (r.width > 0) btn.style.minWidth = Math.ceil(r.width) + 'px';
    btn.dataset.uiProcessBusy = '1';
    btn.disabled = true;
    btn.setAttribute('aria-busy', 'true');
    btn.classList.add('ui-process-btn', 'is-processing');
    btn.classList.remove('is-success', 'is-error');
    if (!btn.querySelector(':scope > .ui-process-label')) {
      btn.innerHTML = '<span class="ui-process-label">' + btn.innerHTML + '</span>';
    }
    return sv;
  }
  function error(target, msg) {
    var btn = $el(target);
    if (!btn) return;
    btn.classList.add('ui-process-btn');
    btn.classList.remove('is-processing', 'is-success');
    btn.setAttribute('aria-busy', 'false');
    delete btn.dataset.uiProcessBusy;
    if (msg) announce(msg);
    if (isRM()) return;
    btn.classList.remove('is-error');
    void btn.offsetWidth;
    btn.classList.add('is-error');
    setTimeout(function () { btn.classList.remove('is-error'); }, 360);
  }
  function process(target, promise, opts) {
    var btn = $el(target);
    if (!btn || btn.dataset.uiProcessBusy === '1') return promise;
    var cfg = opts || {}, sv = startBtn(btn), ms = isRM() ? 350 : 900;
    return Promise.resolve(promise).then(function (res) {
      btn.classList.remove('is-processing');
      btn.classList.add('is-success');
      btn.setAttribute('aria-busy', 'false');
      announce(cfg.successText || 'Saved successfully');
      setTimeout(function () { restoreBtn(btn, sv); }, ms);
      return res;
    }, function (err) {
      btn.classList.remove('is-processing');
      btn.setAttribute('aria-busy', 'false');
      if (!isRM()) { btn.classList.remove('is-error'); void btn.offsetWidth; btn.classList.add('is-error'); }
      announce(cfg.errorText || (err && err.message) || 'Action failed. Please try again.');
      setTimeout(function () { restoreBtn(btn, sv); }, ms);
      throw err;
    });
  }
  function bindLoginForm() {
    var form = d.getElementById('loginForm');
    if (!form || form.dataset.uiLoginBound) return;
    form.dataset.uiLoginBound = '1';
    form.addEventListener('submit', function (e) {
      var btn = form.querySelector('[data-ui-process]');
      if (!btn) return;
      if (btn.dataset.uiProcessBusy === '1') { e.preventDefault(); return; }
      setTimeout(function () {
        if (e.defaultPrevented || btn.dataset.uiProcessBusy === '1' || btn.classList.contains('is-processing')) return;
        startBtn(btn);
        announce('Signing in');
      }, 0);
    });
  }

  /* g. Search expand */
  var searchBound = false;
  function syncSearch(inp) {
    var wrap = inp && inp.closest('.ui-search-expand');
    if (wrap) wrap.classList.toggle('has-value', String(inp.value || '').trim().length > 0);
  }
  function bindSearch() {
    var inp = d.getElementById('dashboardGlobalSearch');
    if (inp) syncSearch(inp);
    if (searchBound) return;
    searchBound = true;
    ['input', 'change', 'blur', 'focus'].forEach(function (ev) {
      d.addEventListener(ev, function (e) { if (e.target && e.target.id === 'dashboardGlobalSearch') syncSearch(e.target); }, true);
    });
  }

  /* h. Velocity tilt tiles (disabled on schedule day/slot grids for steady scanning) */
  var TILES = '';
  function resetTile(t) { t.classList.remove('is-tilting'); t.style.setProperty('--rx', '0deg'); t.style.setProperty('--ry', '0deg'); }
  function bindTilts() {
    qsa('#appointmentDayScroll .DayScrollItem.ui-tilt-tile, #AppointmentTimingsdiv .AppointmentTime.ui-tilt-tile').forEach(function (t) {
      resetTile(t);
      t.classList.remove('ui-tilt-tile');
    });
  }

  /* i. Liquid heart patient pins */
  var MAX_PINS = 50, pinBound = false;
  var pinKey = function () {
    var doc = w.__DENTAGRAM_DOCTOR__ || {};
    return 'pulse.pins.' + (String(doc.userId || doc.loginId || 'anon').trim() || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_');
  };
  function readPins() {
    try { var a = JSON.parse(w.localStorage.getItem(pinKey()) || '[]'); return Array.isArray(a) ? a.map(String).filter(Boolean).slice(0, MAX_PINS) : []; }
    catch (e) { return []; }
  }
  function writePins(ids) {
    var out = [], seen = {};
    for (var i = 0; i < ids.length && out.length < MAX_PINS; i++) {
      var id = String(ids[i] || '');
      if (id && !seen[id]) { seen[id] = 1; out.push(id); }
    }
    try { w.localStorage.setItem(pinKey(), JSON.stringify(out)); } catch (e) { if (w.__UI_DEBUG__ && w.console && w.console.debug) w.console.debug('[ui-motion] pin save skipped', e); }
    return out;
  }
  var pinStore = {
    key: pinKey,
    list: readPins,
    has: function (id) { return readPins().indexOf(String(id)) !== -1; },
    set: writePins,
    toggle: function (id) {
      var s = String(id || ''); if (!s) return false;
      var a = readPins(), i = a.indexOf(s);
      if (i !== -1) { a.splice(i, 1); writePins(a); return false; }
      a.unshift(s); writePins(a); return true;
    }
  };
  function pinName(btn) {
    var row = btn.closest('tr.dashboardPatientDetail');
    var n = row && row.querySelector('.recentPatientName');
    return (n && n.textContent.trim()) || (btn.getAttribute('aria-label') || '').replace(/^(Pin|Unpin)\s+/i, '').trim() || 'patient';
  }
  function syncPins() {
    var set = {};
    readPins().forEach(function (id) { set[id] = 1; });
    qsa('[data-ui-pin-patient]').forEach(function (btn) {
      var on = !!set[String(btn.getAttribute('data-ui-pin-patient') || '')], nm = pinName(btn);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      btn.classList.toggle('is-pinned', on);
      btn.setAttribute('aria-label', (on ? 'Unpin ' : 'Pin ') + nm);
      btn.setAttribute('title', on ? 'Unpin patient' : 'Pin patient');
    });
    var tb = d.querySelector('#recentActivityTable tbody');
    if (!tb) return;
    var rows = Array.prototype.slice.call(tb.querySelectorAll('tr.dashboardPatientDetail'));
    if (rows.length < 2) return;
    var p = [], u = [];
    rows.forEach(function (r) {
      var b = r.querySelector('[data-ui-pin-patient]');
      (b && set[String(b.getAttribute('data-ui-pin-patient') || '')] ? p : u).push(r);
    });
    var want = p.concat(u);
    if (want.some(function (r, i) { return r !== rows[i]; })) {
      var f = d.createDocumentFragment();
      want.forEach(function (r) { f.appendChild(r); });
      tb.appendChild(f);
    }
  }
  function bindPins() {
    if (pinBound) return;
    pinBound = true;
    d.addEventListener('click', function (e) {
      var btn = e.target && e.target.closest ? e.target.closest('[data-ui-pin-patient]') : null;
      if (!btn) return;
      e.preventDefault(); e.stopPropagation();
      var on = pinStore.toggle(btn.getAttribute('data-ui-pin-patient'));
      syncPins();
      announce((on ? 'Pinned ' : 'Unpinned ') + pinName(btn));
    });
  }

  function refresh() {
    srNode('uiMotionLive', '', { 'aria-live': 'polite', 'aria-atomic': 'true' });
    bindSlashes(); bindMagnets(); bindPills(); bindLoginForm(); bindSearch(); bindTilts(); bindPins(); syncPins();
  }
  function onPref() {
    if (isRM() || !isFP()) { qsa('[data-ui-magnetic]').forEach(resetMagnet); qsa('.ui-tilt-tile').forEach(resetTile); }
    updatePills(true);
  }
  function boot() {
    refresh();
    onMq(mqR, onPref); onMq(mqF, onPref);
    d.addEventListener('htmx:beforeSwap', function (e) {
      var t = e && e.detail && e.detail.target;
      if (!t || isRM() || !t.querySelectorAll) return;
      var sk = t.querySelectorAll('.ui-loading-skeleton');
      if (sk.length) { sk.forEach(function (s) { s.classList.add('ui-skeleton-exit'); }); t.dataset.uiHandoffPending = '1'; }
    });
    d.addEventListener('htmx:afterSwap', function (e) {
      var t = e && e.detail && e.detail.target;
      if (t && t.dataset && t.dataset.uiHandoffPending) { delete t.dataset.uiHandoffPending; enterChildren(t); }
      refresh(); updatePills(true);
    });
    if (w.MutationObserver && d.body) {
      var raf = 0;
      new w.MutationObserver(function (ms) {
        var hit = ms.some(function (m) {
          var t = m.target;
          return t && t.nodeType === 1 && t.id !== 'uiMotionLive' && t.id !== 'uiHoldConfirmHint' && !t.classList.contains('ui-tab-pill') && m.addedNodes.length > 0;
        });
        if (!hit || raf) return;
        raf = requestAnimationFrame(function () { raf = 0; refresh(); });
      }).observe(d.body, { childList: true, subtree: true });
    }
  }

  w.uiMotion = { process: process, error: error, handoff: handoff, pinStore: pinStore, bindHoldConfirm: bindHoldConfirm, refresh: refresh, isReducedMotion: isRM, isFinePointer: isFP };
  if (d.readyState === 'loading') d.addEventListener('DOMContentLoaded', boot); else boot();
})(window, document);
