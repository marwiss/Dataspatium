// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What IFCX says about types, openings and grids, which IFClite's reader does not give as IFC's own objects (P-254, P-255, P-252),
 * read from the composed file in engines/ifcx's worker, and its point clouds as a LAS file (P-256).
 *
 * A type: a node that an occurrence inherits through an edge named for a type (`windowType` in buildingSMART's Hello Wall, `TypeProduct`
 * in its PCERT files). An opening: a node of the class IfcOpeningElement, or one without a class named Void or Opening whose mesh is
 * marked invisible (Hello Wall keeps it in the window type). It voids the nearest element above it that is not the door or window it
 * hangs in, which fills it. A file whose nodes are reached in more ways than MOST is refused before the reader walks it: a small file
 * can name its nodes so that they are drawn a billion times. A grid: a node of the class IfcGrid, whose axes are the USD curves
 * (usd::usdgeom::basiscurves) below it, each with its node's name as its tag.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /**
   * Runs in the worker; a named function without outer references.
   * @param {any} X IFClite's IFCX reader @param {any[]} files the layers as JSON, weakest first @param {{most?: number}} [limits]
   * @returns {{types: Array<{path: string, cls: string, name: string, description: string, props: Object<string, any>, objects: string[]}>, openings: Array<{path: string, name: string, host: string|null, filling: string|null, points: number[][], triangles: number[][]}>, grids: Array<{path: string, name: string, host: string|null, axes: Array<{tag: string, points: number[][]}>}>}}
   */
  function dataspatiumIfcxParts(X, files, limits) {
    'use strict';
    var MOST = (limits && limits.most) || 2000000;
    var CLASS = 'bsi::ifc::class'; var PROP = 'bsi::ifc::prop::'; var MESH = 'usd::usdgeom::mesh'; var CURVES = 'usd::usdgeom::basiscurves';
    var composed;
    if (files.length === 1) composed = X.composeIfcx(files[0]);
    else {
      var stack = X.createLayerStack();
      files.forEach(function (f, i) { stack.addLayerAt(f, new ArrayBuffer(0), 'layer ' + (i + 1), 0, { type: 'buffer', name: 'layer ' + (i + 1) }); });
      composed = X.composeFederated(stack).composed;
    }
    var classOf = function (node) { var c = node && node.attributes.get(CLASS); return c && typeof c.code === 'string' ? c.code : ''; };
    var word = function (v) { return typeof v === 'string' ? v.trim() : ''; };

    // How many times each node is reached: the sum over the ways down to it.
    var ways = new Map();
    var reach = function (node, on) {
      if (ways.has(node)) return ways.get(node);
      if (on.has(node)) return 0;
      on.add(node);
      var n = 1;
      node.children.forEach(function (child) { n = Math.min(Number.MAX_SAFE_INTEGER, n + reach(child, on)); });
      on.delete(node);
      ways.set(node, n);
      return n;
    };
    var under = new Set();
    composed.forEach(function (node) { node.children.forEach(function (child) { under.add(child.path); }); });
    var total = 0;
    composed.forEach(function (node) { if (!under.has(node.path)) total += reach(node, new Set()); });
    if (total > MOST) throw new Error('its nodes are reached in ' + total + ' ways, more than ' + MOST);

    // The types, one per class of their occurrences.
    var types = new Map(); var isType = new Set();
    composed.forEach(function (node) {
      var cls = classOf(node);
      if (!cls || /Type$/i.test(cls)) return;
      Object.keys(node.inherits || {}).forEach(function (edge) {
        var target = node.inherits[edge];
        if (!/Type$|^Type(Product|Object)?$/.test(edge) || target === node.path || !composed.has(target)) return;
        var key = target + '\n' + cls;
        if (!types.has(key)) {
          var at = composed.get(target); var props = {};
          at.attributes.forEach(function (v, k) {
            if (k.indexOf(PROP) !== 0) return;
            var name = k.slice(PROP.length);
            if (/^(Name|Description|TypeName|ObjectType)$/.test(name) || X.isQuantityProperty(name)) return;
            if (typeof v === 'boolean' || (typeof v === 'number' && isFinite(v)) || word(v)) props[name] = v;
          });
          types.set(key, { path: target, cls: cls, name: word(at.attributes.get(PROP + 'TypeName')) || word(at.attributes.get(PROP + 'Name')), description: word(at.attributes.get(PROP + 'Description')), props: props, objects: [] });
          isType.add(target);
        }
        types.get(key).objects.push(node.path);
      });
    });
    // A type that itself inherits a type is no occurrence.
    var typeList = Array.from(types.values());
    typeList.forEach(function (x) { x.objects = x.objects.filter(function (p) { return !isType.has(p); }); });

    // The openings, with their triangles where they stand. USD's matrices take a row: a point times the node's, then its parents'.
    var ONE = [[1, 0, 0, 0], [0, 1, 0, 0], [0, 0, 1, 0], [0, 0, 0, 1]];
    var matrixOf = function (node) {
      var x = node.attributes.get('usd::xformop'); var m = x && x.transform;
      return Array.isArray(m) && m.length === 4 && m.every(function (row) { return Array.isArray(row) && row.length === 4 && row.every(function (v) { return typeof v === 'number' && isFinite(v); }); }) ? m : null;
    };
    var times = function (a, b) { return a.map(function (row) { return [0, 1, 2, 3].map(function (c) { return row[0] * b[0][c] + row[1] * b[1][c] + row[2] * b[2][c] + row[3] * b[3][c]; }); }); };
    var meshInto = function (node, m, out, on) {
      var mesh = node.attributes.get(MESH);
      if (mesh && Array.isArray(mesh.points) && Array.isArray(mesh.faceVertexIndices)) {
        var base = out.points.length;
        var ok = mesh.points.every(function (p) { return Array.isArray(p) && p.length >= 3 && isFinite(p[0]) && isFinite(p[1]) && isFinite(p[2]); });
        var ix = mesh.faceVertexIndices; var n = mesh.points.length;
        if (ok && ix.every(function (i) { return Number.isInteger(i) && i >= 0 && i < n; })) {
          mesh.points.forEach(function (p) { out.points.push([0, 1, 2].map(function (c) { return p[0] * m[0][c] + p[1] * m[1][c] + p[2] * m[2][c] + m[3][c]; })); });
          var counts = Array.isArray(mesh.faceVertexCounts) ? mesh.faceVertexCounts : null;
          for (var at = 0, f = 0; at < ix.length; f++) {
            var c = counts ? counts[f] : 3;
            if (!(c >= 3) || at + c > ix.length) break;
            for (var k = 1; k + 1 < c; k++) out.triangles.push([base + ix[at], base + ix[at + k], base + ix[at + k + 1]]);
            at += c;
          }
        }
      }
      node.children.forEach(function (child) { if (on.has(child)) return; on.add(child); meshInto(child, times(matrixOf(child) || ONE, m), out, on); on.delete(child); });
    };
    /** The curves below a grid as its axes, where they stand. */
    var axesInto = function (node, tag, m, out, on) {
      var c = node.attributes.get(CURVES); var pts = c && c.points;
      if (Array.isArray(pts) && pts.length > 1 && pts.every(function (p) { return Array.isArray(p) && isFinite(p[0]) && isFinite(p[1]) && (p[2] === undefined || isFinite(p[2])); })) {
        out.push({ tag: word(node.attributes.get(PROP + 'Name')) || tag, points: pts.map(function (p) { return [0, 1, 2].map(function (k) { return p[0] * m[0][k] + p[1] * m[1][k] + (p[2] || 0) * m[2][k] + m[3][k]; }); }) });
      }
      node.children.forEach(function (child, name) { if (on.has(child)) return; on.add(child); axesInto(child, String(name), times(matrixOf(child) || ONE, m), out, on); on.delete(child); });
    };
    var openings = []; var grids = [];
    var hidden = function (node) { var v = node.attributes.get('usd::usdgeom::visibility'); return !!v && v.visibility === 'invisible'; };
    var walk = function (node, edge, m, classed, on) {
      var cls = classOf(node);
      if (/^IfcOpening(Element|StandardCase)$/.test(cls) || (!cls && /^(void|opening)([^a-z]|$)/i.test(edge) && hidden(node))) {
        var found = { path: node.path, name: word(node.attributes.get(PROP + 'Name')) || (cls ? edge : ''), host: null, filling: null, points: [], triangles: [] };
        meshInto(node, m, found, new Set([node]));
        var above = classed.length - 1;
        // The door or window it hangs in fills it, and the element above that has it.
        if (above > 0 && /^Ifc(Door|Window)/.test(classed[above].cls)) found.filling = classed[above--].path;
        if (above >= 0) found.host = classed[above].path;
        // A classed opening holds what fills it.
        if (cls && !found.filling) node.children.forEach(function (child) { if (!found.filling && classOf(child)) found.filling = child.path; });
        openings.push(found);
      }
      if (cls === 'IfcGrid') {
        var grid = { path: node.path, name: word(node.attributes.get(PROP + 'Name')) || edge, host: classed.length ? classed[classed.length - 1].path : null, axes: [] };
        axesInto(node, '', m, grid.axes, new Set([node]));
        grids.push(grid);
      }
      var next = cls ? classed.concat([{ path: node.path, cls: cls }]) : classed;
      node.children.forEach(function (child, name) {
        if (on.has(child)) return;
        on.add(child);
        walk(child, String(name), times(matrixOf(child) || ONE, m), next, on);
        on.delete(child);
      });
    };
    composed.forEach(function (node) { if (!under.has(node.path) && !isType.has(node.path)) walk(node, '', matrixOf(node) || ONE, [], new Set([node])); });
    return { types: typeList.filter(function (x) { return x.objects.length; }), openings: openings, grids: grids };
  }

  /**
   * The file's point clouds as one LAS 1.2 file (P-256), from the reader's Y up to LAS's Z up; null without points. Runs in the worker.
   * @param {Array<{positions: Float32Array, colors?: Float32Array}>} clouds @returns {{bytes: Uint8Array, points: number}|null}
   */
  function dataspatiumIfcxLas(clouds) {
    'use strict';
    var min = [Infinity, Infinity, Infinity]; var max = [-Infinity, -Infinity, -Infinity]; var n = 0; var coloured = false;
    var each = function (fn) {
      (clouds || []).forEach(function (c) {
        var p = c && c.positions; if (!p) return;
        var rgb = c.colors && c.colors.length >= p.length ? c.colors : null;
        for (var i = 0; i + 2 < p.length; i += 3) { var at = [p[i], -p[i + 2], p[i + 1]]; if (isFinite(at[0]) && isFinite(at[1]) && isFinite(at[2])) fn(at, rgb, i); }
      });
    };
    each(function (p, rgb) { n++; if (rgb) coloured = true; for (var k = 0; k < 3; k++) { if (p[k] < min[k]) min[k] = p[k]; if (p[k] > max[k]) max[k] = p[k]; } });
    if (!n) return null;
    var size = coloured ? 26 : 20; var bytes = new Uint8Array(227 + n * size); var dv = new DataView(bytes.buffer);
    bytes.set([0x4c, 0x41, 0x53, 0x46]); bytes[24] = 1; bytes[25] = 2;
    'Dataspatium'.split('').forEach(function (ch, i) { bytes[26 + i] = bytes[58 + i] = ch.charCodeAt(0); });
    dv.setUint16(94, 227, true); dv.setUint32(96, 227, true); bytes[104] = coloured ? 2 : 0; dv.setUint16(105, size, true); dv.setUint32(107, n, true); dv.setUint32(111, n, true);
    var scale = []; var shift = [];
    for (var k = 0; k < 3; k++) {
      scale[k] = Math.max(0.0001, (max[k] - min[k]) / 2e9); shift[k] = Math.floor(min[k]);
      dv.setFloat64(131 + k * 8, scale[k], true); dv.setFloat64(155 + k * 8, shift[k], true); dv.setFloat64(179 + k * 16, max[k], true); dv.setFloat64(187 + k * 16, min[k], true);
    }
    var at = 227;
    each(function (p, rgb, i) {
      for (var k = 0; k < 3; k++) dv.setInt32(at + k * 4, Math.round((p[k] - shift[k]) / scale[k]), true);
      bytes[at + 14] = 9;  // return 1 of 1
      if (coloured) for (var c = 0; c < 3; c++) dv.setUint16(at + 20 + c * 2, Math.round(65535 * Math.max(0, Math.min(1, rgb ? rgb[i + c] || 0 : 0.6))), true);
      at += size;
    });
    return { bytes: bytes, points: n };
  }

  /**
   * The nodes a layer took away: IFCX removes a child by giving its name null, and what no node has any longer is no part of the
   * model, although its own node is still in a weaker layer. Runs in the worker.
   * @param {any[]} files IFCX files, weakest first @returns {string[]} their paths, with what only they had
   */
  function dataspatiumIfcxRemoved(files) {
    'use strict';
    var kids = new Map(); var bases = new Map(); var gone = [];
    files.forEach(function (f) {
      f.data.forEach(function (n) {
        [[n.children, kids], [n.inherits, bases]].forEach(function (x, k) {
          if (!x[0]) return;
          var now = x[1].get(n.path); if (!now) { now = new Map(); x[1].set(n.path, now); }
          Object.keys(x[0]).forEach(function (name) {
            var was = now.get(name);
            if (was && was !== x[0][name] && k === 0) gone.push(was);
            now.set(name, x[0][name]);
          });
        });
      });
    });
    if (!gone.length) return [];
    var uses = new Map();
    [kids, bases].forEach(function (all) { all.forEach(function (now) { now.forEach(function (to) { if (to) uses.set(to, (uses.get(to) || 0) + 1); }); }); });
    var out = new Set();
    while (gone.length) {
      var path = gone.pop();
      if (out.has(path) || uses.get(path)) continue;
      out.add(path);
      [kids, bases].forEach(function (all, k) {
        (all.get(path) || new Map()).forEach(function (to) { if (!to) return; uses.set(to, uses.get(to) - 1); if (k === 0) gone.push(to); });
      });
    }
    return Array.from(out);
  }

  /**
   * What a layer written on top of IFCX files needs to know of them (io/exporters/ifcx): per node reached from the top, by path, its
   * attribute names, its own matrix, the node above it, every node that has it with the child's name, the names of its children that
   * are only shape, whether it has a mesh of its own, its type's edge, and the nodes it inherits. Runs in the worker.
   * @param {any} X IFClite's IFCX reader @param {any[]} files IFCX files, weakest first @returns {Record<string, any>}
   */
  function dataspatiumIfcxFrames(X, files) {
    'use strict';
    var composed;
    if (files.length === 1) composed = X.composeIfcx(files[0]);
    else {
      var stack = X.createLayerStack();
      files.forEach(function (f, i) { stack.addLayerAt(f, new ArrayBuffer(0), 'layer ' + (i + 1), 0, { type: 'buffer', name: 'layer ' + (i + 1) }); });
      composed = X.composeFederated(stack).composed;
    }
    var SHAPE = /^usd::usdgeom::(mesh|basiscurves|points)$/; var CLASS = 'bsi::ifc::class';
    var hidden = function (node) { var v = node.attributes.get('usd::usdgeom::visibility'); return !!v && v.visibility === 'invisible'; };
    var shaped = function (node) { var yes = false; node.attributes.forEach(function (_v, k) { if (SHAPE.test(k)) yes = true; }); return yes; };
    /** 1: only shape, 0: no shape, -1: something with a class in it. */
    var kindOf = function (node, on) {
      if (node.attributes.has(CLASS)) return -1;
      if (hidden(node)) return 0;
      var kind = shaped(node) ? 1 : 0;
      node.children.forEach(function (c) { if (on.has(c) || kind < 0) return; on.add(c); var k = kindOf(c, on); on.delete(c); if (k < 0) kind = -1; else if (k) kind = 1; });
      return kind;
    };
    var out = Object.create(null); var under = new Set(); var queue = [];
    composed.forEach(function (node) { node.children.forEach(function (c) { under.add(c.path); }); });
    composed.forEach(function (node) { if (!under.has(node.path)) queue.push([node, null]); });
    for (var q = 0; q < queue.length; q++) {
      var node = queue[q][0];
      if (out[node.path]) continue;
      var m = node.attributes.get('usd::xformop'); m = m && m.transform;
      var rec = { keys: Array.from(node.attributes.keys()), local: Array.isArray(m) && m.length === 4 ? m : null, parent: queue[q][1], parents: [], shape: [], mesh: shaped(node), type: null, bases: Object.values(node.inherits || {}) };
      out[node.path] = rec;
      Object.keys(node.inherits || {}).forEach(function (edge) { if (/Type$|^Type(Product|Object)?$/.test(edge)) rec.type = [edge, node.inherits[edge]]; });
      node.children.forEach(function (c, name) {
        queue.push([c, node.path]);
        if (kindOf(c, new Set([node, c])) === 1) rec.shape.push(name);
      });
    }
    composed.forEach(function (node) { if (out[node.path]) node.children.forEach(function (c, name) { if (out[c.path]) out[c.path].parents.push([node.path, name]); }); });
    return out;
  }

  D.define('engines/ifcx-parts', [], () => ({ partsOf: dataspatiumIfcxParts, lasOf: dataspatiumIfcxLas, removedOf: dataspatiumIfcxRemoved, framesOf: dataspatiumIfcxFrames }));
})();
