// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * What a change set draws as solids in 3D before the core has made it (P-979): walls, also curved ones, joined at their corners with their openings cut out and, when the
 * steps bring them up to a drafted roof, their gables; the doors and windows, also those set in the file's own walls; slabs, roofs and layers under a surface of triangles (a junction's). viz/model-draft
 * draws the edges. The roof's shape is data/plan-draft's, in a group of its own, loaded with the first roof. Pure but for that.
 *
 *   bodiesOf(ops, {plans, frameFor, types, fresh}) → {body, fill, wait}   triangles in the model's coordinates, for viz/model-draw's setDraft
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/draft-bodies', ['viz/ol-storey', 'viz/plan-snap', 'viz/plan-marks', 'data/mesh-model', 'data/wall-follow', 'viz/model-draft', 'data/wall-ends'], (olStorey, planSnap, marks, meshModel, follow, modelDraft, wallEnds) => {
    /** How far a door or a window stands out of a wall of the file, whose opening is not cut yet, and how thick it is in a drafted one (metres). */
    const OUT = 0.02; const LEAF = 0.06;
    let roofs = /** @type {any} */ (null);
    /** The shapes of roofs, loaded for the first one. @returns {Promise<any>} */
    const ready = () => D.ensure(['kontrollera'], () => { roofs = D.require('data/plan-draft'); return roofs; });

    /**
     * A solid over a ring of the plane, between two heights or functions of the place. @param {number[]} out @param {any} frame @param {number[][]} ring
     * @param {number|((p: number[]) => number)} low @param {number|((p: number[]) => number)} high
     */
    function prism(out, frame, ring, low, high) {
      const shut = ring.length > 3 && ring[0][0] === ring[ring.length - 1][0] && ring[0][1] === ring[ring.length - 1][1]; const pts = shut ? ring.slice(0, -1) : ring;
      if (pts.length < 3) return;
      const from = (/** @type {number[]} */ p) => (typeof low === 'function' ? low(p) : low); const under = pts.map((p) => olStorey.toWorld(frame, p, from(p))); const over = pts.map((p) => olStorey.toWorld(frame, p, typeof high === 'function' ? Math.max(from(p), high(p)) : high));
      const idx = meshModel.triangulate([pts.map((p) => [p[0], p[1], 0])]);
      for (const set of [under, over]) for (const i of idx) out.push(...set[i]);
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) out.push(...under[j], ...under[i], ...over[i], ...under[j], ...over[i], ...over[j]);
    }
    /** A slab with falls: its top as given, its edges straight down and an underside that is level, or as far below the top everywhere. @param {number[]} out @param {any} frame @param {any} op @param {number[][][]} top @param {number} low */
    function fallen(out, frame, op, top, low) {
      const put = (/** @type {number[][]} */ t) => { for (const p of t) out.push(...olStorey.toWorld(frame, p, p[2])); };
      const thick = Number(op.thickness) || 0; const under = op.falls.underside === 'parallel'; const base = low + thick;
      for (const t of top) { put(t); put(t.map((p) => [p[0], p[1], under ? p[2] - thick : low])); }
      op.outline.forEach((/** @type {number[]} */ p, /** @type {number} */ i) => { const q = op.outline[(i + 1) % op.outline.length]; const [a, b, c, d] = [[...p.slice(0, 2), low], [...q.slice(0, 2), low], [...q.slice(0, 2), base], [...p.slice(0, 2), base]]; put([a, b, c]); put([a, c, d]); });
    }
    /** A layer under a surface of triangles, in the project's coordinates: its top, its underside and its sides where one triangle ends. @param {number[]} out @param {any} op create_surface_layer's */
    function layered(out, op) {
      const top = op.surface.points; const low = op.underside || top.map((/** @type {number[]} */ p) => [p[0], p[1], p[2] - op.thickness]); const rims = new Map();
      for (const t of op.surface.triangles) {
        for (const pts of [top, low]) for (const i of t) out.push(...pts[i]);
        for (let k = 0; k < 3; k++) { const [a, b] = [t[k], t[(k + 1) % 3]]; const key = a < b ? `${a},${b}` : `${b},${a}`; if (rims.has(key)) rims.delete(key); else rims.set(key, [a, b]); }
      }
      for (const [a, b] of rims.values()) out.push(...top[a], ...top[b], ...low[b], ...top[a], ...low[b], ...low[a]);
    }
    /** A length of a wall, solid under, between and over the holes in it. @param {number[]} out @param {any} frame @param {number[][][]} part its rings @param {number} low @param {number|((p: number[]) => number)} high @param {Array<{sill: number, high: number}>} here */
    function stacked(out, frame, part, low, high, here) {
      let z = low;
      for (const x of here.sort((a, b) => a.sill - b.sill)) { if (x.sill > z + 1e-4) for (const r of part) prism(out, frame, r, z, x.sill); z = Math.max(z, x.high); }
      for (const r of part) if (typeof high === 'function' || high > z + 1e-4) prism(out, frame, r, z, high);
    }
    /**
     * A wall with its holes: cut along its line where a hole begins or ends or its top bends, each length solid between its holes.
     * @param {number[]} out @param {any} frame @param {number[][]} ring @param {any} line plan-marks' lineOf @param {number} low @param {number|((p: number[]) => number)} high
     * @param {Array<{span: number[], sill: number, high: number}>} holes @param {number[]} bends
     */
    function wall(out, frame, ring, line, low, high, holes, bends) {
      const s = ring.map((p) => (p[0] - line.o[0]) * line.u[0] + (p[1] - line.o[1]) * line.u[1]); const [from, to] = [Math.min(...s), Math.max(...s)];
      const cuts = [from, ...holes.flatMap((x) => x.span), ...bends, to].filter((x) => x >= from && x <= to).sort((a, b) => a - b);
      for (let i = 1; i < cuts.length; i++) {
        const [a, b] = [cuts[i - 1], cuts[i]]; if (b - a < 1e-4) continue;
        const part = cuts.length === 2 ? [ring] : marks.pieces(ring, line, [[-Infinity, a], [b, Infinity]]); const mid = (a + b) / 2;
        stacked(out, frame, part, low, high, holes.filter((x) => x.span[0] < mid && x.span[1] > mid));
      }
    }
    /** The most a straight piece of a curved wall turns. */
    const BEND = Math.PI / 36;
    /**
     * A curved wall with its holes, in straight pieces between its two faces, cut along the sides of each hole, which are square to the tangent at its middle.
     * @param {number[]} out @param {any} frame @param {any} w data/wall-follow's, with its `bow` @param {number} low @param {number|((p: number[]) => number)} high a height, or that of the roof over each place @param {Array<{span: number[], sill: number, high: number, line: any}>} holes
     * @param {number[][]} ends where its faces begin and end (data/wall-ends) @param {(line: any) => number[]} [bends] where along a straight line its top bends, as under a ridge
     */
    function curved(out, frame, w, low, high, holes, ends, bends) {
      const { center: c, radius: r, from, turn } = w.bow; const sign = turn < 0 ? -1 : 1; const whole = Math.abs(turn); const faces = [r - sign * w.high, r - sign * w.low]; const [first, last] = [Math.max(...ends[0]), Math.min(...ends[1])];
      const at = (/** @type {number} */ run_, /** @type {number} */ far) => [c[0] + far * Math.cos(from + sign * run_), c[1] + far * Math.sin(from + sign * run_)];
      const spans = holes.map((x) => { const width = x.span[1] - x.span[0]; const m = [x.line.o[0] + x.line.u[0] * width / 2 - c[0], x.line.o[1] + x.line.u[1] * width / 2 - c[1]]; const v = (Math.atan2(m[1], m[0]) - from) * sign; const mid = v - 2 * Math.PI * Math.round((v - whole / 2) / (2 * Math.PI)); return { x, mid, half: (/** @type {number} */ far) => Math.asin(Math.min(1, width / 2 / far)) }; });
      const edges = spans.flatMap((s) => [-1, 1].map((k) => { const runs = faces.map((far) => s.mid + k * s.half(far)); return { run: s.mid + k * s.half(r), low: Math.min(...runs), high: Math.max(...runs), pair: runs.map((v, i) => at(v, faces[i])) }; })).filter((e) => e.low > first + 1e-6 && e.high < last - 1e-6);
      const n = Math.max(2, Math.ceil(whole / BEND - 1e-3)); const posts = Array.from({ length: n + 1 }, (_x, i) => whole * i / n).filter((v) => v > first + 1e-6 && v < last - 1e-6 && !edges.some((e) => v > e.low - 1e-6 && v < e.high + 1e-6)).map((v) => ({ run: v, pair: faces.map((far) => at(v, far)) })).concat(ends.map((v, i) => ({ run: i ? last : first, pair: faces.map((far, k) => at(v[k], far)) })));
      const own = posts.concat(edges).sort((a, b) => a.run - b.run);
      // Where the roof over it bends between two of these it is cut once more, on each face where that lies there.
      const more = !bends ? [] : own.slice(1).flatMap((b, i) => {
        const a = own[i];
        const [one, other] = [0, 1].map((k) => {
          const [p, q] = [a.pair[k], b.pair[k]]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-4) return []; const u = [(q[0] - p[0]) / l, (q[1] - p[1]) / l];
          return bends({ o: p, u }).filter((s) => s > 1e-4 && s < l - 1e-4).sort((x, y) => x - y).map((s) => ({ part: s / l, p: [p[0] + u[0] * s, p[1] + u[1] * s] }));
        });
        return one.length === other.length ? one.map((x, j) => ({ run: a.run + (b.run - a.run) * (x.part + other[j].part) / 2, pair: [x.p, other[j].p] })) : [];
      });
      const all = own.concat(more).sort((a, b) => a.run - b.run);
      // Without the points of its sharp corners, where a cut takes nothing else (P-2506).
      const ring = all.map((x) => x.pair[0]).concat(all.map((x) => x.pair[1]).reverse()); const cuts = ends.map((e) => /** @type {any} */ (e).cut).filter((x) => x && wallEnds.clipped(ring, x) !== ring);
      const beyond = (/** @type {number[]} */ p, /** @type {any} */ x) => (p[0] - x.at[0]) * x.out[0] + (p[1] - x.at[1]) * x.out[1] > -1e-9;
      for (let i = 1; i < all.length; i++) {
        const [a, b] = [all[i - 1], all[i]]; if (b.run - a.run < 1e-6) continue; const mid = (a.run + b.run) / 2;
        const quad = [a.pair[0], b.pair[0], b.pair[1], a.pair[1]]; if (cuts.some((x) => quad.every((p) => beyond(p, x)))) continue;
        stacked(out, frame, [cuts.reduce((r, x) => wallEnds.clipped(r, x), quad)], low, high, spans.filter((s) => Math.abs(mid - s.mid) < s.half(r)).map((s) => s.x));
      }
    }
    /** The underside of a roof at a place, and where it bends along a line. @param {any} shape data/plan-draft's roofFaces @param {number} base */
    function underside(shape, base) {
      const planes = shape.faces.map((/** @type {any} */ f) => f.plane); const z = (/** @type {any} */ f, /** @type {number[]} */ p) => f.gx * p[0] + f.gy * p[1] + f.c;
      return {
        // Over inner corners the lowest of the planes is not the underside.
        at: (/** @type {number[]} */ p) => { const own = shape.height ? shape.height(p) : null; return base + (own === null ? Math.min(...planes.map((/** @type {any} */ f) => z(f, p))) : own); },
        bends: (/** @type {any} */ line) => planes.flatMap((/** @type {any} */ f, /** @type {number} */ i) => planes.slice(i + 1).map((/** @type {any} */ g) => (z(g, line.o) - z(f, line.o)) / ((f.gx - g.gx) * line.u[0] + (f.gy - g.gy) * line.u[1]))).filter(Number.isFinite),
      };
    }

    /** The walls of the file as those that are drafted meet them (data/wall-ends): not one whose form is not known, or that another program drew. @param {any[]} walls data/wall-follow's */
    const standing = (walls) => walls.filter((w) => !w.ref && !w.gone && (w.redraw || !(w.odd || (w.fixed && !w.bow))) && !!w.bow === !!w.arc).map((w) => ({ pts: w.pts, width: w.high - w.low, low: w.low, high: w.high, bow: w.bow, still: true }));
    /**
     * @param {any[]} ops the change set's steps, single and with their types' thicknesses
     * @param {{plans: Array<{names: string[], plan: any, elevation: number}>, frameFor: (storey: string|null) => any, types?: any[], fresh?: (ref: string|null) => boolean, bent?: (wall: any) => boolean}} kit
     *   plans: the storeys', with what the file has there when it is read; fresh: whether a step's element is to be drawn (all); bent: whether a wall of the file that the steps bend is (all)
     * @returns {{body: number[], fill: number[], wait: boolean, still?: Array<{names: string[], walls: any[]}>}} wait: a roof is left out until `ready`; still: the file's walls by storey, for the edges (viz/model-draft)
     */
    function bodiesOf(ops, kit) {
      const body = /** @type {number[]} */ ([]); const fill = /** @type {number[]} */ ([]); let wait = false; const fresh = (/** @type {any} */ ref) => !kit.fresh || kit.fresh(ref ? String(ref).split('/')[0] : ref);
      const steps = ops.length ? D.require('data/draft-moves').settled(follow.grounded(ops, kit.plans)) : []; if (!steps.length) return { body, fill, wait };
      const plans = kit.plans.slice().sort((a, b) => a.elevation - b.elevation); const on = (/** @type {any} */ at) => (/** @type {any} */ op) => (op.here ? true : op.storey ? at.names.includes(op.storey) : at === plans[0]);
      const all = plans.map((at) => at.plan).filter(Boolean); const levels = plans.map((at) => { const now = follow.wallsOf(at.plan, ops, on(at), all).filter((w) => !w.gone); return { at, frame: kit.frameFor(at.names[0]), walls: now.filter((w) => !w.arc), bows: now.filter((w) => w.bow) }; });
      // The copies of the file's own walls are made from its plans, storey by storey.
      const copied = plans.flatMap((at) => D.require('data/draft-moves').settled(ops, [], at.plan, all).filter((/** @type {any} */ op) => op.here || (op.storey && on(at)(op))));
      const made = new Map(steps.concat(copied).filter((op) => op.tool === 'create_wall' && op.ref).map((op) => [String(op.ref), op]));
      const topOf = (/** @type {any} */ w, /** @type {any} */ at) => {
        const op = w.ref ? made.get(w.ref) : null; if (op) return (Number(op.base) || 0) + (Number(op.height) || 0);
        const o = ((at.plan && at.plan.outlines) || []).find((/** @type {any} */ x) => x.id === w.id); return o && typeof o.top === 'number' ? o.top : null;
      };
      // The roofs first: walls are brought up to them. One without a height of its own lies on the walls of its storey, or of the one below.
      const over = new Map();
      for (const op of steps) {
        if (op.tool !== 'create_roof') continue;
        if (!roofs) { wait = true; continue; }
        const i = levels.findIndex((l) => on(l.at)(op)); if (i < 0) continue;
        const l = levels[i]; const pts = l.walls.flatMap((w) => w.pts); const tops = l.walls.map((w) => topOf(w, l.at)).filter((x) => typeof x === 'number');
        const box = pts.length ? [Math.min(...pts.map((p) => p[0])), Math.min(...pts.map((p) => p[1])), Math.max(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[1]))] : null;
        const shape = roofs.roofFaces(op, box); if (!shape) continue;
        const base = op.base === undefined || op.base === null ? (tops.length ? Math.max(...tops) : 2.7) : Number(op.base);
        if (op.ref) over.set(String(op.ref), { z: l.frame.origin[2] + base, shape });
        if (fresh(op.ref || null)) for (const face of shape.faces) for (const v of roofs.faceSolid(face, l.frame, base, shape.thickness)) body.push(v);
      }
      const raised = new Map(); for (const op of ops) if (op.tool === 'extend_walls' && over.has(String(op.to))) for (const id of op.ids || []) raised.set(String(id), over.get(String(op.to)));
      for (const { at, frame, walls, bows } of levels) {
        const every = walls.concat(bows); const drawn = every.filter((w) => w.ref); const lines = drawn.map((w) => ({ pts: w.pts, width: w.high - w.low, bow: w.bow })).concat(standing(walls.concat(bows))); const rings = planSnap.bands(lines); const ends = wallEnds.endsOf(lines);
        for (const w of every) { const own = !w.ref && w.redraw && (!kit.bent || kit.bent(w)) ? follow.bentBody(at.plan, w, every) : null; if (own) curved(body, frame, w, own.low, own.high, own.holes, own.ends); }
        for (const w of every) {
          const holes = w.opens.map((/** @type {any} */ o) => marks.openingOf(o, w, kit.types || [])).filter(Boolean);
          const op = w.ref ? made.get(w.ref) : null; const ring = op && !w.bow ? rings[drawn.indexOf(w)] : null; const line = marks.lineOf(w.pts, null);
          const low = op ? Number(op.base) || 0 : 0; const up = op ? raised.get(String(w.id)) : null; const under = up ? underside(up.shape, up.z - frame.origin[2]) : null;
          if (op && w.bow && fresh(w.ref)) curved(body, frame, w, low, under ? under.at : low + (Number(op.height) || 0), holes, ends[drawn.indexOf(w)], under ? under.bends : undefined);
          else if (op && ring && line && fresh(w.ref)) {
            wall(body, frame, ring, line, low, under ? under.at : low + (Number(op.height) || 0), holes, under ? under.bends(line) : []);
          }
          for (const x of holes) {
            if (!x.fill || !fresh(x.ref || w.ref)) continue;
            const mid = (x.faces[0] + x.faces[1]) / 2; const [a, b] = op ? [mid - LEAF / 2, mid + LEAF / 2] : [x.faces[0] - OUT, x.faces[1] + OUT];
            const p = (/** @type {number} */ s, /** @type {number} */ c) => [x.line.o[0] + x.line.u[0] * s - x.line.u[1] * c, x.line.o[1] + x.line.u[1] * s + x.line.u[0] * c];
            prism(fill, frame, [p(x.span[0], a), p(x.span[1], a), p(x.span[1], b), p(x.span[0], b)], x.sill, x.high);
          }
        }
        for (const op of steps) if (op.tool === 'create_slab' && Array.isArray(op.outline) && on(at)(op) && fresh(op.ref || null)) { const lies = modelDraft.slabOf(op); const falls = modelDraft.fallsOf(op); if (falls) fallen(body, frame, op, falls, lies.low); else prism(body, frame, op.outline, lies.low, lies.top); }
      }
      for (const op of steps) {
        if (op.tool !== 'create_surface_layer' || !fresh(op.ref || null)) continue;
        // As the last step that gave it another surface has it; without a thickness there it keeps its own.
        layered(body, ops.filter((x) => x.tool === 'edit_surface_layer' && op.ref && String(x.id) === String(op.ref)).reduce((now, x) => ({ surface: x.surface, underside: x.underside, thickness: x.thickness || now.thickness }), op));
      }
      return { body, fill, wait, still: levels.map((l) => ({ names: l === levels[0] ? l.at.names.concat('') : l.at.names, walls: standing(l.walls.concat(l.bows)) })) };
    }
    return { bodiesOf, layered, ready, standing };
  });
})();
