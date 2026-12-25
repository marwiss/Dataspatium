// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a plan shows of walls below its cut, under a sloping roof above all: the app's own drawings (viz/model-dxf) have the lines seen
 * below the cut on the walls' layer with -SEEN. A wall that is cut goes on as far as both its faces do there, and a side of a room without
 * a wall has a low one when the walls at both its ends are mitred there, which gives its thickness. Nothing is supposed that no line shows.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;

  /** A standalone function without outer references: part of data/drawing-parts' recognition, in its worker. */
  function dataspatiumLowWalls() {
    /** How exact lines are, how long a piece of a wall the roof's own cut may hide, and the shortest side of a room looked at (m). */
    const EXACT = 0.005; const HIDDEN = 1; const LEAST = 0.5;
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
    const from = (a, u, p) => [(p[0] - a[0]) * u[0] + (p[1] - a[1]) * u[1], cross(u, [p[0] - a[0], p[1] - a[1]])];

    /**
     * Lengthens the walls cut and adds the low ones. @param {any[]} walls {a, b, u, t, why, openings}, changed and added to
     * @param {Array<number[][]>} seen the lines seen below the cut @param {Array<number[][]>} rings the rooms' closed outlines
     * @param {{minThickness: number, maxThickness: number}} o @returns {any[]} the walls added
     */
    function complete(walls, seen, rings, o) {
      if (!seen.length) return [];
      /** How far a face goes on past an end of its wall: the lines on it, the first within what the roof hides. */
      const reach = (p, u) => {
        const on = []; for (const s of seen) { const [x, y] = [from(p, u, s[0]), from(p, u, s[1])]; if (Math.abs(x[1]) <= EXACT && Math.abs(y[1]) <= EXACT) on.push([Math.min(x[0], y[0]), Math.max(x[0], y[0])]); }
        let end = 0; let started = false;
        for (const [lo, hi] of on.sort((x, y) => x[0] - y[0])) { if (hi <= end + EXACT || lo < -EXACT) continue; if (lo > end + (started ? EXACT : HIDDEN)) break; end = hi; started = true; }
        return end;
      };
      /** The ends that go on, with where their faces stop. */
      const ends = [];
      for (const w of walls) for (const way of [-1, 1]) {
        const e = way < 0 ? w.a : w.b; const u = [w.u[0] * way, w.u[1] * way]; const n = [-u[1], u[0]];
        const faces = [1, -1].map((side) => { const p = [e[0] + n[0] * side * w.t / 2, e[1] + n[1] * side * w.t / 2]; const l = reach(p, u); return { l, at: [p[0] + u[0] * l, p[1] + u[1] * l] }; });
        if (faces.every((f) => f.l > EXACT)) ends.push({ w, way, u, faces, by: Math.min(faces[0].l, faces[1].l) });
      }
      const added = [];
      for (const ring of rings) ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]; const l = dist(a, b); if (l < LEAST) return;
        const u = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
        // A wall that stands along it already.
        if (walls.concat(added).some((w) => { const [x, y] = [from(a, u, w.a), from(a, u, w.b)]; return Math.abs(x[1] - y[1]) < 0.02 && Math.abs(x[1]) <= w.t / 2 + 0.05 && Math.min(l, Math.max(x[0], y[0])) - Math.max(0, Math.min(x[0], y[0])) > 0.05; })) return;
        // At each end a wall whose inner face stops in the room's corner and whose outer goes on, as far at both.
        const met = [a, b].map((p) => ends.map((e) => { const k = e.faces.findIndex((f) => dist(f.at, p) <= EXACT); return k < 0 || Math.abs(cross(e.u, u)) < 0.98 ? null : { e, out: e.faces[1 - k].at, more: e.faces[1 - k].l - e.faces[k].l }; }).find((x) => x && x.more >= o.minThickness && x.more <= o.maxThickness));
        if (!met[0] || !met[1] || Math.abs(met[0].more - met[1].more) > EXACT) return;
        const t = Math.round((met[0].more + met[1].more) * 500) / 1000; const side = Math.sign(from(a, u, met[0].out)[1]);
        if (Math.sign(from(a, u, met[1].out)[1]) !== side) return;
        const n = [-u[1] * side * t / 2, u[0] * side * t / 2];
        const p = [a, b].map((q, k) => { const w = met[k].e.w; const way = k ? 1 : -1; return [q[0] + n[0] + u[0] * way * w.t / 2, q[1] + n[1] + u[1] * way * w.t / 2]; });
        for (const m of met) m.e.by = Math.max(m.e.by, m.more / 2 + Math.min(m.e.faces[0].l, m.e.faces[1].l));
        added.push({ a: p[0], b: p[1], u, t, why: ['low'], openings: [], low: true });
      });
      for (const e of ends) {
        const end = e.way < 0 ? 'a' : 'b'; const p = e.w[end];
        e.w[end] = [p[0] + e.u[0] * e.by, p[1] + e.u[1] * e.by];
        if (!e.w.why.includes('below')) e.w.why = e.w.why.filter((x) => x !== 'short').concat('below');
      }
      return added;
    }
    return { complete };
  }
  D.define('data/drawing-low-walls', [], () => ({ make: dataspatiumLowWalls, source: dataspatiumLowWalls.toString() }));
})();
