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
   * @param {Uint8Array} b @returns {{rows: number, plain: boolean}}
   */
  function stepRowsOf(b) {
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
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 61) return no;
      i++; while (kind[b[i]] === 1) i++;
      if (kind[b[i]] !== 3 || b[i] === 95) return no;
      while (kind[b[i]] === 3 || kind[b[i]] === 2) i++;
      while (kind[b[i]] === 1) i++;
      if (b[i] !== 40) return no;
      i++;
      var depth = 1; var first = true; // first: right after a parenthesis that opened, where one may also close
      while (depth) {
        while (kind[b[i]] === 1) i++;
        k = b[i];
        if (k === 40) { depth++; i++; first = true; continue; }
        if (k === 41 && first) { /* an empty list */ } else {
          if (k === 35) { from = ++i; while (kind[b[i]] === 2) i++; if (i === from || i - from > 9 || b[from] === 48) return no; }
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
    }
    var end = 'ENDSEC;'; for (k = 0; k < end.length; k++) if (b[i + k] !== end.charCodeAt(k)) return no;
    i += end.length; while (kind[b[i]] === 1) i++;
    end = 'END-ISO-10303-21;'; for (k = 0; k < end.length; k++) if (b[i + k] !== end.charCodeAt(k)) return no;
    i += end.length; while (kind[b[i]] === 1) i++;
    return i === n ? { rows: rows, plain: plain } : no;
  }

  D.define('engines/python/row-check', [], () => ({
    rowsOf: stepRowsOf,
    /** The check as text for Python's worker, which gives what it says to the wheel as `dataspatiumRows`. */
    source: () => stepRowsOf.toString() + '\n',
  }));
})();
