// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * Markings painted on a road (core 1.110.0's create_surface_feature): the flat faces of a line along an alignment, whole or in dashes
 * with gaps, or of an area drawn, each corner at the height of the surface it lies on (`height`, data/road-masses groundOf over the
 * element's own triangles). A stripe is divided where the line bends or the surface curves, so that no face lies more than a few
 * millimetres from either, and a piece whose four corners are not in one plane becomes two triangles. Where the surface does not reach,
 * nothing is guessed: the answer says where. A hole in the surface, such as one for a chamber, is left unpainted (P-2173): what is
 * painted is cut at its edge. `follow` carries a marking's faces over to a line that was changed. Pure functions; metres in the project's
 * coordinates.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/road-marking', ['data/site-drape', 'data/mesh-model'], (drape, meshModel) => {
    /** How far a face may lie from the line and the surface, how much four corners may leave their plane, and the longest and the shortest piece. */
    const NEAR = 0.005; const FLAT = 0.0008; const LONG = 10; const SHORT = 0.2;
    /** How far from an end of what is painted the surface may begin: a road made along the whole line ends within its own rounding of it (G748). */ const EDGE = 0.02;
    /** The kinds of IfcSurfaceFeature the app offers: along a line, and for an area drawn. */
    const KINDS = { line: ['LINEMARKING', 'RUMBLESTRIP', 'HATCHMARKING', 'PAVEMENTSURFACEMARKING'], drawn: ['SYMBOLMARKING', 'HATCHMARKING', 'PAVEMENTSURFACEMARKING', 'TRANSVERSERUMBLESTRIP', 'NONSKIDSURFACING'] };
    /** The kinds that Pset_RoadMarkingCommon is for. */
    const PAINTED = ['LINEMARKING', 'HATCHMARKING', 'PAVEMENTSURFACEMARKING', 'SYMBOLMARKING'];
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e5) / 1e5 + 0;
    const point = (/** @type {number[]} */ p) => p.map(tidy);
    const minus = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const size = (/** @type {number[]} */ a) => Math.hypot(a[0], a[1], a[2]);
    /** How far p lies from the plane through a, b and c. @param {number[]} a @param {number[]} b @param {number[]} c @param {number[]} p */
    function off(a, b, c, p) { const n = cross(minus(b, a), minus(c, a)); const l = size(n); const d = minus(p, a); return l < 1e-12 ? 0 : Math.abs(n[0] * d[0] + n[1] * d[1] + n[2] * d[2]) / l; }
    /** A face's area. @param {number[][]} f */
    function areaOf(f) { const n = [0, 0, 0]; for (let i = 1; i + 1 < f.length; i++) { const c = cross(minus(f[i], f[0]), minus(f[i + 1], f[0])); for (let k = 0; k < 3; k++) n[k] += c[k] / 2; } return size(n); }

    /**
     * The stretches painted between two distances: the whole, or dashes with gaps, the last one cut where the stretch ends.
     * @param {number} from @param {number} to @param {number|null} dash @param {number|null} gap @returns {number[][]}
     */
    function stretches(from, to, dash, gap) {
      if (!dash || !gap) return [[from, to]];
      const out = [];
      for (let i = 0, a = from; a < to - 1e-6; a = from + ++i * (dash + gap)) out.push([a, Math.min(to, a + dash)]);
      return out.filter(([a, b]) => b - a >= 0.01);
    }

    /**
     * The faces of a line painted along an alignment.
     * @param {any} line data/alignment's line
     * @param {{from: number, to: number, width: number, dash: number|null, gap: number|null, left: (d: number) => number, stops?: number[]}} o left: how far to the
     *   left of the line its middle lies at a distance (a negative number to the right); stops: distances where that changes at once
     * @param {(x: number, y: number) => number|null} height @param {number} [most] the most faces @param {any} [ground] groundFrom's, so that a hole in the surface is left unpainted
     * @returns {{faces: number[][][], length: number, area: number, parts: number}|{error: string, at?: number}}
     */
    function alongLine(line, o, height, most = 5000, ground = null) {
      /** A place across the line, on the surface; its distance is thrown where the surface does not reach. @param {number} d @param {number} side */
      const ends = [Math.max(0, o.from), Math.min(line.length, o.to)]; const over = ground ? ground.height : height;
      const at = (d, side) => {
        const p = line.at(d); const [a, b] = [line.at(Math.max(0, d - 0.01)), line.at(Math.min(line.length, d + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; const w = o.left(d) + side * o.width / 2;
        const [x, y] = [p.x - (b.y - a.y) / l * w, p.y + (b.x - a.x) / l * w]; let z = over(x, y);
        // At an end the height is that of the surface just inside it.
        const inward = z !== null ? 0 : d - ends[0] < EDGE ? EDGE : ends[1] - d < EDGE ? -EDGE : 0; if (inward) z = over(x + (b.x - a.x) / l * inward, y + (b.y - a.y) / l * inward);
        if (z === null) throw Object.assign(new Error('outside'), { at: d });
        return [x, y, z];
      };
      const faces = /** @type {number[][][]} */ ([]); let length = 0; let area = 0; let bare = 0;
      const lay = (/** @type {number[][]} */ f) => { if (faces.length >= most) throw Object.assign(new Error('many'), { many: true }); const q = f.map(point); area += areaOf(q); faces.push(q); };
      const put = (/** @type {number[][]} */ f) => { const cut = ground ? ground.cut([f.map((p) => [p[0], p[1]])]) : null; if (!cut) { lay(f); return; } const had = area; cut.forEach(lay); bare += areaOf(f) - (area - had); };
      /** One piece, divided while its middle lies away from the straight way between its ends. @param {number} a @param {number} b @param {number[][]} A right and left at a @param {number[][]} B at b */
      const piece = (a, b, A, B) => {
        const m = (a + b) / 2; const M = [at(m, -1), at(m, 1)];
        const bent = [0, 1].some((k) => size(minus(M[k], A[k].map((v, i) => (v + B[k][i]) / 2))) > NEAR);
        if ((bent && b - a > SHORT) || b - a > LONG) { piece(a, m, A, M); piece(m, b, M, B); return; }
        if (off(A[0], B[0], B[1], A[1]) > FLAT) { put([A[0], B[0], B[1]]); put([A[0], B[1], A[1]]); } else put([A[0], B[0], B[1], A[1]]);
      };
      const parts = stretches(Math.max(0, o.from), Math.min(line.length, o.to), o.dash, o.gap);
      try {
        for (const [a, b] of parts) {
          const cuts = [a, ...(o.stops || []).filter((d) => d > a + 0.01 && d < b - 0.01).sort((x, y) => x - y), b];
          for (let i = 1; i < cuts.length; i++) { const [c, d] = [cuts[i - 1], cuts[i]]; piece(c, d, [at(c, -1), at(c, 1)], [at(d, -1), at(d, 1)]); }
          length += b - a;
        }
      } catch (err) {
        const e = /** @type {any} */ (err);
        if (e && e.many) return { error: 'many' };
        if (e && e.at !== undefined) return { error: 'outside', at: tidy(e.at) };
        throw err;
      }
      return faces.length ? { faces, length: tidy(Math.max(0.01, length - bare / o.width)), area, parts: parts.length } : { error: 'none' };
    }

    /**
     * An element's surface to paint on, with its holes: the loops within its edge that no triangle covers.
     * @param {{points: ArrayLike<number>, triangles: ArrayLike<number>}} mesh @param {(x: number, y: number) => number|null} height
     * @returns {{holes: number[][][], height: (x: number, y: number) => number|null, cut: (rings: number[][][]) => number[][][]|null, lay: (polygons: number[][][][], most?: number) => ReturnType<typeof inRing>}}
     *   height: over a hole that of the surface as if it went on; cut: the pieces of a polygon that lie on the surface, null where there is no hole near it
     */
    function groundFrom(mesh, height) {
      const top = topOf(mesh, height); const real = drape.surfaceOf({ points: top.points, triangles: top.triangles }); const holes = holesOf(real.tris);
      const fills = /** @type {number[][][]} */ ([]); for (const r of holes) { const idx = meshModel.triangulate([r.map((p) => [p[0], p[1], 0])]); for (let i = 0; i + 2 < idx.length; i += 3) fills.push([r[idx[i]], r[idx[i + 1]], r[idx[i + 2]]]); }
      const fill = holes.length ? drape.surfaceOf({ points: fills.flat(), triangles: fills.map((_f, i) => [i * 3, i * 3 + 1, i * 3 + 2]) }) : null;
      const bounds = (/** @type {number[][]} */ r) => [Math.min(...r.map((p) => p[0])), Math.min(...r.map((p) => p[1])), Math.max(...r.map((p) => p[0])), Math.max(...r.map((p) => p[1]))]; const boxes = holes.map(bounds);
      const near = (/** @type {number[][]} */ r) => { const b = bounds(r); return boxes.some((h) => h[0] < b[2] && b[0] < h[2] && h[1] < b[3] && b[1] < h[3]); };
      const over = (/** @type {number} */ x, /** @type {number} */ y) => { const z = height(x, y); return z === null && fill ? fill.heightAt(x, y) : z; };
      const pieces = (/** @type {any} */ surface, /** @type {number[][][]} */ rings, /** @type {number} */ most) => { const laid = drape.drape(surface, [rings], 0, { points: most * 3, triangles: most }); return laid ? laid.triangles.map((/** @type {number[]} */ t) => t.map((i) => laid.points[i])) : []; };
      const cut = (/** @type {number[][][]} */ rings, most = 5000) => (fill && near(rings[0]) ? pieces(real, rings, most).filter((/** @type {number[][]} */ f) => areaOf(f) > 1e-5) : null);
      /** What the surface's whole millimetres may take from a narrow piece. @param {number[][]} r */
      const slack = (r) => 0.001 * r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + Math.hypot(q[0] - p[0], q[1] - p[1]); }, 0);
      /** @param {number[][][][]} polygons each an outer ring and its holes */
      function lay(polygons, most = 5000) {
        const faces = /** @type {number[][][]} */ ([]); let whole = 0;
        try {
          for (const rings of polygons) {
            const wide = rings.reduce((s, r, i) => s + (i ? -1 : 1) * Math.abs(flatArea(r)), 0); if (rings[0].length < 3 || wide < 1e-4) return { error: 'none' };
            const outer = flatArea(rings[0]) < 0 ? rings[0].slice().reverse() : rings[0]; const up = /** @type {number[][]} */ (outer.map(([x, y]) => [x, y, over(x, y)])); if (up.some((p) => p[2] === null)) return { error: 'outside' };
            const got = pieces(real, rings, most); const share = (/** @type {number[][][]} */ list) => list.reduce((s, f) => s + Math.abs(flatArea(f)), 0); const holed = !!fill && near(outer);
            if (share(got) + (holed ? share(pieces(fill, rings, most)) : 0) < wide * 0.98 - slack(outer)) return { error: 'outside' };
            whole += wide; faces.push(...(rings.length === 1 && !holed && flat(up, got) ? [up.map(point)] : got.filter((/** @type {number[][]} */ f) => areaOf(f) > 1e-5))); if (faces.length > most) return { error: 'many' };
          }
        } catch (err) { if (/** @type {any} */ (err).over) return { error: 'many' }; throw err; }
        return faces.length && whole ? { faces, length: null, area: faces.reduce((s, f) => s + areaOf(f), 0), parts: polygons.length } : { error: 'none' };
      }
      return { holes, height: over, cut, lay };
    }
    /** A ring's area seen from above, negative when it goes clockwise. @param {number[][]} r */
    const flatArea = (r) => { const [x, y] = r[0]; return r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + (p[0] - x) * (q[1] - y) - (q[0] - x) * (p[1] - y); }, 0) / 2; };
    /** Whether every corner of a ring and of the pieces it was cut into lies in one plane. @param {number[][]} face @param {number[][][]} pieces */
    function flat(face, pieces) {
      const n = [0, 0, 0]; face.forEach((p, i) => { const c = cross(minus(p, face[0]), minus(face[(i + 1) % face.length], face[0])); for (let k = 0; k < 3; k++) n[k] += c[k]; });
      const l = size(n); const away = (/** @type {number[]} */ p) => Math.abs(minus(p, face[0]).reduce((s, v, k) => s + v * n[k], 0)) / l;
      return face.every((p) => away(p) < FLAT) && pieces.every((f) => f.every((p) => away(p) < NEAR));
    }
    /** The loops of edges with a triangle on one side only that go clockwise: the holes. @param {number[][][]} tris counter-clockwise */
    function holesOf(tris) {
      const key = (/** @type {number[]} */ p) => Math.round(p[0] * 1000) + ',' + Math.round(p[1] * 1000); const edges = /** @type {Map<string, number[][]>} */ (new Map());
      for (const t of tris) for (let i = 0; i < 3; i++) { const [a, b] = [t[i], t[(i + 1) % 3]]; const [p, q] = [key(a), key(b)]; if (p === q) continue; if (edges.has(q + '|' + p)) edges.delete(q + '|' + p); else edges.set(p + '|' + q, [a, b]); }
      const from = /** @type {Map<string, number[][][]>} */ (new Map()); for (const e of edges.values()) { const k = key(e[0]); const had = from.get(k); if (had) had.push(e); else from.set(k, [e]); }
      const out = /** @type {number[][][]} */ ([]);
      for (const list of from.values()) while (list.length) {
        const ring = /** @type {number[][]} */ ([]); let e = /** @type {number[][]|undefined} */ (list.pop()); const start = key(/** @type {number[][]} */ (e)[0]);
        while (e) { ring.push(e[0]); const k = key(e[1]); if (k === start) break; const next = from.get(k); e = next ? next.pop() : undefined; }
        if (e && ring.length > 2 && flatArea(ring) < -1e-3) out.push(ring.slice().reverse());
      }
      return out;
    }

    /** How a line lies in plan at a distance, with its height. @param {any} line @param {number} d */
    const frame = (line, d) => { const p = line.at(d); const [a, b] = [line.at(Math.max(0, d - 0.01)), line.at(Math.min(line.length, d + 0.01))]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: p.x, y: p.y, z: p.z || 0, ux: (b.x - a.x) / l, uy: (b.y - a.y) / l }; };
    /** What reads where a point lies by a line: the distance along it, how far to its left and how high over it. @param {any} was data/alignment's line @returns {(q: number[]) => number[]} */
    function placer(was) {
      const seen = /** @type {Map<string, number[]>} */ (new Map()); let hint = /** @type {number|null} */ (null);
      return (q) => {
        const key = q.join(','); const had = seen.get(key); if (had) return had;
        const settle = (/** @type {number} */ d) => { for (let i = 0; i < 12; i++) { const f = frame(was, d); const by = (q[0] - f.x) * f.ux + (q[1] - f.y) * f.uy; const to = Math.min(was.length, Math.max(0, d + by)); if (Math.abs(to - d) < 1e-7) return { d: to, f, by }; d = to; } return null; };
        const gap = (/** @type {number} */ d) => { const p = was.at(d); return Math.hypot(p.x - q[0], p.y - q[1]); };
        let got = hint === null ? null : settle(hint);
        if (!got || Math.abs(got.by) > 1e-3) { let best = 0; let least = Infinity; const step = Math.max(0.5, was.length / 2000); for (let d = 0; d <= was.length + step; d += step) { const at = Math.min(d, was.length); const g = gap(at); if (g < least) { least = g; best = at; } } got = settle(best) || { d: best, f: frame(was, best), by: 0 }; }
        hint = got.d; const f = got.f; const out = [got.d, (q[1] - f.y) * f.ux - (q[0] - f.x) * f.uy, q[2] - f.z]; seen.set(key, out); return out;
      };
    }
    /** The two parts of a convex piece on each side of a value of one of its measures. @param {number[][]} f @param {number} k @param {number} v */
    function halves(f, k, v) {
      const [one, two] = [/** @type {number[][]} */ ([]), /** @type {number[][]} */ ([])];
      f.forEach((p, i) => { const q = f[(i + 1) % f.length]; if (p[k] <= v) one.push(p); if (p[k] >= v) two.push(p); if ((p[k] - v) * (q[k] - v) < 0) { const r = (v - p[k]) / (q[k] - p[k]); const m = p.map((x, j) => x + (q[j] - x) * r); one.push(m); two.push(m); } });
      return [one, two].filter((x) => x.length > 2);
    }

    /**
     * A marking's faces carried over from a line to what the line has become: each corner keeps its distance along the line, how far beside it it lies
     * and its height over it, as what is swept along the line does. What is long is divided anew where the new line bends; a symbol (`rigid`) is moved and
     * turned whole, by its middle. @param {number[][][]} faces @param {any} was data/alignment's line before @param {any} now and after @param {boolean} [rigid] @param {number} [most]
     * @param {(p: number[]) => number[]} [shift] where a place [distance, left, height] by the old line lies by the new, when the road's widths or crossfalls changed too
     * @returns {{faces: number[][][], area: number}|{error: string, at?: number}} beyond: the line has become shorter than where the marking lies
     */
    function follow(faces, was, now, rigid = false, most = 5000, shift = undefined) {
      const read = placer(was); const over = shift || ((/** @type {number[]} */ p) => p);
      const put = (/** @type {number[]} */ q) => { const p = over(q); if (p[0] > now.length + 1e-3) throw Object.assign(new Error('beyond'), { at: p[0] }); const f = frame(now, p[0]); return [f.x - f.uy * p[1], f.y + f.ux * p[1], f.z + p[2]]; };
      const out = /** @type {number[][][]} */ ([]);
      const add = (/** @type {number[][]} */ f) => {
        if (out.length >= most) throw Object.assign(new Error('many'), { many: true }); const q = f.map(point);
        if (q.length === 3 || flat(q, [])) { if (areaOf(q) > 1e-5) out.push(q); return; }
        for (let i = 1; i + 1 < q.length; i++) { const t = [q[0], q[i], q[i + 1]]; if (areaOf(t) > 1e-5) out.push(t); }
      };
      const middle = (/** @type {number[]} */ a, /** @type {number[]} */ b, k = 0.5) => a.map((v, i) => v + (b[i] - v) * k);
      /** A convex piece in distance, left and height, divided across the line while an edge would lie away from where its middle belongs. @param {number[][]} f */
      const piece = (f) => {
        const far = f.map((p) => p[0]); const [low, high] = [Math.min(...far), Math.max(...far)]; const at = f.map(put);
        if (high - low > SHORT && f.some((p, i) => { const j = (i + 1) % f.length; return size(minus(put(middle(p, f[j])), middle(at[i], at[j]))) > NEAR; })) {
          halves(f, 0, (low + high) / 2).forEach(piece); return;
        }
        add(at);
      };
      try {
        if (rigid) {
          const all = faces.flat(); const mid = [0, 1, 2].map((k) => all.reduce((s, p) => s + p[k], 0) / all.length); const m = read(mid); const [f, g] = [frame(was, m[0]), frame(now, Math.min(m[0], now.length))]; if (m[0] > now.length + 1e-3) return { error: 'beyond', at: m[0] };
          const o = put(m); const on = over(m); const [c, s] = [f.ux * g.ux + f.uy * g.uy, f.ux * g.uy - f.uy * g.ux];
          for (const face of faces) add(face.map((p) => { const d = read(p); const [x, y] = [p[0] - mid[0], p[1] - mid[1]]; return [o[0] + x * c - y * s, o[1] + x * s + y * c, frame(now, Math.min(d[0], now.length)).z + (shift ? shift([d[0], d[1], d[2], on[1] - m[1]])[2] : d[2])]; }));
        } else for (const face of faces) { const f = face.map(read); (shift ? halves(f, 1, 0) : [f]).forEach(piece); }
      } catch (err) { const e = /** @type {any} */ (err); if (e && e.many) return { error: 'many' }; if (e && e.at !== undefined) return { error: 'beyond', at: tidy(e.at) }; throw err; }
      return out.length ? { faces: out, area: out.reduce((s, f) => s + areaOf(f), 0) } : { error: 'none' };
    }

    /**
     * The faces of an area drawn: one when it lies flat on the surface, else cut by the surface's own triangles.
     * @param {number[][]} ring its corners [x, y] @param {(x: number, y: number) => number|null} height @param {{points: ArrayLike<number>, triangles: ArrayLike<number>}} mesh the
     *   element's triangles @param {number} [most] @returns {{faces: number[][][], length: null, area: number, parts: number}|{error: string}}
     */
    const inRing = (ring, height, mesh, most = 5000) => groundFrom(mesh, height).lay([[ring]], most);
    /** The triangles of a mesh that are seen from above. @param {{points: ArrayLike<number>, triangles: ArrayLike<number>}} mesh @param {(x: number, y: number) => number|null} height */
    function topOf(mesh, height) {
      const p = mesh.points; const t = mesh.triangles; const at = (/** @type {number} */ i) => [p[t[i] * 3], p[t[i] * 3 + 1], p[t[i] * 3 + 2]]; const points = []; const triangles = [];
      for (let i = 0; i < t.length; i += 3) {
        const f = [at(i), at(i + 1), at(i + 2)]; const m = [0, 1, 2].map((k) => (f[0][k] + f[1][k] + f[2][k]) / 3); const z = height(m[0], m[1]);
        if (z === null || Math.abs(z - m[2]) > 1e-4) continue;
        triangles.push([points.length, points.length + 1, points.length + 2]); points.push(...f);
      }
      return { points, triangles };
    }
    /** Corners three by three, as a view gives an element's triangles, as a mesh. @param {ArrayLike<number>} corners */
    const meshOf = (corners) => ({ points: corners, triangles: Array.from({ length: Math.floor(corners.length / 3) }, (_x, i) => i) });

    /**
     * The outer edges of faces that lie side by side, as closed rings: a marking laid over a surface's triangles is drawn by its outline and not by every piece.
     * @param {number[][][]} faces @returns {number[][][]}
     */
    function edgesOf(faces) {
      const key = (/** @type {number[]} */ p) => `${Math.round(p[0] * 1000)},${Math.round(p[1] * 1000)}`; const open = /** @type {Map<string, Map<string, number[]>>} */ (new Map());
      for (const f of faces) {
        const ring = flatArea(f) < 0 ? f.slice().reverse() : f;
        ring.forEach((a, i) => { const [ka, kb] = [key(a), key(ring[(i + 1) % ring.length])]; if (ka === kb) return; const back = open.get(kb); if (back && back.delete(ka)) { if (!back.size) open.delete(kb); return; } (open.get(ka) || /** @type {any} */ (open.set(ka, new Map()).get(ka))).set(kb, a); });
      }
      const rings = [];
      for (const [first] of open) {
        while (open.has(first)) {
          const ring = []; let at = first;
          for (let ways = open.get(at); ways; ways = at === first ? undefined : open.get(at)) { const [[to, p]] = ways; ways.delete(to); if (!ways.size) open.delete(at); ring.push(p); at = to; }
          if (ring.length > 2) rings.push(ring);
        }
      }
      return rings;
    }
    return { KINDS, PAINTED, edgesOf, stretches, alongLine, inRing, groundFrom, follow, placer, frame, meshOf, areaOf };
  });
})();
