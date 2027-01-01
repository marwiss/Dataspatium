// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Triangles a terrain has marked as taken away. IFC 4.3's IfcTriangulatedIrregularNetwork says in Flags what each triangle is, and
 * a negative one is no ground: -2 a void, such as the road Forma terrängen has dug, and -1 a hole. No IFC engine reads the flags, so
 * they all draw the old ground over the new. `find` names those triangles in a file and `apply` lets each have the same corner three
 * times, which no engine draws, in the engine's own copy of the bytes, never in the file. Every byte keeps its place.
 *
 * In the same copy a solid swept along a line with a cant (IfcSectionedSolidHorizontal on an IfcSegmentedReferenceCurve), which
 * IFClite 20.0.0 makes nothing of (19.0.0 drew a straight bar), is laid on the line the cant lies on (P-832): in its place, without
 * the lean. A line whose number is longer than the cant's has no room there: its solid is named as missing. IfcOpenShell follows a cant, so it gets the solid as it is.
 *
 * The code is a named function without outer references, since it runs in the IFC worker (engines/ifc puts its source first).
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumGroundVoids() {
    'use strict';
    var CHUNK = 8 * 1024 * 1024;
    /**
     * The insides of one network's taken away triangles, from the byte of its opening parenthesis on: CoordIndex is its fourth
     * argument and Flags its sixth. A network holds no text, so commas and parentheses are all there is to read.
     */
    function read(bytes, at, out) {
      var depth = 0; var arg = 0; var triangles = []; var from = 0; var flag = 0; var number = ''; var i = at;
      var flagged = function () { if (number !== '' && Number(number) < 0 && flag * 2 + 1 < triangles.length) out.push(triangles[flag * 2], triangles[flag * 2 + 1]); if (number !== '') flag++; number = ''; };
      for (; i < bytes.length; i++) {
        var c = bytes[i];
        if (c === 40) { depth++; if (arg === 3 && depth === 3) from = i + 1; } else if (c === 41) {
          if (arg === 3 && depth === 3) triangles.push(from, i);
          if (arg === 5) flagged();
          if (--depth === 0) return;
        } else if (c === 44) { if (depth === 1) arg++; else if (arg === 5) flagged(); } else if (c === 59) return;
        else if (arg === 5 && (c === 45 || (c >= 48 && c <= 57))) number += String.fromCharCode(c);
      }
    }
    var blank = function (c) { return c === 32 || c === 10 || c === 13 || c === 9; };
    /** The references in an entity's argument `no`, from the byte of its opening parenthesis on: each one's place and number. */
    function refsAt(bytes, at, no) {
      var depth = 0; var arg = 0; var got = [];
      for (var i = at; i < bytes.length; i++) {
        var c = bytes[i];
        if (c === 40) depth++; else if (c === 41) { if (--depth === 0) break; } else if (c === 44 && depth === 1) { if (++arg > no) break; } else if (c === 59 || c === 39) break;
        else if (c === 35 && arg === no) { var end = i + 1; while (bytes[end] >= 48 && bytes[end] <= 57) end++; got.push({ from: i + 1, to: end, id: number(bytes, i + 1, end) }); }
      }
      return got;
    }
    function number(bytes, from, to) { var v = 0; for (var i = from; i < to; i++) v = v * 10 + bytes[i] - 48; return v; }
    /** The number of the entity whose class begins at a byte. */
    function idBefore(bytes, at) {
      var i = at - 1;
      while (blank(bytes[i])) i--;
      if (bytes[i--] !== 61) return -1;
      while (blank(bytes[i])) i--;
      var end = i + 1; while (bytes[i] >= 48 && bytes[i] <= 57) i--;
      return bytes[i] === 35 ? number(bytes, i + 1, end) : -1;
    }
    /**
     * @param {Uint8Array} bytes @param {boolean} [ground] only the ground
     * @returns {{ground: Float64Array|null, cant: Float64Array|null}|null} ground: first byte and the byte after the last of each taken away
     *   triangle's corners; cant: the same of each solid's references to a cant's curve, its own and its sections', with the number of
     *   the line under it; null for neither
     */
    function find(bytes, ground) {
      var dec = new TextDecoder('latin1'); var out = []; var solids = []; var under = {}; var places = {}; var points = {};
      // Only IFC 4.3 has the network and the cant, and its schema is said in the header.
      if (!/IFC4X3/i.test(dec.decode(bytes.subarray(0, 65536)))) return null;
      var words = { IFCTRIANGULATEDIRREGULARNETWORK: function (at) { read(bytes, at, out); } };
      if (!ground) {
        words.IFCSECTIONEDSOLIDHORIZONTAL = function (at) { var r = refsAt(bytes, at, 0)[0]; if (r) solids.push({ line: r, sections: refsAt(bytes, at, 2) }); };
        var keep = function (list, no) { return function (at, word) { var r = refsAt(bytes, at, no)[0]; if (r) list[idBefore(bytes, word)] = r; }; };
        words.IFCSEGMENTEDREFERENCECURVE = keep(under, 2); words.IFCAXIS2PLACEMENTLINEAR = keep(places, 0); words.IFCPOINTBYDISTANCEEXPRESSION = keep(points, 4);
      }
      for (var base = 0; base < bytes.length; base += CHUNK) {
        var s = dec.decode(bytes.subarray(base, Math.min(bytes.length, base + CHUNK + 40)));
        for (var word in words) for (var i = s.indexOf(word); i >= 0 && i < CHUNK; i = s.indexOf(word, i + 1)) {
          var at = base + i + word.length;
          while (blank(bytes[at])) at++;
          if (bytes[at] === 40) words[word](at, base + i);
        }
      }
      var cant = [];
      solids.forEach(function (solid) {
        var line = under[solid.line.id];
        if (!line || String(line.id).length > solid.line.to - solid.line.from) return;
        // The engine asks that the sections lie on the line the solid follows.
        [solid.line].concat(solid.sections.map(function (r) { var place = places[r.id]; return place && points[place.id]; })).forEach(function (r) { if (r && r.id === solid.line.id) cant.push(r.from, r.to, line.id); });
      });
      return out.length || cant.length ? { ground: out.length ? new Float64Array(out) : null, cant: cant.length ? new Float64Array(cant) : null } : null;
    }
    /** Writes 1,1,1 over the corners of each triangle `find` gave, and spaces over the rest of them; and the line's number over the cant's. */
    function apply(bytes, found) {
      var gone = (found && found.ground) || []; var cant = (found && found.cant) || []; var j;
      for (var k = 0; k < gone.length; k += 2) {
        if (gone[k + 1] - gone[k] < 5) continue;
        bytes.fill(32, gone[k], gone[k + 1]);
        for (j = 0; j < 5; j++) bytes[gone[k] + j] = j % 2 ? 44 : 49;
      }
      for (var c = 0; c < cant.length; c += 3) {
        var id = String(cant[c + 2]);
        bytes.fill(32, cant[c], cant[c + 1]);
        for (j = 0; j < id.length; j++) bytes[cant[c] + j] = id.charCodeAt(j);
      }
    }
    return { find: find, apply: apply };
  }

  D.define('engines/ifc/ground-voids', [], () => {
    const core = dataspatiumGroundVoids();
    /** The file as IfcOpenShell is to read it: the same bytes, or a copy without the ground taken away. @param {ArrayBuffer|Uint8Array} bytes */
    function without(bytes) {
      const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes); const found = core.find(b, true);
      if (!found) return bytes;
      const copy = b.slice(); core.apply(copy, found);
      return copy;
    }
    return { source: dataspatiumGroundVoids.toString(), core: dataspatiumGroundVoids, without };
  });
})();
