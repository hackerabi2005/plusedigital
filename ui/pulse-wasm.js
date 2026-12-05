(function (window) {
  'use strict';

  var encoder = window.TextEncoder ? new window.TextEncoder() : null;
  var exports = null;

  function load() {
    if (!window.WebAssembly || !window.fetch) return Promise.resolve(null);
    var url = '/ui/pulse-compute.wasm';
    var instantiate = window.WebAssembly.instantiateStreaming
      ? window.WebAssembly.instantiateStreaming(window.fetch(url)).catch(function () {
          return window.fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return window.WebAssembly.instantiate(b); });
        })
      : window.fetch(url).then(function (r) { return r.arrayBuffer(); }).then(function (b) { return window.WebAssembly.instantiate(b); });

    return instantiate.then(function (res) {
      exports = res.instance.exports;
      return exports;
    }).catch(function () { return null; });
  }

  var ready = load();

  function netAmount(cost, discount) {
    var c = Math.round(Number(cost) || 0);
    var d = Math.round(Number(discount) || 0);
    return exports ? exports.netAmount(c, d) : Math.max(0, c - d);
  }

  function pendingBalance(bills) {
    var list = Array.isArray(bills) ? bills : [];
    if (!exports || !list.length) {
      return list.reduce(function (s, b) { return s + Math.max(0, (Number(b.amount) || 0) - (Number(b.paid) || 0)); }, 0);
    }
    var n = Math.min(list.length, 4096);
    var view = new Int32Array(exports.memory.buffer, 0, n * 2);
    for (var i = 0; i < n; i++) {
      view[i * 2] = Math.round(Number(list[i].amount) || 0);
      view[i * 2 + 1] = Math.round(Number(list[i].paid) || 0);
    }
    return exports.sumPending(0, n);
  }

  function scoreMatch(query, text) {
    var q = String(query || '').trim();
    var t = String(text || '');
    if (!q) return 100;
    if (!exports || !encoder) {
      var idx = t.toLowerCase().indexOf(q.toLowerCase());
      return idx === 0 ? 100 : (idx > 0 ? 60 : 0);
    }
    var qb = encoder.encode(q);
    var tb = encoder.encode(t);
    if (qb.length > 512 || tb.length > 4096) {
      var i = t.toLowerCase().indexOf(q.toLowerCase());
      return i === 0 ? 100 : (i > 0 ? 60 : 0);
    }
    var mem = new Uint8Array(exports.memory.buffer);
    mem.set(qb, 32768);
    mem.set(tb, 33280);
    return exports.scoreMatch(32768, qb.length, 33280, tb.length);
  }

  window.pulseWasm = {
    ready: ready,
    isLoaded: function () { return Boolean(exports); },
    netAmount: netAmount,
    pendingBalance: pendingBalance,
    scoreMatch: scoreMatch
  };
})(window);
