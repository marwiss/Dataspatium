// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Lines on a plot worked out of others (P-983): the building line that keeps a distance of its own to each side of the property
 * boundary, how far a building stands from those sides, and an easement as a strip of a width along a line. Points are [x, y] in
 * metres in the project's plan.
 *
 * The distance to a side is the distance to the nearest point of it, as a rule of a plan counts it. A line parallel to the side does
 * that along it; at a corner the two parallels are carried on until they meet, and where they would not, or where two sides ask for
 * different distances round a corner, the larger distance goes round it as an arc. So whatever stands inside the line keeps them all.
 * A side of the boundary that is an arc (data/arc-outline: [x, y, tx, ty]) has the arc about the same centre as its parallel, and the
 * line is given with that arc in it (P-1992), as the core's own is.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/setback-lines', ['data/arc-outline'], (arcs) => {
    /** A boundary turns less than this (degrees) at a point that only bends it: one side goes on past it. */
    const BEND = 10;
    /** How far from a corner its parallels may meet, in the larger of the two distances. */
    const REACH = 2;
    /** The corners of the polygon a distance round a point is drawn as. */
    const ROUND = 48;
    /** What two measures may differ by and still be the same (metres). */
    const SAME = 0.001;
    /** A strip turning more than this at a corner (degrees) has no joint there. */
    const SHARP = 150;
    const RAD = Math.PI / 180;
    /** How far the straight pieces an arc is measured by lie from it at most (metres), and how near a point lies to a circle to be on it. */
    const FINE = 0.00025; const ON = 0.0015;
    const mm = (v) => Math.round(v * 1000) / 1000 + 0;
    const minus = (a, b) => [a[0] - b[0], a[1] - b[1]];
    const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
    const apart = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    const along = (a, u, d) => [a[0] + u[0] * d, a[1] + u[1] * d];
    /** The way from a to b, one metre long, and its left. */
    const wayOf = (a, b) => { const l = apart(a, b); return [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; };
    const leftOf = (u) => [-u[1], u[0]];
    const turnOf = (u, v) => Math.atan2(cross(u, v), dot(u, v));

    /** The signed area of a ring, more than nothing counter-clockwise. @param {number[][]} ring */
    const signed = (ring) => ring.reduce((sum, p, i) => sum + cross(minus(p, ring[0]), minus(ring[(i + 1) % ring.length], ring[0])), 0) / 2;
    /** The area a ring encloses (square metres). @param {number[][]} ring */
    const areaOf = (ring) => Math.abs(signed(fine(ring)));
    /** A closed outline with its arcs in pieces fine enough to measure from; the same one without any. @param {number[][]} ring */
    const fine = (ring) => (arcs.curved(ring) ? ring.flatMap((p, i) => {
      const q = ring[(i + 1) % ring.length]; const o = arcs.isArc(p) ? arcs.circle(p, [p[2], p[3]], q) : null; if (!o) return [p.slice(0, 2)];
      return arcs.points(p, [p[2], p[3]], q, Math.min(5 * RAD, Math.max(2 * Math.acos(Math.max(0, 1 - FINE / o.radius)), Math.abs(o.turn) / 2000))).slice(0, -1);
    }) : ring);
    /** A ring without its closing point, points on each other and points on a straight line, counter-clockwise. @param {number[][]} ring */
    function tidyRing(ring) {
      const out = ring.map((p) => [Number(p[0]), Number(p[1])]);
      // One at a time, since a point left out changes what its neighbours lie on.
      for (let i = 0; i < out.length && out.length > 2;) {
        const p = out[i]; const a = out[(i + out.length - 1) % out.length]; const b = out[(i + 1) % out.length];
        if (apart(p, b) <= SAME || apart(a, b) <= SAME || Math.abs(cross(wayOf(a, b), minus(p, a))) <= SAME / 2) { out.splice(i, 1); i = Math.max(0, i - 1); } else i++;
      }
      return signed(out) < 0 ? out.reverse() : out;
    }
    /** A ring without the needles that rounding can leave along a side with no distance: points where it turns back within two millimetres of itself (P-2024). @param {number[][]} ring */
    function unspiked(ring) {
      const out = ring.slice();
      for (let i = 0, same = 0; same < out.length && out.length > 3;) {
        const n = out.length; i %= n; const p = out[i]; const a = out[(i + n - 1) % n]; const b = out[(i + 1) % n]; const [near, far] = apart(p, a) < apart(p, b) ? [a, b] : [b, a];
        if (apart(p, near) <= SAME / 10 || (dot(minus(a, p), minus(b, p)) > 0 && Math.abs(cross(wayOf(p, far), minus(near, p))) <= 2 * SAME)) { out.splice(i, 1); i = (i + n - 2) % (n - 1); same = 0; } else { i++; same++; }
      }
      return out;
    }

    /**
     * The sides of a boundary: its stretches from corner to corner, the first from the corner drawn first; what only bends (a curve
     * of many points) is one side.
     * @param {number[][]} outline @returns {Array<{no: number, points: number[][], length: number}>}
     */
    function sidesOf(outline) {
      const ring = tidyRing(fine(outline)); const n = ring.length;
      if (n < 3) return [];
      const at = (i) => ring[(i + n) % n];
      const corners = ring.map((_p, i) => i).filter((i) => Math.abs(turnOf(wayOf(at(i - 1), at(i)), wayOf(at(i), at(i + 1)))) >= BEND * RAD);
      if (!corners.length) corners.push(0);
      const first = outline[0]; const from = corners.findIndex((i) => apart(ring[i], first) <= SAME);
      const starts = from > 0 ? corners.slice(from).concat(corners.slice(0, from)) : corners;
      return starts.map((start, k) => {
        const end = starts[(k + 1) % starts.length]; const count = (end - start + n) % n || n;
        const points = Array.from({ length: count + 1 }, (_x, j) => at(start + j));
        return { no: k + 1, points, length: mm(points.slice(1).reduce((sum, p, j) => sum + apart(points[j], p), 0)) };
      });
    }

    /** The convex outline round some points. @param {number[][]} pts */
    function hull(pts) {
      const list = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const half = (way) => { const out = []; for (const p of way) { while (out.length > 1 && cross(minus(out[out.length - 1], out[out.length - 2]), minus(p, out[out.length - 1])) <= 1e-12) out.pop(); out.push(p); } return out.slice(0, -1); };
      return half(list).concat(half(list.slice().reverse()));
    }
    /** A polygon just outside the circle round a point. @param {number[]} c @param {number} r */
    const round = (c, r) => Array.from({ length: ROUND }, (_x, i) => along(c, [Math.cos((i + 0.5) * 2 * Math.PI / ROUND), Math.sin((i + 0.5) * 2 * Math.PI / ROUND)], r / Math.cos(Math.PI / ROUND)));

    /**
     * The areas where nothing is built: a band along each stretch and what goes round the corners. An arc has one band for all its pieces.
     * @param {ReturnType<typeof sidesOf>} sides @param {number[]} distances @param {Array<{center: number[], radius: number, inner: boolean}>} [bows] the boundary's arcs, inner: with the centre on the inside
     */
    function bandsOf(sides, distances, bows = []) {
      /** The arc a stretch is a piece of. */
      const bowOf = (run) => bows.find((o) => Math.abs(apart(run.a, o.center) - o.radius) < ON / 3 && Math.abs(apart(run.b, o.center) - o.radius) < ON / 3 && apart(along(run.a, wayOf(run.a, run.b), apart(run.a, run.b) / 2), o.center) > o.radius - ON && (dot(run.n, minus(o.center, run.a)) > 0) === o.inner) || null;
      const runs = sides.flatMap((side, k) => side.points.slice(1).map((b, i) => { const a = side.points[i]; const u = wayOf(a, b); return { a, b, u, n: leftOf(u), d: Math.max(0, Number(distances[k]) || 0) }; }));
      // In a plot with a notch the bands lie on both sides of the boundary: the plot may come back round the notch (core 1.103.0).
      const notched = runs.some((run, i) => cross(run.u, runs[(i + 1) % runs.length].u) < -1e-6);
      const out = []; const of = runs.map((run) => (bows.length && run.d > 0 ? bowOf(run) : null)); const goesOn = (i) => { const j = (i + 1) % runs.length; return !!of[i] && of[i] === of[j] && Math.abs(runs[i].d - runs[j].d) <= SAME && apart(runs[i].b, runs[j].a) <= SAME; };
      const first = Math.max(0, of.findIndex((o, i) => !!o && !goesOn((i + runs.length - 1) % runs.length))); const done = new Set();
      runs.forEach((_run, k) => {
        const i = (first + k) % runs.length; if (!of[i] || done.has(i)) return;
        const pts = [runs[i].a]; let j = i; for (;;) { pts.push(runs[j].b); done.add(j); if (!goesOn(j) || done.has((j + 1) % runs.length)) break; j = (j + 1) % runs.length; }
        const o = of[i]; const r = o.inner ? o.radius - runs[i].d : o.radius + runs[i].d; const put = (/** @type {number[]} */ p) => along(o.center, wayOf(o.center, p), r);
        // Farther than to its own centre an arc has no parallel: all within it, and what lies near its points, some 5 degrees apart.
        if (r <= 0.01) { out.push(pts.concat([o.center])); const step = Math.max(1, Math.floor((pts.length - 1) * 5 * RAD * o.radius / Math.max(1e-9, pts.slice(1).reduce((sum, p, n) => sum + apart(pts[n], p), 0)))); pts.forEach((p, n) => { if (n % step === 0 || n === pts.length - 1) out.push(round(p, runs[i].d)); }); return; }
        // Half a turn at a time, so that a whole circle's band is no ring with a hole.
        const beyond = o.inner ? o.radius + runs[i].d : o.radius - runs[i].d; const over = (/** @type {number[]} */ p) => along(o.center, wayOf(o.center, p), beyond);
        const half = Math.max(1, Math.ceil(pts.length / 2)); for (let n = 0; n < pts.length - 1; n += half) { const part = pts.slice(n, n + half + 1); out.push((notched && beyond > 0.01 ? part.map(over) : part).concat(part.map(put).reverse())); }
      });
      runs.forEach((/** @type {any} */ run, i) => {
        if (run.d > 0 && !of[i]) out.push([...(notched ? [along(run.a, run.n, -run.d), along(run.b, run.n, -run.d)] : [run.a, run.b]), along(run.b, run.n, run.d), along(run.a, run.n, run.d)]);
        if (goesOn(i)) return;
        // An arc meets the corner by its tangent there, not by its last piece, as its band ends square to it (P-2024).
        const j = (i + 1) % runs.length; const c = run.b; const at = (/** @type {any} */ x, /** @type {any} */ o) => { if (!o) return x; const w = wayOf(c, o.center); const n = o.inner ? w : [-w[0], -w[1]]; return { u: [n[1], -n[0]], n, d: x.d }; }; const next = at(runs[j], of[j]); run = at(run, of[i]); const most = Math.max(run.d, next.d);
        if (!(most > 0)) return;
        const across = cross(run.u, next.u); let meet = null;
        if (Math.abs(across) > 1e-9) {
          // Where the two parallels cross: run.d from the one line and next.d from the other.
          const p = [(next.u[0] * run.d - run.u[0] * next.d) / across, (next.u[1] * run.d - run.u[1] * next.d) / across];
          if (Math.hypot(p[0], p[1]) <= REACH * most) meet = [c[0] + p[0], c[1] + p[1]];
        }
        // Where the boundary turns inwards its sides' own bands meet, and an arc's tangent would take more.
        if (meet && !(bows.length && across > 0)) { const kite = hull([c, along(c, run.n, run.d), meet, along(c, next.n, next.d)]); if (kite.length > 2) out.push(kite); }
        if (Math.abs(run.d - next.d) > SAME || (!meet && Math.abs(turnOf(run.u, next.u)) > 1e-3)) out.push(round(c, most));
      });
      return out;
    }

    /**
     * A closed ring with the points in a row that lie on one of the circles, four or more, as an arc again; the arc's ends are laid on its circle.
     * @param {number[][]} ring @param {Array<{center: number[], radius: number}>} circles @returns {number[][]}
     */
    function arcsAgain(ring, circles) {
      const n = ring.length; /** @type {Map<number, {long: number, corner: number[], end: number[]}>} */ const runs = new Map(); const whole = 2 * Math.PI; const turnOn = (/** @type {number} */ v) => ((v % whole) + whole) % whole;
      circles.forEach((o, k) => {
        if (circles.slice(0, k).some((x) => apart(x.center, o.center) < ON && Math.abs(x.radius - o.radius) < ON)) return;
        const at = (/** @type {number} */ v) => [o.center[0] + o.radius * Math.cos(v), o.center[1] + o.radius * Math.sin(v)].map((x) => Math.round(x * 1e6) / 1e6 + 0); const way = (/** @type {number[]} */ p) => Math.atan2(p[1] - o.center[1], p[0] - o.center[0]);
        const on = ring.map((p) => Math.abs(apart(p, o.center) - o.radius) <= ON);
        if (n >= 8 && on.every(Boolean)) { const a = way(ring[0]); const s = turnOn(way(ring[1]) - a) < Math.PI ? 1 : -1; [0, 2, 4].forEach((j) => runs.set(-1 - j, { long: 0, corner: at(a + s * j * whole / 6).concat(at(a + s * (j + 1) * whole / 6)), end: [] })); return; }
        ring.forEach((_p, i) => {
          if (!on[i] || on[(i + n - 1) % n]) return;
          let count = 1; while (count < n && on[(i + count) % n]) count++;
          if (count < 4) return;
          const [a, m, b] = [0, Math.floor(count / 2), count - 1].map((j) => way(ring[(i + j) % n])); const s = turnOn(m - a) < turnOn(b - a) ? 1 : -1;
          runs.set(i, { long: count - 1, corner: at(a).concat(at(a + s * turnOn(s * (b - a)) / 2)), end: at(b) });
        });
      });
      if (!runs.size) return ring;
      if (runs.has(-1)) return [-1, -3, -5].map((j) => /** @type {any} */ (runs.get(j)).corner);
      const from = Array.from({ length: n }, (_x, i) => i).find((i) => runs.has(i) || ![...runs].some(([k, x]) => (i - k + n) % n <= x.long)) ?? Math.min(...runs.keys()); const out = [];
      for (let i = from; i < from + n;) {
        const run = runs.get(i % n); if (!run) { out.push(ring[i % n]); i++; continue; }
        out.push(run.corner); i += run.long; if (!runs.has(i % n) && i < from + n) { out.push(run.end); i++; }
      }
      return out;
    }

    /**
     * The building line: the outlines inside which every side's distance is kept, the largest first; none when nothing is left.
     * @param {any} turf Turf with data/clip-shapes' operations @param {number[][]} outline the boundary, with its arcs
     * @param {number[]} distances one per side of `sidesOf`, 0 for none
     * @returns {number[][][]} with the arcs beside the boundary's
     */
    function setback(turf, outline, distances) {
      const ring = tidyRing(fine(outline)); const sides = sidesOf(outline); const way = signed(fine(outline)) < 0 ? -1 : 1;
      const bows = outline.flatMap((p, i) => { const o = arcs.isArc(p) ? arcs.circle(p, [p[2], p[3]], outline[(i + 1) % outline.length]) : null; return o ? [{ center: o.center, radius: o.radius, inner: o.turn * way > 0 }] : []; });
      const area = (r) => turf.polygon([r.concat([r[0]])]);
      const bands = bandsOf(sides, distances, bows).filter((b) => areaOf(b) > 1e-6);
      if (!bands.length) return sides.length ? [arcs.curved(outline) ? outline.map((p) => p.map(mm)) : ring.map((p) => p.map(mm))] : [];
      const less = (from, off) => turf.difference(turf.featureCollection([from, ...off.map(area)]));
      let left = null;
      // Bands that nearly touch can be more than Turf unites in one go; one at a time it then manages.
      try { left = less(area(ring), bands); } catch (_err) { left = null; }
      // Turf can also answer that nothing is left where much is, for bands that share the boundary's edges: that too is tried one at a time.
      if (!left) left = bands.reduce((/** @type {any} */ at, b) => at && less(at, [b]), area(ring));
      const circles = bows.flatMap((o) => [...new Set(distances.map((d) => Math.max(0, Number(d) || 0)))].map((d) => ({ center: o.center, radius: o.inner ? o.radius - d : o.radius + d }))).filter((o) => o.radius > 0.01);
      const parts = !left ? [] : left.geometry.type === 'Polygon' ? [left.geometry.coordinates] : left.geometry.coordinates;
      /** From the corner nearest the boundary's own first, so that the same distances always give the same line. */
      const begun = (r) => { const at = r.map((p) => apart(p, ring[0])); const i = at.indexOf(Math.min(...at)); return r.slice(i).concat(r.slice(0, i)); };
      return parts.map((p) => tidyRing(unspiked(p[0].slice(0, -1).map((q) => q.map(mm))))).filter((r) => r.length > 2 && areaOf(r) >= 0.01).map(begun).map((r) => arcsAgain(r, circles)).sort((a, b) => areaOf(b) - areaOf(a));
    }

    /** Whether a point lies in a ring. Its own and not data/geo's: each side is taken from its other end, which rounds otherwise for a point on a slanting side. @param {number[]} p @param {number[][]} ring */
    function inside(p, ring) {
      let is = false;
      ring.forEach((a, i) => { const b = ring[(i + 1) % ring.length]; if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < a[0] + (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1])) is = !is; });
      return is;
    }
    const toRun = (p, a, b) => { const v = minus(b, a); const l = dot(v, v); const k = l > 0 ? Math.max(0, Math.min(1, dot(minus(p, a), v) / l)) : 0; return apart(p, along(a, v, k)); };
    /** The least distance between two stretches, 0 where they cross. */
    function between(a, b, c, d) {
      const s = (p, q, r) => Math.sign(cross(minus(q, p), minus(r, p)));
      if (s(a, b, c) * s(a, b, d) < 0 && s(c, d, a) * s(c, d, b) < 0) return 0;
      return Math.min(toRun(a, c, d), toRun(b, c, d), toRun(c, a, b), toRun(d, a, b));
    }
    /**
     * How a building stands: its least distance to each side of the boundary, and whether some of it lies beyond the boundary.
     * @param {number[][]} outline the boundary @param {number[][][]} building the outlines of its parts @returns {{distances: number[], beyond: boolean}}
     */
    function standing(outline, building) {
      const ring = tidyRing(fine(outline)); const parts = building.filter((r) => r.length > 1);
      const edge = (p) => Math.min(...ring.map((a, i) => toRun(p, a, ring[(i + 1) % ring.length])));
      return {
        distances: sidesOf(outline).map((side) => mm(Math.min(...side.points.slice(1).flatMap((b, i) => parts.map((r) => Math.min(...r.map((p, k) => between(side.points[i], b, p, r[(k + 1) % r.length])))))))),
        beyond: parts.some((r) => r.some((p) => !inside(p, ring) && edge(p) > SAME)),
      };
    }

    /**
     * An easement's strip: the outline `width` wide along a line, mitred at its corners.
     * @param {number[][]} line @param {number} width @param {'centre'|'left'|'right'} [lies] what the line is of the strip
     * @returns {{outline: number[][]}|{error: 'short'|'sharp'}}
     */
    function strip(line, width, lies = 'centre') {
      const pts = line.filter((p, i) => !i || apart(p, line[i - 1]) > SAME);
      if (pts.length < 2 || !(width > 0)) return { error: 'short' };
      const ways = pts.slice(1).map((p, i) => wayOf(pts[i], p));
      if (ways.some((u, i) => i > 0 && Math.abs(turnOf(ways[i - 1], u)) > SHARP * RAD)) return { error: 'sharp' };
      const side = (off) => pts.map((p, i) => {
        const a = ways[Math.max(0, i - 1)]; const b = ways[Math.min(ways.length - 1, i)]; const n = [leftOf(a)[0] + leftOf(b)[0], leftOf(a)[1] + leftOf(b)[1]];
        return along(p, n, off * 2 / dot(n, n)).map(mm);
      });
      // The line is the strip's left edge: the strip lies to the right of it, and the other way about.
      const [left, right] = lies === 'left' ? [0, -width] : lies === 'right' ? [width, 0] : [width / 2, -width / 2];
      return { outline: side(right).concat(side(left).reverse()) };
    }

    return { sidesOf, setback, standing, strip, areaOf, inside };
  });
})();
