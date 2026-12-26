// @ts-check
// SPDX-License-Identifier: LicenseRef-PolyForm-Strict-1.0.0
/**
 * The form of a type as extruded outlines on planes of their own (P-2639; the core's type_solids and set_type_solids): the flat faces of the
 * bodies, on which an outline may be drawn, and the picture of them seen at an angle. A body is {keep, ifc_class, outline, holes, point,
 * x_axis, z_axis, depth}, in metres and the type's own coordinates; outline is null for one of another kind, which can only stay or go. Pure.
 */
(function () {
  'use strict';
  const D = globalThis.Dataspatium;
  D.define('data/type-solids', ['data/arc-outline'], (arcs) => {
    /** @typedef {{keep?: number|null, ifc_class?: string, outline: number[][]|null, holes?: number[][][]|null, point: number[], x_axis: number[], z_axis: number[], depth: number, drawn?: boolean, deep?: boolean}} Body */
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

    /** The three planes through the origin, on which the first body of a type is drawn. @type {Face[]} */
    const PLANES = [['floor', [1, 0, 0], [0, 0, 1]], ['front', [1, 0, 0], [0, -1, 0]], ['right', [0, 1, 0], [1, 0, 0]]].map(([side, x, z]) => /** @type {any} */ ({ key: 'plane:' + side, side: /** @type {string} */ (side), n: 0, point: [0, 0, 0], x_axis: x, z_axis: z, guide: [], width: 0, height: 0 }));

    /**
     * The flat faces of a body, seen from outside it: the end of the extrusion, its beginning, and a side for each straight stretch of the outline. A
     * face's own origin is its middle, and `guide` is its outline there. @param {Body} b @param {number|string} id the body's name in the keys @returns {Face[]}
     */
    function faces(b, id) {
      if (!b.outline || !(b.depth > 0)) return [];
      const all = rings(b)[0]; const [[x0, x1], [y0, y1]] = boxOf(all.map((s) => s.p)); const mx = (x0 + x1) / 2; const my = (y0 + y1) / 2; const at = placed(b); const back = b.z_axis.map((v) => 0 - v);
      const face = (/** @type {string} */ side, /** @type {number} */ n, /** @type {number[]} */ point, /** @type {number[]} */ x, /** @type {number[]} */ z, /** @type {number[][]} */ guide, /** @type {number} */ width, /** @type {number} */ height) => ({ key: `${id}:${side}${n || ''}`, side, n, point, x_axis: x, z_axis: z, guide, width: tidy(width), height: tidy(height) });
      const out = [face('end', 0, at(mx, my, b.depth), b.x_axis, b.z_axis, all.map(({ p }) => [tidy(p[0] - mx), tidy(p[1] - my)]), x1 - x0, y1 - y0),
        face('start', 0, at(mx, my, 0), b.x_axis.map((v) => 0 - v), back, all.map(({ p }) => [tidy(mx - p[0]), tidy(p[1] - my)]), x1 - x0, y1 - y0)];
      let n = 0;
      all.forEach(({ p, flat }, i) => {
        const q = all[(i + 1) % all.length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (!flat || l < 1e-6) return;
        const [u, v] = [(q[0] - p[0]) / l, (q[1] - p[1]) / l]; const w = l / 2; const d = b.depth / 2;
        out.push(face('side', ++n, at((p[0] + q[0]) / 2, (p[1] + q[1]) / 2, d), along(b, u, v), along(b, v, 0 - u), [[-w, -d], [w, -d], [w, d], [-w, d]], l, b.depth));
      });
      return out;
    }

    /** What it measures: along its plane's two axes and its depth. @param {Body} b @returns {number[]|null} */
    function sizeOf(b) { if (!b.outline) return null; const [[x0, x1], [y0, y1]] = boxOf(rings(b)[0].map((s) => s.p)); return [tidy(x1 - x0), tidy(y1 - y0), b.depth]; }

    /** A body drawn on a face and extruded out from it. @param {Face} face @param {number[][]} outline @param {number[][][]} holes @param {number} depth @returns {Body} */
    const drawnOn = (face, outline, holes, depth) => ({ keep: null, ifc_class: 'IfcExtrudedAreaSolid', outline, holes, point: face.point, x_axis: face.x_axis, z_axis: face.z_axis, depth, drawn: true });

    /**
     * The bodies seen from the front left and above, `turn` quarters round, or from below: what is towards the eye, the farthest first, in a
     * picture `size` wide and three quarters as high. @param {Body[]} bodies @param {number} turn @param {boolean} below @param {number} size
     * @returns {{shapes: Array<{body: number, key: string|null, rings: number[][][]}>, origin: number[]}}
     */
    function picture(bodies, turn, below, size) {
      const a = turn * Math.PI / 2; const [c, s] = [Math.cos(a), Math.sin(a)]; const eye = unit([-0.5 * c + 0.8 * s, -0.5 * s - 0.8 * c, below ? -0.55 : 0.55]);
      const right = unit(cross([0, 0, 1], eye)); const up = cross(eye, right); const shapes = /** @type {any[]} */ ([]);
      const see = (/** @type {number[]} */ p) => [dot(p, right), 0 - dot(p, up)]; const far = (/** @type {number[][]} */ pts) => pts.reduce((sum, p) => sum + dot(p, eye), 0) / pts.length;
      bodies.forEach((b, body) => {
        if (!b.outline || !(b.depth > 0)) return;
        const at = placed(b); const own = rings(b); const turned = dot(b.z_axis, eye); const add = (/** @type {string|null} */ key, /** @type {number[][][]} */ parts) => shapes.push({ body, key, rings: parts.map((r) => r.map(see)), far: far(parts[0]) });
        if (Math.abs(turned) > 1e-9) add(`${body}:${turned > 0 ? 'end' : 'start'}`, own.map((r) => r.map(({ p }) => at(p[0], p[1], turned > 0 ? b.depth : 0))));
        own.forEach((r, k) => {
          let n = 0;
          r.forEach(({ p, flat }, i) => {
            const q = r[(i + 1) % r.length].p; const l = Math.hypot(q[0] - p[0], q[1] - p[1]); if (l < 1e-6) return; if (flat) n++;
            if (dot(along(b, (q[1] - p[1]) / l, (p[0] - q[0]) / l), eye) > 1e-9) add(k === 0 && flat ? `${body}:side${n}` : null, [[at(p[0], p[1], 0), at(q[0], q[1], 0), at(q[0], q[1], b.depth), at(p[0], p[1], b.depth)]]);
          });
        });
      });
      const pts = shapes.flatMap((x) => x.rings.flat()).concat([[0, 0]]); const [[x0, x1], [y0, y1]] = boxOf(pts); const high = size * 0.75; const k = Math.min(size / (x1 - x0 || 1), high / (y1 - y0 || 1)) * 0.9;
      const fit = (/** @type {number[]} */ p) => [size / 2 + (p[0] - (x0 + x1) / 2) * k, high / 2 + (p[1] - (y0 + y1) / 2) * k].map((v) => Math.round(v * 10) / 10);
      return { shapes: shapes.sort((p, q) => p.far - q.far).map((x) => ({ body: x.body, key: x.key, rings: x.rings.map((/** @type {number[][]} */ r) => r.map(fit)) })), origin: fit([0, 0]) };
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
    const written = (bodies) => bodies.map((b) => {
      if (b.keep === null || b.keep === undefined) return Object.assign({ outline: b.outline }, (b.holes || []).length ? { holes: b.holes } : {}, { point: b.point, x_axis: b.x_axis, z_axis: b.z_axis, depth: b.depth });
      return Object.assign({ keep: b.keep }, b.drawn ? { outline: b.outline, holes: b.holes || [] } : {}, b.deep ? { depth: b.depth } : {});
    });
    /** Whether that is another form than the one there was, of `had` bodies. @param {Body[]} bodies @param {number} had */
    const changed = (bodies, had) => bodies.length !== had || written(bodies).some((s, i) => s.keep !== i || Object.keys(s).length > 1);
    /** Whether a body of the type is no solid, beside which IFC takes no extruded one. @param {Body} b */
    const loose = (b) => !b.outline && /FaceSet|SurfaceModel|Boolean|HalfSpace|BoundingBox|GeometricSet/.test(String(b.ifc_class || ''));
    return { PLANES, rounded, cuts, cutThrough, faces, placed, sizeOf, drawnOn, picture, written, changed, loose };
  });
})();
