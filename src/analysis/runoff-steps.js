// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The water's way and the ground that leads to it as steps for the model's change set (Väg 28, P-1962): the way is an IfcAnnotation (create_line)
 * and the ground an IfcSpatialZone (create_spatial) with an outline, from the lowest of that ground to the highest. IFC has no kind of zone for this,
 * so it is USERDEFINED with its ObjectType in words. The outline is read off the picture of the ground (analysis/runoff-core), so it is as fine as
 * the picture's points; holes in the ground are inside it and pieces apart from the largest are not, so its area is told beside the one counted.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/runoff-steps', [], () => {
    /** The most points the core takes of a line or an outline (its limit max_outline). */ const MOST = 500;
    const round = (/** @type {number} */ v) => Math.round(v * 1000) / 1000;
    const areaOf = (/** @type {number[][]} */ r) => r.reduce((a, p, i) => { const q = r[(i + 1) % r.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    /** An open line without the points that lie within `tol` of the line between those kept (Douglas and Peucker). @param {number[][]} pts @param {number} tol @returns {number[][]} */
    function thin(pts, tol) {
      const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1; const todo = [[0, pts.length - 1]];
      while (todo.length) {
        const [a, b] = /** @type {number[]} */ (todo.pop()); const p = pts[a]; const d = pts[b].map((v, k) => v - p[k]); const l2 = d.reduce((s, v) => s + v * v, 0); let far = -1; let at = -1;
        for (let i = a + 1; i < b; i++) { const w = pts[i].map((v, k) => v - p[k]); const u = l2 ? Math.max(0, Math.min(1, w.reduce((s, v, k) => s + v * d[k], 0) / l2)) : 0; const off = Math.hypot(...w.map((v, k) => v - u * d[k])); if (off > far) { far = off; at = i; } }
        if (far > tol) { keep[at] = 1; todo.push([a, at], [at, b]); }
      }
      return pts.filter((_p, i) => keep[i]);
    }
    /** Whether a ring crosses or touches itself. @param {number[][]} r */
    function crosses(r) {
      const n = r.length; const side = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
      const on = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c) => side(a, b, c) === 0 && c[0] >= Math.min(a[0], b[0]) && c[0] <= Math.max(a[0], b[0]) && c[1] >= Math.min(a[1], b[1]) && c[1] <= Math.max(a[1], b[1]);
      for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
        const [a, b, c, d] = [r[i], r[(i + 1) % n], r[j], r[(j + 1) % n]];
        if (j === i + 1 || (i === 0 && j === n - 1)) { const [far, near] = j === i + 1 ? [d, a] : [c, b]; if (on(a, b, far) || on(c, d, near)) return true; continue; }
        if ((side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) || on(a, b, c) || on(a, b, d) || on(c, d, a) || on(c, d, b)) return true;
      }
      return false;
    }
    /** The largest connected piece of a basin in the picture, in a margin of one point, filled where it only touches itself at a corner. @param {any} p @param {number} no */
    function pieceOf(p, no) {
      const W = p.width + 2; const H = p.height + 2; const seen = new Uint8Array(W * H); let best = /** @type {number[]} */ ([]);
      const is = (/** @type {number} */ k) => { const c = k % W - 1; const r = Math.floor(k / W) - 1; return c >= 0 && r >= 0 && c < p.width && r < p.height && p.whose[r * p.width + c] === no; };
      for (let k = 0; k < W * H; k++) {
        if (seen[k] || !is(k)) continue; const list = [k]; seen[k] = 1;
        for (let i = 0; i < list.length; i++) for (const d of [1, -1, W, -W]) { const q = list[i] + d; if (!seen[q] && is(q)) { seen[q] = 1; list.push(q); } }
        if (list.length > best.length) best = list;
      }
      const mask = new Uint8Array(W * H); for (const k of best) mask[k] = 1;
      for (let k = 0; k < W * (H - 1); k++) {
        if (k % W === W - 1) continue; const a = mask[k]; const b = mask[k + 1]; if (a === b || a !== mask[k + W + 1] || b !== mask[k + W]) continue;
        mask[a ? k + 1 : k] = 1; k = Math.max(-1, k - W - 2); // what was filled can touch what lies before it
      }
      return { mask, W, H, cells: best.length };
    }
    /**
     * The outline of the ground that leads to a place, anticlockwise, in the model's coordinates: null where the picture has too little of it.
     * @param {any} p runoff-core's picture @param {number} no the basin's number @returns {{outline: number[][], area: number, inside: (x: number, y: number) => boolean}|null}
     */
    function outlineOf(p, no) {
      const { mask, W, H, cells } = pieceOf(p, no); if (!cells) return null; const next = new Map(); const C = W + 1;
      // Each side of a point towards what is outside, with the ground on its left hand; the picture's rows go south.
      for (let k = 0; k < W * H; k++) { if (!mask[k]) continue; const c = k % W; const r = Math.floor(k / W); const nw = r * C + c; if (!mask[k - W]) next.set(nw + 1, nw); if (!mask[k - 1]) next.set(nw, nw + C); if (!mask[k + W]) next.set(nw + C, nw + C + 1); if (!mask[k + 1]) next.set(nw + C + 1, nw + 1); }
      let ring = /** @type {number[][]} */ ([]);
      while (next.size) { const start = next.keys().next().value; const loop = []; let at = start; do { loop.push([at % C - 1, 1 - Math.floor(at / C)]); const to = next.get(at); next.delete(at); at = to; } while (at !== start && at !== undefined); if (areaOf(loop) > areaOf(ring)) ring = loop; }
      // From the corner farthest out, so that no corner of the outline is lost at the ring's own start.
      const mid = [0, 1].map((k) => ring.reduce((a, q) => a + q[k], 0) / ring.length); const first = ring.reduce((b, q, i) => (Math.hypot(q[0] - mid[0], q[1] - mid[1]) > Math.hypot(ring[b][0] - mid[0], ring[b][1] - mid[1]) ? i : b), 0); ring = ring.slice(first).concat(ring.slice(0, first));
      const half = ring.reduce((b, q, i) => (Math.hypot(q[0] - ring[0][0], q[1] - ring[0][1]) > Math.hypot(ring[b][0] - ring[0][0], ring[b][1] - ring[0][1]) ? i : b), 0);
      for (const tol of [1, 0.7, 1.5, 2, 3, 5, 8, 12]) {
        const out = thin(ring.slice(0, half + 1), tol).slice(0, -1).concat(thin(ring.slice(half).concat([ring[0]]), tol).slice(0, -1)); if (out.length < 3 || out.length > MOST || crosses(out)) continue;
        return { outline: out.map(([x, y]) => [round(p.x0 + x * p.step), round(p.y1 + y * p.step)]), area: areaOf(out) * p.step * p.step, inside: (x, y) => { const c = Math.floor((x - p.x0) / p.step) + 1; const r = Math.floor((p.y1 - y) / p.step) + 1; return c >= 0 && r >= 0 && c < W && r < H && mask[r * W + c] === 1; } };
      }
      return null;
    }
    /**
     * The steps: the way, and where the schema has zones the ground that leads there. @param {any} way runoff's answer for a place @param {any} build runoff's surface @param {{points: ArrayLike<number>}} ground
     * @param {{way: string, zone: string, wayKind: string, zoneKind: string, schema: string}} o the names, the kinds in words, and the model's schema
     * @returns {{steps: any[], area: number|null, why: string}} `area` inside the outline, m²; `why` there is no zone: 'schema', 'small' or ''
     */
    function stepsOf(way, build, ground, o) {
      const steps = []; let path = way.path.map((/** @type {number[]} */ p) => p.slice(0, 3)).filter((/** @type {number[]} */ p, /** @type {number} */ i, /** @type {number[][]} */ all) => !i || Math.hypot(...p.map((v, k) => v - all[i - 1][k])) > 0.002);
      for (let tol = 0.005; path.length > MOST; tol *= 2) path = thin(path, tol);
      if (path.length > 1) steps.push({ tool: 'create_line', args: { name: o.way, points: path.map((/** @type {number[]} */ p) => p.map(round)), element: null, description: null, object_type: o.wayKind } });
      if (/^IFC2X3/i.test(o.schema)) return { steps, area: null, why: 'schema' };
      const got = way.basin.area > 0 ? outlineOf(build.picture, way.basin.no) : null; if (!got) return { steps, area: null, why: 'small' };
      let low = Infinity; let high = -Infinity; const see = (/** @type {number} */ z) => { if (z < low) low = z; if (z > high) high = z; };
      for (let i = 0; i < ground.points.length; i += 3) if (got.inside(ground.points[i], ground.points[i + 1])) see(ground.points[i + 2]);
      for (const p of way.path) see(p[2]);
      steps.push({ tool: 'create_spatial', args: { ifc_class: 'IfcSpatialZone', parent: null, name: o.zone, long_name: null, description: null, predefined_type: 'USERDEFINED', object_type: o.zoneKind, usage_type: null, at: null, elevation: round(low), rotation: null, outline: got.outline, height: round(Math.max(0.1, high - low)) } });
      return { steps, area: got.area, why: '' };
    }
    return { MOST, thin, crosses, outlineOf, stepsOf };
  });
})();
