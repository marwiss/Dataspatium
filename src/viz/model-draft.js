// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The steps of a change set as light marks over the 3D view before they are previewed (P-40), drawn in JS without the core: a wall
 * as the edges of its body, its corners joined as in plan; a slab as the edges of its thickness; a column, a beam or another element
 * by its footprint; a room by its point; the site's lines in the project's plan; and the elements a step changes or removes.
 *
 *   marksOf(ops, frameFor) → {lines, points, changed, removed}   // for viz/model-draw's setDraft
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/model-draft', ['viz/ol-storey', 'viz/plan-snap', 'ai/many-steps'], (olStorey, planSnap, many) => {
    /** The keys of a step that name the elements it changes, by STEP id. */
    const NAMES = ['id', 'ids', 'wall_id', 'roof_id'];
    /** What the steps take away whole: not what a step before has cut (split_along), of which only a part goes. @param {any[]} ops @returns {Array<string|number>} */
    function goingOf(ops) {
      const cut = new Set(); const out = [];
      for (const op of ops) if (op && op.tool === 'split_along') cut.add(String(op.id)); else if (op && op.tool === 'delete_elements') out.push(...(op.ids || []).filter((/** @type {any} */ id) => !cut.has(String(id))));
      return out;
    }
    /**
     * @param {any[]} ops the change set's steps @param {(storey: string|null) => {origin: number[], angle: number}} frameFor a storey's
     *   place in the model, by the name the steps give it (none: the lowest)
     * @param {Array<{names: string[], walls: any[]}>} [still] the file's walls by storey, that those drawn meet (viz/draft-bodies)
     * @returns {{lines: number[][][], points: number[][], changed: number[], removed: number[]}} in the model's own coordinates; the
     *   elements by STEP id, those of the change set's own steps (refs) left out
     */
    function marksOf(ops, frameFor, still = []) {
      /** @type {number[][][]} */ const lines = []; /** @type {number[][]} */ const points = [];
      const changed = new Set(); const removed = new Set();
      const list = many.each(ops).filter(Boolean); const going = new Set(goingOf(list).map(String));
      // The walls of a storey together, since their corners are joined.
      const walls = new Map();
      for (const op of list) if (op.tool === 'create_wall' && Array.isArray(op.start) && Array.isArray(op.end)) { const k = op.storey || ''; if (!walls.has(k)) walls.set(k, []); walls.get(k).push(op); }
      for (const [k, own] of walls) {
        const frame = frameFor(k || null);
        const rings = planSnap.bands(own.map((op) => ({ pts: [op.start, op.end], width: Number(op.thickness) || 0, bow: Array.isArray(op.through) ? D.require('data/arc-outline').circle(op.start, op.through, op.end) : null })).concat((still.find((x) => x.names.includes(k)) || { walls: [] }).walls));
        own.forEach((op, i) => { const z = Number(op.base) || 0; body(frame, rings[i] || [op.start, op.end], z, z + (Number(op.height) || 0)); });
      }
      /** The edges of a body: its ring at two heights and the uprights between. */
      function body(frame, points, low, high) {
        const shut = points.length > 3 && points[0][0] === points[points.length - 1][0] && points[0][1] === points[points.length - 1][1];
        const ring = shut ? points.slice(0, -1) : points;
        const at = (z) => ring.map((p) => olStorey.toWorld(frame, p, typeof z === 'function' ? z(p) : z));
        const under = at(low); const over = at(high);
        const closed = (pts) => (pts.length > 2 ? pts.concat([pts[0]]) : pts);
        lines.push(closed(under));
        if (typeof high === 'function' || high - low > 1e-6) { lines.push(closed(over)); under.forEach((p, i) => lines.push([p, over[i]])); }
      }
      for (const op of list) {
        for (const key of NAMES) {
          for (const id of [].concat(op[key] === undefined || op[key] === null ? [] : op[key])) {
            if (/^\d+$/.test(String(id))) (op.tool === 'delete_elements' && going.has(String(id)) ? removed : changed).add(Number(id));
          }
        }
        if (op.tool === 'create_wall') continue;
        // What tells of something and is no part (IfcAnnotation), in the project's own coordinates: a line, points, or the rim of an area.
        if (op.tool === 'create_line') { lines.push(op.points); continue; }
        if (op.tool === 'create_annotation') { if (op.points) points.push(...op.points); else for (const ring of D.require('data/road-marking').edgesOf(op.faces)) lines.push(ring.concat([ring[0]])); continue; }
        const site = olStorey.SITE_TOOLS.includes(op.tool);
        const frame = site ? { origin: [0, 0, Number(op.base) || 0], angle: 0 } : frameFor(op.storey || op.container || null);
        // A reinforcing bar at its own height, each of those repeated beside or over it (G271).
        if (op.tool === 'create_reinforcing_bar' && Array.isArray(op.path)) {
          const d = (op.direction || [0, 0, 0]).map(Number); const l = Math.hypot(...d) || 1;
          for (let i = 0; i < Math.min(40, Number(op.count) || 1); i++) lines.push(op.path.map((p) => { const q = [0, 1, 2].map((k) => (Number(p[k]) || 0) + (d[k] || 0) / l * (Number(op.spacing) || 0) * i); return olStorey.toWorld(frame, q, q[2]); }));
          continue;
        }
        for (const item of olStorey.draftOf(op, op.tool === 'append_flat' ? (p) => { const [x, y] = [p[0] - frame.origin[0], p[1] - frame.origin[1]]; const c = Math.cos(frame.angle); const s = Math.sin(frame.angle); return [c * x + s * y, c * y - s * x]; } : undefined)) {
          if (item.outline) { if (op.tool === 'create_slab') { const at = slabOf(op); body(frame, item.outline, at.low, at.top); } else body(frame, item.outline, 0, site ? Number(op.height) || 0 : 0); }
          else if (item.part) body(frame, item.part, Number(op.at && op.at[2]) || 0, Number(op.at && op.at[2]) || 0);
          else if (item.line) lines.push(item.line.map((p) => olStorey.toWorld(frame, p)));
          else if (item.point) points.push(olStorey.toWorld(frame, item.point));
        }
      }
      for (const id of removed) changed.delete(id);
      return { lines, points, changed: Array.from(changed), removed: Array.from(removed) };
    }
    /**
     * How a create_slab step lies over its storey: its top and its underside as heights or, for one with a slope, functions of the place,
     * the underside straight below as the core extrudes it (P-1021). @param {any} op
     * @returns {{low: any, top: any}}
     */
    function slabOf(op) {
      const base = Number(op.top) || 0; const thick = Number(op.thickness) || 0; const s = op.slope; if (!s) return { low: base - thick, top: base };
      const a = (Number(s.direction) || 0) * Math.PI / 180; const d = [Math.cos(a), Math.sin(a)]; const along = op.outline.map((/** @type {number[]} */ p) => p[0] * d[0] + p[1] * d[1]); const least = Math.min(...along);
      const tan = s.rise !== null && s.rise !== undefined ? Number(s.rise) / Math.max(1e-6, Math.max(...along) - least) : Math.tan((Number(s.angle) || 0) * Math.PI / 180);
      const from = Array.isArray(s.at) ? s.at[0] * d[0] + s.at[1] * d[1] : least; const down = thick * Math.hypot(1, tan);
      const top = (/** @type {number[]} */ p) => base + (p[0] * d[0] + p[1] * d[1] - from) * tan;
      return { low: (/** @type {number[]} */ p) => top(p) - down, top };
    }
    /**
     * The top of a slab with falls (create_slab's `falls`) as triangles in the storey's plane, [x, y, z] over the storey: every drain has
     * the part of the slab that lies nearest it, level at its edges and falling to the drain along the longest way there with the fall
     * given (P-1236). Null without drains. @param {any} op @returns {number[][][]|null}
     */
    function fallsOf(op) {
      const f = op.falls; const drains = f && Array.isArray(f.drains) ? f.drains : []; if (!drains.length || !Array.isArray(op.outline) || op.outline.length < 3) return null;
      const base = Number(op.top) || 0; const out = [];
      for (const d of drains) {
        let part = op.outline.map((/** @type {number[]} */ p) => p.slice(0, 2));
        for (const e of drains) {
          if (e === d) continue;
          // How much nearer d than e a place lies: 0 on the ridge between them.
          const near = (/** @type {number[]} */ p) => (d[0] - e[0]) * (p[0] - (d[0] + e[0]) / 2) + (d[1] - e[1]) * (p[1] - (d[1] + e[1]) / 2);
          part = part.flatMap((/** @type {number[]} */ p, /** @type {number} */ i) => {
            const q = part[(i + 1) % part.length]; const [a, b] = [near(p), near(q)]; const list = a >= 0 ? [p] : [];
            if ((a > 0 && b < 0) || (a < 0 && b > 0)) { const k = a / (a - b); list.push([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]); }
            return list;
          });
        }
        if (part.length < 3) continue;
        const depth = Number(f.depth) > 0 ? Number(f.depth) : (Number(f.fall) || 0) / 100 * Math.max(...part.map((/** @type {number[]} */ p) => Math.hypot(p[0] - d[0], p[1] - d[1])));
        part.forEach((/** @type {number[]} */ p, /** @type {number} */ i) => { const q = part[(i + 1) % part.length]; if (Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9) out.push([[p[0], p[1], base], [q[0], q[1], base], [d[0], d[1], base - depth]]); });
      }
      return out;
    }
    return { goingOf, marksOf, slabOf, fallsOf };
  });
})();
