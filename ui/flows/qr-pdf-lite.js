/* ui/flows/qr-pdf-lite.js — Pure-JS ISO/IEC 18004 QR SVG encoder, UPI URL builder,
 * high-DPI Canvas -> PDF 1.4 JPEG wrapper, and Web Share / download helper.
 * Zero external dependencies, strict-CSP safe (no innerHTML, no inline style=, no eval).
 */

/* --- 1. UPI Payment URI Builder --- */
export function uiBuildUpiUrl(opts) {
  var cfg = opts || {};
  var pa = String(cfg.pa || cfg.upiId || '').trim();
  if (!pa) return '';
  var pn = String(cfg.pn || cfg.clinicName || 'Dental Clinic').trim().slice(0, 80);
  var tn = String(cfg.tn || cfg.note || '').trim().slice(0, 60);
  var cu = String(cfg.cu || 'INR').trim().toUpperCase().slice(0, 3) || 'INR';
  var num = Number(cfg.am !== undefined ? cfg.am : cfg.amount);
  var params = [
    'pa=' + encodeURIComponent(pa),
    'pn=' + encodeURIComponent(pn)
  ];
  if (Number.isFinite(num) && num > 0) {
    params.push('am=' + num.toFixed(2));
  }
  params.push('cu=' + encodeURIComponent(cu));
  if (tn) params.push('tn=' + encodeURIComponent(tn));
  return 'upi://pay?' + params.join('&');
}

/* --- 2. ISO/IEC 18004 QR Code Matrix Encoder (Byte Mode, V1-V10, ECC M / L fallback) --- */
var GF_EXP = new Uint8Array(512);
var GF_LOG = new Uint8Array(256);
(function initGf() {
  var x = 1;
  for (var i = 0; i < 255; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= 0x11d;
  }
  for (var j = 255; j < 512; j++) GF_EXP[j] = GF_EXP[j - 255];
})();

function gfMul(a, b) {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a] + GF_LOG[b]];
}

function rsGenPoly(ecLen) {
  var poly = [1];
  for (var i = 0; i < ecLen; i++) {
    var next = new Array(poly.length + 1).fill(0);
    var root = GF_EXP[i];
    for (var j = 0; j < poly.length; j++) {
      next[j] ^= poly[j];
      next[j + 1] ^= gfMul(poly[j], root);
    }
    poly = next;
  }
  return poly;
}

function rsEncode(data, ecLen) {
  var gen = rsGenPoly(ecLen);
  var res = new Uint8Array(ecLen);
  for (var i = 0; i < data.length; i++) {
    var factor = data[i] ^ res[0];
    for (var j = 0; j < ecLen - 1; j++) res[j] = res[j + 1];
    res[ecLen - 1] = 0;
    if (factor !== 0) {
      for (var k = 0; k < ecLen; k++) res[k] ^= gfMul(gen[k + 1], factor);
    }
  }
  return res;
}

// [version, ecFormatBits, ecPerBlock, blocksG1, dataG1, blocksG2, dataG2]
var QR_SPECS = [
  // ECC Level M (format bits 0b00)
  [1, 0, 10, 1, 16, 0, 0],
  [2, 0, 16, 1, 28, 0, 0],
  [3, 0, 26, 1, 44, 0, 0],
  [4, 0, 18, 2, 32, 0, 0],
  [5, 0, 24, 2, 43, 0, 0],
  [6, 0, 16, 4, 27, 0, 0],
  [7, 0, 18, 4, 31, 0, 0],
  [8, 0, 22, 2, 38, 2, 39],
  [9, 0, 22, 3, 36, 2, 37],
  [10, 0, 26, 4, 43, 1, 44],
  // ECC Level L fallback for longer payloads (format bits 0b01)
  [10, 1, 18, 2, 68, 2, 69]
];

