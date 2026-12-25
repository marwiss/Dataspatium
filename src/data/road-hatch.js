// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * An area no one may drive on, painted by the country's rules (M9 spärrområde, P-2197; VGU K237725 in data/rulesets `marking.hatch`): its
 * outline, drawn corner by corner along the outer edge of its border, becomes the border, the stripes across at the rules' slant and
 * distance, clear of the border, and the tip filled up to where the area is as wide as they say. The stripes lead the one who drives
 * back to the right: all one way between traffic in both directions, and as arrows' feathers out from the middle where the traffic
 * parts on both sides of the area. Convex pieces that do not overlap, seen from above, for road-marking's `lay`. Pure functions; metres.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-hatch', ['data/site-drape', 'data/mesh-model'], (drape, meshModel) => {
    /** The least area of a piece that is painted, and the most stripes of an area. */
    const LEAST = 2e-4; const MOST = 400;
    const area = (/** @type {number[][]} */ r) => { const [x, y] = r[0]; return r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] - x) * (q[1] - y) - (q[0] - x) * (p[1] - y); }, 0) / 2; };
    const seen = (/** @type {number[][][]} */ list) => list.filter((p) => area(p) > LEAST);

    /** Pieces parted by a convex shape: what lies in it and what does not. @param {number[][][]} pieces @param {number[][]} shape counter-clockwise */
    function part(pieces, shape) {
      const within = /** @type {number[][][]} */ ([]); const rest = /** @type {number[][][]} */ ([]);
      for (const p of pieces) { const both = drape.shared(p, shape); if (both) { within.push(both); rest.push(...drape.less(p, shape)); } else rest.push(p); }
      return { within, rest };
    }
    /** What lies nearer an outline than a distance, as convex shapes: a band along every side, and round every corner that points in. @param {number[][]} ring counter-clockwise @param {number} wide */
    function margin(ring, wide) {
      const out = /** @type {number[][][]} */ ([]); const n = ring.length;
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % n]; const c = ring[(i + 2) % n]; const l = Math.hypot(b[0] - a[0], b[1] - a[1]); const [x, y] = [-(b[1] - a[1]) / l * wide, (b[0] - a[0]) / l * wide];
        out.push([a, b, [b[0] + x, b[1] + y], [a[0] + x, a[1] + y]]);
        if ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]) < 0) out.push(Array.from({ length: 16 }, (_v, k) => [b[0] + wide * Math.cos(k * Math.PI / 8), b[1] + wide * Math.sin(k * Math.PI / 8)]));
      });
      return out;
    }
    /** The outline counter-clockwise without corners on top of each other. @param {number[][]} ring */
    const tidied = (ring) => { const r = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]; return Math.hypot(p[0] - q[0], p[1] - q[1]) > 0.005; }); return r.length > 2 && area(r) < 0 ? r.reverse() : r; };

    /**
     * @param {number[][]} outline @param {any} line data/alignment's, which the slant and the distances are measured along @param {(p: number[]) => number} nearest the distance along the line nearest a place
     * @param {{lean: number, clear: number, long: number}} hatch the rules' @param {{apart: number, far: number|null, wide: number, tip: number, border: number}} measures those of the kind of road
     * @param {{traffic: 'both'|'along'|'against', tips: 'both'|'start'|'end'|'none'}} o along, against: the traffic goes that way on both sides
     * @returns {{polygons: number[][][][], stripes: number, apart: number, length: number}|{error: string}}
     */
    function hatched(outline, line, nearest, hatch, measures, o) {
      const ring = tidied(outline); if (ring.length < 3 || Math.abs(area(ring)) < 0.01) return { error: 'none' };
      const flat = meshModel.triangulate([ring.map((p) => [p[0], p[1], 0])]); let pieces = /** @type {number[][][]} */ ([]);
      for (let i = 0; i + 2 < flat.length; i += 3) { const t = [ring[flat[i]], ring[flat[i + 1]], ring[flat[i + 2]]]; const a = area(t); if (Math.abs(a) > 1e-5) pieces.push(a < 0 ? t.reverse() : t); }
      if (Math.abs(pieces.reduce((s, p) => s + area(p), 0) - area(ring)) > 1e-3 * area(ring)) return { error: 'crossed' };
      const reach = Math.max(...ring.map((p) => Math.hypot(p[0] - ring[0][0], p[1] - ring[0][1]))) * 2 + 1;
      // The stretch of the line beside the area, by its sides' places too: on a bend a corner need not be the farthest.
      const dists = ring.flatMap((p, i) => { const q = ring[(i + 1) % ring.length]; return [0, 0.25, 0.5, 0.75].map((k) => nearest([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k])); }); const [start, end] = [Math.min(...dists), Math.max(...dists)]; const length = end - start;
      if (!(length > 0.05)) return { error: 'beside' };
      const frame = (/** @type {number} */ d) => { const p = line.at(d); const [a, b] = [line.at(Math.max(0, d - 0.01)), line.at(Math.min(line.length, d + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x, y: p.y, u: [(b.x - a.x) / l, (b.y - a.y) / l] }; };
      const place = (/** @type {any} */ f, /** @type {number} */ ahead, /** @type {number} */ left) => [f.x + f.u[0] * ahead - f.u[1] * left, f.y + f.u[1] * ahead + f.u[0] * left];
      const nearLeft = (() => { const f = frame((start + end) / 2); const all = ring.map((p) => (p[1] - f.y) * f.u[0] - (p[0] - f.x) * f.u[1]); return Math.max(...all.map(Math.abs)) + reach; })();
      /** From where to where the area lies across the line at a distance. @param {number} d */
      const across = (d) => {
        const f = frame(d); let low = Infinity; let high = -Infinity;
        ring.forEach((p, i) => { const q = ring[(i + 1) % ring.length]; const [a, b] = [p, q].map((c) => [(c[0] - f.x) * f.u[0] + (c[1] - f.y) * f.u[1], (c[1] - f.y) * f.u[0] - (c[0] - f.x) * f.u[1]]); if ((a[0] > 0) === (b[0] > 0)) return; const left = a[1] + (b[1] - a[1]) * a[0] / (a[0] - b[0]); if (Math.abs(left) > nearLeft) return; low = Math.min(low, left); high = Math.max(high, left); });
        return high > low ? { low, high, wide: high - low } : { low: 0, high: 0, wide: 0 };
      };
      /** Where a tip that begins at an end has become as wide as it is filled to, null where the end is blunt. @param {number} from @param {number} to */
      const filled = (from, to) => {
        const way = Math.sign(to - from); if (across(from + way * 0.01).wide >= measures.tip) return null; const step = Math.max(0.02, length / 500);
        for (let d = step; d < length; d += step) if (across(from + way * d).wide >= measures.tip) { let [a, b] = [d - step, d]; for (let i = 0; i < 20; i++) { const m = (a + b) / 2; if (across(from + way * m).wide >= measures.tip) b = m; else a = m; } return from + way * b; }
        return to;
      };
      const tips = [o.tips === 'both' || o.tips === 'start' ? filled(start, end) : null, o.tips === 'both' || o.tips === 'end' ? filled(end, start) : null];
      const paint = /** @type {number[][][]} */ ([]);
      tips.forEach((d, k) => {
        if (d === null) return; const f = frame(d); const on = (k ? 1 : -1) * (Math.abs(d - (k ? end : start)) * 2 + 1); const shape = [place(f, 0, -nearLeft), place(f, 0, nearLeft), place(f, on, nearLeft), place(f, on, -nearLeft)];
        const got = part(pieces, area(shape) < 0 ? shape.reverse() : shape); paint.push(...got.within); pieces = got.rest;
      });
      let inner = pieces; for (const shape of margin(ring, measures.border)) { const got = part(inner, shape); paint.push(...got.within); inner = got.rest; }
      for (const shape of margin(ring, hatch.clear + measures.border)) inner = part(inner, shape).rest;
      const apart = measures.far && length > hatch.long ? measures.far : measures.apart; const deep = measures.wide * Math.hypot(1, hatch.lean); const middle = across((start + end) / 2); const base = (middle.low + middle.high) / 2;
      const anchor = tips[0] !== null && tips[0] < end ? tips[0] : tips[1] !== null && tips[1] > start ? tips[1] : start; const way = o.traffic === 'against' ? -1 : 1; let stripes = 0;
      if (length / apart > MOST) return { error: 'many' };
      const over = Math.ceil(((middle.wide + 1) * hatch.lean + deep) / apart) + 2;
      for (let k = Math.floor((start - anchor) / apart) - over; k <= Math.ceil((end - anchor) / apart) + over; k++) {
        const d = anchor + k * apart; const on = Math.min(end, Math.max(start, d)); if (o.traffic !== 'both' && Math.abs(d - on) > 1e-9 && (d - on) * way > 0) continue;
        // Past the area's own stretch the line's direction at its end goes on, for the stripes that reach in from there.
        const f = frame(on); const off = d - on; const at = across(on); const mid = o.traffic === 'both' ? base : at.wide ? (at.low + at.high) / 2 : base; const far = reach;
        const arms = o.traffic === 'both' ? [[-far, far, -1]] : [[0, far, 1], [0, far, -1]]; let any = false;
        for (const [from, to, side] of arms) {
          const shape = [[off, from], [off, to], [off + way * deep, to], [off + way * deep, from]].map(([a, c]) => place(f, a + way * c * hatch.lean, mid + side * c)); const got = part(inner, area(shape) < 0 ? shape.reverse() : shape);
          if (seen(got.within).length) { any = true; paint.push(...got.within); inner = got.rest; }
        }
        if (any) stripes += 1;
      }
      const polygons = seen(paint).map((p) => [p]); return polygons.length ? { polygons, stripes, apart, length } : { error: 'none' };
    }
    return { hatched };
  });
})();
