// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Whether every row of an IFC file is plainly well written (P-3199). IfcOpenShell can open a file without reading the values of its rows, each
 * of which it then reads when it is asked for: that takes a third of the time and less than half of the memory. A row it cannot read would then be
 * told of in the middle of a change, or not at all, and not when the file is opened. This runs beside it in Python's worker, once over the bytes where they
 * lie, and the wheel (python/dataspatium.py `_ifc_open_lazily`) opens the file as ever when anything at all is out of the ordinary, so that
 * what is wrong is said in the same words at the same moment. It is stricter than IfcOpenShell on purpose: a no costs only time.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * How many rows the DATA section has when each is `#id=CLASS(values);` with nothing between them but blanks, and 0 otherwise. `plain`
   * is whether the file is in ASCII without a \X2\ in it, and so needs nothing done before it is opened. Standalone: it goes into the worker as text.
   * `seen`: an empty object, given what stepRootsOf asks for: `names` of the classes, how many rows of each (`all`) and how many of those that begin
   * with what may be a GlobalId (`have`), and of each of the latter, `n` in all, its STEP id, its class, the CRC-32 of the text, whether `$` comes next and which row it names last.
   * @param {Uint8Array} b @param {any} [seen] @returns {{rows: number, plain: boolean}}
   */
  function stepRowsOf(b, seen) {
    // A class is known by a number of its letters and then by all of them.
    var classes = new Map(); var id = 0; var cls = 0; var crcs = new Int32Array(256); var letters = new Uint8Array(256); var kept = 0;
    /** @type {Array<{at: number, size: number, k: number}>} */ var marks = [];
    function classOf(from, to, h) {
      var list = classes.get(h); var m; var j;
      for (var x = 0; list && x < list.length; x++) { m = list[x]; for (j = 0; m.size === to - from && j < m.size && b[m.at + j] === b[from + j]; j++); if (j === to - from && j === m.size) return m.k; }
      m = { at: from, size: to - from, k: marks.length }; marks.push(m); if (list) list.push(m); else classes.set(h, [m]);
      seen.all.push(0); seen.have.push(0); return m.k;
    }
    function keep(crc) {
      if (seen.n === kept) {
        kept = kept ? kept * 2 : 4096;
        [['ids', Uint32Array], ['cls', Uint32Array], ['crc', Uint32Array], ['bare', Uint8Array], ['last', Uint32Array]].forEach(function (x) { var more = new x[1](kept); if (seen[x[0]]) more.set(seen[x[0]]); seen[x[0]] = more; });
      }
      seen.ids[seen.n] = id; seen.cls[seen.n] = cls; seen.crc[seen.n] = crc; seen.have[cls]++; seen.n++;
    }
    if (seen) {
      seen.names = []; seen.all = []; seen.have = []; seen.n = 0;
      for (var c = 0; c < 256; c++) { var r = c; for (var q = 0; q < 8; q++) r = r & 1 ? (r >>> 1) ^ 0xEDB88320 : r >>> 1; crcs[c] = r; letters[c] = (c >= 48 && c < 58) || (c >= 65 && c < 91) || (c >= 97 && c < 123) || c === 95 || c === 36 ? 1 : 0; }
    }
    var n = b.length; var i = 0; var rows = 0; var plain = true; var no = { rows: 0, plain: false };
    // What a byte is: 1 blank, 2 digit, 3 capital or underscore, 4 small letter, 0 anything else.
    var kind = new Uint8Array(256); var k;
    kind[32] = kind[9] = kind[10] = kind[13] = 1;
    for (k = 48; k < 58; k++) kind[k] = 2;
    for (k = 65; k < 91; k++) { kind[k] = 3; kind[k + 32] = 4; }
    kind[95] = 3;
    // The header: to the DATA; that stands on a row of its own. IfcOpenShell reads the header in the same way however the file is opened.
    var at = -1;
    for (; i < n; i++) {
      k = b[i];
      if (k > 127) plain = false;
      else if (k === 68 && b[i + 1] === 65 && b[i + 2] === 84 && b[i + 3] === 65 && b[i + 4] === 59 && (i === 0 || b[i - 1] === 10 || b[i - 1] === 13)) { at = i + 5; break; }
      else if (k === 92 && b[i + 1] === 88 && b[i + 2] === 50) plain = false;
    }
    if (at < 0) return no;
    i = at;
    for (;;) {
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 35) break;
      // #id=CLASS(
      var from = ++i; while (kind[b[i]] === 2) i++;
      if (i === from || i - from > 9 || b[from] === 48) return no;
      if (seen) { id = 0; for (; from < i; from++) id = id * 10 + b[from] - 48; }
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 61) return no;
      i++; while (kind[b[i]] === 1) i++;
      if (kind[b[i]] !== 3 || b[i] === 95) return no;
      from = i; while (kind[b[i]] === 3 || kind[b[i]] === 2) i++;
      var hash = 0; if (seen) { for (k = from; k < i; k++) hash = (hash * 31 + b[k]) | 0; cls = classOf(from, i, hash); seen.all[cls]++; }
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 40) return no;
      i++;
      var named = -1; var last = 0;
      if (seen) {
        k = i; while (kind[b[k]] === 1) k++;
        if (b[k] === 39 && b[k + 23] === 39 && b[k + 24] !== 39) {
          var crc = -1; for (from = k + 1; from < k + 23 && letters[b[from]]; from++) crc = crcs[(crc ^ b[from]) & 255] ^ (crc >>> 8);
          if (from === k + 23) {
            named = seen.n; keep((crc ^ -1) >>> 0);
            for (k += 24; kind[b[k]] === 1 || b[k] === 44; k++); seen.bare[named] = b[k] === 36 ? 1 : 0;
          }
        }
      }
      var depth = 1; var first = true; // first: right after a parenthesis that opened, where one may also close
      while (depth) {
        while (kind[b[i]] === 1) i++;
        k = b[i];
        if (k === 40) { depth++; i++; first = true; continue; }
        if (k === 41 && first) { /* an empty list */ } else {
          var ref = k === 35; last = 0;
          if (ref) { from = ++i; while (kind[b[i]] === 2) i++; if (i === from || i - from > 9 || b[from] === 48) return no; if (named >= 0) for (; from < i; from++) last = last * 10 + b[from] - 48; }
          else if (k === 36 || k === 42) i++;
          else if (k === 39) {
            for (;;) {
              i++; k = b[i];
              if (k === 39) { if (b[i + 1] === 39) { i++; continue; } i++; break; }
              if (k === 92) { if (b[i + 1] === 88 && b[i + 2] === 50) plain = false; } else if (k > 127) plain = false; else if (k < 32 || k === undefined) return no;
            }
          } else if (kind[k] === 2 || k === 45 || k === 43) {
            var under = k === 45; if (kind[k] !== 2) i++;
            from = i; while (kind[b[i]] === 2) i++;
            if (i === from || i - from > 300) return no;
            if (b[i] === 46) {
              i++; while (kind[b[i]] === 2) i++;
              if (b[i] === 69 || b[i] === 101) {
                i++; if (b[i] === 45 || b[i] === 43) i++;
                from = i; while (kind[b[i]] === 2) i++;
                if (i === from || i - from > 2) return no;
              }
            } else if (i - from > 9) { // a whole number of more than 32 bits; an owner history's time of day has ten digits and fits
              if (i - from > 10) return no;
              var size = 0; for (; from < i; from++) size = size * 10 + b[from] - 48;
              if (size > 2147483647 + (under ? 1 : 0)) return no;
            }
          } else if (k === 46) {
            from = ++i; while (kind[b[i]] === 3 || kind[b[i]] === 2) i++;
            if (i === from || b[i] !== 46) return no;
            i++;
          } else if (k === 34) {
            from = ++i; while (kind[b[i]] === 2 || (b[i] >= 65 && b[i] <= 70)) i++;
            if (i === from || b[from] > 51 || b[i] !== 34) return no;
            i++;
          } else if (kind[k] === 3 && k !== 95) {
            while (kind[b[i]] === 3 || kind[b[i]] === 2) i++;
            while (kind[b[i]] === 1) i++;
            if (b[i] !== 40) return no;
            continue; // the value it holds is a list of its own
          } else return no;
        }
        // After a value: a comma and the next one, or the ends of the lists it is last in.
        for (;;) {
          while (kind[b[i]] === 1) i++;
          k = b[i];
          if (k === 44) { i++; first = false; break; }
          if (k !== 41) return no;
          i++;
          if (--depth === 0) break;
        }
      }
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 59) return no;
      i++; rows++;
      if (named >= 0) seen.last[named] = last;
    }
    if (seen) seen.rows = rows;
    if (seen) seen.names = marks.map(function (m) { return String.fromCharCode.apply(null, Array.from(b.subarray(m.at, m.at + m.size))); });
    var end = 'ENDSEC;'; for (k = 0; k < end.length; k++) if (b[i + k] !== end.charCodeAt(k)) return no;
    i += end.length; while (kind[b[i]] === 1) i++;
    end = 'END-ISO-10303-21;'; for (k = 0; k < end.length; k++) if (b[i + k] !== end.charCodeAt(k)) return no;
    i += end.length; while (kind[b[i]] === 1) i++;
    return i === n ? { rows: rows, plain: plain } : no;
  }

  /**
   * What the core's Known asks of a whole model, of what stepRowsOf has seen: `guids`, each GlobalId's CRC-32 above its STEP id, sorted; `lacking`, the relationships to a property set that name no
   * rooted row last; and whether a rooted row is `unowned`. Null when a row of a rooted class does not begin with a GlobalId. Standalone, as the check.
   * @param {any} seen @param {string[]} rooted the classes that have a GlobalId @returns {{rows: number, guids: Uint8Array, lacking: number[], unowned: boolean}|null}
   */
  function stepRootsOf(seen, rooted) {
    var is = new Set(rooted); var on = seen.names.map(function (n) { return is.has(n); }); var links = seen.names.indexOf('IFCRELDEFINESBYPROPERTIES'); var n = 0; var k;
    for (k = 0; k < on.length; k++) if (on[k]) { if (seen.all[k] !== seen.have[k]) return null; n += seen.all[k]; }
    var pairs = new Uint32Array(n * 2); var ids = new Uint32Array(n); var unowned = false; var at = 0;
    for (k = 0; k < seen.n; k++) if (on[seen.cls[k]]) { pairs[2 * at] = seen.ids[k]; pairs[2 * at + 1] = seen.crc[k]; ids[at++] = seen.ids[k]; if (seen.bare[k]) unowned = true; }
    ids.sort(); new BigUint64Array(pairs.buffer).sort();
    var lacking = [];
    for (k = 0; k < seen.n; k++) if (seen.cls[k] === links) { var low = 0; var high = n; while (low < high) { var mid = (low + high) >> 1; if (ids[mid] < seen.last[k]) low = mid + 1; else high = mid; } if (ids[low] !== seen.last[k]) lacking.push(seen.ids[k]); }
    return { rows: seen.rows, guids: new Uint8Array(pairs.buffer), lacking: lacking, unowned: unowned };
  }

  D.define('engines/python/row-check', [], () => ({
    rowsOf: stepRowsOf, rootsOf: stepRootsOf,
    /** The check as text for Python's worker, which gives what it says to the wheel as `dataspatiumRows`. */
    source: () => stepRowsOf.toString() + '\n' + stepRootsOf.toString() + '\n',
  }));
})();