var QR_ALIGN = {
  1: [],
  2: [6, 18],
  3: [6, 22],
  4: [6, 26],
  5: [6, 30],
  6: [6, 34],
  7: [6, 22, 38],
  8: [6, 24, 42],
  9: [6, 26, 46],
  10: [6, 28, 50]
};

function utf8Bytes(str) {
  if (typeof TextEncoder !== 'undefined') {
    return Array.from(new TextEncoder().encode(String(str || '')));
  }
  var s = unescape(encodeURIComponent(String(str || '')));
  var out = [];
  for (var i = 0; i < s.length; i++) out.push(s.charCodeAt(i));
  return out;
}

function chooseSpec(byteLen) {
  for (var i = 0; i < QR_SPECS.length; i++) {
    var sp = QR_SPECS[i];
    var v = sp[0];
    var dataCap = sp[3] * sp[4] + sp[5] * sp[6];
    var headerBits = 4 + (v >= 10 ? 16 : 8);
    var usableBytes = Math.floor((dataCap * 8 - headerBits) / 8);
    if (byteLen <= usableBytes) return sp;
  }
  return null;
}

function buildCodewords(bytes, sp) {
  var v = sp[0], ecPerBlock = sp[2], b1 = sp[3], d1 = sp[4], b2 = sp[5], d2 = sp[6];
  var totalData = b1 * d1 + b2 * d2;
  var bits = [];
  function pushBits(val, len) {
    for (var i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  }
  pushBits(0x4, 4); // Byte mode
  pushBits(bytes.length, v >= 10 ? 16 : 8);
  for (var i = 0; i < bytes.length; i++) pushBits(bytes[i], 8);
  var maxBits = totalData * 8;
  var term = Math.min(4, maxBits - bits.length);
  pushBits(0, term);
  while (bits.length % 8 !== 0) bits.push(0);

  var dataBytes = [];
  for (var b = 0; b < bits.length; b += 8) {
    var val = 0;
    for (var k = 0; k < 8; k++) val = (val << 1) | bits[b + k];
    dataBytes.push(val);
  }
  var pad = 0;
  while (dataBytes.length < totalData) {
    dataBytes.push(pad % 2 === 0 ? 0xec : 0x11);
    pad++;
  }

  var dataBlocks = [];
  var ecBlocks = [];
  var pos = 0;
  for (var g1 = 0; g1 < b1; g1++) {
    var blk1 = dataBytes.slice(pos, pos + d1);
    pos += d1;
    dataBlocks.push(blk1);
    ecBlocks.push(Array.from(rsEncode(blk1, ecPerBlock)));
  }
  for (var g2 = 0; g2 < b2; g2++) {
    var blk2 = dataBytes.slice(pos, pos + d2);
    pos += d2;
    dataBlocks.push(blk2);
    ecBlocks.push(Array.from(rsEncode(blk2, ecPerBlock)));
  }

  var out = [];
  var maxD = Math.max(d1, d2);
  for (var di = 0; di < maxD; di++) {
    for (var bi = 0; bi < dataBlocks.length; bi++) {
      if (di < dataBlocks[bi].length) out.push(dataBlocks[bi][di]);
    }
  }
  for (var ei = 0; ei < ecPerBlock; ei++) {
    for (var eb = 0; eb < ecBlocks.length; eb++) out.push(ecBlocks[eb][ei]);
  }
  return out;
}

function bchRemainder(val, poly, deg) {
  var d = val << deg;
  while (d > 0 && Math.floor(Math.log2(d)) >= deg) {
    var shift = Math.floor(Math.log2(d)) - deg;
    d ^= poly << shift;
  }
  return d;
}

function makeFormatBits(ecFormat, mask) {
  var data = (ecFormat << 3) | mask;
  var rem = bchRemainder(data, 0x537, 10);
  return ((data << 10) | rem) ^ 0x5412;
}

function makeVersionBits(v) {
  var rem = bchRemainder(v, 0x1f25, 12);
  return (v << 12) | rem;
}

function maskBit(mask, r, c) {
  switch (mask) {
    case 0: return ((r + c) & 1) === 0;
    case 1: return (r & 1) === 0;
    case 2: return (c % 3) === 0;
    case 3: return ((r + c) % 3) === 0;
    case 4: return ((Math.floor(r / 2) + Math.floor(c / 3)) & 1) === 0;
    case 5: return (((r * c) % 2) + ((r * c) % 3)) === 0;
    case 6: return ((((r * c) % 2) + ((r * c) % 3)) & 1) === 0;
    case 7: return ((((r + c) % 2) + ((r * c) % 3)) & 1) === 0;
    default: return false;
  }
}

function createBaseMatrix(v) {
  var size = 17 + 4 * v;
  var mat = new Array(size);
  var res = new Array(size);
  for (var i = 0; i < size; i++) {
    mat[i] = new Uint8Array(size);
    res[i] = new Uint8Array(size);
  }
  function setMod(r, c, dark) {
    if (r < 0 || c < 0 || r >= size || c >= size) return;
    mat[r][c] = dark ? 1 : 0;
    res[r][c] = 1;
  }
  function drawFinder(r0, c0) {
    for (var dr = -1; dr <= 7; dr++) {
      for (var dc = -1; dc <= 7; dc++) {
        var r = r0 + dr, c = c0 + dc;
        if (r < 0 || c < 0 || r >= size || c >= size) continue;
        var inOuter = dr >= 0 && dr <= 6 && dc >= 0 && dc <= 6;
        var border = dr === 0 || dr === 6 || dc === 0 || dc === 6;
        var inner = dr >= 2 && dr <= 4 && dc >= 2 && dc <= 4;
        setMod(r, c, inOuter && (border || inner));
      }
    }
  }
  drawFinder(0, 0);
  drawFinder(0, size - 7);
  drawFinder(size - 7, 0);

  // Timing patterns
  for (var t = 8; t < size - 8; t++) {
    if (!res[6][t]) setMod(6, t, t % 2 === 0);
    if (!res[t][6]) setMod(t, 6, t % 2 === 0);
  }

  // Alignment patterns (skip only the 3 corners overlapping finder patterns; may overlap timing patterns)
  var centers = QR_ALIGN[v] || [];
  var lastIdx = centers.length - 1;
  for (var ai = 0; ai < centers.length; ai++) {
    for (var aj = 0; aj < centers.length; aj++) {
      if ((ai === 0 && aj === 0) || (ai === 0 && aj === lastIdx) || (ai === lastIdx && aj === 0)) continue;
      var cr = centers[ai], cc = centers[aj];
      for (var ar = -2; ar <= 2; ar++) {
        for (var ac = -2; ac <= 2; ac++) {
          var isEdge = Math.abs(ar) === 2 || Math.abs(ac) === 2;
          setMod(cr + ar, cc + ac, isEdge || (ar === 0 && ac === 0));
        }
      }
    }
  }

  // Dark module
  setMod(size - 8, 8, true);

  // Reserve format info strips
  for (var fi = 0; fi < 9; fi++) {
    if (fi !== 6) {
      res[8][fi] = 1;
      res[fi][8] = 1;
    }
  }
  for (var fj = 0; fj < 8; fj++) {
    res[8][size - 1 - fj] = 1;
    if (fj < 7) res[size - 1 - fj][8] = 1;
  }

  // Version info for v >= 7
  if (v >= 7) {
    var vBits = makeVersionBits(v);
    for (var vi = 0; vi < 18; vi++) {
      var bit = (vBits >>> vi) & 1;
      var vr = Math.floor(vi / 3);
      var vc = size - 11 + (vi % 3);
      setMod(vr, vc, bit === 1);
      setMod(vc, vr, bit === 1);
    }
  }

  return { size: size, mat: mat, res: res };
}

function writeFormatInfo(mat, size, ecFormat, mask) {
  var fmt = makeFormatBits(ecFormat, mask);
  var i;
  // Top-left copy (bit 14 -> MSB around top-left finder)
  var tlCoords = [
    [8, 0], [8, 1], [8, 2], [8, 3], [8, 4], [8, 5], [8, 7], [8, 8],
    [7, 8], [5, 8], [4, 8], [3, 8], [2, 8], [1, 8], [0, 8]
  ];
  for (i = 0; i < 15; i++) {
    var bit = (fmt >>> (14 - i)) & 1;
    mat[tlCoords[i][0]][tlCoords[i][1]] = bit;
  }
  // Split copy (bottom-left vertical bits 14..8, top-right horizontal bits 7..0)
  for (i = 0; i < 7; i++) {
    mat[size - 1 - i][8] = (fmt >>> (14 - i)) & 1;
  }
  for (i = 0; i < 8; i++) {
    mat[8][size - 8 + i] = (fmt >>> (7 - i)) & 1;
  }
}

function placeDataBits(base, codewords) {
  var size = base.size;
  var bits = [];
  for (var i = 0; i < codewords.length; i++) {
    for (var b = 7; b >= 0; b--) bits.push((codewords[i] >>> b) & 1);
  }
  var idx = 0;
  var up = true;
  for (var col = size - 1; col >= 1; col -= 2) {
    if (col === 6) col--;
    for (var step = 0; step < size; step++) {
      var r = up ? (size - 1 - step) : step;
      for (var dx = 0; dx < 2; dx++) {
        var c = col - dx;
        if (!base.res[r][c]) {
          base.mat[r][c] = idx < bits.length ? bits[idx++] : 0;
        }
      }
    }
    up = !up;
  }
}

function computePenalty(mat, size) {
  var penalty = 0;
  var r, c, run, prev, dark = 0;
  // Rule 1: horizontal & vertical runs >= 5
  for (r = 0; r < size; r++) {
    prev = mat[r][0];
    run = 1;
    for (c = 1; c < size; c++) {
      if (mat[r][c] === prev) { run++; }
      else { if (run >= 5) penalty += 3 + (run - 5); prev = mat[r][c]; run = 1; }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  for (c = 0; c < size; c++) {
    prev = mat[0][c];
    run = 1;
    for (r = 1; r < size; r++) {
      if (mat[r][c] === prev) { run++; }
      else { if (run >= 5) penalty += 3 + (run - 5); prev = mat[r][c]; run = 1; }
    }
    if (run >= 5) penalty += 3 + (run - 5);
  }
  // Rule 2: 2x2 blocks
  for (r = 0; r < size - 1; r++) {
    for (c = 0; c < size - 1; c++) {
      var v = mat[r][c];
      if (v === mat[r][c + 1] && v === mat[r + 1][c] && v === mat[r + 1][c + 1]) penalty += 3;
    }
  }
  // Rule 3: finder-like patterns 10111010000 or 00001011101
  var p1 = '10111010000';
  var p2 = '00001011101';
  for (r = 0; r < size; r++) {
    var rowStr = '';
    var colStr = '';
    for (c = 0; c < size; c++) {
      rowStr += mat[r][c];
      colStr += mat[c][r];
      if (mat[r][c]) dark++;
    }
    for (var s = 0; s <= size - 11; s++) {
      var rs = rowStr.slice(s, s + 11);
      if (rs === p1 || rs === p2) penalty += 40;
      var cs = colStr.slice(s, s + 11);
      if (cs === p1 || cs === p2) penalty += 40;
    }
  }
  // Rule 4: dark ratio balance
  var total = size * size;
  var pct = (dark * 100) / total;
  var k = Math.floor(Math.abs(pct - 50) / 5);
  penalty += k * 10;
  return penalty;
}

export function encodeQrMatrix(text) {
  var bytes = utf8Bytes(text);
  var sp = chooseSpec(bytes.length);
  if (!sp) return null;
  var v = sp[0], ecFormat = sp[1];
  var codewords = buildCodewords(bytes, sp);
  var base = createBaseMatrix(v);
  placeDataBits(base, codewords);

  var bestMat = null;
  var bestScore = Infinity;
  var bestMask = 0;
  for (var m = 0; m < 8; m++) {
    var cand = new Array(base.size);
    for (var r = 0; r < base.size; r++) {
      cand[r] = new Uint8Array(base.size);
      for (var c = 0; c < base.size; c++) {
        var bit = base.mat[r][c];
        if (!base.res[r][c] && maskBit(m, r, c)) bit ^= 1;
        cand[r][c] = bit;
      }
    }
    writeFormatInfo(cand, base.size, ecFormat, m);
    var score = computePenalty(cand, base.size);
    if (score < bestScore) {
      bestScore = score;
      bestMat = cand;
      bestMask = m;
    }
  }
  return { version: v, ecFormat: ecFormat, mask: bestMask, size: base.size, modules: bestMat };
}

export function uiRenderQrSvg(text, sizePx) {
  var qr = encodeQrMatrix(text);
  if (!qr || typeof document === 'undefined') return null;
  var px = Math.max(88, Math.min(512, Math.round(Number(sizePx) || 168)));
  var quiet = 4;
  var dim = qr.size + quiet * 2;
  var ns = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(ns, 'svg');
  svg.setAttribute('xmlns', ns);
  svg.setAttribute('viewBox', '0 0 ' + dim + ' ' + dim);
  svg.setAttribute('width', String(px));
  svg.setAttribute('height', String(px));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'UPI payment QR code');
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('class', 'ui-qr-svg');

  var bg = document.createElementNS(ns, 'rect');
  bg.setAttribute('x', '0');
  bg.setAttribute('y', '0');
  bg.setAttribute('width', String(dim));
  bg.setAttribute('height', String(dim));
  bg.setAttribute('fill', '#FFFFFF');
  svg.appendChild(bg);

  var dParts = [];
  for (var r = 0; r < qr.size; r++) {
    var row = qr.modules[r];
    var c = 0;
    while (c < qr.size) {
      if (!row[c]) { c++; continue; }
      var start = c;
      while (c < qr.size && row[c]) c++;
      dParts.push('M' + (start + quiet) + ',' + (r + quiet) + 'h' + (c - start) + 'v1h-' + (c - start) + 'z');
    }
  }
  var pathEl = document.createElementNS(ns, 'path');
  pathEl.setAttribute('d', dParts.join(''));
  pathEl.setAttribute('fill', '#000000');
  svg.appendChild(pathEl);
  return svg;
}

/* --- 3. Pure-JS Canvas -> Single-Page PDF 1.4 JPEG Wrapper --- */
function base64ToUint8(b64) {
  var bin = atob(b64);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function asciiToUint8(str) {
  var out = new Uint8Array(str.length);
  for (var i = 0; i < str.length; i++) out[i] = str.charCodeAt(i) & 0x7f;
  return out;
}

function concatUint8(chunks) {
  var total = 0;
  for (var i = 0; i < chunks.length; i++) total += chunks[i].length;
  var out = new Uint8Array(total);
  var off = 0;
  for (var j = 0; j < chunks.length; j++) {
    out.set(chunks[j], off);
    off += chunks[j].length;
  }
  return out;
}

export function uiCanvasToPdfBlob(canvas, opts) {
  if (!canvas || typeof canvas.toDataURL !== 'function') return null;
  var cfg = opts || {};
  var quality = Number(cfg.quality);
  if (!Number.isFinite(quality) || quality <= 0.1 || quality > 1) quality = 0.88;
  var dataUrl = canvas.toDataURL('image/jpeg', quality);
  var b64Idx = dataUrl.indexOf(',');
  if (b64Idx < 0) return null;
  var jpgBytes = base64ToUint8(dataUrl.slice(b64Idx + 1));

  var pw = Number(cfg.pageWidth) || 595.28; // A4 width pt
  var ph = Number(cfg.pageHeight) || 841.89; // A4 height pt
  var margin = cfg.margin !== undefined ? Number(cfg.margin) : 24;
  var maxW = Math.max(100, pw - margin * 2);
  var maxH = Math.max(100, ph - margin * 2);
  var cw = Math.max(1, canvas.width || 1);
  var ch = Math.max(1, canvas.height || 1);
  var scale = Math.min(maxW / cw, maxH / ch);
  var dw = cw * scale;
  var dh = ch * scale;
  var dx = (pw - dw) / 2;
  var dy = ph - margin - dh; // align near top of A4 sheet

  var content = 'q\n' +
    dw.toFixed(2) + ' 0 0 ' + dh.toFixed(2) + ' ' + dx.toFixed(2) + ' ' + dy.toFixed(2) + ' cm\n' +
    '/Im0 Do\nQ\n';
  var contentBytes = asciiToUint8(content);

  var chunks = [];
  var offsets = [0];
  var cursor = 0;
  function push(bytes) {
    chunks.push(bytes);
    cursor += bytes.length;
  }
  function pushObj(num, bodyChunks) {
    offsets[num] = cursor;
    push(asciiToUint8(num + ' 0 obj\n'));
    for (var i = 0; i < bodyChunks.length; i++) push(bodyChunks[i]);
    push(asciiToUint8('\nendobj\n'));
  }

  push(asciiToUint8('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n'));
  pushObj(1, [asciiToUint8('<< /Type /Catalog /Pages 2 0 R >>')]);
  pushObj(2, [asciiToUint8('<< /Type /Pages /Kids [3 0 R] /Count 1 >>')]);
  pushObj(3, [asciiToUint8(
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + pw.toFixed(2) + ' ' + ph.toFixed(2) + '] ' +
    '/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>'
  )]);
  pushObj(4, [
    asciiToUint8(
      '<< /Type /XObject /Subtype /Image /Width ' + cw + ' /Height ' + ch +
      ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + jpgBytes.length + ' >>\nstream\n'
    ),
    jpgBytes,
    asciiToUint8('\nendstream')
  ]);
  pushObj(5, [
    asciiToUint8('<< /Length ' + contentBytes.length + ' >>\nstream\n'),
    contentBytes,
    asciiToUint8('endstream')
  ]);

  var xrefPos = cursor;
  var xrefLines = ['xref\n0 6\n0000000000 65535 f \n'];
  for (var oi = 1; oi <= 5; oi++) {
    xrefLines.push(String(offsets[oi]).padStart(10, '0') + ' 00000 n \n');
  }
  xrefLines.push('trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');
  push(asciiToUint8(xrefLines.join('')));

  return new Blob([concatUint8(chunks)], { type: 'application/pdf' });
}

export function uiShareOrDownloadPdf(blob, filename, shareText) {
  if (!blob) return Promise.resolve({ ok: false, method: 'none' });
  var safeName = String(filename || 'dentagram-document.pdf').replace(/[^\w.\-]/g, '_') || 'dentagram-document.pdf';
  if (!/\.pdf$/i.test(safeName)) safeName += '.pdf';

  if (typeof File === 'function' && typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      var file = new File([blob], safeName, { type: 'application/pdf' });
      var payload = { files: [file], title: safeName };
      if (shareText) payload.text = String(shareText);
      if (!navigator.canShare || navigator.canShare({ files: [file] })) {
        return navigator.share(payload)
          .then(function () { return { ok: true, method: 'share' }; })
          .catch(function (err) {
            if (err && err.name === 'AbortError') return { ok: false, method: 'cancelled' };
            return downloadBlob(blob, safeName);
          });
      }
    } catch (_e) { /* fall through to download */ }
  }
  return Promise.resolve(downloadBlob(blob, safeName));
}

function downloadBlob(blob, filename) {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || !URL.createObjectURL) {
    return { ok: false, method: 'unsupported' };
  }
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1500);
  return { ok: true, method: 'download' };
}

