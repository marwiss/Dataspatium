// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The service space of an installation (P-1604): IFC gives it as a representation of its own beside the body, named 'Clearance', on
 * the element or on its type. It is no body. web-ifc draws it as one all the same, so `hide` takes it out of the engine's own copy of
 * the bytes, never out of the file; and `only` leaves nothing but the service spaces there, for the clash check to read them by. Every
 * byte keeps its place.
 *
 * The code is a named function without outer references, since it runs in the IFC worker (engines/ifc puts its source first).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumClearances() {
    'use strict';
    var CHUNK = 8 * 1024 * 1024; var NAME = 'CLEARANCE';
    var blank = function (c) { return c === 32 || c === 10 || c === 13 || c === 9; };
    var text = function (bytes, from, to) { var s = ''; for (var i = from; i < to; i++) s += String.fromCharCode(bytes[i]); return s; };
    /** The first and the last byte of an entity's argument `no`, from the byte of its opening parenthesis on; null when there is none. */
    function argument(bytes, at, no) {
      var depth = 0; var arg = 0; var from = at + 1; var quoted = false;
      for (var i = at; i < bytes.length; i++) {
        var c = bytes[i];
        if (c === 39) quoted = !quoted; else if (quoted) continue;
        else if (c === 40) depth++; else if (c === 59) return null;
        else if ((c === 44 && depth === 1) || (c === 41 && --depth === 0)) { if (arg++ === no) return [from, i]; if (c === 41) return null; from = i + 1; }
      }
      return null;
    }
    /** The number of the entity whose class begins at a byte. */
    function idBefore(bytes, at) {
      var i = at - 1;
      while (blank(bytes[i])) i--;
      if (bytes[i--] !== 61) return '';
      while (blank(bytes[i])) i--;
      var end = i + 1; while (bytes[i] >= 48 && bytes[i] <= 57) i--;
      return bytes[i] === 35 ? text(bytes, i, end) : '';
    }
    /** Every entity of a class: `visit` gets the byte of its opening parenthesis and that of the class. */
    function every(bytes, word, visit) {
      var dec = new TextDecoder('latin1');
      for (var base = 0; base < bytes.length; base += CHUNK) {
        var s = dec.decode(bytes.subarray(base, Math.min(bytes.length, base + CHUNK + word.length)));
        for (var i = s.indexOf(word); i >= 0 && i < CHUNK; i = s.indexOf(word, i + 1)) {
          var at = base + i + word.length;
          while (blank(bytes[at])) at++;
          if (bytes[at] === 40) visit(at, base + i);
        }
      }
    }
    /**
     * @param {Uint8Array} bytes @returns {{names: number[][], lists: Array<{from: number, to: number, own: string[], other: string[]}>}|null} the
     *   places of the representations' names, and each product's list of representations with the service spaces apart; null for a file without
     */
    function find(bytes) {
      var names = []; var spaces = {}; var lists = [];
      every(bytes, 'IFCSHAPEREPRESENTATION', function (at, word) {
        var a = argument(bytes, at, 1); if (!a) return;
        var name = text(bytes, a[0], Math.min(a[1], a[0] + 40)).trim();
        if (name.toUpperCase() !== "'" + NAME + "'") return;
        names.push(a); spaces[idBefore(bytes, word)] = true;
      });
      if (!names.length) return null;
      every(bytes, 'IFCPRODUCTDEFINITIONSHAPE', function (at) {
        var a = argument(bytes, at, 2); if (!a) return;
        var refs = text(bytes, a[0], a[1]).match(/#\d+/g) || [];
        lists.push({ from: a[0], to: a[1], own: refs.filter(function (r) { return spaces[r]; }), other: refs.filter(function (r) { return !spaces[r]; }) });
      });
      return { names: names, lists: lists };
    }
    function write(bytes, from, to, s) { bytes.fill(32, from, to); for (var i = 0; i < s.length; i++) bytes[from + i] = s.charCodeAt(i); }
    /** Takes the service spaces out. @param {Uint8Array} bytes the engine's own copy @param {any} found find's */
    function hide(bytes, found) {
      ((found && found.lists) || []).forEach(function (l) { if (l.own.length) write(bytes, l.from, l.to, '(' + l.other.join(',') + ')'); });
    }
    /** Leaves only the service spaces, each as the body of its element. @param {Uint8Array} bytes the engine's own copy @param {any} found find's */
    function only(bytes, found) {
      found.lists.forEach(function (l) { write(bytes, l.from, l.to, '(' + l.own.join(',') + ')'); });
      found.names.forEach(function (n) { write(bytes, n[0], n[1], "'Body'"); });
    }
    return { find: find, hide: hide, only: only };
  }

  D.define('engines/ifc/clearances', [], () => ({ source: dataspatiumClearances.toString(), core: dataspatiumClearances }));
})();
