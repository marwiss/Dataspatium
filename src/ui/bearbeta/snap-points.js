// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The midpoints and crossings of the edges in view, to snap to in *Mät* and while a plan is drawn (B-129, PLAN 30 b, P-418).
 * OpenLayers' Snap finds corners and edges itself; these points are collected for what the map shows, and again when the view has
 * moved or the shapes have changed. The work goes in slices with the page free between them, and only the difference is put into the
 * source. A Snap taken off the map stops collecting at the next move.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('ui/bearbeta/snap-points', [], () => {
    /** Milliseconds of work at a time, and the most points and the most edges to cross at once. */
    const SLICE = 8; const MOST = 10000; const EDGES = 4000;

    /** The edges of the sources' lines and areas that reach into an extent, with a pause now and then. @param {any} ol @param {any[]} sources @param {number[]} ext */
    function* edges(ol, sources, ext) {
      let n = 0;
      for (const s of sources) for (const f of s.getFeaturesInExtent(ext)) {
        const g = f.getGeometry(); const tp = g ? g.getType() : '';
        if (!/^(Multi)?(LineString|Polygon)$/.test(tp)) continue;
        const c = g.getCoordinates();
        for (const chain of tp === 'LineString' ? [c] : tp === 'MultiPolygon' ? c.flat() : c) {
          for (let i = 1; i < chain.length; i++) {
            if (++n % 500 === 0) yield null;
            const a = chain[i - 1]; const b = chain[i];
            if (Math.min(a[0], b[0]) <= ext[2] && Math.max(a[0], b[0]) >= ext[0] && Math.min(a[1], b[1]) <= ext[3] && Math.max(a[1], b[1]) >= ext[1]) yield [a, b];
          }
        }
      }
    }
    /** The midpoints within an extent; null where the work may pause. @param {any} ol @param {any[]} sources @param {number[]} ext */
    function* midpoints(ol, sources, ext) {
      for (const e of edges(ol, sources, ext)) {
        if (!e) { yield null; continue; }
        const m = [(e[0][0] + e[1][0]) / 2, (e[0][1] + e[1][1]) / 2];
        if (ol.extent.containsCoordinate(ext, m)) yield m;
      }
    }
    /** The points within an extent where edges cross other than at their ends, the edges bucketed in a grid; null where the work may pause. @param {any} ol @param {any[]} sources @param {number[]} ext */
    function* crossings(ol, sources, ext) {
      const segs = [];
      for (const e of edges(ol, sources, ext)) { if (!e) yield null; else if (segs.push(e) >= EDGES) break; }
      const N = 24; const w = (ext[2] - ext[0]) / N || 1; const hgt = (ext[3] - ext[1]) / N || 1;
      const cell = (v, from, size) => Math.max(0, Math.min(N - 1, Math.floor((v - from) / size)));
      const cells = new Map();
      segs.forEach(([a, b], k) => {
        const x1 = cell(Math.max(a[0], b[0]), ext[0], w); const y1 = cell(Math.max(a[1], b[1]), ext[1], hgt);
        for (let x = cell(Math.min(a[0], b[0]), ext[0], w); x <= x1; x++) for (let y = cell(Math.min(a[1], b[1]), ext[1], hgt); y <= y1; y++) { const key = x * N + y; if (!cells.has(key)) cells.set(key, []); cells.get(key).push(k); }
      });
      let n = 0;
      for (const list of cells.values()) for (let i = 0; i < list.length; i++) for (let j = i + 1; j < list.length; j++) {
        if (++n % 2000 === 0) yield null;
        const [a, b] = segs[list[i]]; const [c, d] = segs[list[j]];
        const r = [b[0] - a[0], b[1] - a[1]]; const q = [d[0] - c[0], d[1] - c[1]];
        const den = r[0] * q[1] - r[1] * q[0];
        if (Math.abs(den) < 1e-18) continue;
        const t = ((c[0] - a[0]) * q[1] - (c[1] - a[1]) * q[0]) / den; const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / den;
        if (!(t > 1e-9 && t < 1 - 1e-9 && u > 1e-9 && u < 1 - 1e-9)) continue;
        const p = [a[0] + t * r[0], a[1] + t * r[1]];
        if (ol.extent.containsCoordinate(ext, p)) yield p;
      }
    }
    /** Bring a source to the points a collector gives: what is new put in, what is gone taken out. @param {any} ol @param {any} source @param {Map<string, any>} held @param {Generator<any>} points */
    function* bring(ol, source, held, points) {
      const want = new Map();
      for (const p of points) {
        if (!p) { yield; continue; }
        want.set(p[0] + ' ' + p[1], p);
        if (want.size >= MOST) break;
        if (want.size % 200 === 0) yield;
      }
      let n = 0;
      for (const [key, f] of Array.from(held)) { if (!want.has(key)) { source.removeFeature(f); held.delete(key); } if (++n % 50 === 0) yield; }
      for (const [key, p] of want) { if (!held.has(key)) { const f = new ol.Feature(new ol.geom.Point(p)); held.set(key, f); source.addFeature(f); } if (++n % 50 === 0) yield; }
    }

    /**
     * A Snap to the midpoints or the crossings of the edges in view, marked with its kind; add it to the map as any other.
     * @param {any} ol @param {any} map @param {any[]} sources the vector sources whose edges count @param {number} pixelTolerance @param {'midpoints'|'crossings'} kind
     */
    function create(ol, map, sources, pixelTolerance, kind) {
      const source = new ol.source.Vector();
      const snap = new ol.interaction.Snap({ source, pixelTolerance }); snap.set(kind, true); snap.set('points', source);
      const held = new Map(); let work = /** @type {any} */ (null); let shown = ''; let timer = 0;
      const step = () => {
        const t0 = performance.now();
        while (work) { if (work.next().done) work = null; else if (performance.now() - t0 > SLICE) { timer = window.setTimeout(next, 0); return; } }
      };
      const collect = () => {
        const ext = map.getView().calculateExtent(map.getSize() || [1000, 1000]);
        // The same view of the same shapes: nothing to do.
        const now = ext.concat(sources.map((s) => s.getRevision())).join(' ');
        if (now === shown) return;
        shown = now; clearTimeout(timer);
        work = bring(ol, source, held, (kind === 'crossings' ? crossings : midpoints)(ol, sources, ext));
        step();
      };
      const off = () => { map.un('moveend', moved); clearTimeout(timer); work = null; };
      const moved = () => { if (snap.getMap() === map) collect(); else off(); };
      const next = () => { if (snap.getMap() === map) step(); else off(); };
      map.on('moveend', moved);
      collect();
      return snap;
    }
    return { MOST, midpoints, crossings, create };
  });
})();