function loadOptionalImage(src) {
  if (!src || typeof Image === 'undefined') return Promise.resolve(null);
  return new Promise(function (resolve) {
    var img = new Image();
    var settled = false;
    var timer = setTimeout(function () { if (!settled) { settled = true; resolve(null); } }, 2500);
    img.onload = function () { if (!settled) { settled = true; clearTimeout(timer); resolve(img); } };
    img.onerror = function () { if (!settled) { settled = true; clearTimeout(timer); resolve(null); } };
    img.src = src;
  });
}

function wrapCanvasText(ctx, text, maxWidth) {
  var raw = String(text || '').split('\n');
  var lines = [];
  for (var i = 0; i < raw.length; i++) {
    var words = raw[i].split(/\s+/);
    var cur = '';
    for (var j = 0; j < words.length; j++) {
      var cand = cur ? (cur + ' ' + words[j]) : words[j];
      if (ctx.measureText(cand).width <= maxWidth) {
        cur = cand;
      } else {
        if (cur) lines.push(cur);
        cur = words[j];
      }
    }
    lines.push(cur);
  }
  return lines;
}

function readTokenCssColor(varName, fallback) {
  try {
    if (typeof window !== 'undefined' && window.getComputedStyle && document.documentElement) {
      var v = window.getComputedStyle(document.documentElement).getPropertyValue(varName);
      if (v && v.trim()) return v.trim();
    }
  } catch (_e) { /* noop */ }
  return fallback;
}

