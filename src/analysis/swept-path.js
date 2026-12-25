// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The path a vehicle sweeps when the middle of its front axle follows a line (P-1961): where each of its units stands at every step,
 * how far the front wheels turn, how far each joint bends and the ground its bodies pass over. A unit's axle follows the point that
 * draws it (the front axle, then the coupling) without slipping sideways, as at low speed; while that point moves straight the
 * angle between them falls as tan(a/2)·exp(−s/L), which is exact, so the answer does not drift with the steps. Pure; metres, radians.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('analysis/swept-path', ['data/building-shell'], (shell) => {
    const around = (/** @type {number} */ a) => Math.atan2(Math.sin(a), Math.cos(a));
    /**
     * @typedef {{base: number, front: number, rear: number, width: number, hitch?: number, nose?: {front: number, width: number}, wheels?: number}} Unit
     *   base: from the point that draws it to its (rear) axle, or the middle of its rear axles; front: how far the body goes ahead of
     *   that point; rear: how far it goes behind the axle; hitch: how far behind its axle it draws the next unit (less than 0: ahead of it);
     *   nose: what is carried ahead of the body, how far ahead of that point it reaches and how wide it is; wheels: how far behind that point the wheels that turn are,
     *   for a vehicle that steers with its rear wheels: its front axle does not turn, so its base is 0
     */
    /** The body of a unit seen from above, its corners against the clock from the front right. @param {Unit} u @param {number[]} at the point that draws it @param {number} heading */
    function bodyOf(u, at, heading) {
      const c = Math.cos(heading); const s = Math.sin(heading); const w = u.width / 2; const back = -u.base - u.rear;
      return [[u.front, -w], [u.front, w], [back, w], [back, -w]].map(([x, y]) => [at[0] + x * c - y * s, at[1] + x * s + y * c]);
    }
    /**
     * The vehicle driven along points. It begins straight in the line's first direction.
     * @param {number[][]} line [x, y] in the order driven @param {Unit[]} units the drawing vehicle first @param {{step?: number}} [o] the longest step (m)
     * @returns {Array<{d: number, steer: number, units: Array<{at: number[], axle: number[], heading: number, bend: number, body: number[][], wide: boolean, fixed?: boolean}>}>}
     *   per step: d along the line, steer the angle of the wheels that steer (plus when it turns to the left), bend the angle to the unit before; fixed: what is carried ahead of the first unit's body
     */
    function drive(line, units, o = {}) {
      const step = o.step || 0.25; const pts = line.filter((p, i) => !i || Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1]) > 1e-9);
      if (pts.length < 2 || !units.length) return [];
      const first = Math.atan2(pts[1][1] - pts[0][1], pts[1][0] - pts[0][0]); const heads = units.map(() => first); const out = [];
      /** Where every unit is when the front axle's middle is at p; `way` is the direction it goes. */
      const stand = (/** @type {number} */ d, /** @type {number[]} */ p, /** @type {number} */ way) => {
        let at = p; const list = units.map((u, i) => {
          const h = heads[i]; const axle = [at[0] - u.base * Math.cos(h), at[1] - u.base * Math.sin(h)]; const one = { at, axle, heading: h, bend: i ? around(h - heads[i - 1]) : 0, body: bodyOf(u, at, h), wide: u.width > 0 };
          at = [axle[0] - (u.hitch || 0) * Math.cos(h), axle[1] - (u.hitch || 0) * Math.sin(h)]; return one;
        });
        const first = units[0]; const nose = first.nose ? [Object.assign({}, list[0], { bend: 0, fixed: true, wide: true, body: bodyOf({ base: 0, front: first.nose.front, rear: -first.front, width: first.nose.width }, list[0].at, heads[0]) })] : [];
        out.push({ d, steer: around(way - heads[0]), units: list.concat(nose) }); return list;
      };
      let last = stand(0, pts[0], first); let d = 0;
      for (let i = 1; i < pts.length; i++) {
        const [a, b] = [pts[i - 1], pts[i]]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const n = Math.max(1, Math.ceil(l / step)); const way = Math.atan2(b[1] - a[1], b[0] - a[0]);
        for (let k = 1; k <= n; k++) {
          const p = [a[0] + (b[0] - a[0]) * k / n, a[1] + (b[1] - a[1]) * k / n]; let from = last[0].at; let to = p;
          units.forEach((u, j) => {
            const run = Math.hypot(to[0] - from[0], to[1] - from[1]);
            if (run > 1e-12) { const go = Math.atan2(to[1] - from[1], to[0] - from[0]); heads[j] = u.base > 0 ? go - 2 * Math.atan(Math.tan(around(go - heads[j]) / 2) * Math.exp(-run / u.base)) : go; }
            const h = heads[j]; const reach = u.base + (u.hitch || 0);
            if (j + 1 < units.length) { from = last[j + 1].at; to = [to[0] - reach * Math.cos(h), to[1] - reach * Math.sin(h)]; }
          });
          last = stand(d + l * k / n, p, way);
        }
        d += l;
      }
      const { wheels } = units[0]; if (wheels) turnBehind(out, wheels);
      return out;
    }
    /** How far the rear wheels turn at every step: by the circle through where the front axle is, was and will be 2.5 m away. @param {any[]} steps @param {number} wheels */
    function turnBehind(steps, wheels) {
      let a = 0; let b = 0;
      steps.forEach((s, i) => {
        while (a < i && s.d - steps[a + 1].d >= 2.5) a++; while (b < steps.length - 1 && steps[b].d - s.d < 2.5) b++;
        const [p, q, r] = [steps[a], s, steps[b]].map((x) => x.units[0].at); const sides = Math.hypot(q[0] - p[0], q[1] - p[1]) * Math.hypot(r[0] - q[0], r[1] - q[1]) * Math.hypot(r[0] - p[0], r[1] - p[1]);
        s.steer = sides > 1e-9 ? Math.atan(wheels * 2 * ((q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0])) / sides) : 0;
      });
    }
    /** The most the wheels that steer turn and each joint bends, and where. @param {ReturnType<typeof drive>} steps */
    function mostOf(steps) {
      const most = (/** @type {(s: any) => number} */ of) => steps.reduce((m, s) => (Math.abs(of(s)) > Math.abs(m.angle) ? { angle: of(s), d: s.d } : m), { angle: 0, d: 0 });
      return { steer: most((s) => s.steer), bends: steps.length ? steps[0].units.slice(1).filter((/** @type {any} */ u) => !u.fixed).map((_u, i) => most((s) => s.units[i + 1].bend)) : [] };
    }
    /** The hull of points, against the clock. @param {number[][]} pts */
    function hullOf(pts) {
      const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const turn = (/** @type {number[]} */ o, /** @type {number[]} */ a, /** @type {number[]} */ b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const half = (/** @type {number[][]} */ list) => { const out = /** @type {number[][]} */ ([]); for (const q of list) { while (out.length > 1 && turn(out[out.length - 2], out[out.length - 1], q) <= 0) out.pop(); out.push(q); } out.pop(); return out; };
      return half(p).concat(half(p.reverse()));
    }
    /** A ring with the corners that move it less than `within` left out, so that a curve is not hundreds of them. @param {number[][]} ring closed @param {number} within */
    function thinned(ring, within) {
      const keep = new Uint8Array(ring.length); keep[0] = keep[ring.length - 1] = 1; let far = 0; let mid = 0; ring.forEach((p, i) => { const d = Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]); if (d > far) { far = d; mid = i; } }); keep[mid] = 1;
      const todo = [[0, mid], [mid, ring.length - 1]];
      while (todo.length) {
        const [a, b] = /** @type {number[]} */ (todo.pop()); const [p, q] = [ring[a], ring[b]]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); let most = within; let at = -1;
        for (let i = a + 1; i < b; i++) { const r = ring[i]; const u = l ? Math.max(0, Math.min(1, ((r[0] - p[0]) * (q[0] - p[0]) + (r[1] - p[1]) * (q[1] - p[1])) / (l * l))) : 0; const d = Math.hypot(r[0] - p[0] - u * (q[0] - p[0]), r[1] - p[1] - u * (q[1] - p[1])); if (d > most) { most = d; at = i; } }
        if (at > 0) { keep[at] = 1; todo.push([a, at], [at, b]); }
      }
      return ring.filter((_p, i) => keep[i]);
    }
    /** Lets the page draw now and then, and says whether the work is to stop. @param {(() => boolean)|undefined} stopped */
    function restful(stopped) { let t = performance.now(); return async () => { if (performance.now() - t > 16) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); } return !!(stopped && stopped()); }; }
    /**
     * The ground the bodies pass over, as outlines without holes: where the vehicle goes round an island the area is parted, so that the island is none of it.
     * @param {any} turf @param {ReturnType<typeof drive>} steps @param {{margin?: number, within?: number, stopped?: () => boolean}} [o] margin: how much wider the bodies are on every side (m); within: how close the outline is (m)
     * @returns {Promise<number[][][]>} rings, the first corner not again last; none when it was stopped
     */
    async function areaOf(turf, steps, o = {}) {
      if (steps.length < 2) return []; const from = steps[0].units[0].at; const k = shell.kit(turf); const m = o.margin || 0;
      const wide = (/** @type {any} */ u) => { const [a, b, c, d] = u.body; const c0 = Math.cos(u.heading) * m; const s0 = Math.sin(u.heading) * m; return [[a, 1, -1], [b, 1, 1], [c, -1, 1], [d, -1, -1]].map(([p, f, l]) => [p[0] + f * c0 - l * s0 - from[0], p[1] + f * s0 + l * c0 - from[1]]); };
      const parts = /** @type {any[]} */ ([]);
      steps[0].units.forEach((u0, j) => {
        if (!u0.wide) return; let some = wide(u0); let first = u0; let long = 0;
        // Bodies are taken together as long as their hull is no more than a centimetre outside them: length times turn over eight.
        for (let i = 1; i < steps.length; i++) { const u = steps[i].units[j]; const was = steps[i - 1].units[j]; some.push(...wide(u)); long += Math.hypot(u.at[0] - was.at[0], u.at[1] - was.at[1]); const next = steps[i + 1] && steps[i + 1].units[j]; if (!next || long > 10 || (long + 0.3) * Math.abs(next.heading - first.heading) > 0.08) { const h = hullOf(some); parts.push([[h.concat([h[0]])]]); some = wide(u); first = u; long = 0; } }
      });
      const rest = restful(o.stopped);
      const joined = async (/** @type {any[]} */ list) => { let level = list; while (level.length > 1) { const next = []; for (let i = 0; i < level.length; i += 8) { if (await rest()) return []; next.push(k.union(level.slice(i, i + 8))); } level = next; } return level[0] || []; };
      const whole = async (/** @type {any[]} */ list, /** @type {number} */ deep) => { const got = await joined(list); if (deep < 6 && list.length > 1 && got.some((/** @type {any} */ p) => p.length > 1)) { const half = list.length >> 1; return (await whole(list.slice(0, half), deep + 1)).concat(await whole(list.slice(half), deep + 1)); } return got; };
      return (await whole(parts, 0)).map((/** @type {any} */ p) => thinned(p[0], o.within === undefined ? 0.01 : o.within).slice(0, -1).map((/** @type {number[]} */ q) => [q[0] + from[0], q[1] + from[1]])).filter((/** @type {any} */ r) => r.length > 2);
    }
    /** A ring's area (m²). @param {number[][]} r */
    const sizeOf = (r) => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] - r[0][0]) * (q[1] - r[0][1]) - (q[0] - r[0][0]) * (p[1] - r[0][1]); }, 0)) / 2;
    /** Whether a point lies in a ring. @param {number[]} p @param {number[][]} ring */
    const inside = (p, ring) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) is = !is; } return is; };
    /**
     * The parts that stand in the way: a triangle over the area between the heights `low` and `high` over the way driven.
     * @param {Array<{id: number, pos: ArrayLike<number>, ix: ArrayLike<number>}>} items @param {number[][][]} rings areaOf's @param {number[][]} way [x, y, z] along the line @param {{low: number, high: number, stopped?: () => boolean}} o
     * @returns {Promise<number[]>} their ids
     */
    async function hitsOf(items, rings, way, o) {
      if (!rings.length || !way.length) return []; const all = rings.flat(); const box = [0, 1].flatMap((k) => [all.reduce((m, p) => Math.min(m, p[k]), Infinity), all.reduce((m, p) => Math.max(m, p[k]), -Infinity)]); const some = way.filter((_p, i) => i % Math.max(1, Math.floor(way.length / 400)) === 0 || i === way.length - 1);
      const edges = rings.flatMap((r) => r.map((p, i) => [p, r[(i + 1) % r.length]]));
      const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b, /** @type {number[]} */ c, /** @type {number[]} */ d) => { const s = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number[]} */ r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0; };
      /** What is left of a polygon of points on one side of a height. */
      const cut = (/** @type {number[][]} */ poly, /** @type {number} */ z, /** @type {number} */ sign) => poly.flatMap((a, i) => { const b = poly[(i + 1) % poly.length]; const da = sign * (a[2] - z); const db = sign * (b[2] - z); const t = da / (da - db); return (da <= 0 ? [a] : []).concat((da < 0 && db > 0) || (da > 0 && db < 0) ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, z]] : []); });
      const rest = restful(o.stopped);
      const met = async (/** @type {any} */ it) => {
        for (let k = 0; k + 2 < it.ix.length; k += 3) {
          if (k % 3000 === 0 && await rest()) return false;
          const tri = [0, 1, 2].map((j) => { const v = it.ix[k + j] * 3; return [it.pos[v], it.pos[v + 1], it.pos[v + 2]]; }); const span = (/** @type {number} */ c) => [Math.min(tri[0][c], tri[1][c], tri[2][c]), Math.max(tri[0][c], tri[1][c], tri[2][c])]; const [x, y] = [span(0), span(1)]; if (x[1] < box[0] || x[0] > box[1] || y[1] < box[2] || y[0] > box[3]) continue;
          const mid = [(tri[0][0] + tri[1][0] + tri[2][0]) / 3, (tri[0][1] + tri[1][1] + tri[2][1]) / 3]; const base = some.reduce((m, p) => { const d = Math.hypot(p[0] - mid[0], p[1] - mid[1]); return d < m.d ? { d, z: p[2] } : m; }, { d: Infinity, z: 0 }).z;
          const left = cut(cut(tri, base + o.low, -1), base + o.high, 1); if (!left.length) continue;
          if (left.some((p) => rings.some((r) => inside(p, r))) || (left.length > 2 && rings.some((r) => inside(r[0], left))) || left.some((p, i) => { const q = left[(i + 1) % left.length]; return edges.some(([a, b]) => cross(p, q, a, b)); })) return true;
        }
        return false;
      };
      const out = []; for (const it of items) if (await met(it)) out.push(it.id); return out;
    }
    /** How far from a line (m) what is drawn is still on its road. */
    const BESIDE = 15;
    /**
     * A way drawn in plan laid on what is driven on: a line with a profile not farther than BESIDE from it, else the terrain, else the storey.
     * @param {number[][]} way [x, y, ..] @param {{lines?: Array<{name: string, line: any}>, nearest?: (line: any, q: number[]) => {at: number, left: number}, ground?: ((x: number, y: number) => number|null)|null, floor: number}} on
     * @returns {{way: number[][], lines: string[], ground: boolean, level: boolean}} the way with its heights, and what gave them
     */
    function laidOn(way, on) {
      const lines = new Set(); let ground = false; let level = false;
      const out = way.map(([x, y]) => {
        let best = /** @type {any} */ (null);
        for (const l of on.nearest ? on.lines || [] : []) { const n = /** @type {any} */ (on.nearest)(l.line, [x, y]); const p = l.line.at(n.at); const far = Math.hypot(p.x - x, p.y - y); if (far <= BESIDE && p.z !== null && Number.isFinite(p.z) && (!best || far < best.far)) best = { far, z: p.z, name: l.name }; }
        if (best) { lines.add(best.name); return [x, y, best.z]; }
        const z = on.ground ? on.ground(x, y) : null; if (z !== null && Number.isFinite(z)) { ground = true; return [x, y, z]; }
        level = true; return [x, y, on.floor];
      });
      return { way: out, lines: Array.from(lines), ground, level };
    }
    return { laidOn, drive, bodyOf, mostOf, hullOf, thinned, areaOf, hitsOf, sizeOf };
  });
})();
