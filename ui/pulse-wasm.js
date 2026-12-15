/* ui/pulse-wasm.js - Zero-dependency browser/Node bridge to Rust wasm32 clinical compute kernel */
(function (root) {
  'use strict';

  var encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  var exports = null;
  var loadPromise = null;

  // Canonical 32-bit FDI permanent tooth bit layout (matches Rust summarize_teeth_mask)
  var FDI_TEETH_ORDER = [
    18, 17, 16, 15, 14, 13, 12, 11,
    21, 22, 23, 24, 25, 26, 27, 28,
    48, 47, 46, 45, 44, 43, 42, 41,
    31, 32, 33, 34, 35, 36, 37, 38
  ];
  var FDI_BIT_MAP = Object.create(null);
  for (var fi = 0; fi < FDI_TEETH_ORDER.length; fi++) {
    FDI_BIT_MAP[String(FDI_TEETH_ORDER[fi])] = fi;
  }

  function load() {
    if (loadPromise) return loadPromise;
    if (typeof WebAssembly === 'undefined' || typeof fetch !== 'function') {
      loadPromise = Promise.resolve(null);
      return loadPromise;
    }
    var url = '/ui/pulse-compute.wasm?v=9';
    var instantiate = typeof WebAssembly.instantiateStreaming === 'function'
      ? WebAssembly.instantiateStreaming(fetch(url, { credentials: 'same-origin' })).catch(function () {
          return fetch(url, { credentials: 'same-origin' })
            .then(function (r) { return r.arrayBuffer(); })
            .then(function (b) { return WebAssembly.instantiate(b); });
        })
      : fetch(url, { credentials: 'same-origin' })
          .then(function (r) { return r.arrayBuffer(); })
          .then(function (b) { return WebAssembly.instantiate(b); });

    loadPromise = instantiate.then(function (res) {
      exports = res && res.instance ? res.instance.exports : null;
      return exports;
    }).catch(function () {
      exports = null;
      return null;
    });
    return loadPromise;
  }

  var ready = load();

  function wasmReady() {
    return ready.then(function (ex) { return Boolean(ex); });
  }

  function isLoaded() {
    return Boolean(exports);
  }

  function getScratch() {
    if (!exports || typeof exports.scratch_ptr !== 'function' || typeof exports.scratch_len !== 'function') {
      return null;
    }
    return { ptr: exports.scratch_ptr() >>> 0, len: exports.scratch_len() >>> 0 };
  }

  function encodeUtf8(str) {
    var s = String(str || '');
    if (encoder) return encoder.encode(s);
    var out = new Uint8Array(s.length);
    for (var i = 0; i < s.length; i++) out[i] = s.charCodeAt(i) & 0x7F;
    return out;
  }

  function netAmount(cost, discount) {
    var c = Math.round(Number(cost) || 0);
    var d = Math.round(Number(discount) || 0);
    if (exports && typeof exports.net_amount === 'function') {
      return exports.net_amount(c, d);
    }
    if (c <= 0) return 0;
    return d <= 0 ? c : Math.max(0, c - d);
  }

  function toPaise(val) {
    var n = Number(val);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round((n + Number.EPSILON) * 100);
  }

  function pendingBalance(bills) {
    var list = (Array.isArray(bills) ? bills : []).filter(function (b) {
      return b && String(b.status || '').toLowerCase() !== 'voided';
    });
    if (!list.length) return 0;
    var MAX_SAFE_I32_PAISE = 1000000000; // ₹1 crore per item safe inside i32 sum
    var canUseWasm = Boolean(exports && typeof exports.sum_pending === 'function' && getScratch());
    if (canUseWasm) {
      var roughSum = 0;
      for (var checkIdx = 0; checkIdx < list.length; checkIdx++) {
        var cItem = list[checkIdx] || {};
        var cVal = cItem.balance !== undefined && cItem.amount === undefined ? toPaise(cItem.balance) : toPaise(cItem.amount);
        roughSum += cVal;
        if (cVal > MAX_SAFE_I32_PAISE || roughSum > 2000000000) {
          canUseWasm = false;
          break;
        }
      }
    }
    var scratch = canUseWasm ? getScratch() : null;
    if (!canUseWasm || !scratch) {
      var sumPaise = 0;
      for (var i = 0; i < list.length; i++) {
        var b = list[i] || {};
        var duePaise = b.balance !== undefined
          ? Math.round((Number(b.balance) || 0) * 100)
          : (toPaise(b.amount) - toPaise(b.paid));
        if (duePaise > 0) sumPaise += duePaise;
      }
      return Math.round(sumPaise) / 100;
    }
    var maxPairs = Math.floor(scratch.len / 8);
    var totalPaise = 0;
    for (var offset = 0; offset < list.length; offset += maxPairs) {
      var n = Math.min(maxPairs, list.length - offset);
      var view = new Int32Array(exports.memory.buffer, scratch.ptr, n * 2);
      for (var j = 0; j < n; j++) {
        var item = list[offset + j] || {};
        if (item.balance !== undefined && item.amount === undefined) {
          view[j * 2] = toPaise(item.balance);
          view[j * 2 + 1] = 0;
        } else {
          view[j * 2] = toPaise(item.amount);
          view[j * 2 + 1] = toPaise(item.paid);
        }
      }
      totalPaise += exports.sum_pending(scratch.ptr, n);
    }
    return Math.round(totalPaise) / 100;
  }

  function batchInvoiceTotals(itemsOrCosts, maybeDiscounts) {
    var costs = [];
    var discounts = [];
    if (Array.isArray(maybeDiscounts)) {
      costs = Array.isArray(itemsOrCosts) ? itemsOrCosts : [];
      discounts = maybeDiscounts;
    } else if (Array.isArray(itemsOrCosts)) {
      for (var i = 0; i < itemsOrCosts.length; i++) {
        var it = itemsOrCosts[i] || {};
        costs.push(it.cost !== undefined ? it.cost : (it.amount !== undefined ? it.amount : 0));
        discounts.push(it.discount !== undefined ? it.discount : 0);
      }
    }
    var count = costs.length;
    if (!count) return { gross: 0, discount: 0, net: 0, count: 0 };

    var canUseWasm = Boolean(exports && typeof exports.batch_invoice_totals === 'function' && getScratch());
    if (canUseWasm) {
      var roughGross = 0;
      for (var ci = 0; ci < count; ci++) {
        roughGross += toPaise(costs[ci]);
        if (roughGross > 2000000000) { canUseWasm = false; break; }
      }
    }
    var scratch = canUseWasm ? getScratch() : null;
    if (!canUseWasm || !scratch) {
      var g = 0, d = 0, n = 0;
      for (var k = 0; k < count; k++) {
        var c = toPaise(costs[k]);
        var dr = toPaise(discounts[k]);
        var effD = Math.min(c, dr);
        g += c;
        d += effD;
        n += (c - effD);
      }
      return { gross: Math.round(g) / 100, discount: Math.round(d) / 100, net: Math.round(n) / 100, count: count };
    }

    var chunkCap = Math.max(1, Math.floor((scratch.len - 32) / 8));
    var totalGross = 0, totalDiscount = 0, totalNet = 0;
    for (var off = 0; off < count; off += chunkCap) {
      var len = Math.min(chunkCap, count - off);
      var costsPtr = scratch.ptr;
      var discPtr = scratch.ptr + len * 4;
      var outPtr = scratch.ptr + len * 8;
      var cView = new Int32Array(exports.memory.buffer, costsPtr, len);
      var dView = new Int32Array(exports.memory.buffer, discPtr, len);
      for (var m = 0; m < len; m++) {
        cView[m] = toPaise(costs[off + m]);
        dView[m] = toPaise(discounts[off + m]);
      }
      exports.batch_invoice_totals(costsPtr, discPtr, len, outPtr, outPtr + 4, outPtr + 8);
      var outView = new Int32Array(exports.memory.buffer, outPtr, 3);
      totalGross += outView[0];
      totalDiscount += outView[1];
      totalNet += outView[2];
    }
    return {
      gross: Math.round(totalGross) / 100,
      discount: Math.round(totalDiscount) / 100,
      net: Math.round(totalNet) / 100,
      count: count
    };
  }

  function jsScoreFallback(query, text) {
    var q = String(query || '').trim().toLowerCase();
    var t = String(text || '').trim().toLowerCase();
    if (!q) return 100;
    if (!t) return 0;
    var isId = /^[\d#+\-\s]+$/.test(q) && q.replace(/\D/g, '').length >= 3;
    if (t === q) return isId ? 120 : 110;
    if (t.indexOf(q) === 0) return isId ? 105 : 100;
    var tokens = t.split(/[\s\-_/,.:;#|()]+/).filter(Boolean);
    var bestTok = 0;
    for (var i = 0; i < tokens.length; i++) {
      if (tokens[i] === q) bestTok = Math.max(bestTok, isId ? 105 : 95);
      else if (tokens[i].indexOf(q) === 0) bestTok = Math.max(bestTok, isId ? 90 : 80);
    }
    if (bestTok > 0) return bestTok;
    if (t.indexOf(q) > 0) return isId ? 72 : 60;
    if (!isId && q.length >= 2 && !/\s/.test(q)) {
      var qi = 0, first = -1, last = -1;
      for (var hi = 0; hi < t.length && qi < q.length; hi++) {
        if (t[hi] === q[qi]) {
          if (qi === 0) first = hi;
          last = hi;
          qi++;
        }
      }
      if (qi === q.length) {
        var span = last - first + 1;
        if (span <= q.length * 4) return Math.min(45, 20 + Math.floor((q.length * 25) / span));
      }
    }
    if (/\s/.test(q)) {
      var parts = q.split(/\s+/).filter(Boolean);
      var sum = 0;
      for (var p = 0; p < parts.length; p++) {
        var s = jsScoreFallback(parts[p], t);
        if (!s) return 0;
        sum += s;
      }
      return Math.floor(sum / parts.length);
    }
    return 0;
  }

  function normalizeSearchQuery(raw) {
    var s = String(raw || '').trim();
    if (!s) return '';
    // Keep explicit '#1001' file# prefix so '#1001' matches file #1001 rather than substrings inside mobile numbers;
    // normalize hyphenated phone queries like '98765-43210' and optional '+91' country prefix.
    s = s.replace(/(?:^|\s)\+?91[\s\-]*(?=\d{6,})/g, ' ').trim();
    if (s.indexOf('#') === -1 && /^[\d\s\-()+.]+$/.test(s) && s.replace(/\D/g, '').length >= 3) {
      s = s.replace(/\D/g, '');
    } else {
      s = s.replace(/(\d)-(\d)/g, '$1$2');
    }
    return s.trim();
  }

  function scoreMatch(query, text) {
    var q = normalizeSearchQuery(query);
    var t = String(text || '');
    if (!q) return 100;
    if (!t) return 0;
    var scratch = getScratch();
    if (!exports || typeof exports.score_match !== 'function' || !scratch) {
      return jsScoreFallback(q, t);
    }
    var qb = encodeUtf8(q);
    var tb = encodeUtf8(t);
    var maxQ = Math.min(qb.length, 4096);
    var maxT = scratch.len - maxQ - 16;
    if (qb.length > maxQ || tb.length > maxT) {
      return jsScoreFallback(q, t);
    }
    var mem = new Uint8Array(exports.memory.buffer);
    mem.set(qb, scratch.ptr);
    mem.set(tb, scratch.ptr + maxQ);
    return exports.score_match(scratch.ptr, qb.length, scratch.ptr + maxQ, tb.length);
  }

  function defaultRecordText(item) {
    if (item == null) return '';
    if (typeof item === 'string') return item;
    return [
      item.firstName,
      item.fullName || item.name || item.title,
      item.mobile || item.phone,
      item.fileNumber,
      item.fileNumber ? ('#' + item.fileNumber) : '',
      item.id,
      item.labName,
      item.patientName,
      item.category,
      item.locationName,
      item.email,
      item.summary,
      item.message,
      item.notes
    ].filter(Boolean).join(' ');
  }

  function filterRecords(arg1, arg2, arg3) {
    var records, opts;
    if (Array.isArray(arg1)) {
      records = arg1;
      opts = arg2 || {};
    } else {
      opts = Object.assign({ query: arg1 }, arg3 || {});
      records = Array.isArray(arg2) ? arg2 : [];
    }

    var query = normalizeSearchQuery(opts.query);
    var facetMask = (Number(opts.facetMask) || 0) >>> 0;
    var limit = Number(opts.limit) > 0 ? Number(opts.limit) : records.length;
    var getText = typeof opts.getText === 'function' ? opts.getText : defaultRecordText;
    var getFlags = typeof opts.getFlags === 'function'
      ? opts.getFlags
      : function (r) { return (r && r.metaFlags !== undefined ? r.metaFlags : 0) >>> 0; };

    if (!records.length) {
      return { items: [], indices: [], scores: [], total: 0, matched: 0 };
    }

    var scratch = getScratch();
    if (!exports || typeof exports.filter_score_records !== 'function' || !scratch) {
      var fb = [];
      for (var i = 0; i < records.length; i++) {
        var r = records[i];
        var fl = getFlags(r, i) >>> 0;
        if (facetMask !== 0 && ((fl & facetMask) >>> 0) !== facetMask) continue;
        var sc = query ? jsScoreFallback(query, getText(r, i)) : 100;
        if (sc > 0) fb.push({ item: r, index: i, score: sc });
      }
      if (query) {
        fb.sort(function (a, b) { return b.score - a.score || a.index - b.index; });
      }
      var sliced = fb.slice(0, limit);
      return {
        items: sliced.map(function (x) { return x.item; }),
        indices: sliced.map(function (x) { return x.index; }),
        scores: sliced.map(function (x) { return x.score; }),
        total: records.length,
        matched: fb.length
      };
    }

    var qb = encodeUtf8(query);
    if (qb.length > 512) qb = qb.subarray(0, 512);
    var qSlotBytes = 512;

    var allMatches = [];
    var idxCursor = 0;

    while (idxCursor < records.length) {
      var chunkBytes = 0;
      var chunkTexts = [];
      var chunkFlags = [];
      var chunkOrigIndices = [];

      while (idxCursor < records.length) {
        var rec = records[idxCursor];
        var tb = encodeUtf8(getText(rec, idxCursor));
        if (tb.length > 65535) tb = tb.subarray(0, 65535);
        var nextCount = chunkTexts.length + 1;
        var needed = qSlotBytes + (nextCount * 12) + chunkBytes + 2 + tb.length;
        if (needed > scratch.len && chunkTexts.length > 0) break;
        if (needed > scratch.len) {
          // Single giant record > 500 KB: fall back cleanly for this item
          var flSingle = getFlags(rec, idxCursor) >>> 0;
          if (facetMask === 0 || ((flSingle & facetMask) >>> 0) === facetMask) {
            var scSingle = query ? scoreMatch(query, getText(rec, idxCursor)) : 100;
            if (scSingle > 0) allMatches.push({ item: rec, index: idxCursor, score: scSingle });
          }
          idxCursor++;
          continue;
        }
        chunkTexts.push(tb);
        chunkFlags.push(getFlags(rec, idxCursor) >>> 0);
        chunkOrigIndices.push(idxCursor);
        chunkBytes += 2 + tb.length;
        idxCursor++;
      }

      if (!chunkTexts.length) continue;

      var n = chunkTexts.length;
      var qPtr = scratch.ptr;
      var flagsPtr = qPtr + qSlotBytes;
      var outIdxPtr = flagsPtr + n * 4;
      var outScorePtr = outIdxPtr + n * 4;
      var packedPtr = outScorePtr + n * 4;

      var u8 = new Uint8Array(exports.memory.buffer);
      if (qb.length) u8.set(qb, qPtr);
      var flView = new Uint32Array(exports.memory.buffer, flagsPtr, n);
      for (var c = 0; c < n; c++) flView[c] = chunkFlags[c];

      var pOff = packedPtr;
      for (var p = 0; p < n; p++) {
        var bytes = chunkTexts[p];
        u8[pOff] = bytes.length & 0xFF;
        u8[pOff + 1] = (bytes.length >> 8) & 0xFF;
        if (bytes.length) u8.set(bytes, pOff + 2);
        pOff += 2 + bytes.length;
      }

      var matchedCount = exports.filter_score_records(
        qPtr,
        qb.length,
        flagsPtr,
        packedPtr,
        n,
        facetMask,
        outIdxPtr,
        outScorePtr
      );

      if (matchedCount > 0) {
        var idxView = new Uint32Array(exports.memory.buffer, outIdxPtr, matchedCount);
        var scoreView = new Int32Array(exports.memory.buffer, outScorePtr, matchedCount);
        for (var m = 0; m < matchedCount; m++) {
          var origIdx = chunkOrigIndices[idxView[m]];
          allMatches.push({
            item: records[origIdx],
            index: origIdx,
            score: scoreView[m]
          });
        }
      }
    }

    if (query) {
      allMatches.sort(function (a, b) {
        return b.score - a.score || a.index - b.index;
      });
    } else if (records.length > 0 && allMatches.length > 0) {
      allMatches.sort(function (a, b) { return a.index - b.index; });
    }

    var out = allMatches.slice(0, limit);
    return {
      items: out.map(function (x) { return x.item; }),
      indices: out.map(function (x) { return x.index; }),
      scores: out.map(function (x) { return x.score; }),
      total: records.length,
      matched: allMatches.length
    };
  }

  function rankPatients(query, patients, limit) {
    var list = Array.isArray(patients) ? patients : [];
    var q = normalizeSearchQuery(query);
    var max = Number(limit) > 0 ? Number(limit) : 8;
    if (!list.length) return [];

    var res = filterRecords(list, {
      query: q,
      limit: max,
      getText: function (p) {
        return [
          p.firstName,
          p.fullName || p.name,
          p.mobile,
          p.fileNumber,
          p.fileNumber ? ('#' + p.fileNumber) : '',
          p.email,
          p.id
        ].filter(Boolean).join(' ');
      }
    });

    var out = [];
    for (var i = 0; i < res.items.length; i++) {
      out.push({ item: res.items[i], score: res.scores[i] });
    }
    if (!q) {
      return out;
    }
    // Preserve alphabetical tie-break when scores match
    out.sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      return String(a.item.fullName || '').localeCompare(String(b.item.fullName || ''));
    });
    return out;
  }

  function normalizePeriodCode(p) {
    if (typeof p === 'number') return p;
    var s = String(p || '').trim().toLowerCase();
    if (s === 'morning' || s === '1') return 1;
    if (s === 'afternoon' || s === '2') return 2;
    if (s === 'evening' || s === '3') return 3;
    return 0;
  }

  function filterSlotMask(slots, targetPeriod, includeBooked) {
    var list = Array.isArray(slots) ? slots : [];
    var target = normalizePeriodCode(targetPeriod);
    var incl = includeBooked === false ? 0 : 1;
    if (!list.length) {
      return { visibleCount: 0, openCount: 0, bookedCount: 0, total: 0, maskLow: 0, maskHigh: 0, visibleIndices: [] };
    }

    var scratch = getScratch();
    if (!exports || typeof exports.filter_slots_detail !== 'function' || !scratch || list.length > 16384) {
      var vis = [], open = 0, booked = 0, low = 0, high = 0;
      for (var i = 0; i < list.length; i++) {
        var sl = list[i] || {};
        var pc = normalizePeriodCode(sl.period);
        var bk = Boolean(sl.booked);
        if (target === 0 || pc === target) {
          if (bk) booked++; else open++;
          if (!bk || incl) {
            vis.push(i);
            if (i < 32) low = (low | (1 << i)) >>> 0;
            else if (i < 64) high = (high | (1 << (i - 32))) >>> 0;
          }
        }
      }
      return { visibleCount: vis.length, openCount: open, bookedCount: booked, total: list.length, maskLow: low, maskHigh: high, visibleIndices: vis };
    }

    var n = list.length;
    var periodsPtr = scratch.ptr;
    var bookedPtr = periodsPtr + n;
    var words = Math.max(1, Math.ceil(n / 32));
    var outMasksPtr = (bookedPtr + n + 3) & ~3;
    var mem = new Uint8Array(exports.memory.buffer);
    for (var j = 0; j < n; j++) {
      var item = list[j] || {};
      mem[periodsPtr + j] = normalizePeriodCode(item.period);
      mem[bookedPtr + j] = item.booked ? 1 : 0;
    }

    var packed = exports.filter_slots_detail(periodsPtr, bookedPtr, n, target, incl, outMasksPtr, words);
    var maskView = new Uint32Array(exports.memory.buffer, outMasksPtr, words);
    var visibleIndices = [];
    for (var k = 0; k < n; k++) {
      if ((maskView[k >>> 5] & (1 << (k & 31))) !== 0) {
        visibleIndices.push(k);
      }
    }

    return {
      visibleCount: packed & 0x3FF,
      openCount: (packed >>> 10) & 0x3FF,
      bookedCount: (packed >>> 20) & 0x3FF,
      total: n,
      maskLow: maskView[0] >>> 0,
      maskHigh: words > 1 ? (maskView[1] >>> 0) : 0,
      visibleIndices: visibleIndices
    };
  }

  function encodeTeethMask(input) {
    if (typeof input === 'number' && Number.isFinite(input)) {
      return input >>> 0;
    }
    if (typeof input === 'string' && /^all$/i.test(input.trim())) {
      return 0xFFFFFFFF >>> 0;
    }
    var tokens = Array.isArray(input)
      ? input
      : String(input || '').split(/[\s,;]+/).filter(Boolean);
    var mask = 0;
    for (var i = 0; i < tokens.length; i++) {
      var tok = String(tokens[i]).trim();
      if (/^all$/i.test(tok)) return 0xFFFFFFFF >>> 0;
      var bit = FDI_BIT_MAP[tok];
      if (bit !== undefined) {
        mask = (mask | (1 << bit)) >>> 0;
      }
    }
    return mask >>> 0;
  }

  function summarizeTeethMask(teethOrMask) {
    var mask = encodeTeethMask(teethOrMask);
    if (exports && typeof exports.summarize_teeth_mask === 'function') {
      var packed = exports.summarize_teeth_mask(mask) >>> 0;
      return {
        total: packed & 0xFF,
        upper: (packed >>> 8) & 0xFF,
        lower: (packed >>> 16) & 0xFF,
        mask: mask
      };
    }
    var upper = 0, lower = 0;
    for (var b = 0; b < 32; b++) {
      if ((mask & (1 << b)) !== 0) {
        if (b < 16) upper++; else lower++;
      }
    }
    return { total: upper + lower, upper: upper, lower: lower, mask: mask };
  }

  root.pulseWasm = {
    ready: ready,
    wasmReady: wasmReady,
    isLoaded: isLoaded,
    FDI_TEETH_ORDER: FDI_TEETH_ORDER,
    encodeTeethMask: encodeTeethMask,
    netAmount: netAmount,
    pendingBalance: pendingBalance,
    batchInvoiceTotals: batchInvoiceTotals,
    scoreMatch: scoreMatch,
    rankPatients: rankPatients,
    filterRecords: filterRecords,
    filterSlotMask: filterSlotMask,
    summarizeTeethMask: summarizeTeethMask
  };
})(typeof window !== 'undefined' ? window : globalThis);