export function uiBuildDocumentPdfBlob(opts) {
  var cfg = opts || {};
  if (typeof document === 'undefined') return Promise.resolve(null);
  var W = 1240;
  var H = 1754;
  var pad = 72;
  var innerW = W - pad * 2;
  var teal = readTokenCssColor('--ui-teal', '#0B6466');
  var ink = readTokenCssColor('--ui-ink', '#12211F');
  var muted = readTokenCssColor('--ui-muted', '#556663');
  var lineCol = '#D5DEDC';

  return Promise.all([
    loadOptionalImage(cfg.logoUrl || ''),
    loadOptionalImage(cfg.signatureUrl || '')
  ]).then(function (imgs) {
    var logoImg = imgs[0];
    var sigImg = imgs[1];
    var canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    var ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, W, H);

    // Top accent rule
    ctx.fillStyle = teal;
    ctx.fillRect(0, 0, W, 14);

    var y = 68;
    var textX = pad;
    if (logoImg && logoImg.naturalWidth > 0) {
      var lh = 86;
      var lw = Math.min(220, Math.round((logoImg.naturalWidth / logoImg.naturalHeight) * lh));
      ctx.drawImage(logoImg, pad, y, lw, lh);
      textX = pad + lw + 28;
    }

    var clinicName = String(cfg.clinic || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.clinicName) || 'Dental Clinic');
    ctx.fillStyle = teal;
    ctx.font = '700 34px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    ctx.fillText(clinicName, textX, y + 36, W - pad - textX);

    if (cfg.subtitle) {
      ctx.fillStyle = muted;
      ctx.font = '400 22px "Atkinson Hyperlegible Next", system-ui, sans-serif';
      ctx.fillText(String(cfg.subtitle), textX, y + 70, W - pad - textX);
    }

    y += 116;
    ctx.fillStyle = lineCol;
    ctx.fillRect(pad, y, innerW, 2);
    y += 42;

    if (cfg.title) {
      ctx.fillStyle = ink;
      ctx.font = '700 30px "Atkinson Hyperlegible Next", system-ui, sans-serif';
      ctx.fillText(String(cfg.title), pad, y, innerW);
      y += 46;
    }

    // Body lines (full Unicode + Indic font fallback via browser Canvas)
    var lines = Array.isArray(cfg.lines) ? cfg.lines : [];
    var qrReserve = cfg.qrText ? 260 : 210;
    var maxBodyY = H - pad - qrReserve;
    for (var i = 0; i < lines.length && y < maxBodyY; i++) {
      var rawLine = lines[i];
      if (rawLine === '---') {
        y += 8;
        ctx.fillStyle = lineCol;
        ctx.fillRect(pad, y, innerW, 1.5);
        y += 22;
        continue;
      }
      var isObj = rawLine && typeof rawLine === 'object';
      var text = isObj ? String(rawLine.text || '') : String(rawLine || '');
      var bold = isObj && Boolean(rawLine.bold);
      var size = (isObj && Number(rawLine.size)) || 23;
      ctx.fillStyle = (isObj && rawLine.muted) ? muted : ink;
      ctx.font = (bold ? '700 ' : '400 ') + size + 'px "Atkinson Hyperlegible Next", system-ui, sans-serif';
      var wrapped = wrapCanvasText(ctx, text, innerW);
      for (var wl = 0; wl < wrapped.length && y < maxBodyY; wl++) {
        ctx.fillText(wrapped[wl], pad, y);
        y += Math.round(size * 1.48);
      }
      if (isObj && rawLine.gap) y += Number(rawLine.gap);
    }

    // Footer zone: UPI QR (left) + Doctor Signature (right)
    var footY = H - pad - 210;
    ctx.fillStyle = lineCol;
    ctx.fillRect(pad, footY - 22, innerW, 1.5);

    if (cfg.qrText) {
      var qr = encodeQrMatrix(cfg.qrText);
      if (qr) {
        var quiet = 3;
        var dim = qr.size + quiet * 2;
        var boxPx = 180;
        var modPx = boxPx / dim;
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(pad, footY, boxPx, boxPx);
        ctx.strokeStyle = lineCol;
        ctx.lineWidth = 2;
        ctx.strokeRect(pad, footY, boxPx, boxPx);
        ctx.fillStyle = '#000000';
        for (var qrR = 0; qrR < qr.size; qrR++) {
          for (var qrC = 0; qrC < qr.size; qrC++) {
            if (qr.modules[qrR][qrC]) {
              ctx.fillRect(
                pad + (qrC + quiet) * modPx,
                footY + (qrR + quiet) * modPx,
                Math.ceil(modPx),
                Math.ceil(modPx)
              );
            }
          }
        }
        ctx.fillStyle = muted;
        ctx.font = '600 18px "Atkinson Hyperlegible Next", system-ui, sans-serif';
        ctx.fillText('Scan to pay via UPI', pad, footY + boxPx + 24);
      }
    }

    var sigX = W - pad - 280;
    if (sigImg && sigImg.naturalWidth > 0) {
      var sh = 86;
      var sw = Math.min(240, Math.round((sigImg.naturalWidth / sigImg.naturalHeight) * sh));
      ctx.drawImage(sigImg, sigX + (280 - sw) / 2, footY + 18, sw, sh);
    }
    ctx.fillStyle = ink;
    ctx.fillRect(sigX, footY + 114, 280, 2);
    ctx.font = '600 20px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    var docLabel = String(cfg.doctorName || (window.__DENTAGRAM_DOCTOR__ && window.__DENTAGRAM_DOCTOR__.name) || 'Authorized Signature');
    ctx.fillText(docLabel, sigX, footY + 144, 280);
    ctx.fillStyle = muted;
    ctx.font = '400 17px "Atkinson Hyperlegible Next", system-ui, sans-serif';
    ctx.fillText(String(cfg.footer || 'Generated by Dentagram Clinical Workstation'), pad, H - 30, innerW);

    return uiCanvasToPdfBlob(canvas, { quality: 0.88 });
  });
}

if (typeof window !== 'undefined') {
  window.uiBuildUpiUrl = uiBuildUpiUrl;
  window.uiRenderQrSvg = uiRenderQrSvg;
  window.uiCanvasToPdfBlob = uiCanvasToPdfBlob;
  window.uiShareOrDownloadPdf = uiShareOrDownloadPdf;
  window.uiBuildDocumentPdfBlob = uiBuildDocumentPdfBlob;
}
