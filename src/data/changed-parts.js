// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Which products of two versions of an IFC file a change can have given another place or shape, for Jämför versioner (P-2310): the
 * records are compared first, as they stand in the files, and only a product that a changed record leads to needs its placement and its
 * mark (data/shape-marks) reckoned. From a changed record the way goes back through what refers to it as far as the products, from an
 * opening or a projection on to its element, and from a whole on to its parts, which its openings cut too. What is not marked here is
 * written the same in both files with all it is made of, and so has the same place and the same shape. One pass in data/ifc-step's worker.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  function dataspatiumChangedPartsWorker() {
    'use strict';
    var S = self.IfcStepGraph;

    /** What each record refers to, as indexes: those of record k are to[from[k]] up to from[k + 1]. */
    function linksOf(f) {
      var b = f.b; var from = new Uint32Array(f.count + 1); var to = new Int32Array(f.count * 3 + 16); var n = 0;
      for (var k = 0; k < f.count; k++) {
        from[k] = n; var pos = f.starts[k]; var end = f.ends[k];
        while (pos < end) {
          var c = b[pos++];
          if (c === 39) { while (pos < end && b[pos] !== 39) pos++; pos++; continue; }
          if (c !== 35) continue;
          var id = 0;
          while ((c = b[pos]) >= 48 && c <= 57) { id = id * 10 + c - 48; pos++; }
          var i = f.indexOf[id];
          if (i === undefined || i < 0) continue;
          if (n === to.length) { var more = new Int32Array(Math.floor(n * 1.6)); more.set(to); to = more; }
          to[n++] = i;
        }
      }
      from[f.count] = n;
      return { from: from, to: to };
    }
    /** The records of f that g has not so under the same id: 1 for each. */
    function unlike(f, g) {
      var out = new Uint8Array(f.count); var a = f.b; var b = g.b; var n = 0;
      for (var k = 0; k < f.count; k++) {
        var j = g.indexOf[f.ids[k]]; var len = f.ends[k] - f.starts[k];
        var same = j !== undefined && j >= 0 && g.ends[j] - g.starts[j] === len && f.typeNames[f.types[k]] === g.typeNames[g.types[j]];
        if (same) for (var p = f.starts[k], q = g.starts[j], end = f.ends[k]; p < end; p++, q++) if (a[p] !== b[q]) { same = false; break; }
        if (!same) { out[k] = 1; n++; }
      }
      return { of: out, count: n };
    }
    /** From the changed records on to every product they lead to, in the marks themselves. */
    function spread(f, dirty) {
      var links = linksOf(f); var from = links.from; var to = links.to; var rooted = new Uint8Array(f.count); var cuts = new Uint8Array(f.count); var whole = new Uint8Array(f.count);
      S.rootedIndex(f).byType.forEach(function (list, t) {
        var name = f.typeNames[t]; var cut = name === 'IFCRELVOIDSELEMENT' || name === 'IFCRELPROJECTSELEMENT'; var over = name === 'IFCRELAGGREGATES';
        for (var i = 0; i < list.length; i++) { rooted[list[i]] = 1; if (cut) cuts[list[i]] = 1; else if (over) whole[list[i]] = 1; }
      });
      // A pass over all the links for each step back; a model's longest way, from a point to its element, is some ten steps.
      for (var going = true; going;) {
        going = false;
        for (var k = 0; k < f.count; k++) {
          if (rooted[k] && !cuts[k] && !whole[k]) { if (dirty[k]) continue; for (var i = from[k]; i < from[k + 1]; i++) if (dirty[to[i]] && !rooted[to[i]]) { dirty[k] = 1; going = true; break; } continue; }
          if (!dirty[k]) { for (var j = from[k]; j < from[k + 1]; j++) if (dirty[to[j]] && (!rooted[to[j]] || rooted[k])) { dirty[k] = 1; going = true; break; } }
          // An opening's element, and a whole's parts, whichever of them was reached.
          if (dirty[k] && rooted[k]) for (var m = from[k]; m < from[k + 1]; m++) if (rooted[to[m]] && !dirty[to[m]]) { dirty[to[m]] = 1; going = true; }
        }
      }
      return dirty;
    }
    /**
     * @param {any} f data/ifc-step's scan of one file @param {any} g of the other
     * @returns {{here: Uint8Array, there: Uint8Array}|null} 1 for each record that a change reaches; null when that is most of them, as in a new export, or the units are others
     */
    function answer(f, g) {
      var units = [f, g].map(function (x) { var u = S.projectUnits(x, S.rootedIndex(x).of); return [u.factors.LENGTHUNIT || 1, u.angle || 1].join('/'); });
      if (units[0] !== units[1]) return null;
      var here = unlike(f, g); var there = unlike(g, f);
      if (here.count > f.count / 4 || there.count > g.count / 4) return null;
      var a = spread(f, here.of); var b = spread(g, there.of);
      // What is reached in one file is reckoned in both: a relationship let go leaves no changed record in the file without it.
      var too = function (x, y, from, to) { for (var k = 0; k < x.count; k++) if (from[k]) { var j = y.indexOf[x.ids[k]]; if (j !== undefined && j >= 0) to[j] = 1; } };
      too(f, g, a, b); too(g, f, b, a);
      return { here: a, there: b };
    }
    self.IfcStepChanged = { answer: answer };
  }

  D.define('data/changed-parts', [], () => ({ workerSource: () => '\n' + D.workers.functionSource(dataspatiumChangedPartsWorker) }));
})();
