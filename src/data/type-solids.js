// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form of a type as outlines on planes of their own, extruded or turned about an axis, with what is cut out of them (P-2639, P-2642; the
 * core's type_solids and set_type_solids): the flat faces of the bodies, on which an outline may be drawn, and the picture of them seen at an
 * angle. A body is {keep, ifc_class, outline, holes, point, x_axis, z_axis, depth, or axis and angle, cuts}, in metres, degrees and the type's own
 * coordinates; outline is null for one of another kind, which can only stay or go. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-solids', ['data/arc-outline'], (arcs) => {
    /** @typedef {{keep?: number|null, ifc_class?: string, outline: number[][]|null, holes?: number[][][]|null, point: number[], x_axis: number[], z_axis: number[], depth: number|null, axis?: number[][]|null, angle?: number|null, cuts?: Body[]|null, drawn?: boolean, deep?: boolean, spun?: boolean, cut?: boolean, edge?: {as: string, size: number, at: string}|null}} Body edge: how the edges between its sides and its ends are cut, as radius or bevel */
    /** @typedef {{key: string, side: string, n: number, point: number[], x_axis: number[], z_axis: number[], guide: number[][], width: number, height: number}} Face */
    const tidy = (/** @type {number} */ v) => Math.round(v * 1e9) / 1e9 + 0;
    const cross = (/** @type {number[]} */ a, /** @type {number[]} */ b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const dot = (/** @type {number[]} */ a, /** @type {number[]} */ b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const unit = (/** @type {number[]} */ a) => { const l = Math.hypot(...a) || 1; return a.map((v) => tidy(v / l)); };
    const area = (/** @type {number[][]} */ ring) => ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
    const boxOf = (/** @type {number[][]} */ pts) => [0, 1].map((k) => [Math.min(...pts.map((p) => p[k])), Math.max(...pts.map((p) => p[k]))]);

    /** A place in a body's plane, z along its extrusion, in the type's coordinates. @param {Body|Face} b @returns {(x: number, y: number, z: number) => number[]} */
    function placed(b) { const { x_axis: x, z_axis: z, point } = b; const y = cross(z, x); return (u, v, w) => point.map((p, k) => tidy(p + x[k] * u + y[k] * v + z[k] * w)); }
    /** A direction in a body's plane, in the type's coordinates. @param {Body} b @param {number} u @param {number} v */
    const along = (b, u, v) => { const y = cross(b.z_axis, b.x_axis); return unit(b.x_axis.map((c, k) => c * u + y[k] * v)); };
    /** Its outlines in straight pieces, the outer one counter-clockwise and the holes the other way. `flat` says which side of each corner is straight. @param {Body} b */
    const rings = (b) => [/** @type {number[][]} */ (b.outline)].concat(b.holes || []).map((ring, i) => {
      const pts = ring.flatMap((p, k) => { const q = ring[(k + 1) % ring.length]; return arcs.isArc(p) ? arcs.points(p, p.slice(2), q).slice(0, -1).map((/** @type {number[]} */ c) => ({ p: c, flat: false })) : [{ p: p.slice(0, 2), flat: true }]; });
      if ((area(pts.map((x) => x.p)) > 0) === (i === 0)) return pts;
      // The other way round: a side is named by the corner it starts from, which then is its other end.
      return pts.map((_x, k) => ({ p: pts[(pts.length - k) % pts.length].p, flat: pts[(2 * pts.length - k - 1) % pts.length].flat }));
    });

    /** The least angle between the pieces a turned body is drawn in, in degrees. */ const STEP = 15;
    /** Whether a body is drawn by its outline. @param {Body} b */ const drawable = (b) => !!b.outline && (!!b.axis || Number(b.depth) > 0);
    /** @param {Body} b @returns {number[]} the angles a turned body is drawn at, in radians */
    const angles = (b) => { const all = Number(b.angle) || 360; const n = Math.max(2, Math.ceil(all / STEP)); return Array.from({ length: n + 1 }, (_x, i) => all * i / n * Math.PI / 180); };
    /**
     * A body turned about its axis: `at` a corner of its outline at an angle, `way` a direction in its plane at an angle, both in the type's coordinates, `off` how
     * far a corner is from the axis, to its left. @param {Body} b
     */
    function turned(b) {
      const [a, to] = /** @type {number[][]} */ (b.axis); const d = unit([to[0] - a[0], to[1] - a[1]]); const e = [0 - d[1], d[0]]; const put = placed(b); const y = cross(b.z_axis, b.x_axis);
      const off = (/** @type {number[]} */ p) => (p[0] - a[0]) * e[0] + (p[1] - a[1]) * e[1]; const parts = (/** @type {number} */ s, /** @type {number} */ r, /** @type {number} */ t) => [d[0] * s + e[0] * r * Math.cos(t), d[1] * s + e[1] * r * Math.cos(t), r * Math.sin(t)];
      return { d, off, at: (/** @type {number[]} */ p, /** @type {number} */ t) => { const [u, v, w] = parts((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1], off(p), t); return put(a[0] + u, a[1] + v, w); },
        way: (/** @type {number[]} */ n, /** @type {number} */ t) => { const [u, v, w] = parts(n[0] * d[0] + n[1] * d[1], n[0] * e[0] + n[1] * e[1], t); return unit(b.x_axis.map((c, k) => c * u + y[k] * v + b.z_axis[k] * w)); } };
    }
    /**
     * The flat parts of a turned body, each with the normal out of it: where the turning begins and ends when it does not go all the way round, and what each
     * side of the outline that is square to the axis sweeps. @param {Body} b @returns {Array<{side: string, n: number, z: number[], rings: number[][][]}>}
     */
    function flats(b) {
      const t = turned(b); const own = rings(b); const all = angles(b); const last = all[all.length - 1]; const open = last < 2 * Math.PI - 1e-9; const out = /** @type {any[]} */ ([]);
      if (open) {
        const left = own[0].reduce((sum, { p }) => sum + t.off(p), 0) < 0 ? -1 : 1; const on = (/** @type {number} */ a) => own.map((r) => r.map(({ p }) => t.at(p, a))); const e = [0 - t.d[1], t.d[0]]; const go = (/** @type {number} */ a, /** @type {number} */ s) => t.way(e, a + Math.PI / 2).map((v) => tidy(v * left * s));
        out.push({ side: 'first', n: 0, z: go(0, -1), rings: on(0) }, { side: 'last', n: 0, z: go(last, 1), rings: on(last) });
      }
      let n = 0;
      own[0].forEach(({ p, flat }, i) => {
        const q = own[0][(i + 1) % own[0].length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!flat || l < 1e-6) return; n++; if (Math.abs((q[0] - p[0]) * t.d[0] + (q[1] - p[1]) * t.d[1]) > 1e-6 * l) return;
        const [near, far] = Math.abs(t.off(p)) < Math.abs(t.off(q)) ? [p, q] : [q, p]; const hole = Math.abs(t.off(near)) > 1e-6; const arc = (/** @type {number[]} */ c) => all.map((a) => t.at(c, a)); const outer = arc(far); const inner = hole ? arc(near).reverse() : [t.at(near, 0)];
        out.push({ side: 'side', n, z: t.way([(q[1] - p[1]) / l, (p[0] - q[0]) / l], 0), rings: open ? [outer.concat(inner)] : [outer.slice(1)].concat(hole ? [inner.slice(1)] : []) });
      });
      return out;
    }

    /** The three planes through the origin, on which the first body of a type is drawn. @type {Face[]} */
    const PLANES = [['floor', [1, 0, 0], [0, 0, 1]], ['front', [1, 0, 0], [0, -1, 0]], ['right', [0, 1, 0], [1, 0, 0]]].map(([side, x, z]) => /** @type {any} */ ({ key: 'plane:' + side, side: /** @type {string} */ (side), n: 0, point: [0, 0, 0], x_axis: x, z_axis: z, guide: [], width: 0, height: 0 }));

    /**
     * The flat faces of a body, seen from outside it: the end of the extrusion, its beginning, and a side for each straight stretch of the outline. A
     * face's own origin is its middle, and `guide` is its outline there. @param {Body} b @param {number|string} id the body's name in the keys @returns {Face[]}
     */
    function faces(b, id) {
      if (!drawable(b)) return [];
      if (b.axis) return flats(b).map(({ side, n, z, rings: [ring] }) => {
        const x = Math.abs(z[2]) > 0.99 ? unit([1 - z[0] * z[0], 0 - z[0] * z[1], 0 - z[0] * z[2]]) : unit(cross([0, 0, 1], z)); const y = cross(z, x); const flat = ring.map((p) => [dot(p, x), dot(p, y)]); const [[x0, x1], [y0, y1]] = boxOf(flat); const [mx, my, mz] = [(x0 + x1) / 2, (y0 + y1) / 2, dot(ring[0], z)];
        return { key: `${id}:${side}${n || ''}`, side, n, point: x.map((v, k) => tidy(v * mx + y[k] * my + z[k] * mz)), x_axis: x, z_axis: z, guide: flat.map((p) => [tidy(p[0] - mx), tidy(p[1] - my)]), width: tidy(x1 - x0), height: tidy(y1 - y0) };
      });
      const depth = Number(b.depth); const all = rings(b)[0]; const [[x0, x1], [y0, y1]] = boxOf(all.map((s) => s.p)); const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2; const at = placed(b); const back = b.z_axis.map((v) => 0 - v);
      const face = (/** @type {string} */ side, /** @type {number} */ n, /** @type {number[]} */ point, /** @type {number[]} */ x, /** @type {number[]} */ z, /** @type {number[][]} */ guide, /** @type {number} */ width, /** @type {number} */ height) => ({ key: `${id}:${side}${n || ''}`, side, n, point, x_axis: x, z_axis: z, guide, width: tidy(width), height: tidy(height) });
      const out = [face('end', 0, at(mx, my, depth), b.x_axis, b.z_axis, all.map(({ p }) => [tidy(p[0] - mx), tidy(p[1] - my)]), x1 - x0, y1 - y0),
        face('start', 0, at(mx, my, 0), b.x_axis.map((v) => 0 - v), back, all.map(({ p }) => [tidy(mx - p[0]), tidy(p[1] - my)]), x1 - x0, y1 - y0)];
      let n = 0;
      all.forEach(({ p, flat }, i) => {
        const q = all[(i + 1) % all.length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!flat || l < 1e-6) return;
        const [u, v] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const w = l / 2; const d = depth / 2;
        out.push(face('side', ++n, at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, d), along(b, u, v), along(b, v, 0 - u), [[-w, -d], [w, -d], [w, d], [-w, d]], l, depth));
      });
      return out;
    }

    /** What it measures: along its plane's two axes and its depth, null when it is turned. @param {Body} b @returns {Array<number|null>|null} */
    function sizeOf(b) { if (!b.outline) return null; const [[x0, x1], [y0, y1]] = boxOf(rings(b)[0].map((s) => s.p)); return [tidy(x1 - x0), tidy(y1 - y0), b.depth]; }

    /** A body drawn on a face and extruded out from it. @param {Face} face @param {number[][]} outline @param {number[][][]} holes @param {number} depth @returns {Body} */
    const drawnOn = (face, outline, holes, depth) => ({ keep: null, ifc_class: 'IfcExtrudedAreaSolid', outline, holes, point: face.point, x_axis: face.x_axis, z_axis: face.z_axis, depth, drawn: true });

    /**
     * An axis beside an outline (P-2642): along the left, right, lower or upper edge of the box round it, `gap` metres outside it. It points so that the turning starts
     * out of the plane the way an extrusion does. @param {number[][]} outline @param {string} side @param {number} gap @returns {number[][]}
     */
    function axisBeside(outline, side, gap) {
      const [[x0, x1], [y0, y1]] = boxOf(arcs.chords(outline)); const [l, r, b, a] = [x0 - gap, x1 + gap, y0 - gap, y1 + gap];
      return (side === 'left' ? [[l, y1], [l, y0]] : side === 'right' ? [[r, y0], [r, y1]] : side === 'below' ? [[x0, b], [x1, b]] : [[x1, a], [x0, a]]).map((p) => p.map(tidy));
    }
    /** Which edge a body's axis runs beside and how far from it, null for another. @param {Body} b @returns {{side: string, gap: number}|null} */
    function besideOf(b) {
      const [p, q] = b.axis || []; if (!q || !b.outline) return null; const [[x0, x1], [y0, y1]] = boxOf(arcs.chords(b.outline)); const up = Math.abs(p[0] - q[0]) < 1e-6; if (!up && Math.abs(p[1] - q[1]) > 1e-6) return null;
      const [side, gap] = up ? (p[0] < (x0 + x1) / 2 ? ['left', x0 - p[0]] : ['right', p[0] - x1]) : (p[1] < (y0 + y1) / 2 ? ['below', y0 - p[1]] : ['above', p[1] - y1]); const turns = up ? q[1] - p[1] : q[0] - p[0];
      return Number(gap) > -1e-6 && (turns > 0) === (side === 'right' || side === 'below') ? { side: String(side), gap: Math.max(0, tidy(Number(gap))) } : null;
    }
    /** What is cut out from a face into the body, by an outline drawn on the face. @param {Face} face @param {number[][]} outline @param {number[][][]} holes @param {number} depth @returns {any} */
    const pocket = (face, outline, holes, depth) => { const over = (/** @type {number[][]} */ r) => arcs.mapped(r, (/** @type {number[]} */ p) => [tidy(0 - p[0]), p[1]]); return { outline: over(outline), holes: holes.map(over), point: face.point, x_axis: face.x_axis.map((v) => 0 - v), z_axis: face.z_axis.map((v) => 0 - v), depth }; };

    /**
     * The bodies seen from the front left and above, `turn` quarters round, or from below: what is towards the eye, the farthest first, in a
     * picture `size` wide and three quarters as high. @param {Body[]} bodies @param {number} turn @param {boolean} below @param {number} size
     * @returns {{shapes: Array<{body: number, key: string|null, rings: number[][][], cut?: boolean}>, origin: number[]}} cut: where something is cut out
     */
    function picture(bodies, turn, below, size) {
      const a = turn * Math.PI / 2; const [c, s] = [Math.cos(a), Math.sin(a)]; const eye = unit([-0.5 * c + 0.8 * s, -0.5 * s - 0.8 * c, below ? -0.55 : 0.55]);
      const right = unit(cross([0, 0, 1], eye)); const up = cross(eye, right); const shapes = /** @type {any[]} */ ([]);
      const see = (/** @type {number[]} */ p) => [dot(p, right), 0 - dot(p, up)]; const far = (/** @type {number[][]} */ pts) => pts.reduce((sum, p) => sum + dot(p, eye), 0) / pts.length;
      bodies.forEach((b, body) => {
        if (!drawable(b)) return;
        const from = shapes.length; const own = rings(b);
        const mouths = () => { const front = Math.max(...shapes.slice(from).map((x) => x.far)); for (const c of b.cuts || []) if (c.outline && dot(c.z_axis, eye) < -1e-9) { const put = placed(c); shapes.push({ body, key: null, cut: true, rings: rings(c).map((r) => r.map(({ p }) => see(put(p[0], p[1], 0)))), far: front + 1e-6 }); } };
        if (b.axis) {
          const t = turned(b); const all = angles(b); const flat = flats(b); const add = (/** @type {string|null} */ key, /** @type {number[][][]} */ parts) => shapes.push({ body, key, rings: parts.map((r) => r.map(see)), far: far(parts[0]) });
          for (const f of flat) if (dot(f.z, eye) > 1e-9) add(`${body}:${f.side}${f.n || ''}`, f.rings);
          own.forEach((r) => r.forEach(({ p, flat: straight }, i) => {
            const q = r[(i + 1) % r.length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-6 || Math.abs((q[0] - p[0]) * t.d[0] + (q[1] - p[1]) * t.d[1]) < 1e-6 * l && straight && r === own[0] || Math.max(Math.abs(t.off(p)), Math.abs(t.off(q))) < 1e-6) return;
            for (let k = 0; k + 1 < all.length; k++) if (dot(t.way([(q[1] - p[1]) / l, (p[0] - q[0]) / l], (all[k] + all[k + 1]) / 2), eye) > 1e-9) add(null, [[t.at(p, all[k]), t.at(q, all[k]), t.at(q, all[k + 1]), t.at(p, all[k + 1])]]);
          }));
          mouths(); return;
        }
        const depth = Number(b.depth); const at = placed(b); const facing = dot(b.z_axis, eye); const add = (/** @type {string|null} */ key, /** @type {number[][][]} */ parts) => shapes.push({ body, key, rings: parts.map((r) => r.map(see)), far: far(parts[0]) });
        if (Math.abs(facing) > 1e-9) add(`${body}:${facing > 0 ? 'end' : 'start'}`, own.map((r) => r.map(({ p }) => at(p[0], p[1], facing > 0 ? depth : 0))));
        own.forEach((r, k) => {
          let n = 0;
          r.forEach(({ p, flat }, i) => {
            const q = r[(i + 1) % r.length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-6) return; if (flat) n++;
            if (dot(along(b, (q[1] - p[1]) / l, (p[0] - q[0]) / l), eye) > 1e-9) add(k === 0 && flat ? `${body}:side${n}` : null, [[at(p[0], p[1], 0), at(q[0], q[1], 0), at(q[0], q[1], depth), at(p[0], p[1], depth)]]);
          });
        });
        mouths();
      });
      const pts = shapes.flatMap((x) => x.rings.flat()).concat([[0, 0]]); const [[x0, x1], [y0, y1]] = boxOf(pts); const high = size * 0.75; const k = Math.min(size / (x1 - x0 || 1), high / (y1 - y0 || 1)) * 0.9;
      const fit = (/** @type {number[]} */ p) => [size / 2 + (p[0] - (x0 + x1) / 2) * k, high / 2 + (p[1] - (y0 + y1) / 2) * k].map((v) => Math.round(v * 10) / 10);
      return { shapes: shapes.sort((p, q) => p.far - q.far).map((x) => Object.assign(x.cut ? { cut: true } : {}, { body: x.body, key: x.key, rings: x.rings.map((/** @type {number[][]} */ r) => r.map(fit)) })), origin: fit([0, 0]) };
    }

    /**
     * An outline with each corner between two straight sides rounded by a radius (P-2642): an arc that meets both sides, in a corner that goes out
     * as in one that goes in. Null when it has no such corner, or when a side is too short for its two arcs. @param {number[][]} ring @param {number} r in metres @returns {number[][]|null}
     */
    function rounded(ring, r) {
      const n = ring.length; const out = /** @type {number[][]} */ ([]); const left = ring.map((p, i) => { const q = ring[(i + 1) % n]; return arcs.isArc(p) ? Infinity : Math.hypot(q[0] - p[0], q[1] - p[1]); }); let any = false;
      ring.forEach((p, i) => {
        const before = (i + n - 1) % n; const [a, b] = [ring[before], ring[(i + 1) % n]]; if (arcs.isArc(a) || arcs.isArc(p)) { out.push(p); return; }
        const [u, v] = [unit([a[0] - p[0], a[1] - p[1]]), unit([b[0] - p[0], b[1] - p[1]])]; const open = Math.acos(Math.max(-1, Math.min(1, dot([u[0], u[1], 0], [v[0], v[1], 0])))); if (open > Math.PI - 0.0175 || open < 0.0175) { out.push(p); return; }
        const d = r / Math.tan(open / 2); left[before] -= d; left[i] -= d; any = true; const m = unit([u[0] + v[0], u[1] + v[1]]); const far = r / Math.sin(open / 2) - r;
        out.push([p[0] + u[0] * d, p[1] + u[1] * d, p[0] + m[0] * far, p[1] + m[1] * far].map(tidy), [p[0] + v[0] * d, p[1] + v[1] * d].map(tidy));
      });
      return any && left.every((l) => l > 1e-4) ? out : null;
    }

    /** Whether a ring lies wholly inside another, or wholly outside when `apart`. @param {number[][]} ring @param {number[][]} other @param {boolean} [apart] */
    function clear(ring, other, apart = false) {
      const [a, b] = [ring, other].map((r) => arcs.chords(r)); const side = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number[]} */ c) => (q[0] - p[0]) * (c[1] - p[1]) - (q[1] - p[1]) * (c[0] - p[0]);
      /** Two sides in one line do not meet unless they overlap. */ const near = (/** @type {number[]} */ p, /** @type {number[]} */ q, /** @type {number[]} */ c, /** @type {number[]} */ d, /** @type {number} */ k) => Math.max(p[k], q[k]) >= Math.min(c[k], d[k]) && Math.max(c[k], d[k]) >= Math.min(p[k], q[k]);
      const within = (/** @type {number[]} */ p, /** @type {number[][]} */ r) => r.reduce((is, q, i) => { const s = r[(i + 1) % r.length]; return (q[1] > p[1]) !== (s[1] > p[1]) && p[0] < (s[0] - q[0]) * (p[1] - q[1]) / (s[1] - q[1]) + q[0] ? !is : is; }, false);
      const meet = a.some((p, i) => { const q = a[(i + 1) % a.length]; return b.some((c, k) => { const d = b[(k + 1) % b.length]; return near(p, q, c, d, 0) && near(p, q, c, d, 1) && side(p, q, c) * side(p, q, d) <= 0 && side(c, d, p) * side(c, d, q) <= 0; }); });
      return !meet && (apart ? !within(a[0], b) && !within(b[0], a) : within(a[0], b));
    }
    /** Whether an outline drawn on a face can be cut through the body: its end or its beginning, whose outline goes all through. @param {Face|null|undefined} face */
    const cuts = (face) => !!face && (face.side === 'end' || face.side === 'start');
    /**
     * The holes of a body with one more, drawn on its end or its beginning and cut all through (P-2642). @param {Body} b @param {Face} face one of its own @param {number[][]} ring drawn on the face
     * @returns {number[][][]|null} null when it does not lie inside the body, clear of the holes it has
     */
    function cutThrough(b, face, ring) {
      const [[x0, x1], [y0, y1]] = boxOf(rings(b)[0].map((s) => s.p)); const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2; const s = face.side === 'start' ? -1 : 1;
      const hole = arcs.mapped(ring, (/** @type {number[]} */ p) => [tidy(mx + s * p[0]), tidy(my + p[1])]); const now = b.holes || [];
      return clear(hole, /** @type {number[][]} */ (b.outline)) && now.every((h) => clear(hole, h, true)) ? now.concat([hole]) : null;
    }

    /** What set_type_solids takes for the bodies, those of the type by their number and only with what is changed of them. @param {Body[]} bodies @returns {any[]} */
    const written = (bodies) => {
      const size = (/** @type {Body} */ b) => b.axis ? { axis: b.axis, angle: b.angle } : { depth: b.depth }; const whole = (/** @type {Body} */ b) => Object.assign({ outline: b.outline }, (b.holes || []).length ? { holes: b.holes } : {}, { point: b.point, x_axis: b.x_axis, z_axis: b.z_axis }, size(b));
      const cut = (/** @type {Body} */ b) => ({ cuts: (b.cuts || []).map(whole) }); const edge = (/** @type {Body} */ b) => b.edge && !b.axis ? { edges: [{ at: b.edge.at, [b.edge.as]: b.edge.size }] } : {};
      return bodies.map((b) => b.keep === null || b.keep === undefined ? Object.assign(whole(b), (b.cuts || []).length ? cut(b) : {}, edge(b)) : Object.assign({ keep: b.keep }, b.drawn ? { outline: b.outline, holes: b.holes || [] } : {}, b.deep || b.spun ? size(b) : {}, b.cut ? cut(b) : {}, edge(b)));
    };
    /** Whether that is another form than the one there was, of `had` bodies. @param {Body[]} bodies @param {number} had */
    const changed = (bodies, had) => bodies.length !== had || written(bodies).some((s, i) => s.keep !== i || Object.keys(s).length > 1);
    /** Whether a body of the type is no solid, beside which IFC takes no drawn one. @param {Body} b */
    const loose = (b) => !b.outline && /FaceSet|SurfaceModel|HalfSpace|BoundingBox|GeometricSet/.test(String(b.ifc_class || ''));
    return { PLANES, rounded, cuts, cutThrough, faces, placed, sizeOf, drawnOn, axisBeside, besideOf, pocket, picture, written, changed, loose };
  });
})();
