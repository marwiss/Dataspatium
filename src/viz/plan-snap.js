// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Snapping in a storey's plane (phase 2 c, B-139): where a point snaps among the lines near it, the same in plan (viz/ol-storey) and
 * in the 3D view (ui/bearbeta/model-tools, from the storey's axes and outlines as data/ifc-step reads them). The kinds, in the order
 * they win: an end of a line (a wall's end, a corner of its outline, which is the corner of its faces), the middle of a
 * column (viz/plan-track), where two lines cross, the middle of a line, the foot of the perpendicular from the last point, and the nearest point on a line. Only the kinds asked for count.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('viz/plan-snap', ['viz/plan-track', 'data/wall-ends'], (planTrack, wallEnds) => {
    /** The kinds of the lines, in the order they win. */
    const KINDS = ['end', 'centre', 'cross', 'mid', 'perp', 'on', 'ext', 'track'];
    const RANK = { end: 0, centre: 1, cross: 2, mid: 3, perp: 4, on: 5, ext: 6, track: 7 };
    /** How far beyond its end a line's extension is a target (G3), in the plane's units (metres). */
    const EXT_MAX = 6;
    /** The shortest line whose extension is offered, so that a wall's end face (its thickness) draws no long guide. */
    const EXT_MIN = 0.5;

    /** The most degrees a chord of an arc spans, and how far at most it strays from the circle, in metres (a radial grid's arcs). */
    const ARC_STEP = 5;
    const ARC_SAG = 0.2;

    /**
     * The segments of a line's points, each [a, b, from], and for a circle's arc sampled into chords (circle [cx, cy, r]) a fourth
     * item {first, last, circle}: only its own ends are ends, it has no middles or extensions, and a point on it or where a straight
     * line crosses it lies on the circle itself.
     * @param {number[][]} pts @param {string} [from] @param {number[]|null} [circle]
     * @returns {Array<Array<any>>}
     */
    function pieces(pts, from, circle) {
      const out = [];
      if (!Array.isArray(pts)) return out;
      const n = pts.length - 1;
      for (let i = 0; i < n; i++) out.push(circle ? [pts[i], pts[i + 1], from, { first: i === 0, last: i === n - 1, circle }] : [pts[i], pts[i + 1], from]);
      return out;
    }

    /**
     * The segments of a storey's plan as data/ifc-step gives it (axes, outlines' rings and grid lines), in the storey's plane, each
     * with where it came from as a third item ('axis', 'outline', 'grid'), so that a point on an outline is named a face; a circular
     * grid axis or a bent wall's axis (arc: {center, radius}) as the chords of pieces.
     * @param {{axes?: Array<{pts: number[][], arc?: any}>, outlines?: Array<{rings: number[][][]}>, grids?: Array<{pts: number[][], arc?: any}>}|null} storey
     * @returns {Array<Array<any>>}
     */
    function segmentsOf(storey) {
      const out = [];
      const add = (pts, from, circle, low) => { const got = pieces(pts, from, circle); if (low) for (const x of got) x[4] = true; out.push(...got); };
      const circleOf = (x) => (x.arc && Array.isArray(x.arc.center) ? [x.arc.center[0], x.arc.center[1], Number(x.arc.radius)] : null);
      for (const a of (storey && storey.axes) || []) add(a.pts, 'axis', circleOf(a), a.low);
      for (const o of (storey && storey.outlines) || []) {
        for (const r of o.rings || []) add(r, planTrack.sourceOf(o.type), null, o.low);
        const c = planTrack.centred(o.type) ? planTrack.centreOf(o.rings) : null;
        if (c) out.push(planTrack.centrePiece(c, 'column'));
      }
      for (const g of (storey && storey.grids) || []) add(g.pts, 'grid', circleOf(g));
      return out;
    }

    /**
     * A circle's arc as points every ARC_STEP degrees at most (fewer on a circle so large that a chord would stray ARC_SAG from it),
     * counter-clockwise from start to end degrees, or a full circle from 0°, closed, when both are null.
     * @param {number[]} center @param {number} radius @param {number|null} [start] @param {number|null} [end]
     * @returns {number[][]}
     */
    function arcPoints(center, radius, start, end) {
      const full = start === null || start === undefined || end === null || end === undefined;
      const a0 = full ? 0 : Number(start) * Math.PI / 180;
      const sweep = full ? 2 * Math.PI : (Number(end) - Number(start)) * Math.PI / 180;
      const most = Math.min(ARC_STEP * Math.PI / 180, ARC_SAG >= radius ? Math.PI : 2 * Math.acos(1 - ARC_SAG / radius));
      const count = Math.max(2, Math.ceil(Math.abs(sweep) / most - 1e-9));
      const out = [];
      for (let i = 0; i <= count; i++) { const t = a0 + sweep * i / count; out.push([center[0] + radius * Math.cos(t), center[1] + radius * Math.sin(t)]); }
      if (full) out[count] = out[0].slice();
      return out;
    }

    /** A guide line (P-541), as a stretch without ends, middle or extension: only crossings, feet and points on it. @param {number[][]} ends */
    const guidePiece = (ends) => [ends[0], ends[1], 'guide', { guide: true }];
    /** The segment nearest a point within reach, as its two points; null when none is. @param {Array<Array<any>>} segments @param {number[]} q @param {number} reach @returns {number[][]|null} */
    function lineNear(segments, q, reach) {
      let best = null; let dist = reach;
      for (const [a, b, , cv] of segments) {
        const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy;
        if (!l2 || (cv && cv.circle)) continue;
        const k = Math.min(1, Math.max(0, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / l2));
        const d = Math.hypot(a[0] + k * dx - q[0], a[1] + k * dy - q[1]);
        if (d <= dist) { dist = d; best = [a.slice(0, 2), b.slice(0, 2)]; }
      }
      return best;
    }

    /**
     * The targets within reach among segments, in the order they win (the kind, then the distance), one per place (the kind that wins
     * there); what only a line under the floor gives (a segment's fifth item, a footing's edge) comes after all the rest (G375): the candidates Tab goes through (G3), as Revit's Tab and Archicad's do.
     * @param {Array<Array<any>>} segments [[a, b, from?], …] in the plane
     * @param {number[]} q the point
     * @param {number} reach how near, in the plane's units
     * @param {number[]|null} [from] the last point, for the foot of a perpendicular
     * @param {Record<string, boolean>|null} [kinds] the kinds that count; all when none is given
     * @returns {Array<{at: number[], kind: string, from?: string, base?: number[]}>} base: the end an extension runs from
     */
    function candidates(segments, q, reach, from, kinds) {
      const wants = (k) => !kinds || kinds[k] !== false;
      const found = []; let under = false;
      const offer = (at, kind, src, base, low = under) => {
        if (!wants(kind)) return;
        const d = Math.hypot(at[0] - q[0], at[1] - q[1]);
        if (d <= reach) found.push({ at, kind, d, from: src, base, low: low ? 1 : 0 });
      };
      /** The parameter along a→b of the point nearest c, not clamped. */
      const along = (a, b, c) => { const dx = b[0] - a[0]; const dy = b[1] - a[1]; const l2 = dx * dx + dy * dy; return l2 ? ((c[0] - a[0]) * dx + (c[1] - a[1]) * dy) / l2 : 0; };
      const at = (a, b, k) => [a[0] + k * (b[0] - a[0]), a[1] + k * (b[1] - a[1])];
      /** A point of a chord moved onto its circle (pieces), along the radius; a straight segment's point as it is. */
      const onCircle = (p, cv) => {
        if (!cv || !cv.circle) return p;
        const [cx, cy, r] = cv.circle; const l = Math.hypot(p[0] - cx, p[1] - cy);
        return l ? [cx + (p[0] - cx) * r / l, cy + (p[1] - cy) * r / l] : p;
      };
      const close = segments.filter(([a, b]) => { const k = Math.min(1, Math.max(0, along(a, b, q))); const c = at(a, b, k); return Math.hypot(c[0] - q[0], c[1] - q[1]) <= reach; });
      for (const [a, b, src, cv, low] of close) {
        under = !!low;
        // The middle of a column (P-540): a point, with nothing else about it.
        if (cv && cv.centre) { offer(a, 'centre', src); continue; }
        // An arc's chord (pieces): only the arc's own ends are ends, and it has no middle.
        if (!cv || cv.first) offer(a, 'end', src);
        if (!cv || cv.last) offer(b, 'end', src);
        if (!cv) offer(at(a, b, 0.5), 'mid', src);
        if (from && cv && cv.circle) { const foot = onCircle(from, cv); const k = along(a, b, foot); if (k >= 0 && k <= 1) offer(foot, 'perp', src); }
        else if (from) { const k = along(a, b, from); if (k >= 0 && k <= 1) offer(at(a, b, k), 'perp', src); }
        offer(onCircle(at(a, b, Math.min(1, Math.max(0, along(a, b, q)))), cv), 'on', src);
      }
      /**
       * Where a straight segment c→d crosses the circle of an arc's chord, nearest the point p where it crosses the chord: exact, so
       * that a radial grid's node lies on its circle. p when the line misses the circle.
       */
      const onArc = (c, d, circle, p) => {
        const [cx, cy, r] = circle; const dx = d[0] - c[0]; const dy = d[1] - c[1]; const fx = c[0] - cx; const fy = c[1] - cy;
        const qa = dx * dx + dy * dy; const qb = 2 * (fx * dx + fy * dy); const qc = fx * fx + fy * fy - r * r;
        const disc = qb * qb - 4 * qa * qc;
        if (!qa || disc < 0) return p;
        let best = p; let dist = Infinity;
        for (const m of [(-qb - Math.sqrt(disc)) / (2 * qa), (-qb + Math.sqrt(disc)) / (2 * qa)]) {
          const x = [c[0] + m * dx, c[1] + m * dy]; const e = Math.hypot(x[0] - p[0], x[1] - p[1]);
          if (e < dist) { dist = e; best = x; }
        }
        return best;
      };
      if (wants('cross')) {
        for (let i = 0; i < close.length; i++) {
          for (let j = i + 1; j < close.length; j++) {
            const [a, b, , cva] = close[i]; const [c, d, , cvc] = close[j];
            // Two chords of the same arc meet only where they join, which is no crossing.
            if (cva && cvc && cva.circle && cva.circle === cvc.circle) continue;
            const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0]);
            if (Math.abs(den) < 1e-12) continue;
            const k = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den;
            const m = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den;
            if (!(k >= -1e-9 && k <= 1 + 1e-9 && m >= -1e-9 && m <= 1 + 1e-9)) continue;
            // An arc's chord crossed by a straight line: where the line crosses the circle itself.
            let p = at(a, b, k);
            if (cva && cva.circle && !cvc) p = onArc(c, d, cva.circle, p);
            else if (cvc && cvc.circle && !cva) p = onArc(a, b, cvc.circle, p);
            // Where two grid lines cross (a grid's node, A1) is named so: the point columns and walls are set out from.
            offer(p, 'cross', close[i][2] === 'grid' && close[j][2] === 'grid' ? 'grid' : undefined, undefined, !!(close[i][4] || close[j][4]));
          }
        }
      }
      // The extension of a line beyond its end (G3, the dashed line of Revit, Archicad and Tekla): the point on it nearest the pointer,
      // from a little past the end up to EXT_MAX, with the end it runs from as its base. Walls' axes and faces and grid lines only,
      // at least EXT_MIN long.
      if (wants('ext')) {
        for (const [a, b, src, cv, low] of segments) {
          if (cv || low || (src && src !== 'axis' && src !== 'outline' && src !== 'grid' && src !== 'draft')) continue;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(l >= EXT_MIN)) continue;
          const k = along(a, b, q);
          const beyond = k < 0 ? -k * l : (k - 1) * l;
          if (beyond <= reach || beyond > EXT_MAX) continue;
          offer(at(a, b, k), 'ext', src, k < 0 ? a : b, false);
        }
      }
      // A thin beam's corners lie less than a pixel from its axis's end: the axis, or the grid's node, is what the pointer means there.
      const far = (c) => c.d + (c.kind === 'end' && c.from && c.from !== 'axis' && c.from !== 'grid' ? reach / 8 : 0);
      found.sort((x, y) => x.low - y.low || RANK[x.kind] - RANK[y.kind] || far(x) - far(y));
      const out = [];
      const same = (x, y) => Math.abs(x[0] - y[0]) < 1e-6 && Math.abs(x[1] - y[1]) < 1e-6;
      for (const c of found) {
        if (out.some((o) => same(o.at, c.at))) continue;
        out.push(Object.assign({ at: c.at, kind: c.kind }, c.from ? { from: c.from } : {}, c.base ? { base: c.base } : {}));
      }
      return out;
    }

    /**
     * Where a point snaps among segments: the first kind within reach, the nearest of that kind; null when none is. With `pick` the
     * pick-th of the candidates instead (Tab, G3), round again past the last, and `count`, how many there are.
     * @param {Array<Array<any>>} segments [[a, b, from?], …] in the plane
     * @param {number[]} q the point
     * @param {number} reach how near, in the plane's units
     * @param {number[]|null} [from] the last point, for the foot of a perpendicular
     * @param {Record<string, boolean>|null} [kinds] the kinds that count; all when none is given
     * @param {number} [pick] which candidate, from 0
     * @returns {{at: number[], kind: string, from?: string, count?: number}|null} `from`: what the point lies on, when a segment says
     *   ('outline' is an element's outline, a wall's face; 'grid' a grid line, or with 'cross' where two grid lines cross)
     */
    function near(segments, q, reach, from, kinds, pick) {
      const all = candidates(segments, q, reach, from, kinds);
      if (!all.length) return null;
      const i = pick > 0 ? pick % all.length : 0;
      return Object.assign({}, all[i], pick !== undefined ? { count: all.length } : {});
    }

    /**
     * The bands of walls drawn in a plane (G6), each from its axis and width, with the ends where exactly two walls meet cut along the
     * line between the corners where their faces meet, as the walls' join makes them when the change set is applied (the core joins walls
     * whose axes meet, IfcRelConnectsPathElements), and a sharp corner's point cut off as the core cuts it (its cut_tips, P-2324); an end that lies inside another wall's axis (a T) stops at that wall's face; an end that
     * meets none, or more than one, stays square, as does one where the walls all but lie in line.
     * A curved wall comes with its `bow` too, and its ends and those that meet it are cut by data/wall-ends (P-2193);
     * so are those that meet a `still` one, a wall of the file, which only stands there.
     * @param {Array<{pts: number[][], width: number, bow?: any, still?: boolean}>} walls axes [a, b] and widths, in the plane's units
     * @returns {Array<number[][]|null>} a closed ring per wall, null for one without a length or a width
     */
    function bands(walls) {
      const cut = wallEnds.endsOf(walls);
      const eq = (p, q) => Math.abs(p[0] - q[0]) < 1e-6 && Math.abs(p[1] - q[1]) < 1e-6;
      const unit = (v) => { const l = Math.hypot(v[0], v[1]); return l ? [v[0] / l, v[1] / l] : null; };
      const cross = (u, v) => u[0] * v[1] - u[1] * v[0];
      /** The wall that meets a wall's end, when exactly one does: its direction from there, half its width and its length. */
      const other = (i, p) => {
        const found = []; let bent = false;
        walls.forEach((w, j) => {
          if (j === i || !w || !Array.isArray(w.pts) || w.pts.length < 2) return;
          const [a, b] = w.pts;
          if ((w.bow || w.still) && (eq(a, p) || eq(b, p))) bent = true;
          const h = Number(w.width) / 2; const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (eq(a, p)) found.push({ v: unit([b[0] - a[0], b[1] - a[1]]), h, l });
          else if (eq(b, p)) found.push({ v: unit([a[0] - b[0], a[1] - b[1]]), h, l });
        });
        return found.length === 1 && !bent && found[0].v && found[0].h > 0 ? found[0] : null;
      };
      /**
       * A T-joint (G6): the end p lies inside another wall's axis, not at its end; then the band stops at that wall's face on this
       * wall's side, as the core's butt join makes it. Gives that face as a line (a point and a direction), or null.
       */
      const tee = (i, p, far) => {
        for (let j = 0; j < walls.length; j++) {
          const w = walls[j];
          if (j === i || !w || w.bow || w.still || !Array.isArray(w.pts) || w.pts.length < 2 || !(Number(w.width) > 0)) continue;
          const [a, b] = w.pts;
          const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
          if (!(l > 0)) continue;
          const uj = [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
          const k = (p[0] - a[0]) * uj[0] + (p[1] - a[1]) * uj[1];
          const off = cross(uj, [p[0] - a[0], p[1] - a[1]]);
          if (Math.abs(off) > 1e-6 || k <= 1e-6 || k >= l - 1e-6) continue;
          const side = cross(uj, [far[0] - p[0], far[1] - p[1]]) >= 0 ? 1 : -1;
          const h = Number(w.width) / 2;
          return { at: [p[0] - side * uj[1] * h, p[1] + side * uj[0] * h], d: uj };
        }
        return null;
      };
      /** A corner of the band at end p that no other wall's end meets: the side line (p + side·n, along u), at a T where it meets the other wall's face. */
      const corner = (p, u, n, side, w, face) => {
        const start = [p[0] + side * n[0], p[1] + side * n[1]];
        const c = face ? cross(u, face.d) : 0;
        if (Math.abs(c) < 1e-6) return start;
        const k = cross([face.at[0] - start[0], face.at[1] - start[1]], face.d) / c;
        return Math.abs(k) > 5 * w + 5 * Math.hypot(face.at[0] - p[0], face.at[1] - p[1]) ? start : [start[0] + k * u[0], start[1] + k * u[1]];
      };
      /**
       * The end p of a band as [its corner on the side of n, that on the other side, a third between them where the corner's point is cut off]. u goes out
       * of the wall there, l is its length and `met` the wall it meets: its faces run to that one's, the inner to the inner and the outer to the outer.
       */
      const endOf = (p, u, n, w, l, met, face) => {
        const square = [1, -1].map((side) => corner(p, u, n, side, w, face)); if (!met) return square;
        const { v, h } = met; const dot = u[0] * v[0] + u[1] * v[1]; if (Math.abs(dot) >= 0.98) return square;
        const inner = n[0] * v[0] + n[1] * v[1] > 0 ? 0 : 1; const nv = [-v[1] * h, v[0] * h]; const turned = nv[0] * u[0] + nv[1] * u[1] < 0 ? 1 : -1;
        const pts = [1, -1].map((side, i) => {
          const start = [p[0] + side * n[0], p[1] + side * n[1]]; const s = turned * (i === inner ? 1 : -1);
          const k = cross([p[0] + s * nv[0] - start[0], p[1] + s * nv[1] - start[1]], v) / cross(u, v); return [start[0] + k * u[0], start[1] + k * u[1]];
        });
        // The core leaves both as drawn where one would be shorter than a centimetre.
        if (pts.some((q) => (p[0] - q[0]) * u[0] + (p[1] - q[1]) * u[1] > l - 0.01 || (q[0] - p[0]) * v[0] + (q[1] - p[1]) * v[1] > met.l - 0.01)) return square;
        const [a, b] = [pts[inner], pts[1 - inner]]; const far = Math.hypot(b[0] - a[0], b[1] - a[1]); const most = far / 2 + 2 * Math.max(w, h);
        if (dot >= 0 || far <= most * (1 + 1e-6)) return pts;
        const d = [(b[0] - a[0]) / far, (b[1] - a[1]) / far]; const back = (far - most) / (u[0] * d[0] + u[1] * d[1]);
        pts[1 - inner] = [b[0] - back * u[0], b[1] - back * u[1]]; return pts.concat([[a[0] + d[0] * most, a[1] + d[1] * most]]);
      };
      return walls.map((wall, i) => {
        const [a, b] = (wall && wall.pts) || [];
        const w = Number(wall && wall.width) / 2;
        if (wall && wall.still) return null;
        if (wall && wall.bow) {
          if (!(w > 0)) return null;
          const { center: c, radius: r, from, turn } = wall.bow; const sign = turn < 0 ? -1 : 1; const n = Math.max(2, Math.ceil(Math.abs(turn) / (Math.PI / 36) - 1e-3)); const [s, e] = cut[i];
          const [left, right] = [1, -1].map((side, k) => Array.from({ length: n + 1 }, (_x, m) => { const at = from + sign * (s[k] + (e[k] - s[k]) * m / n); const far = r - sign * side * w; return [c[0] + far * Math.cos(at), c[1] + far * Math.sin(at)]; }));
          return [s, e].reduce((ring, end) => wallEnds.clipped(ring, end.cut), left.concat(right.reverse(), [left[0]]));
        }
        const u = a && b ? unit([b[0] - a[0], b[1] - a[1]]) : null;
        if (!u || !(w > 0)) return null;
        const n = [-u[1] * w, u[0] * w];
        const back = [-u[0], -u[1]];
        const va = other(i, a); const vb = other(i, b); const l = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const ta = va ? null : tee(i, a, b); const tb = vb ? null : tee(i, b, a);
        const start = endOf(a, back, n, w, l, va, ta); const end = endOf(b, u, n, w, l, vb, tb); const ring = [start[0], end[0], end[1], start[1]];
        // Where it meets a curved one, or a straight one of the file (data/wall-ends).
        const run = (s, side) => [a[0] + u[0] * s + n[0] * side, a[1] + u[1] * s + n[1] * side];
        if (cut[i] && cut[i][0]) { ring[0] = run(cut[i][0][0], 1); ring[3] = run(cut[i][0][1], -1); }
        if (cut[i] && cut[i][1]) { ring[1] = run(cut[i][1][0], 1); ring[2] = run(cut[i][1][1], -1); }
        const tip = (k, own) => { const c = cut[i] && cut[i][k]; return c ? (c.tip ? [c.tip] : []) : own.slice(2); };
        return [0, 1].reduce((whole, k) => wallEnds.clipped(whole, cut[i] && cut[i][k] && cut[i][k].cut), [ring[0], ring[1], ...tip(1, end), ring[2], ring[3], ...tip(0, start), ring[0]]);
      });
    }

    /**
     * The tag of the n-th axis (from 0) of a direction, as the core numbers a rectangular grid: U axes A, B, … Z, AA, AB, …; V axes
     * 1, 2, …. @param {'u'|'v'} dir @param {number} n
     */
    function gridTag(dir, n) {
      if (dir === 'v') return String(n + 1);
      let out = ''; let i = n + 1;
      while (i > 0) { const r = (i - 1) % 26; out = String.fromCharCode(65 + r) + out; i = Math.floor((i - 1) / 26); }
      return out;
    }
    /** The arc from a to b through a point of it, as points; the two ends alone when they lie on a line. @param {number[]} a @param {number[]} p @param {number[]} b @returns {number[][]} */
    function arcThrough(a, p, b) {
      const [bx, by, cx, cy] = [p[0] - a[0], p[1] - a[1], b[0] - a[0], b[1] - a[1]]; const d = 2 * (bx * cy - by * cx);
      if (Math.abs(d) < 1e-9) return [a.slice(0, 2), b.slice(0, 2)];
      const b2 = bx * bx + by * by; const c2 = cx * cx + cy * cy;
      const c = [a[0] + (cy * b2 - by * c2) / d, a[1] + (bx * c2 - cx * b2) / d]; const at = (q) => Math.atan2(q[1] - c[1], q[0] - c[0]) * 180 / Math.PI;
      const from = d > 0 ? at(a) : at(b); const sweep = ((d > 0 ? at(b) : at(a)) - from + 720) % 360;
      const pts = arcPoints(c, Math.hypot(a[0] - c[0], a[1] - c[1]), from, from + sweep);
      return d > 0 ? pts : pts.reverse();
    }

    /**
     * A grid's axes as create_grid makes them (core 1.47.0), in its container's plane: a rectangular grid's x_count bays of x_spacing
     * along x (U axes A, B, … along y) and y_count bays along y (V axes 1, 2, … along x) with A1 at the origin; a radial one's
     * (catalogue 1.43.0) circles of its radii about its center (U axes A, B, … from the inside out, arcs from start_angle to
     * end_angle when given) and its lines at its angles (V axes 1, 2, …) from inner to outer (null: the center and the largest
     * radius); or the u_axes and v_axes given, straight or arcs; placed at origin and turned rotation degrees counter-clockwise. A
     * circular axis has its circle [cx, cy, r] there, its points sampled along it (arcPoints).
     * @param {{rectangular?: any, radial?: any, u_axes?: any[]|null, v_axes?: any[]|null, origin?: number[]|null, rotation?: number|null}} g
     * @returns {Array<{tag: string, dir: string, pts: number[][], circle?: number[]}>}
     */
    function gridAxes(g) {
      const r = g && g.rectangular; const rd = g && g.radial; const out = [];
      /** A circular axis about c of radius rr, from start to end degrees (null: a full circle). */
      const ring = (tag, dir, c, rr, start, end) => ({ tag, dir, pts: arcPoints(c, rr, start, end), circle: [c[0], c[1], rr] });
      if (r) {
        const xs = Number(r.x_spacing); const ys = Number(r.y_spacing); const xn = Number(r.x_count); const yn = Number(r.y_count);
        for (let i = 0; i <= xn; i++) out.push({ tag: gridTag('u', i), dir: 'u', pts: [[i * xs, 0], [i * xs, ys * yn]] });
        for (let j = 0; j <= yn; j++) out.push({ tag: gridTag('v', j), dir: 'v', pts: [[0, j * ys], [xs * xn, j * ys]] });
      } else if (rd && Array.isArray(rd.radii) && Array.isArray(rd.angles)) {
        const c = Array.isArray(rd.center) ? rd.center.slice(0, 2) : [0, 0];
        const radii = rd.radii.map(Number);
        const inner = Number(rd.inner) || 0; const outer = rd.outer === null || rd.outer === undefined ? Math.max(...radii) : Number(rd.outer);
        radii.forEach((x, i) => out.push(ring(gridTag('u', i), 'u', c, x, rd.start_angle, rd.end_angle)));
        rd.angles.map(Number).forEach((d, j) => {
          const u = [Math.cos(d * Math.PI / 180), Math.sin(d * Math.PI / 180)];
          out.push({ tag: gridTag('v', j), dir: 'v', pts: [[c[0] + inner * u[0], c[1] + inner * u[1]], [c[0] + outer * u[0], c[1] + outer * u[1]]] });
        });
      } else {
        for (const [dir, list] of [['u', g && g.u_axes], ['v', g && g.v_axes]]) {
          for (const x of list || []) {
            if (x && x.arc && Number(x.arc.radius) > 0) out.push(ring(String(x.tag), dir, Array.isArray(x.arc.center) ? x.arc.center.slice(0, 2) : [0, 0], Number(x.arc.radius), x.arc.start_angle, x.arc.end_angle));
            else if (x && x.start && x.end) out.push({ tag: String(x.tag), dir, pts: [x.start.slice(0, 2), x.end.slice(0, 2)] });
          }
        }
      }
      const o = (g && g.origin) || [0, 0]; const a = (Number(g && g.rotation) || 0) * Math.PI / 180; const c = Math.cos(a); const sn = Math.sin(a);
      const tidy = (v) => Math.round(v * 1e6) / 1e6;
      const place = (p) => [tidy(o[0] + c * p[0] - sn * p[1]), tidy(o[1] + sn * p[0] + c * p[1])];
      for (const x of out) {
        x.pts = x.pts.map(place);
        if (x.circle) x.circle = place(x.circle).concat([x.circle[2]]);
      }
      return out;
    }

    return { KINDS, RANK, EXT_MAX, ARC_STEP, ARC_SAG, pieces, segmentsOf, arcPoints, arcThrough, guidePiece, lineNear, candidates, near, bands, gridTag, gridAxes };
  });
})();
