// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The faces of a create_roof step as the core makes them, for the drafts of data/plan-draft, and the pitch that takes a roof's top to a
 * height (P-963): the zoning plan and the drawings give the ridge's height, the core takes the pitch. Pure.
 *
 *   roofFaces(op, extent) → the faces over the outline, or over the storey's walls' box
 *   gableSides(ring, ridge) → the sides a gable or gambrel roof ends in with a gable, or why the core refuses the outline
 *   overWings(ring, pitches) → a roof of one pitch over an outline with inner corners, by the wings it is made of (P-1107)
 *   riseOf(op) → how far the underside rises from the eaves to the top for each metre a metre in, that is, at 45 degrees
 *   pitchesFor(op, {ridge, base}) → {pitches}, each side's as steep against the others as before (P-1200)
 *   pitchFor(op, {ridge, base}) → {pitch} in degrees, or {no: 'low'|'high', at} with the height nearest that goes
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/roof-faces', ['data/arc-outline'], (arcs) => {
    /** A roof's thickness when the step leaves it to a type (metres), and the core's steepest pitch in degrees. */
    const ROOF = 0.25; const STEEPEST = 75;
    const TIERED = ['gambrel', 'mansard'];
    const RAD = Math.PI / 180;
    const num = (v, d) => (v === null || v === undefined || v === '' || !Number.isFinite(Number(v)) ? d : Number(v));
    const xy = (p) => [Number(p[0]) || 0, Number(p[1]) || 0];

    // ---- roofs ---------------------------------------------------------------------------------------------------------
    const area = (r) => r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    /** A ring counter-clockwise, its arcs in straight pieces, without its closing point and corners on a straight line. @param {number[][]} pts */
    function tidyRing(pts) {
      let r = arcs.chords(pts).map(xy);
      if (r.length > 1 && Math.hypot(r[0][0] - r[r.length - 1][0], r[0][1] - r[r.length - 1][1]) < 1e-9) r = r.slice(0, -1);
      r = r.filter((p, i) => { const a = r[(i + r.length - 1) % r.length]; const b = r[(i + 1) % r.length]; return Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) > 1e-9; });
      return area(r) < 0 ? r.reverse() : r;
    }
    const convex = (r) => r.every((p, i) => { const q = r[(i + 1) % r.length]; const s = r[(i + 2) % r.length]; return (q[0] - p[0]) * (s[1] - q[1]) - (q[1] - p[1]) * (s[0] - q[0]) > -1e-9; });
    /** The sides of a counter-clockwise ring with their inward unit normals. */
    const sidesOf = (r) => r.map((p, i) => { const q = r[(i + 1) % r.length]; const l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return { p, q, l, n: [-(q[1] - p[1]) / l, (q[0] - p[0]) / l] }; });
    /** A counter-clockwise ring widened by d with its corners mitred. */
    function widen(r, d) {
      if (!(d > 0)) return r;
      const s = sidesOf(r);
      return r.map((p, i) => {
        const a = s[(i + r.length - 1) % r.length].n; const b = s[i].n;
        const k = Math.max(0.2, 1 + a[0] * b[0] + a[1] * b[1]);
        return [p[0] - (a[0] + b[0]) / k * d, p[1] - (a[1] + b[1]) / k * d];
      });
    }
    /** The part of a convex ring where plane a lies no higher than plane b, each {gx, gy, c}: z = gx x + gy y + c. */
    function under(ring, a, b) {
      const v = (p) => (a.gx - b.gx) * p[0] + (a.gy - b.gy) * p[1] + a.c - b.c;
      const out = [];
      ring.forEach((p, i) => {
        const q = ring[(i + 1) % ring.length]; const vp = v(p); const vq = v(q);
        if (vp <= 1e-9) out.push(p);
        if ((vp < -1e-9 && vq > 1e-9) || (vp > 1e-9 && vq < -1e-9)) { const t = vp / (vp - vq); out.push([p[0] + t * (q[0] - p[0]), p[1] + t * (q[1] - p[1])]); }
      });
      return out;
    }
    /** The lowest of some planes over a convex ring, as one piece per plane. @returns {Array<{ring: number[][], plane: any}>} */
    const envelope = (ring, planes) => planes.map((plane, i) => ({ plane, ring: planes.reduce((r, o, j) => (i === j || r.length < 3 ? r : under(r, plane, o)), ring) })).filter((x) => x.ring.length >= 3 && Math.abs(area(x.ring)) > 1e-6);
    /** The plane that rises inward from a side at a slope (its tangent), from height z on the line d in from the side. */
    const rising = (p, n, tan, d = 0, z = 0) => ({ gx: n[0] * tan, gy: n[1] * tan, c: z - (p[0] * n[0] + p[1] * n[1] + d) * tan, tan });
    const zOf = (pl) => (x, y) => pl.gx * x + pl.gy * y + pl.c;
    /**
     * The sides of a right-angled outline that a gable or gambrel roof ends in with a gable, as the core finds them (catalogue 1.72.0): of a
     * rectangle the two shorter ones, or those across `ridge`; of one with inner corners the end of each wing, a side between two outer
     * corners beside a side with an inner one, the shorter of two such beside each other.
     * @param {number[][]} ring tidyRing's @param {string|number|null} [ridge] x, y or its direction in degrees @returns {{gables?: Set<number>, no?: string}} no: corners (not right-angled) or wings (none ends so)
     */
    function gableSides(ring, ridge = null) {
      const n = ring.length; const s = sidesOf(ring); const cross = s.map((x, i) => { const y = s[(i + n - 1) % n]; return y.n[0] * x.n[1] - y.n[1] * x.n[0]; }); // at the corner i
      if (n < 4 || cross.some((c) => Math.abs(c) < 0.9998)) return { no: 'corners' };
      const inner = cross.map((c) => c < 0);
      if (!inner.includes(true)) {
        const a = ridge === 'x' ? 0 : ridge === 'y' ? Math.PI / 2 : Number(ridge) * RAD; const flat = (/** @type {number} */ i) => Math.abs(s[i].n[0] * Math.cos(a) + s[i].n[1] * Math.sin(a)) + 1e-9 * (1 - i);
        const first = ridge !== null ? (flat(0) >= flat(1) ? 0 : 1) : s[0].l < s[1].l ? 0 : 1; return { gables: new Set([first, first + 2]) };
      }
      const touches = inner.map((x, i) => x || inner[(i + 1) % n]);
      const ends = new Set(s.map((_x, i) => i).filter((i) => !touches[i] && (touches[(i + n - 1) % n] || touches[(i + 1) % n])));
      for (const i of Array.from(ends)) { const j = (i + 1) % n; if (ends.has(i) && ends.has(j)) ends.delete(s[i].l <= s[j].l ? j : i); }
      return ends.size ? { gables: ends } : { no: 'wings' };
    }
    const given = (v) => v !== null && v !== undefined;
    /** Each side's pitch, null for a gable, of a roof that follows its outline's sides; null when the core refuses the outline or its sides are not told. @param {any} op @param {number[][]} ring tidyRing's of its outline */
    function slopesOf(op, ring) {
      const shape = String(op.shape || 'gable').toLowerCase();
      if (!Array.isArray(op.pitches)) {
        const pitch = num(op.pitch, TIERED.includes(shape) ? 25 : 30); if (shape === 'hip' || shape === 'mansard') return ring.map(() => pitch);
        const got = gableSides(ring, given(op.direction) ? Number(op.direction) : op.ridge || null); return got.gables ? ring.map((_p, i) => (/** @type {Set<number>} */ (got.gables).has(i) ? null : pitch)) : null;
      }
      // A ring turned round, or without the corners on a line, has its sides elsewhere in the list.
      const own = op.outline.map(xy); if (op.pitches.length !== own.length) return null;
      const out = sidesOf(ring).map((s) => { const m = [(s.p[0] + s.q[0]) / 2, (s.p[1] + s.q[1]) / 2];
        const at = own.findIndex((a, i) => { const b = own[(i + 1) % own.length]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); return l > 0 && Math.abs(Math.hypot(m[0] - a[0], m[1] - a[1]) + Math.hypot(m[0] - b[0], m[1] - b[1]) - l) < 1e-6 * Math.max(1, l); });
        return at < 0 ? NaN : given(op.pitches[at]) ? Number(op.pitches[at]) : null; });
      return out.some((v) => Number.isNaN(v)) ? null : out;
    }
    /** A mansard's or gambrel's break and its steep slope's tangent, whose faces reach `half` metres in. @param {any} op @param {number} half */
    const breakOf = (op, half) => ({ inset: num(op.break, Math.round(half / 3 * 1000) / 1000), steep: Math.tan(num(op.lower_pitch, 60) * RAD) });
    const heightOver = (/** @type {any[]} */ faces) => Math.max(...faces.flatMap((f) => f.ring.map((/** @type {number[]} */ q) => zOf(f.plane)(q[0], q[1]))));
    /**
     * A create_roof step's faces in its storey's plane as the core makes them: each its ring, the plane of its underside above the
     * eaves (z = 0) and its thickness straight up. Over inner corners a face may come in several pieces, and `height` tells the underside
     * at a place. Null without an outline and walls, for an outline the core refuses, and over inner corners where the sides do not
     * stand at right angles or slope differently, which only the core draws.
     * @param {any} op @param {number[]|null} extent the storey's walls' box [x0, y0, x1, y1]
     * @returns {{ring: number[][], faces: Array<{ring: number[][], plane: any}>, thickness: number, pitch: number, shape: string, height?: (p: number[]) => number|null}|null}
     */
    function roofFaces(op, extent) {
      const shape = String(op.shape || 'gable').toLowerCase();
      const flat = shape === 'flat'; const tiered = TIERED.includes(shape);
      const boxOf = (r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))];
      let ring = Array.isArray(op.outline) && op.outline.length >= 3 ? tidyRing(op.outline) : null;
      if (!ring) {
        if (!extent) return null;
        ring = [[extent[0], extent[1]], [extent[2], extent[1]], [extent[2], extent[3]], [extent[0], extent[3]]];
      }
      if (ring.length < 3) return null;
      const [x0, y0, x1, y1] = boxOf(ring);
      const pitch = flat ? 0 : num(op.pitch, shape === 'shed' ? 10 : tiered ? 25 : 30);
      const thickness = num(op.thickness, ROOF); const tan = Math.tan(pitch * RAD);
      const over = num(op.overhang, flat ? 0 : 0.4); const wide = widen(ring, over);
      const sides = sidesOf(ring);
      if (flat) return { ring, faces: [{ ring: wide, plane: { gx: 0, gy: 0, c: 0, tan: 0 } }], thickness, pitch, shape };
      if (shape === 'shed') {
        const a = num(op.direction, op.ridge === 'x' ? 180 : 270) * RAD; const n = [-Math.cos(a), -Math.sin(a)];
        const low = ring.reduce((m, p) => (p[0] * n[0] + p[1] * n[1] < m[0] * n[0] + m[1] * n[1] ? p : m), ring[0]);
        return { ring, faces: [{ ring: wide, plane: rising(low, n, tan) }], thickness, pitch, shape };
      }
      const square = ring.length === 4 && sides.every((s) => Math.min(Math.abs(s.n[0]), Math.abs(s.n[1])) < 1e-6);
      if (!convex(ring) || op.pitches || (tiered && !square)) {
        const slopes = slopesOf(op, ring); if (!slopes) return null;
        if (!convex(ring)) {
          const kinds = Array.from(new Set(slopes.filter((v) => v !== null))); if (kinds.length !== 1) return null;
          const got = overWings(ring, slopes); if (!got) return null;
          const slope = Math.tan(/** @type {number} */ (kinds[0]) * RAD); const b = tiered ? breakOf(op, got.rise) : null;
          const profile = (/** @type {number} */ d) => (b ? Math.min(d * b.steep, b.inset * b.steep + (d - b.inset) * slope) : d * slope);
          return { ring, faces: got.faces(over, (p, n) => (b ? [rising(p, n, b.steep), rising(p, n, slope, b.inset, b.inset * b.steep)] : [rising(p, n, slope)])), thickness, pitch, shape,
            height: (p) => { const d = got.height(p); return d === null ? null : profile(d); } };
        }
        const own = sides.map((s, i) => ({ s, pitch: slopes[i] })).filter((x) => x.pitch !== null);
        const b = tiered ? breakOf(op, heightOver(envelope(ring, own.map((x) => rising(x.s.p, x.s.n, 1))))) : null;
        return { ring, thickness, pitch, shape, faces: envelope(wide, own.flatMap(({ s, pitch: v }) => { const k = Math.tan(/** @type {number} */ (v) * RAD); return b ? [rising(s.p, s.n, b.steep), rising(s.p, s.n, k, b.inset, b.inset * b.steep)] : [rising(s.p, s.n, k)]; })) };
      }
      let planes;
      if (shape === 'gable' || shape === 'gambrel') {
        const long = sides.reduce((m, s) => (s.l > m.l + 1e-9 ? s : m), sides[0]);
        const a = num(op.direction, op.ridge === 'x' ? 0 : op.ridge === 'y' ? 90 : Math.atan2(long.q[1] - long.p[1], long.q[0] - long.p[0]) / RAD) * RAD;
        const across = [-Math.sin(a), Math.cos(a)];
        planes = [across, [-across[0], -across[1]]].map((n) => ({ p: ring.reduce((m, p) => (p[0] * n[0] + p[1] * n[1] < m[0] * n[0] + m[1] * n[1] ? p : m), ring[0]), n }));
      } else planes = sides.map((s) => ({ p: s.p, n: s.n }));
      if (!tiered) planes = planes.map((s) => rising(s.p, s.n, tan));
      else {
        const span = shape === 'mansard' ? Math.min(x1 - x0, y1 - y0) : Math.abs(planes[0].n[0]) > 0.5 ? x1 - x0 : y1 - y0;
        const { inset, steep } = breakOf(op, span / 2);
        planes = planes.flatMap((s) => [rising(s.p, s.n, steep), rising(s.p, s.n, tan, inset, inset * steep)]);
      }
      return { ring, faces: envelope(wide, planes), thickness, pitch, shape };
    }

    /** Whether an outline has no inner corner. @param {number[][]} outline */
    const isConvex = (outline) => convex(tidyRing(outline));
    /** The most sides of an outline whose wings are looked for. */
    const SIDES = 40;
    /**
     * A roof with one pitch on its sides and gables on some, over an outline whose sides stand at right angles to each other: over each of the
     * largest rectangles in the outline, a wing, it rises from the rectangle's sides but its gables, and the roof is the highest of
     * them. Null for another outline, and one with a gable along a part of a wing's end only.
     * @param {number[][]} outline @param {Array<number|null>|null} [pitches] a side's slope, from each corner to the next; null a gable
     * @returns {{rise: number, height: (p: number[]) => number|null, faces: (over: number, planesOf: (p: number[], n: number[]) => any[]) => Array<{ring: number[][], plane: any}>}|null}
     *   rise and height at 45 degrees, above the eaves; height is null outside the outline; faces: the roof's in pieces, widened by `over`, with the planes that rise from a side
     */
    function overWings(outline, pitches) {
      const n = outline.length; if (n < 4 || n > SIDES || (pitches && pitches.length !== n)) return null;
      const long = outline.map((p, i) => { const q = outline[(i + 1) % n]; return [q[0] - p[0], q[1] - p[1]]; }).sort((a, b) => Math.hypot(b[0], b[1]) - Math.hypot(a[0], a[1]))[0];
      const l = Math.hypot(long[0], long[1]); if (!(l > 0)) return null;
      const c = long[0] / l; const s = long[1] / l; const turn = (p) => [c * p[0] + s * p[1], c * p[1] - s * p[0]]; const ring = outline.map(turn); const near = (a, b) => Math.abs(a - b) < 1e-4;
      if (!ring.every((p, i) => { const q = ring[(i + 1) % n]; return near(p[0], q[0]) || near(p[1], q[1]); })) return null;
      const lines = (k) => ring.map((p) => p[k]).sort((a, b) => a - b).filter((v, i, all) => !i || !near(v, all[i - 1])); const xs = lines(0); const ys = lines(1);
      const holds = (p) => { let on = false; for (let i = 0, j = n - 1; i < n; j = i++) { const [a, b] = [ring[i], ring[j]]; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) on = !on; } return on; };
      const inside = xs.slice(1).map((x, i) => ys.slice(1).map((y, k) => holds([(x + xs[i]) / 2, (y + ys[k]) / 2])));
      const full = (i, j, k, m) => { for (let a = i; a < j; a++) for (let b = k; b < m; b++) if (!inside[a] || !inside[a][b]) return false; return true; };
      /** Whether the outline runs along a line at v between two places as a gable: true, false, or null for a part of it. */
      const gabled = (axis, v, from, to) => {
        if (!pitches) return false;
        const along = ring.map((p, i) => ({ p, q: ring[(i + 1) % n], gable: pitches[i] === null })).filter((x) => near(x.p[axis], v) && near(x.q[axis], v))
          .map((x) => ({ gable: x.gable, part: Math.min(to, Math.max(x.p[1 - axis], x.q[1 - axis])) - Math.max(from, Math.min(x.p[1 - axis], x.q[1 - axis])) })).filter((x) => x.part > 1e-4);
        const part = along.filter((x) => x.gable).reduce((sum, x) => sum + x.part, 0);
        return part < 1e-4 ? false : near(part, to - from) ? true : null;
      };
      const wings = [];
      for (let i = 0; i < xs.length - 1; i++) for (let j = i + 1; j < xs.length; j++) for (let k = 0; k < ys.length - 1; k++) for (let m = k + 1; m < ys.length; m++) {
        if (!full(i, j, k, m)) break;
        // Only those that reach as far as they can.
        if ((i && full(i - 1, j, k, m)) || (j < xs.length - 1 && full(i, j + 1, k, m)) || (k && full(i, j, k - 1, m)) || (m < ys.length - 1 && full(i, j, k, m + 1))) continue;
        const ends = [gabled(0, xs[i], ys[k], ys[m]), gabled(0, xs[j], ys[k], ys[m]), gabled(1, ys[k], xs[i], xs[j]), gabled(1, ys[m], xs[i], xs[j])]; if (ends.includes(null)) return null;
        wings.push({ box: [xs[i], xs[j], ys[k], ys[m]], slopes: ends.map((x) => !x) });
      }
      const span = (a, b, long1) => (a && b ? long1 / 2 : a || b ? long1 : Infinity);
      const rise = Math.max(...wings.map((w) => Math.min(span(w.slopes[0], w.slopes[1], w.box[1] - w.box[0]), span(w.slopes[2], w.slopes[3], w.box[3] - w.box[2]))));
      if (!Number.isFinite(rise)) return null;
      const height = (p) => {
        const q = turn(p); let top = /** @type {number|null} */ (null);
        for (const w of wings) {
          const d = [q[0] - w.box[0], w.box[1] - q[0], q[1] - w.box[2], w.box[3] - q[1]]; if (d.some((v) => v < -1e-6)) continue;
          top = Math.max(top === null ? 0 : top, Math.min(...d.filter((_v, i) => w.slopes[i])));
        }
        return top;
      };
      /** The piece of a wing's face that lies under another wing's roof goes away; of two as high the first keeps it. */
      const faces = (/** @type {number} */ over, /** @type {(p: number[], n: number[]) => any[]} */ planesOf) => {
        const zero = { gx: 0, gy: 0, c: 0 }; const alike = (a, b) => Math.abs(a.gx - b.gx) + Math.abs(a.gy - b.gy) + Math.abs(a.c - b.c) < 1e-7; const size = (r) => (r.length < 3 ? 0 : Math.abs(area(r)));
        const made = wings.map((w) => {
          const [x0, x1, y0, y1] = w.box; const [a, b, e, f] = [x0 - over, x1 + over, y0 - over, y1 + over]; const from = [[[x0, y0], [1, 0]], [[x1, y0], [-1, 0]], [[x0, y0], [0, 1]], [[x0, y1], [0, -1]]];
          return { planes: from.flatMap(([p, n1], i) => (w.slopes[i] ? planesOf(p, n1) : [])), ring: [[a, e], [b, e], [b, f], [a, f]], within: [{ gx: -1, gy: 0, c: a }, { gx: 1, gy: 0, c: -b }, { gx: 0, gy: -1, c: e }, { gx: 0, gy: 1, c: -f }] };
        });
        const out = [];
        made.forEach((w, i) => envelope(w.ring, w.planes).forEach((face) => {
          let parts = [face.ring];
          made.forEach((o, j) => {
            if (i === j || (j > i && o.planes.some((q) => alike(q, face.plane)))) return;
            const tests = o.within.map((q) => [q, zero]).concat(o.planes.filter((q) => !alike(q, face.plane)).map((q) => [face.plane, q]));
            parts = parts.flatMap((part) => {
              if (size(tests.reduce((r, [lo, hi]) => (r.length < 3 ? r : under(r, lo, hi)), part)) < 1e-9) return [part];
              const left = []; let rest = part;
              for (const [lo, hi] of tests) { const off = under(rest, hi, lo); if (size(off) > 1e-9) left.push(off); rest = under(rest, lo, hi); }
              return left;
            });
          });
          const p = face.plane; const plane = { gx: c * p.gx - s * p.gy, gy: s * p.gx + c * p.gy, c: p.c, tan: p.tan };
          for (const r of parts) if (size(r) > 1e-6) out.push({ ring: r.map((q) => [c * q[0] - s * q[1], s * q[0] + c * q[1]]), plane });
        }));
        return out;
      };
      return { rise, height, faces };
    }
    /** The wings of a sloping step's roof over inner corners, with one pitch on all sides that slope; null for another. @param {any} op */
    function wingsFor(op) {
      if (!Array.isArray(op.outline)) return null;
      const ring = tidyRing(op.outline); const slopes = slopesOf(op, ring);
      return slopes && new Set(slopes.filter((v) => v !== null)).size === 1 ? overWings(ring, slopes) : null;
    }
    /**
     * The top of a gable, hip or shed roof's underside above the eaves at 45 degrees, the overhang with it; null over inner corners where
     * the outline's sides do not stand at right angles or slope differently. @param {any} op create_roof's, with an outline
     */
    function riseOf(op) {
      if (op.pitches || (op.shape !== 'shed' && op.shape !== 'flat' && !isConvex(op.outline))) { const got = wingsFor(op); return got ? got.rise : null; }
      const got = roofFaces(Object.assign({}, op, { pitch: 45 }), null);
      return got ? heightOver(got.faces) : 0;
    }
    /** The top of the roof above the storey: its underside there and its thickness straight up. @param {number} rise @param {number} base @param {number} thickness @param {number} pitch */
    const topOf = (rise, base, thickness, pitch) => base + rise * Math.tan(pitch * RAD) + thickness / Math.cos(pitch * RAD);
    /** The top above the eaves of a roof with two pitches on each side, its thickness with it; null when the core refuses its outline. @param {any} op create_roof's, with an outline @param {number} [pitch] the upper faces' */
    function topOfBroken(op, pitch = num(op.pitch, 25)) {
      const got = roofFaces(Object.assign({}, op, { pitch }), null); return got ? heightOver(got.faces) + num(op.thickness, ROOF) / Math.cos(pitch * RAD) : null;
    }
    /**
     * The pitch that takes the roof's highest part to a height above the storey, its eaves at `base`.
     * A gambrel's or a mansard's is its upper faces', which rise from the break the lower ones reach, and are less steep than these.
     * @param {any} op create_roof's, with an outline and a thickness @param {{ridge: number, base: number}} at
     * @returns {{pitch?: number, no?: string, at?: number, most?: number}} no: low, high (at: the height nearest that goes, most: the steepest pitch) or corner
     */
    function pitchFor(op, at) {
      const tiered = TIERED.includes(op.shape); const rise = tiered ? 0 : riseOf(op); if (rise === null) return { no: 'corner' };
      const thickness = num(op.thickness, ROOF); const most = tiered ? Math.min(STEEPEST, num(op.lower_pitch, 60) - 0.5) : STEEPEST;
      if (tiered && topOfBroken(op) === null) return { no: 'corner' };
      const top = (pitch) => (tiered ? at.base + /** @type {number} */ (topOfBroken(op, pitch)) : topOf(rise, at.base, thickness, pitch));
      if (!(at.ridge > top(0) + 1e-4)) return { no: 'low', at: top(0) };
      if (at.ridge > top(most) + 1e-9) return { no: 'high', at: top(most), most };
      let lo = 0; let hi = most;
      for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (top(mid) < at.ridge) lo = mid; else hi = mid; }
      return { pitch: Math.round(hi * 1e6) / 1e6 };
    }
    /**
     * The top above the eaves of a roof with a pitch for each side, its thickness with it (P-1200), by how much steeper than now its sides slope, all of them
     * by the same measure; null over inner corners with several pitches, where the core alone knows its faces. @param {any} op with outline, pitches and thickness
     * @returns {((k: number) => number)|null}
     */
    function topBySides(op) {
      const ring = op.outline.map(xy); const p = op.pitches; if (p.length !== ring.length || !(area(ring) > 0) || !p.some((/** @type {any} */ v) => v !== null)) return null;
      const thick = num(op.thickness, ROOF); const steep = (/** @type {number} */ v, /** @type {number} */ k) => Math.tan(v * RAD) * k;
      if (!convex(ring)) { const got = wingsFor(Object.assign({}, op, { shape: 'hip' })); if (!got) return null; const v = p.find((/** @type {any} */ x) => x !== null); return (k) => got.rise * steep(v, k) + thick * Math.hypot(1, steep(v, k)); }
      const sides = sidesOf(ring); const wide = widen(ring, num(op.overhang, 0));
      return (k) => Math.max(...envelope(wide, sides.flatMap((s, i) => (p[i] === null ? [] : [rising(s.p, s.n, steep(p[i], k))]))).flatMap((f) => f.ring.map((q) => zOf(f.plane)(q[0], q[1]) + thick * Math.hypot(1, f.plane.tan))));
    }
    /**
     * The sides' pitches that take such a roof's top to a height above the storey, a gable's still null. @param {any} op @param {{ridge: number, base: number}} at
     * @returns {{pitches?: Array<number|null>, no?: string, at?: number, most?: number}} as pitchFor's
     */
    function pitchesFor(op, at) {
      const top = topBySides(op); if (!top) return { no: 'corner' };
      const most = Math.tan(STEEPEST * RAD) / Math.max(...op.pitches.filter((/** @type {any} */ v) => v !== null).map((/** @type {number} */ v) => Math.tan(v * RAD)));
      if (!(at.ridge > at.base + top(0) + 1e-4)) return { no: 'low', at: at.base + top(0) };
      if (at.ridge > at.base + top(most) + 1e-9) return { no: 'high', at: at.base + top(most), most: STEEPEST };
      let lo = 0; let hi = most;
      for (let i = 0; i < 60; i++) { const mid = (lo + hi) / 2; if (at.base + top(mid) < at.ridge) lo = mid; else hi = mid; }
      return { pitches: op.pitches.map((/** @type {any} */ v) => (v === null ? null : Math.round(Math.atan(Math.tan(v * RAD) * hi) / RAD * 1e6) / 1e6)) };
    }
    /**
     * How high a wall cut under a roof stands at its lower end, in metres over its own foot: a gable wall at the eaves (G404).
     * @param {any} outline data/ifc-step's of the wall, with its `cuts` and `seat` @param {number[][]} pts its line in the storey's plane @param {number} height the body's before the cuts @returns {number}
     */
    function lowEnd(outline, pts, height) {
      const seat = outline && outline.seat; if (!seat || !outline.cuts || !Array.isArray(pts) || pts.length < 2) return height;
      const [k, z] = [Math.cos(seat.angle), Math.sin(seat.angle)];
      const local = [pts[0], pts[pts.length - 1]].map((p) => { const d = [p[0] - seat.origin[0], p[1] - seat.origin[1]]; return [k * d[0] + z * d[1], -z * d[0] + k * d[1]]; });
      const low = Math.min(height, ...local.flatMap((p) => outline.cuts.map((/** @type {any} */ c) => c.at[2] + (c.up[0] * (c.at[0] - p[0]) + c.up[1] * (c.at[1] - p[1])) / c.up[2])));
      return low > 0 ? low : height;
    }
    return { lowEnd, topBySides, pitchesFor, ROOF, area, tidyRing, convex, isConvex, sidesOf, widen, envelope, rising, zOf, roofFaces, gableSides, overWings, riseOf, topOf, topOfBroken, pitchFor };
  });
})();
