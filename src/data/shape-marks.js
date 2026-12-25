// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * A mark per product of what the file says of its shape, for Jämför versioner (P-1829): two versions' elements with the same mark have
 * the same shape, so only the others' triangles need to be made and compared (analysis/shape-compare). One pass in data/ifc-step's
 * worker. The mark is made of the records its representation leads to, by their content and never by their STEP ids, with the numbers
 * read as numbers (1. and 1.000 are one), and of its openings and projections with their place in the element, those of a whole it is a
 * part of too, since the engine cuts the parts with them (P-1842). Where the element lies is no part of it. Another way to write one shape gives another mark, which the triangles then settle.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumShapeMarksWorker() {
    'use strict';
    var S = self.IfcStepGraph;

    /** @param {any} f data/ifc-step's scan of the file @param {Uint8Array|null} [only] 1 for each record whose product is marked (data/changed-parts) @returns {Object<string, string>} by GlobalId */
    function answer(f, only) {
      var rooted = S.rootedIndex(f); var units = S.projectUnits(f, rooted.of); var L = units.factors.LENGTHUNIT || 1;
      var b = f.b; var one = new Int32Array(f.count); var two = new Int32Array(f.count); var state = new Uint8Array(f.count);
      // Two lanes of 32 bits, so that two shapes with one mark by chance are not met in any model.
      var x = 0; var y = 0;
      function put(v) { x = Math.imul(x ^ v, 0x9e3779b1); x ^= x >>> 15; y = Math.imul(y ^ v, 0x5f356495) + 0x3c6ef372 | 0; y ^= y >>> 13; }
      function text(s) { for (var i = 0; i < s.length; i++) put(s.charCodeAt(i)); }
      var names = f.typeNames.map(function (n) { x = 17; y = 31; text(n); return [x, y, /REPRESENTATION$/.test(n) && n !== 'IFCPRODUCTREPRESENTATION']; });
      /** The mark of one record into `one` and `two`. A record that leads back to itself is marked by its class alone. */
      function mark(k) {
        if (state[k]) return;
        state[k] = 1; var sx = x; var sy = y; var name = names[f.types[k]];
        x = name[0]; y = name[1]; one[k] = x; two[k] = y;
        // The context a representation stands in says how the file is drawn, not the shape.
        var pos = f.starts[k] + 1; var end = f.ends[k]; var skip = name[2]; var c;
        while (pos < end) {
          c = b[pos];
          if (c <= 32) { pos++; continue; }
          if (skip) { if (c === 44) skip = false; pos++; continue; }
          if (c === 35) {
            var id = 0; pos++;
            while ((c = b[pos]) >= 48 && c <= 57) { id = id * 10 + c - 48; pos++; }
            var to = f.indexOf[id];
            if (to === undefined || to < 0) put(1); else { mark(to); put(one[to]); put(two[to]); }
          } else if (c === 39) {
            put(39); pos++;
            while (pos < end) { if (b[pos] === 39) { if (b[pos + 1] !== 39) break; pos++; } put(b[pos]); pos++; }
            pos++;
          } else if ((c >= 48 && c <= 57) || c === 45 || c === 43) {
            var minus = c === 45; if (c === 45 || c === 43) pos++;
            var zeros = 0; var begun = false; var after = false; var scale = 0;
            for (; pos < end; pos++) {
              c = b[pos];
              if (c === 46) { after = true; continue; }
              if (c < 48 || c > 57) break;
              if (after) scale--;
              if (c === 48) { if (begun) zeros++; continue; }
              if (!begun) { put(35); begun = true; }
              while (zeros) { put(48); zeros--; }
              put(c);
            }
            if (c === 69 || c === 101) {
              pos++; var down = b[pos] === 45; if (b[pos] === 45 || b[pos] === 43) pos++;
              var e = 0; while ((c = b[pos]) >= 48 && c <= 57) { e = e * 10 + c - 48; pos++; }
              scale += down ? -e : e;
            }
            if (begun) { put(minus ? 45 : 43); put(scale + zeros + 1000); } else put(48);
          } else {
            put(c === 42 ? 36 : c >= 97 && c <= 122 ? c - 32 : c); pos++;
          }
        }
        one[k] = x; two[k] = y; x = sx; y = sy;
      }
      var at = function (v) { var k = v && v.r !== undefined ? f.indexOf[v.r] : -1; return k === undefined ? -1 : k; };
      // What is cut out of an element or added to it.
      var parts = new Map();
      [['IFCRELVOIDSELEMENT', 1], ['IFCRELPROJECTSELEMENT', 2]].forEach(function (r) {
        rooted.of(r[0]).forEach(function (k) {
          var a = S.argsOf(f, k); var e = at(a[4]); var p = at(a[5]);
          if (e >= 0 && p >= 0) { if (!parts.has(e)) parts.set(e, []); parts.get(e).push([r[1], p]); }
        });
      });
      var over = new Map();
      if (parts.size) rooted.of('IFCRELAGGREGATES').forEach(function (k) { var a = S.argsOf(f, k); var w = at(a[4]); if (w >= 0) (Array.isArray(a[5]) ? a[5] : []).forEach(function (v) { var p = at(v); if (p >= 0) over.set(p, w); }); });
      /** What cuts an element or is added to it: its own, and what a whole it is a part of has, at any level. */
      function cuts(k) {
        var all = parts.get(k) || []; var seen = 0;
        for (var w = over.get(k); w !== undefined && seen < 20; w = over.get(w), seen++) if (parts.has(w)) all = all.concat(parts.get(w));
        return all;
      }
      var dot = function (u, v) { return u[0] * v[0] + u[1] * v[1] + u[2] * v[2]; };
      /** Where a part lies in its element's own frame, in tenths of a millimetre. */
      function within(m, p) {
        if (!m || !p) return [0];
        var d = [p.o[0] - m.o[0], p.o[1] - m.o[1], p.o[2] - m.o[2]]; var axes = [m.x, m.y, m.z];
        return axes.map(function (u) { return Math.round(dot(d, u) * L * 1e4); }).concat(axes.map(function (u) { return Math.round(dot(p.x, u) * 1e4); }), axes.map(function (u) { return Math.round(dot(p.z, u) * 1e4); }));
      }
      var hex = function () { return (x >>> 0).toString(36) + '.' + (y >>> 0).toString(36); };
      var start = function () { x = 7; y = 11; text(String(L)); text('/' + String(units.angle)); };
      var out = {};
      rooted.byType.forEach(function (list) {
        for (var i = 0; i < list.length; i++) {
          var k = list[i]; if (only && !only[k]) continue; var a = S.argsOf(f, k); var rep = at(a[6]);
          if (rep < 0 || typeof a[0] !== 'string' || !/^IFCPRODUCT(DEFINITIONSHAPE|REPRESENTATION)$/.test(f.typeNames[f.types[rep]])) continue;
          mark(rep);
          var own = cuts(k); var added = [];
          if (own.length) {
            var m = S.placementMatrix(f, a[5]);
            added = own.map(function (p) {
              var o = S.argsOf(f, p[1]); var r = at(o[6]); start(); put(p[0]);
              if (r >= 0) { mark(r); put(one[r]); put(two[r]); }
              within(m, S.placementMatrix(f, o[5])).forEach(put);
              return hex();
            }).sort();
          }
          start(); put(one[rep]); put(two[rep]); added.forEach(text);
          out[a[0]] = hex();
        }
      });
      return out;
    }
    self.IfcStepShapes = { answer: answer };
  }

  D.define('data/shape-marks', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumShapeMarksWorker) }));
})();
