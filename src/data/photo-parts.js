// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Building parts out of points solved from photos (P-153; data/photo-solve): what the person says that some points are (the corners
 * of a room's floor, a wall's corners, a door, the eaves and the ridge) becomes walls, a slab, openings and a roof, each with how far
 * the points lie from it, and then steps of the ordinary change set. Pure logic. The points are in metres, z up; the parts are in the
 * same axes, and `steps` lays them in the storey's plane by the place the person gives them.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/photo-parts', ['ai/many-steps'], (/** @type {any} */ many) => {
    const DEG = Math.PI / 180;
    /** What points can be said to be, the fewest points it takes and the most. */
    const KINDS = { room: [3, 40], wall: [2, 40], slab: [3, 40], door: [2, 4], window: [2, 4], opening: [2, 4], roof: [3, 40] };
    /** The measures a photo cannot give, in metres. */
    const DEFAULTS = { thickness: 0.2, height: 2.7, slab: 0.25, roof: 0.25 };
    const LIMITS = { thickness: [0.02, 2], height: [0.5, 20], slab: [0.05, 2], roof: [0.05, 2] };
    /** Walls nearer to square than this many degrees are made square; a point above a corner within this many metres is its top. */
    const SQUARE = 4; const ABOVE = 0.2; const MARKED = 500;
    const mm = (v) => Math.round(v * 1000) / 1000;
    const sub = (a, b) => [a[0] - b[0], a[1] - b[1]]; const len = (a) => Math.hypot(a[0], a[1]); const dot = (a, b) => a[0] * b[0] + a[1] * b[1]; const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    const mean = (l) => l.reduce((a, b) => a + b, 0) / (l.length || 1); const middle = (l) => { const s = l.slice().sort((a, b) => a - b); return s.length ? (s[(s.length - 1) >> 1] + s[s.length >> 1]) / 2 : NaN; };
    const area = (ring) => ring.reduce((s, p, i) => s + cross(p, ring[(i + 1) % ring.length]), 0) / 2;
    const inside = (ring, p) => { let is = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [a, b] = [ring[i], ring[j]]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) is = !is; } return is; };
    /** Whether a ring's sides cross each other. */
    const crossed = (ring) => { const n = ring.length; const s = (a, b, c) => Math.sign(cross(sub(b, a), sub(c, a))); for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (!i && j === n - 1) continue; const [a, b, c, d] = [ring[i], ring[i + 1], ring[j], ring[(j + 1) % n]]; if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) return true; } return false; };
    /** Where two lines (a point and a direction) meet, or null when they are all but parallel. */
    const meet = (p, u, q, v) => { const d = cross(u, v); return Math.abs(d) < 0.05 ? null : [p[0] + u[0] * cross(sub(q, p), v) / d, p[1] + u[1] * cross(sub(q, p), v) / d]; };
    /** The convex hull, counter-clockwise. */
    function hull(points) { const p = points.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); if (p.length < 3) return p; const half = (l) => { const o = []; for (const x of l) { while (o.length > 1 && cross(sub(o[o.length - 1], o[o.length - 2]), sub(x, o[o.length - 1])) <= 1e-9) o.pop(); o.push(x); } o.pop(); return o; }; return half(p).concat(half(p.slice().reverse())); }

    /**
     * Lines through corners in order: each side's own line, made square to the longest when nearly so, and the corners where they
     * meet. @param {number[][]} pts @param {boolean} closed @param {boolean} square
     */
    function sidesOf(pts, closed, square) {
      const n = closed ? pts.length : pts.length - 1; const sides = []; for (let i = 0; i < n; i++) { const a = pts[i]; const b = pts[(i + 1) % pts.length]; const l = len(sub(b, a)); if (l < 0.05) return null; sides.push({ a, b, l, u: sub(b, a).map((v) => v / l), m: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] }); }
      if (square) {
        const lead = sides.reduce((x, y) => (y.l > x.l ? y : x)); let base = Math.atan2(lead.u[1], lead.u[0]); const off = (s) => { const a = Math.atan2(s.u[1], s.u[0]) - base; return a - Math.round(a / (Math.PI / 2)) * Math.PI / 2; };
        const near = sides.filter((s) => Math.abs(off(s)) < SQUARE * DEG); base += near.reduce((s, x) => s + off(x) * x.l, 0) / near.reduce((s, x) => s + x.l, 0);
        for (const s of sides) { const o = off(s); if (Math.abs(o) < SQUARE * DEG) { const a = Math.atan2(s.u[1], s.u[0]) - o; s.u = [Math.cos(a), Math.sin(a)]; } }
      }
      return sides;
    }
    /** The corners of sides moved `by` to their right. */
    function cornersOf(sides, closed, by) {
      const at = sides.map((s) => [s.m[0] + s.u[1] * by, s.m[1] - s.u[0] * by]); const out = []; const n = sides.length; const on = (i, p) => { const d = dot(sub(p, at[i]), sides[i].u); return [at[i][0] + sides[i].u[0] * d, at[i][1] + sides[i].u[1] * d]; };
      if (!closed) out.push(on(0, sides[0].a));
      for (let i = closed ? 0 : 1; i < n; i++) { const j = (i + n - 1) % n; out.push(meet(at[j], sides[j].u, at[i], sides[i].u) || on(i, sides[i].a)); }
      if (!closed) out.push(on(n - 1, sides[n - 1].b));
      return out;
    }

    /**
     * The parts that the points say, each with `off`, the most a point lies from it in metres, and what did not become a part.
     * @param {Array<{id: string, kind: string, points: string[], face?: string, square?: boolean, slab?: boolean, thickness?: number, height?: number, shape?: string, side?: string, name?: string}>} said
     * @param {{points: Array<{id: string, at: number[]|null, sigma?: number|null}>, cameras: any[], misses?: Array<{point: string, picture: number}>}} solved
     * @param {{thickness?: number, height?: number, slab?: number, roof?: number}} [more]
     */
    function build(said, solved, more = {}) {
      const o = Object.assign({}, DEFAULTS, more); const at = new Map(solved.points.filter((p) => p.at).map((p) => [p.id, /** @type {number[]} */ (p.at)])); const all = Array.from(at.values());
      const out = { walls: /** @type {any[]} */ ([]), slabs: /** @type {any[]} */ ([]), openings: /** @type {any[]} */ ([]), roofs: /** @type {any[]} */ ([]), problems: /** @type {Array<{id: string, why: string}>} */ ([]) }; const bad = (x, why) => { out.problems.push({ id: x.id, why }); };
      /** The cameras that saw some points. */
      const seers = (ids) => { const l = new Set((solved.misses || []).filter((m) => ids.includes(m.point)).map((m) => m.picture)); return solved.cameras.filter((c, i) => c && (!l.size || l.has(i))).map((c) => c.at); };
      /** How high something stands over its corners: the points right above them, else null. */
      const topOver = (corners, floor) => { const z = all.filter((p) => p[2] > floor + 1.5 && corners.some((c) => len(sub(p, c)) < ABOVE)).map((p) => p[2]); return z.length ? { z: middle(z), off: Math.max(...z.map((v) => Math.abs(v - middle(z)))) } : null; };
      const order = Object.keys(KINDS); const sorted = said.slice().sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind));
      for (const x of sorted) {
        const limits = KINDS[x.kind]; if (!limits) { bad(x, 'kind'); continue; } const pts = x.points.map((id) => at.get(id)).filter(Boolean).map((p) => /** @type {number[]} */ (p));
        if (pts.length < x.points.length) { bad(x, 'unsolved'); continue; } if (pts.length < limits[0] || pts.length > limits[1]) { bad(x, 'few'); continue; }
        if (x.kind === 'room' || x.kind === 'wall') {
          const closed = x.kind === 'room'; const t = x.thickness || o.thickness; let line = pts; let floor = mean(pts.map((p) => p[2])); let high = /** @type {any} */ (null);
          if (!closed) {
            // A wall's points may be its foot, its top or both: those low give the floor, those high the top; the line is fitted in plan when no path is meant.
            const z = pts.map((p) => p[2]); const low = Math.min(...z); const tops = pts.filter((p) => p[2] > low + 1.5); const feet = pts.filter((p) => p[2] <= low + 1.5); floor = tops.length === pts.length ? 0 : mean(feet.map((p) => p[2])); if (tops.length) high = { z: middle(tops.map((p) => p[2])), off: 0 };
            line = feet.length >= 2 ? feet : pts; if (feet.length < 2 || tops.length) { const m = [mean(pts.map((p) => p[0])), mean(pts.map((p) => p[1]))]; const s = pts.reduce((a, p) => { const d = sub(p, m); return [a[0] + d[0] * d[0], a[1] + d[0] * d[1], a[2] + d[1] * d[1]]; }, [0, 0, 0]); const a = Math.atan2(2 * s[1], s[0] - s[2]) / 2; const u = [Math.cos(a), Math.sin(a)]; const far = Math.max(...pts.map((p) => Math.abs(cross(u, sub(p, m))))); if (far < 0.25) { const d = pts.map((p) => dot(sub(p, m), u)); line = [Math.min(...d), Math.max(...d)].map((v) => [m[0] + u[0] * v, m[1] + u[1] * v]); } }
          }
          if (closed && crossed(line)) { bad(x, 'crossed'); continue; } if (closed && area(line) < 0) line = line.slice().reverse();
          const sides = sidesOf(line, closed, x.square !== false); if (!sides) { bad(x, 'short'); continue; }
          // The points lie on the face that was seen: outside a building, or inside a room. The wall is behind it.
          const cams = seers(x.points); let face = x.face || ''; if (!face) face = closed ? (cams.filter((c) => inside(line, c)).length * 2 > cams.length ? 'inside' : 'outside') : cams.filter((c) => cross(sides[0].u, sub(c, sides[0].m)) < 0).length * 2 >= cams.length ? 'right' : 'left';
          const right = face === 'inside' || face === 'left' ? t / 2 : -t / 2; const axis = cornersOf(sides, closed, right); const shown = cornersOf(sides, closed, 0); const off = Math.max(...line.map((p) => Math.min(...shown.map((c) => len(sub(c, p))))), ...pts.map((p) => (closed ? Math.abs(p[2] - floor) : 0)));
          const top = high || topOver(line, floor); const height = mm(x.height || (top ? top.z - floor : 0) || o.height); if (!(height >= LIMITS.height[0] && height <= LIMITS.height[1])) { bad(x, 'height'); continue; }
          sides.forEach((s, i) => { const a = axis[i]; const b = axis[(i + 1) % axis.length]; out.walls.push({ id: `${x.id}-${i + 1}`, part: x.id, start: a, end: b, face: [shown[i], shown[(i + 1) % shown.length]], thickness: t, height, base: floor, measured: !!(x.height || top), side: face, off: Math.max(off, top ? top.off : 0), partition: closed ? false : null }); });
          if (closed && x.slab !== false) out.slabs.push({ id: `${x.id}-s`, part: x.id, outline: cornersOf(sides, true, face === 'inside' ? t : 0), top: floor, thickness: o.slab, off });
        } else if (x.kind === 'slab') {
          const top = mean(pts.map((p) => p[2])); if (crossed(pts)) { bad(x, 'crossed'); continue; } const ring = area(pts) < 0 ? pts.slice().reverse() : pts; const sides = sidesOf(ring, true, x.square !== false); if (!sides) { bad(x, 'short'); continue; }
          const outline = cornersOf(sides, true, 0); out.slabs.push({ id: x.id, part: x.id, outline, top, thickness: x.thickness || o.slab, off: Math.max(...pts.map((p) => Math.abs(p[2] - top)), ...ring.map((p, i) => len(sub(p, outline[i])))) });
        } else if (x.kind === 'roof') {
          const got = roofOf(x, pts, x.thickness || o.roof); if (typeof got === 'string') bad(x, got); else out.roofs.push(Object.assign({ id: x.id, part: x.id }, got));
        } else {
          // A door or a window goes into the wall whose seen face its points lie nearest.
          let best = /** @type {any} */ (null);
          for (const w of out.walls) { const d = sub(w.face[1], w.face[0]); const l = len(d); const u = d.map((v) => v / l); const off = Math.max(...pts.map((p) => Math.abs(cross(u, sub(p, w.face[0]))))); const s = pts.map((p) => dot(sub(p, w.face[0]), u)); if (Math.min(...s) < -0.05 || Math.max(...s) > l + 0.05) continue; if (!best || off < best.off) best = { w, off, u }; }
          if (!best || best.off > 0.35) { bad(x, 'wall'); continue; }
          const { w, u } = best; const s = pts.map((p) => dot(sub(p, w.start), u)); const z = pts.map((p) => p[2]); const from = Math.min(...s); const width = Math.max(...s) - from; let sill = Math.min(...z); let height = Math.max(...z) - sill; const foot = x.kind === 'door' && sill - w.base < 0.3; if (foot) { height += sill - w.base; sill = w.base; }
          if (width < 0.2 || height < 0.2) { bad(x, 'small'); continue; } const length = len(sub(w.end, w.start)); if (from < 0.001 || from + width > length - 0.001) { bad(x, 'end'); continue; } if (sill + height > w.base + w.height + 0.001) { bad(x, 'over'); continue; }
          if (out.openings.some((y) => y.wall === w.id && y.offset < from + width && from < y.offset + y.width && y.sill < sill + height && sill < y.sill + y.height)) { bad(x, 'overlap'); continue; }
          // Flush with the inner face, opening inward: the left one when the outer face is to the right.
          out.openings.push({ id: x.id, part: x.id, kind: x.kind, wall: w.id, offset: from, width, height, sill, off: best.off, side: w.side === 'outside' || w.side === 'inside' || w.side === 'right' ? 'left' : 'right' });
        }
      }
      for (const r of out.roofs) r.walls = under(r, out.walls);
      return out;
    }
    /** The walls that stand under a roof, whose outline is moved out over those that a mark's error leaves up to 10 cm outside it. */
    function under(roof, walls) {
      const n = roof.outline.length; const ends = (w) => { const d = sub(w.end, w.start); const l = len(d); const u = [d[0] / l * w.thickness / 2, d[1] / l * w.thickness / 2]; return [w.start, w.end].flatMap((p, i) => { const e = i ? 1 : -1; return [1, -1].map((k) => [p[0] + e * u[0] - k * u[1], p[1] + e * u[1] + k * u[0]]); }); };
      const beyond = (w) => roof.outline.map((a, i) => { const d = sub(roof.outline[(i + 1) % n], a); return Math.max(...ends(w).map((p) => -cross(d, sub(p, a)) / len(d))); }); const mine = walls.filter((w) => Math.max(...beyond(w)) < 0.1); if (!mine.length) return [];
      const out = roof.outline.map((_, i) => { const m = Math.max(...mine.map((w) => beyond(w)[i])); return m > -0.005 ? m + 0.01 : 0; });
      const lines = roof.outline.map((a, i) => { const d = sub(roof.outline[(i + 1) % n], a); const l = len(d); return { p: [a[0] + d[1] / l * out[i], a[1] - d[0] / l * out[i]], u: [d[0] / l, d[1] / l] }; }); roof.outline = lines.map((x, i) => { const w = lines[(i + n - 1) % n]; return meet(w.p, w.u, x.p, x.u) || x.p; });
      return mine.map((w) => w.id);
    }
    /** A roof from its eaves and its ridge: the low points and the high. @returns {any} the roof, or why not */
    function roofOf(x, pts, thickness) {
      const z = pts.map((p) => p[2]); const [lo, hi] = [Math.min(...z), Math.max(...z)]; const flat = x.shape === 'flat' || (!x.shape && hi - lo < 0.3);
      const low = flat ? pts : pts.filter((p) => p[2] < lo + (hi - lo) * 0.3); const high = flat ? [] : pts.filter((p) => p[2] > hi - (hi - lo) * 0.3); if (!flat && low.length + high.length < pts.length) return 'levels'; const eaves = mean(low.map((p) => p[2])); const sink = (pitch) => (x.side === 'under' ? 0 : thickness / Math.cos(pitch * DEG));
      if (flat) { const ring = hull(pts); if (ring.length < 3) return 'few'; return { shape: 'flat', outline: ring, pitch: null, direction: null, base: eaves - sink(0), thickness, off: Math.max(...pts.map((p) => Math.abs(p[2] - eaves))) }; }
      if (low.length < 2 || !high.length) return 'levels'; const rise = mean(high.map((p) => p[2])) - eaves; const off = Math.max(...low.map((p) => Math.abs(p[2] - eaves)), ...high.map((p) => Math.abs(p[2] - eaves - rise)));
      const far = (list) => { let best = /** @type {any} */ (null); for (const a of list) for (const b of list) { const d = sub(b, a); const l = len(d); if (!best || l > best.l) best = { a, l, d }; } return best; }; let u;
      if (high.length > 1) { const f = far(high); if (f.l < 0.3) return 'levels'; u = f.d.map((v) => v / f.l); } else { const f = far(low); if (!(f.l > 0.3)) return 'levels'; const ring = hull(low); const d = ring.map((p, i) => sub(ring[(i + 1) % ring.length], p)).sort((a, b) => len(b) - len(a))[0]; u = d.map((v) => v / len(d)); }
      // Squared to the eaves, which are longer and more points.
      const r = [mean(high.map((p) => p[0])), mean(high.map((p) => p[1]))]; const across = low.map((p) => cross(u, sub(p, r))); const left = across.filter((v) => v > 0.1); const right = across.filter((v) => v < -0.1); const along = low.concat(high).map((p) => dot(sub(p, r), u)); const [a0, a1] = [Math.min(...along), Math.max(...along)]; const ridge = high.map((p) => dot(sub(p, r), u)); const ridgeLength = Math.max(...ridge) - Math.min(...ridge);
      const shape = x.shape || (left.length && right.length ? (ridgeLength > (a1 - a0) * 0.85 ? 'gable' : 'hip') : 'gable'); const place = (s, d) => [r[0] + u[0] * s - u[1] * d, r[1] + u[1] * s + u[0] * d]; let [y0, y1] = [right.length ? mean(right) : 0, left.length ? mean(left) : 0]; let run;
      if (shape === 'shed') { run = Math.max(-y0, y1); if (left.length && right.length) return 'sides'; const down = y1 ? [-u[1], u[0]] : [u[1], -u[0]]; const pitch = Math.atan2(rise, run) / DEG; if (!(pitch > 0.5 && pitch < 75)) return 'pitch'; return { shape, outline: [place(a0, y0), place(a1, y0), place(a1, y1), place(a0, y1)], pitch, direction: Math.atan2(down[1], down[0]) / DEG, base: eaves - sink(pitch), thickness, off }; }
      // Seen from one side only, the other is taken as its mirror image.
      const mirrored = !left.length || !right.length; if (!left.length) y1 = -y0; if (!right.length) y0 = -y1; run = (y1 - y0) / 2; const pitch = Math.atan2(rise, run) / DEG; if (!(run > 0.2 && pitch > 0.5 && pitch < 75)) return 'pitch';
      return { shape, outline: [place(a0, y0), place(a1, y0), place(a1, y1), place(a0, y1)], pitch, direction: shape === 'gable' ? Math.atan2(u[1], u[0]) / DEG : null, base: eaves - sink(pitch), thickness, mirrored, off: Math.max(off, Math.abs((y0 + y1) / 2), ...left.map((v) => Math.abs(v - y1)), ...right.map((v) => Math.abs(v - y0))) };
    }

    /** A point of the photos' axes in the storey's plane: turned, then moved. @param {{x: number, y: number, angle: number}} place angle in degrees */
    function placer(place) { const c = Math.cos(place.angle * DEG); const s = Math.sin(place.angle * DEG); return (p) => [c * p[0] - s * p[1] + place.x, s * p[0] + c * p[1] + place.y]; }

    /** Whether a slab's top is the storey's level, where create_slab lays it. */
    const level = (slab, place) => Math.abs(slab.top + (Number(place.z) || 0)) < 0.03;

    /**
     * The parts as steps of a change set. @param {ReturnType<typeof build>} finds
     * @param {{storey: string, place: {x: number, y: number, z?: number, angle: number}, names: Record<string, string>, status?: string|null, mark?: any, off?: Set<string>}} o
     *   `place` lays the photos' origin in the storey's plane (z: its height above the storey), `names` by kind, `mark` an approval's fields, `off` parts left out
     * @returns {Array<{tool: string, args: any}>}
     */
    function steps(finds, o) {
      const out = []; let refs = 0; const made = []; const ref = () => { const r = `new-${++refs}`; made.push(r); return r; }; const off = o.off || new Set(); const to = placer(o.place); const at = (p) => { const q = to(p); return [mm(q[0]), mm(q[1])]; }; const up = Number(o.place.z) || 0; const zero = (v) => { const r = mm(v + up); return Math.abs(r) < 0.03 ? null : r; }; const status = o.status || null; const walls = new Map(); const numbers = {};
      const named = (kind) => { numbers[kind] = (numbers[kind] || 0) + 1; return `${o.names[kind]} ${numbers[kind]}`; }; const kept = (x) => !off.has(x.part) && !off.has(x.id); const turn = (a) => { const v = (a + o.place.angle) % 360; return Math.round((v < 0 ? v + 360 : v) * 100) / 100; };
      for (const w of finds.walls.filter(kept)) { const base = zero(w.base); out.push({ tool: 'create_wall', args: Object.assign({ storey: o.storey, start: at(w.start), end: at(w.end), thickness: mm(w.thickness), height: mm(w.height), name: named('wall'), type: null, status }, base === null ? {} : { base }) }); walls.set(w.id, { ref: ref(), base: base === null ? -w.base - up : 0 }); }
      for (const x of finds.openings.filter(kept)) { const w = walls.get(x.wall); if (!w) continue; out.push({ tool: 'create_opening', args: { wall_id: w.ref, offset: mm(x.offset), width: mm(x.width), height: mm(x.height), sill: Math.max(0, mm(x.sill + up + w.base)), fill: x.kind === 'opening' ? null : x.kind, name: named(x.kind), type: null, side: x.side } }); ref(); }
      for (const x of finds.slabs.filter((s) => kept(s) && level(s, o.place))) { out.push({ tool: 'create_slab', args: { storey: o.storey, outline: x.outline.map(at), thickness: mm(x.thickness), name: named('slab'), type: null, status } }); ref(); }
      for (const x of finds.roofs.filter(kept)) { out.push({ tool: 'create_roof', args: { storey: o.storey, shape: x.shape, outline: x.outline.map(at), pitch: x.pitch === null ? null : Math.round(x.pitch * 10) / 10, overhang: 0, thickness: mm(x.thickness), ridge: null, direction: x.direction === null ? null : turn(x.direction), base: mm(x.base + up), name: named('roof'), type: null, status } }); const roof = ref(); const ids = x.walls.map((id) => walls.get(id)).filter(Boolean).map((w) => w.ref); if (ids.length && finds.roofs.length === 1) out.push({ tool: 'extend_walls', args: { ids, to: roof } }); }
      const all = many.gather(out); if (o.mark) for (let i = 0; i < made.length; i += MARKED) all.push({ tool: 'set_approval', args: Object.assign({ identifier: null, level: null }, o.mark, { ids: made.slice(i, i + MARKED) }) });
      return all;
    }
    return { KINDS, DEFAULTS, LIMITS, build, steps, placer, level };
  });
})();
